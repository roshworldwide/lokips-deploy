import type { FastifyBaseLogger } from 'fastify';
import { getDb } from '../db.js';
import { makeId } from './paginate.js';
import { pushTo, type PushCategory } from './pushNotify.js';
import { activeUserSql } from './accountStatus.js';
import { humanSql } from './botFilter.js';
import { istHour } from './istTime.js';

/**
 * Automated campaign notifications — the lifecycle nudges that fire on their
 * own, without anybody pressing "send".
 *
 * A campaign is copy plus a SQL predicate. The predicate answers "who is this
 * for" against the state the product already records (no tools published, no
 * resume parsed, no feed impression in a fortnight, a draft going stale) and
 * against `analytics_events` (migration 035) for the questions only an event
 * log can answer — "has not run a search in 30 days" has no column anywhere.
 * That is the whole engine: a catalogue, a sweep, and a ledger.
 *
 * Three things keep this from becoming spam, and they are why the catalogue is
 * data rather than a pile of `if`s:
 *
 *   1. **Per-campaign cooldown** — `cooldownDays: 0` means once per user ever;
 *      anything else is the minimum gap before that same campaign may repeat.
 *   2. **Global cap** — at most one campaign of any kind per user per
 *      `GLOBAL_GAP_MS`. Campaigns are swept in catalogue order and each send
 *      writes its ledger row before the next campaign's query runs, so a user
 *      picked up by an early campaign is invisible to the rest of the sweep.
 *   3. **Send slots** — sends only happen in the five `SEND_HOURS` below, so
 *      nothing goes out overnight and nothing arrives while the user is
 *      already in the app. `SEND_HOURS.length` is therefore the hard ceiling
 *      on how many campaign pushes one person can get in a day.
 *
 * Each campaign also carries `actions` — the buttons the notification is
 * answered with. A single-CTA set is a deep link; a multi-choice set is a poll,
 * because `recordAction` writes every tap to `analytics_events` as
 * `campaign_action`. The `dismiss` action every campaign ends with is the only
 * one the engine itself reads: it stamps `campaign_sends.dismissed_at` and that
 * campaign never comes back for that user.
 *
 * Opt-out is `users.campaign_push` (PATCH /users/me { campaignNotifications }),
 * and it gates campaigns ONLY — likes, replies, follows and messages are
 * unaffected by it.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Minimum gap between any two campaign notifications for one user. Sized to
 *  sit under the tightest gap between two `SEND_HOURS` (3h) and well over the
 *  sweep interval, so it collapses a whole slot — every campaign after the
 *  first to match a user in the same slot is silently skipped — without ever
 *  swallowing the next slot. */
const GLOBAL_GAP_MS = 90 * 60 * 1000;

/** Accounts younger than this get no campaigns: signup has its own onboarding,
 *  and a nudge on day one is noise before the user has any state to nudge. */
const SETTLE_IN_MS = 2 * DAY_MS;

/** Users per campaign per sweep. The sweep runs every 15 minutes, so this is a
 *  rate limit on the push providers, not a ceiling on how many people are
 *  reached — a backlog drains over the following sweeps of the same slot. */
const BATCH_LIMIT = 200;

/** The five IST hours a campaign may go out in — the troughs either side of a
 *  working day rather than one 09:00 blast, which is what a reminder has to be
 *  to still read as a reminder on the fifth day. Deliberately the gaps in
 *  usage: just awake (08), the lunch lull (12), the mid-afternoon dip (15),
 *  the commute home (18) and the wind-down before bed (21). Nothing after 21,
 *  nothing before 08.
 *
 *  India-only product (INR pricing throughout) and `users` has no timezone
 *  column, so one fixed offset covers everyone.
 *  ponytail: one fixed timezone, per-user tz when the app ships outside IN. */
const SEND_HOURS = [8, 10, 12, 14, 16, 18, 20, 22];

/** A profile its owner never finished. Shared so the "complete your profile"
 *  campaign and the "people are viewing you" one stay mutually exclusive. */
const PROFILE_INCOMPLETE = `(u.avatar_url IS NULL OR u.bio = '' OR u.tagline IS NULL OR u.tagline = '')`;

export type Campaign = {
  /** Stable ledger key. Never reuse one for different copy — the cooldown is
   *  keyed on it, so a rename re-sends to everyone who already had it. */
  id: string;
  /** Which part of the app the copy is selling. Carried in the payload so the
   *  client can route the tap. */
  route: string;
  title: string;
  /** `{subject}` is replaced from the `subject` column; a campaign that asks
   *  for one and gets NULL is skipped for that user rather than sent with a
   *  hole in it. */
  body: string;
  /** Minimum days before this campaign may repeat for one user. 0 = once ever. */
  cooldownDays: number;
  /** SQL predicate over the `users u` row. `{now}` is substituted with
   *  Date.now() — a number this module formats, never client input. */
  where: string;
  /** Optional scalar subquery filling `{subject}` in the title/body. */
  subject?: string;
  /** The buttons this notification is answered with, most-wanted first. One
   *  entry is a CTA; several are a poll, since every tap is recorded. The
   *  `dismiss` action is appended to all of them by `actionsFor` — never list
   *  it here. */
  actions?: CampaignAction[];
  /** Frequency-cap bucket for lib/pushNotify.ts's gate — every campaign send
   *  shares `type:'campaign'`, so the category has to travel out-of-band.
   *  Defaults to 'feature_empty' (the tightest cap) when omitted. */
  category?: PushCategory;
  /** Copy deck v2's "alt variant" — treated as A/B variant B. When present,
   *  pickVariant() decides which copy a given send uses. */
  altTitle?: string;
  altBody?: string;
  /** Never sent again, but kept in the catalogue so the buttons on
   *  notifications already delivered still answer (recordAction) and the id
   *  is never reused. Say why next to it. */
  retired?: true;
};

export type CampaignAction = {
  /** Stable across releases: it is the value stored in analytics. */
  id: string;
  label: string;
  /** Where this answer lands. Defaults to the campaign's own `route`. */
  route?: string;
  /** Marks the "stop showing me this" answer. Stamps `dismissed_at`. */
  dismiss?: boolean;
};

/** Appended to every campaign, so no campaign can ship without a way out and
 *  no campaign has to repeat the same twelve characters. */
const DISMISS: CampaignAction = { id: 'dismiss', label: 'Not interested', dismiss: true };

export function actionsFor(c: Campaign): CampaignAction[] {
  return [...(c.actions ?? []), DISMISS];
}

/**
 * The catalogue. Copy is the product's own, corrected for spelling; the
 * targeting is what makes each one land on the right person rather than on the
 * whole user table.
 */
export const CAMPAIGNS: Campaign[] = [
  // ─── Web network ──────────────────────────────────────────────────────────
  {
    id: 'web_network_search',
    route: 'web_network/search',
    title: 'Want to create AI-generated videos?',
    body: 'Search your query on Web Network and get guidance plus the tools to finish the task.',
    cooldownDays: 30,
    // Never searched, never opened a tool in a month: they have not discovered
    // that Web Network answers questions rather than just listing software.
    where: `NOT EXISTS (SELECT 1 FROM tool_views tv WHERE tv.viewer_id = u.id AND tv.ts > {now} - ${30 * DAY_MS})
        AND NOT EXISTS (SELECT 1 FROM analytics_events ae
                         WHERE ae.user_id = u.id AND ae.event LIKE 'search%'
                           AND ae.created_at > {now} - ${30 * DAY_MS})`,
    // A poll, not a CTA: the answer says which vertical to build for next, and
    // it lands in analytics as `campaign_action` either way. Each choice seeds
    // the search it names, so answering it IS the first search.
    actions: [
      { id: 'video', label: 'AI video', route: 'web_network/search?q=AI%20video' },
      { id: 'writing', label: 'Writing', route: 'web_network/search?q=AI%20writing' },
      { id: 'code', label: 'Code', route: 'web_network/search?q=AI%20coding' },
    ],
  },
  {
    id: 'web_network_upload_project',
    route: 'web_network/publish',
    title: 'Why is your project sitting in a zip file?',
    body: 'Upload it on Web Network today and let people actually use it.',
    cooldownDays: 30,
    where: `NOT EXISTS (SELECT 1 FROM tools t WHERE t.owner_id = u.id)`,
    actions: [{ id: 'upload', label: 'Upload it now' }],
  },
  {
    id: 'web_network_create_tool',
    route: 'web_network/publish',
    title: "It's the time of AI — don't stand back",
    body: 'Create your AI tools and publish them on Web Network.',
    cooldownDays: 21,
    // Browses other people's tools, has published none of their own: the
    // consumer who is one nudge from being a creator.
    where: `NOT EXISTS (SELECT 1 FROM tools t WHERE t.owner_id = u.id AND t.is_published = 1)
        AND (SELECT COUNT(*) FROM tool_views tv WHERE tv.viewer_id = u.id) >= 3`,
    actions: [{ id: 'create', label: 'Start building' }],
  },

  // ─── Social ───────────────────────────────────────────────────────────────
  {
    id: 'social_feed',
    route: 'social/feed',
    title: "See what's happening around you",
    body: 'News, AI, politics and more — straight from the people you follow.',
    cooldownDays: 21,
    where: `NOT EXISTS (SELECT 1 FROM post_impressions pi WHERE pi.user_id = u.id AND pi.ts > {now} - ${14 * DAY_MS})`,
    actions: [{ id: 'open_feed', label: 'Open the feed' }],
  },

  // ─── Corporate view ───────────────────────────────────────────────────────
  // Two retimed stages replacing the old single-shot corporate_view_resume —
  // same targeting predicate, day7/day21 cooldown gates keep them from firing
  // on top of each other.
  {
    id: 'corporate_view_resume_day7',
    route: 'corporate_view/resume',
    title: 'Corporate View is empty 👀',
    body: 'Resume daal, AI khud parse karega. LinkedIn se better dikhega, promise.',
    cooldownDays: 0,
    category: 'feature_empty',
    where: `NOT EXISTS (SELECT 1 FROM user_professional up WHERE up.user_id = u.id AND up.parsed_at IS NOT NULL)
        AND u.created_at < {now} - ${7 * DAY_MS}`,
    actions: [{ id: 'upload_resume', label: 'Upload my resume', route: 'profile/edit' }],
  },
  {
    id: 'corporate_view_resume_day21',
    route: 'corporate_view/resume',
    title: 'Recruiters are searching',
    body: 'Profile poori kar. 2 min ka kaam, opportunities khud aayengi.',
    cooldownDays: 0,
    category: 'feature_empty',
    where: `NOT EXISTS (SELECT 1 FROM user_professional up WHERE up.user_id = u.id AND up.parsed_at IS NOT NULL)
        AND u.created_at < {now} - ${21 * DAY_MS}`,
    actions: [{ id: 'upload_resume', label: 'Upload my resume', route: 'profile/edit' }],
  },

  // ─── Clubs ────────────────────────────────────────────────────────────────
  {
    id: 'join_a_club',
    route: 'social/clubs',
    title: "You're missing out on clubs",
    body: 'Join a club to meet people who care about the same things you do.',
    cooldownDays: 21,
    where: `EXISTS (SELECT 1 FROM clubs)
        AND NOT EXISTS (SELECT 1 FROM club_members cm WHERE cm.user_id = u.id AND cm.status = 'active')`,
    actions: [{ id: 'browse_clubs', label: 'Browse clubs' }],
  },

  // ─── Innovation ideas ───────────────────────────────────────────────────────
  {
    id: 'share_an_idea',
    route: 'innovation/submit',
    title: 'Got an idea worth building?',
    body: "You've been exploring tools on Web Network — share your own idea with the community.",
    cooldownDays: 30,
    where: `(SELECT COUNT(*) FROM tool_views tv WHERE tv.viewer_id = u.id) >= 5
        AND NOT EXISTS (SELECT 1 FROM innovation_ideas i WHERE i.author_id = u.id)`,
    actions: [{ id: 'submit_idea', label: 'Share it' }],
  },

  // ─── Payouts ──────────────────────────────────────────────────────────────
  {
    id: 'banking_details_missing',
    route: 'wallet/banking',
    title: "You're leaving money on the table",
    body: 'Add your bank details so we can pay out what your tools have earned.',
    cooldownDays: 14,
    where: `EXISTS (SELECT 1 FROM tools t WHERE t.owner_id = u.id AND t.is_published = 1)
        AND NOT EXISTS (SELECT 1 FROM banking_details b WHERE b.user_id = u.id)`,
    actions: [{ id: 'add_bank', label: 'Add bank details' }],
  },

  // ─── Saved tools ────────────────────────────────────────────────────────────
  {
    id: 'saved_tools_reminder',
    route: 'web_network/saved',
    title: 'Your saved tools are waiting',
    body: "You've saved a few tools but haven't gone back to any of them. Take another look.",
    cooldownDays: 14,
    where: `(SELECT COUNT(*) FROM tool_saves ts WHERE ts.user_id = u.id) >= 3
        AND NOT EXISTS (SELECT 1 FROM tool_likes tl WHERE tl.user_id = u.id)`,
    actions: [{ id: 'open_saved', label: 'Open saved tools' }],
  },

  // ─── Profile ──────────────────────────────────────────────────────────────
  {
    id: 'profile_complete',
    route: 'profile/edit',
    title: 'You are being noticed',
    body: '{subject} people looked at your profile — finish it so they find the real you.',
    cooldownDays: 21,
    where: `${PROFILE_INCOMPLETE}
        AND (SELECT COUNT(*) FROM profile_views pv WHERE pv.viewed_id = u.id AND pv.ts > {now} - ${30 * DAY_MS}) >= 3`,
    subject: `(SELECT COUNT(*) FROM profile_views pv WHERE pv.viewed_id = u.id AND pv.ts > {now} - ${30 * DAY_MS})`,
    actions: [{ id: 'complete', label: 'Finish my profile' }],
  },

  // ─── Posting: first-time posters (spec §1) ─────────────────────────────────
  // Day 2/5/8, then stop — replaces the old single-shot first_post_nudge.
  // Each entry's own `where` window (day N to day N+1) is what keeps them
  // mutually exclusive without a shared "which day" counter.
  {
    id: 'first_post_day2',
    route: 'social/compose',
    title: 'Your first post is waiting 👀',
    body: '2 din ho gaye, ek post nahi. Free hai bhai, kya soch raha hai.',
    altTitle: 'First post kab aa raha?',
    altBody: 'Feed silent hai tera. Kuch bhi likh de — weather bhi chalega.',
    cooldownDays: 0,
    category: 'feature_empty',
    where: `NOT EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL)
        AND u.created_at < {now} - ${2 * DAY_MS} AND u.created_at > {now} - ${5 * DAY_MS}`,
    actions: [{ id: 'compose', label: 'Write a post' }],
  },
  {
    id: 'first_post_day5',
    route: 'social/compose',
    title: 'Silent mode ka scene hai?',
    body: '5 din se dekh raha hai, kuch likh bhi de. Create your first post now.',
    altTitle: 'Break the ice already',
    altBody: 'Sab dekh rahe hai, koi bol nahi raha. Ek chhoti si post daal de.',
    cooldownDays: 0,
    category: 'feature_empty',
    where: `NOT EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL)
        AND u.created_at < {now} - ${5 * DAY_MS} AND u.created_at > {now} - ${8 * DAY_MS}`,
    actions: [{ id: 'compose', label: 'Write a post' }],
  },
  {
    id: 'first_post_day8',
    route: 'social/compose',
    title: 'Last nudge, promise 🤙',
    body: 'Post nahi banega toh feed bhi kya karega. Ek try, then we stop asking.',
    altTitle: 'One last try',
    altBody: 'Aakhri baar bol rahe hai. Ek post kar, phir bhool jaayenge.',
    cooldownDays: 0,
    category: 'feature_empty',
    where: `NOT EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL)
        AND u.created_at < {now} - ${8 * DAY_MS}`,
    actions: [{ id: 'compose', label: 'Write a post' }],
  },

  // ─── Posting: comeback (spec §2) — has posted before, gone silent ─────────
  {
    id: 'comeback_post_day5',
    route: 'social/compose',
    title: 'Comeback post kab? 🔥',
    body: '5 din ho gaye. Followers wait kar rahe hai. Kuch daal de.',
    altTitle: 'Feed missing your posts',
    altBody: 'Break le liya kaafi. Ab wapas aa, kuch to bol.',
    cooldownDays: 0,
    category: 'feature_empty',
    where: `EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL AND p.created_at > {now} - ${5 * DAY_MS})
        AND EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL AND p.created_at > {now} - ${8 * DAY_MS})`,
    actions: [{ id: 'compose', label: 'Write a post' }],
  },
  {
    id: 'comeback_post_day10',
    route: 'social/compose',
    title: 'Ghost mode activated? 👀',
    body: '10 din se kuch nahi. Retirement announce karna hai kya?',
    altTitle: "Where's the content bhai?",
    altBody: 'Do hafte hone wale hai. Ek post, momentum wapas aayegi.',
    cooldownDays: 0,
    category: 'feature_empty',
    where: `EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL AND p.created_at > {now} - ${10 * DAY_MS})
        AND EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL AND p.created_at > {now} - ${13 * DAY_MS})`,
    actions: [{ id: 'compose', label: 'Write a post' }],
  },
  {
    id: 'comeback_post_day15',
    route: 'social/compose',
    title: "Okay we'll stop nagging 🤙",
    body: '15 din se silent. Ek post ya bhool jaayenge — tera call.',
    altTitle: 'Last comeback call',
    altBody: 'Aakhri baar. Post nahi karega toh notification band.',
    cooldownDays: 0,
    category: 'feature_empty',
    where: `EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL AND p.created_at > {now} - ${15 * DAY_MS})`,
    actions: [{ id: 'compose', label: 'Write a post' }],
  },

  // ─── Videos (spec §5) ───────────────────────────────────────────────────
  // Viewed at least one video post but liked none of them in the last 7 days.
  // No session-duration table exists — see MEDIA_ANALYSIS-adjacent skip notes
  // in the final report for the two variants of this that ARE skipped.
  //
  // RETIRED 2026-09-30: it promises that updating your interests improves the
  // feed, and since the owner's feed spec of that date (GET /feed) the feed
  // no longer reads interests at all.
  {
    id: 'video_no_like_nudge',
    retired: true,
    route: 'profile/interests',
    title: 'Videos not hitting right?',
    body: 'Interests update kar, feed sudhrega. 20 sec ka kaam hai.',
    cooldownDays: 7,
    category: 'feature_empty',
    where: `EXISTS (SELECT 1 FROM post_impressions pi
                     JOIN posts p ON p.id = pi.post_id
                     WHERE pi.user_id = u.id AND pi.ts > {now} - ${7 * DAY_MS}
                       AND (COALESCE(p.media_type, '') = 'video' OR COALESCE(p.media_json, '') ~* '\\.(mp4|mov|m4v|webm|avi)'))
        AND NOT EXISTS (SELECT 1 FROM post_likes pl
                          JOIN posts p2 ON p2.id = pl.post_id
                          WHERE pl.user_id = u.id AND pl.created_at > {now} - ${7 * DAY_MS}
                            AND (COALESCE(p2.media_type, '') = 'video' OR COALESCE(p2.media_json, '') ~* '\\.(mp4|mov|m4v|webm|avi)'))`,
    actions: [{ id: 'update_interests', label: 'Update interests' }],
  },

  // ─── Web Network (spec §6) ─────────────────────────────────────────────
  {
    id: 'tool_category_no_upload',
    route: 'web_network/publish',
    title: 'Upload your tool too 👀',
    body: 'Itne tools dekhe, khud ka daal. Network me showcase ho jayega.',
    cooldownDays: 30,
    category: 'feature_empty',
    // 3+ views inside one tool category, still nothing of their own published.
    where: `NOT EXISTS (SELECT 1 FROM tools t WHERE t.owner_id = u.id AND t.is_published = 1)
        AND EXISTS (SELECT 1 FROM tool_views tv JOIN tools t ON t.id = tv.tool_id
                     WHERE tv.viewer_id = u.id AND t.category IS NOT NULL
                     GROUP BY t.category HAVING COUNT(*) >= 3)`,
    actions: [{ id: 'upload', label: 'Upload it now' }],
  },

  // ─── Clubs (spec §10) ───────────────────────────────────────────────────
  {
    id: 'club_silent_14d',
    route: 'social/clubs',
    // ponytail: the engine sends one row per user, not per (user, club); when
    // someone is silent in several clubs this names the most recently joined
    // one and routes to the clubs list rather than that specific club.
    title: 'Chup-chap in the club 👀',
    body: '{subject} me kuch bol. Question puchh, meme daal, kuch bhi.',
    cooldownDays: 14,
    category: 'feature_empty',
    where: `EXISTS (SELECT 1 FROM club_members cm
                     WHERE cm.user_id = u.id AND cm.status = 'active'
                       AND cm.joined_at < {now} - ${14 * DAY_MS}
                       AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.club_id = cm.club_id
                                        AND p.deleted_at IS NULL AND p.created_at > cm.joined_at))`,
    subject: `(SELECT c.name FROM club_members cm JOIN clubs c ON c.id = cm.club_id
                WHERE cm.user_id = u.id AND cm.status = 'active' AND cm.joined_at < {now} - ${14 * DAY_MS}
                  AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.club_id = cm.club_id
                                   AND p.deleted_at IS NULL AND p.created_at > cm.joined_at)
                ORDER BY cm.joined_at DESC LIMIT 1)`,
    actions: [{ id: 'open_clubs', label: 'Open clubs' }],
  },

  // ─── Profile views daily digest (spec §7) ──────────────────────────────
  {
    id: 'profile_views_digest',
    route: 'profile/views',
    title: '{subject} profile views today 👀',
    body: 'Kya dhoondh rahe hai woh? Corporate View update kar de.',
    cooldownDays: 1,
    category: 'profile_digest',
    where: `(SELECT COUNT(*) FROM profile_views pv WHERE pv.viewed_id = u.id AND pv.ts > {now} - ${DAY_MS}) >= 1`,
    subject: `(SELECT COUNT(*) FROM profile_views pv WHERE pv.viewed_id = u.id AND pv.ts > {now} - ${DAY_MS})`,
    actions: [{ id: 'see_views', label: 'See who' }],
  },

  // ─── Clubs: new-posts digest (spec §10) ────────────────────────────────
  // ponytail: one push per user per day naming the busiest club, rather than
  // a literal per-(user,club) fan-out — simpler and kinder to the inbox.
  // Also drops the spec's "{count} naye posts" from the body: the engine's
  // `render()` only fills one `{subject}` placeholder per campaign, already
  // spent here on the club name. Add a second placeholder to render() if the
  // exact count needs to show up in copy.
  {
    id: 'club_new_posts_digest',
    route: 'social/clubs',
    title: '{subject} is buzzing',
    body: 'Naye posts aa gaye tere clubs mein. Kuch dekhna hai?',
    cooldownDays: 1,
    category: 'club_digest',
    where: `EXISTS (SELECT 1 FROM club_members cm JOIN posts p ON p.club_id = cm.club_id
                     WHERE cm.user_id = u.id AND cm.status = 'active'
                       AND p.deleted_at IS NULL AND p.created_at > {now} - ${DAY_MS} AND p.user_id <> u.id)`,
    subject: `(SELECT c.name FROM club_members cm JOIN clubs c ON c.id = cm.club_id
                JOIN posts p ON p.club_id = cm.club_id
                WHERE cm.user_id = u.id AND cm.status = 'active'
                  AND p.deleted_at IS NULL AND p.created_at > {now} - ${DAY_MS} AND p.user_id <> u.id
                GROUP BY c.id, c.name ORDER BY COUNT(*) DESC LIMIT 1)`,
    actions: [{ id: 'open_clubs', label: 'Open clubs' }],
  },

  // ─── Money (spec §8) ────────────────────────────────────────────────────
  {
    id: 'subscription_cancel_winback',
    route: 'premium',
    title: 'Miss us yet?',
    body: 'Portfolio wapas le le, first month 50% off. No hard feelings.',
    cooldownDays: 0,
    category: 'money',
    // subscription_cancelled_at is stamped by premium.routes.ts's /cancel
    // route (see below) alongside the real-time in-app confirmation.
    where: `u.subscription_tier = 'free' AND u.subscription_cancelled_at IS NOT NULL
        AND u.subscription_cancelled_at < {now} - ${14 * DAY_MS}`,
    actions: [{ id: 'resubscribe', label: 'See plans' }],
  },

  // ─── Re-engagement / dormancy (spec §13-14) ────────────────────────────
  // Uses users.last_active_at (migration 040), bumped by requireUser — see
  // auth/middleware.ts.
  {
    id: 'reengagement_day3',
    route: 'social/feed',
    title: '3 days gone, where you at?',
    body: 'Feed me kuch miss ho raha hai. Ek scroll maar le.',
    cooldownDays: 0,
    category: 'reengagement',
    where: `u.last_active_at IS NOT NULL AND u.last_active_at < {now} - ${3 * DAY_MS} AND u.last_active_at > {now} - ${7 * DAY_MS}`,
    actions: [{ id: 'open_feed', label: 'Open the feed' }],
  },
  {
    id: 'reengagement_day7',
    route: 'social/feed',
    title: 'A week off already? 💀',
    body: 'Kuch update dikhaani hai. Aa jaa, 2 min.',
    cooldownDays: 0,
    category: 'reengagement',
    where: `u.last_active_at IS NOT NULL AND u.last_active_at < {now} - ${7 * DAY_MS} AND u.last_active_at > {now} - ${21 * DAY_MS}`,
    actions: [{ id: 'open_feed', label: 'Open the feed' }],
  },
  {
    id: 'reengagement_day21',
    route: 'web_network/search',
    title: 'Still not coming back?',
    body: 'Web Network me naye tools aa gaye. Ek chance de.',
    cooldownDays: 0,
    category: 'reengagement',
    where: `u.last_active_at IS NOT NULL AND u.last_active_at < {now} - ${21 * DAY_MS} AND u.last_active_at > {now} - ${60 * DAY_MS}`,
    actions: [{ id: 'open_tools', label: 'See new tools' }],
  },
  {
    id: 'reengagement_day60',
    route: 'social/feed',
    title: 'Last message from us 🤙',
    body: '60 din se nahi aaya. Delete karna hai ya wapas aana hai? Tera call.',
    cooldownDays: 0,
    category: 'reengagement',
    where: `u.last_active_at IS NOT NULL AND u.last_active_at < {now} - ${60 * DAY_MS}`,
    actions: [{ id: 'open_feed', label: 'Open the feed' }],
  },

  // ─── Behaviour-triggered ──────────────────────────────────────────────────
  // The food-delivery pattern: something in the user's own state just became
  // worth a nudge, and the nudge is only useful while it is still true.
  {
    id: 'draft_tool_idle',
    route: 'web_network/drafts',
    title: 'Your tool is one tap from going live',
    body: '"{subject}" is still sitting as a draft. Publish it on Web Network.',
    cooldownDays: 7,
    // Two days stale, not two hours: the point is an abandoned draft, and
    // someone who saved twenty minutes ago is still working on it.
    where: `EXISTS (SELECT 1 FROM tools t
                     WHERE t.owner_id = u.id AND t.is_published = 0
                       AND t.updated_at < {now} - ${2 * DAY_MS}
                       AND t.updated_at > {now} - ${14 * DAY_MS})`,
    subject: `(SELECT t.name FROM tools t
                WHERE t.owner_id = u.id AND t.is_published = 0
                  AND t.updated_at < {now} - ${2 * DAY_MS}
                  AND t.updated_at > {now} - ${14 * DAY_MS}
                ORDER BY t.updated_at DESC LIMIT 1)`,
    actions: [{ id: 'publish', label: 'Publish it' }],
  },
  {
    id: 'profile_views_spike',
    route: 'profile/views',
    title: '{subject} people viewed your profile this week',
    body: 'See who has been checking out your Lokips profile.',
    cooldownDays: 7,
    // Deliberately disjoint from profile_complete: a half-finished profile gets
    // the "finish it" pitch, a finished one gets the "go and look" pitch.
    where: `NOT ${PROFILE_INCOMPLETE}
        AND (SELECT COUNT(*) FROM profile_views pv WHERE pv.viewed_id = u.id AND pv.ts > {now} - ${7 * DAY_MS}) >= 5`,
    subject: `(SELECT COUNT(*) FROM profile_views pv WHERE pv.viewed_id = u.id AND pv.ts > {now} - ${7 * DAY_MS})`,
    actions: [{ id: 'see_views', label: 'See who' }],
  },
  {
    // ponytail: this doubles as the spec's "DM unread 24h, once, gentle"
    // digest (§4) — reused rather than standing up a second, nearly-identical
    // cron. Copy/threshold retimed to match that spec item exactly.
    id: 'unread_messages',
    route: 'social/messages',
    title: 'You have unread DMs 👀',
    body: '{subject} unread. Kuch important ho sakta hai.',
    cooldownDays: 1,
    category: 'feature_empty',
    // Only once they have actually left the app — an unread badge while they
    // are still scrolling is not a reason to buzz their phone.
    where: `(SELECT COUNT(*) FROM conversation_participants cp WHERE cp.user_id = u.id AND cp.unread_count > 0) >= 1
        AND NOT EXISTS (SELECT 1 FROM devices d WHERE d.user_id = u.id AND d.last_seen_at > {now} - ${DAY_MS})`,
    subject: `(SELECT COALESCE(SUM(cp.unread_count), 0) FROM conversation_participants cp WHERE cp.user_id = u.id)`,
    actions: [{ id: 'reply', label: 'Reply now' }],
  },
  {
    id: 'winback_dormant',
    route: 'social/feed',
    title: 'Lokips missed you',
    body: 'New tools, jobs and posts have landed since your last visit.',
    cooldownDays: 14,
    // Gone a week, but not gone for good: past 60 days this is a cold call and
    // the device token is usually dead anyway.
    where: `EXISTS (SELECT 1 FROM devices d WHERE d.user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM devices d WHERE d.user_id = u.id AND d.last_seen_at > {now} - ${7 * DAY_MS})
        AND EXISTS (SELECT 1 FROM devices d WHERE d.user_id = u.id AND d.last_seen_at > {now} - ${60 * DAY_MS})`,
    // The one campaign that asks a question rather than making a pitch: the
    // answer routes them somewhere useful and tells us why they left.
    // Jobs/Work is disabled (WORK_ENABLED=false) — its action button was
    // removed rather than pointing at a route nobody can reach.
    actions: [
      { id: 'tools', label: 'New tools', route: 'web_network/search' },
      { id: 'feed', label: 'The feed' },
    ],
  },

  // ─── Generic comeback ping ──────────────────────────────────────────────
  // Unlike every campaign above, this one has no `where` condition of its
  // own — it targets everybody, not a state or a dormancy threshold. The
  // 14-day cooldown plus the engine's global gap/send-window/settle-in gates
  // are what keep it from becoming spam; those already apply to every row in
  // this file, so nothing new was needed to bolt this on.
  {
    id: 'generic_comeback',
    route: 'social/feed',
    title: 'Kaafi din ho gaye 👋',
    body: 'Wapas aa ja, dekh kya naya hai Lokips pe.',
    cooldownDays: 14,
    category: 'reengagement',
    where: `TRUE`,
    actions: [{ id: 'open_feed', label: 'Open the feed' }],
  },
];

/** Whether the clock is inside one of the five IST send slots. The sweep runs
 *  several times an hour so a slot is never missed to timer drift; the global
 *  gap is what stops a user hearing from us twice inside the same slot.
 *  Exported for the test. */
export function withinSendWindow(now: number = Date.now()): boolean {
  return SEND_HOURS.includes(istHour(now));
}

type Candidate = { id: string; subject: string | null };

/** Fills `{subject}`; null when the campaign wants one and the row had none. */
function render(text: string, subject: string | null): string | null {
  if (!text.includes('{subject}')) return text;
  if (subject === null || subject === '') return null;
  return text.split('{subject}').join(subject);
}

/**
 * Everyone this campaign is for right now, already through the three global
 * gates. Oldest account first, so a backlog drains fairly rather than starving
 * the same tail on every sweep. Bot accounts are never an audience: they
 * would take sends and, never opening one, drag down the A/B open rates.
 */
async function candidates(c: Campaign, now: number): Promise<Candidate[]> {
  const sub = (c.subject ?? 'NULL').split('{now}').join(String(now));
  const where = c.where.split('{now}').join(String(now));
  // Cooldown 0 means once ever, so the ledger row existing at all disqualifies.
  // A dismissal outranks the cooldown: "not interested" is an answer, not a
  // timer, so the row disqualifies for good however old it gets.
  const cooldownGate =
    c.cooldownDays === 0
      ? `NOT EXISTS (SELECT 1 FROM campaign_sends cs WHERE cs.user_id = u.id AND cs.campaign_id = ?)`
      : `NOT EXISTS (SELECT 1 FROM campaign_sends cs
                      WHERE cs.user_id = u.id AND cs.campaign_id = ?
                        AND (cs.sent_at > ? OR cs.dismissed_at IS NOT NULL))`;
  const params: unknown[] = [c.id];
  if (c.cooldownDays !== 0) params.push(now - c.cooldownDays * DAY_MS);

  const sql = `
    SELECT u.id AS id, (${sub})::text AS subject
      FROM users u
     WHERE ${activeUserSql('u')}
       AND u.deleted_at IS NULL
       AND u.campaign_push = 1
       AND ${humanSql('u')}
       AND u.created_at < ${now - SETTLE_IN_MS}
       AND NOT EXISTS (SELECT 1 FROM campaign_sends cs
                        WHERE cs.user_id = u.id AND cs.sent_at > ${now - GLOBAL_GAP_MS})
       AND ${cooldownGate}
       AND (${where})
     ORDER BY u.created_at
     LIMIT ${BATCH_LIMIT}`;
  return (await getDb().prepare(sql).all(...params)) as Candidate[];
}

/**
 * Claim the send in the ledger. False when somebody else already has it — the
 * conditional UPDATE is what stops a second server (or an overlapping sweep
 * after a slow run) double-sending, without needing a job lock.
 */
async function claim(userId: string, c: Campaign, now: number, variant: string | null): Promise<boolean> {
  const cutoff = c.cooldownDays === 0 ? null : now - c.cooldownDays * DAY_MS;
  const res =
    cutoff === null
      ? await getDb()
          .prepare(
            `INSERT INTO campaign_sends (user_id, campaign_id, sent_at, send_count, variant)
             VALUES (?, ?, ?, 1, ?) ON CONFLICT (user_id, campaign_id) DO NOTHING`,
          )
          .run(userId, c.id, now, variant)
      : await getDb()
          .prepare(
            `INSERT INTO campaign_sends (user_id, campaign_id, sent_at, send_count, variant)
             VALUES (?, ?, ?, 1, ?)
             ON CONFLICT (user_id, campaign_id) DO UPDATE
                SET sent_at = EXCLUDED.sent_at, send_count = campaign_sends.send_count + 1, variant = EXCLUDED.variant
              WHERE campaign_sends.sent_at <= ? AND campaign_sends.dismissed_at IS NULL`,
          )
          .run(userId, c.id, now, variant, cutoff);
  return res.changes > 0;
}

/** Minimum sends per variant before we trust its open rate over a coin flip. */
const AB_MIN_SAMPLE = 500;
/** Once both variants are past the sample floor, weight future picks toward
 *  whichever has the higher open rate; this is the exploration slice kept for
 *  the loser so a stale early lead can still be overturned.
 *  ponytail: no monthly re-test / decay — a variant that wins once keeps its
 *  80% weight forever. Add a rolling window if copy needs to keep evolving. */
const AB_EXPLOIT_WEIGHT = 0.8;

/**
 * A/B variant for one campaign's next send. Random 50/50 until each variant
 * has AB_MIN_SAMPLE sends; after that, 80% weight toward the higher open rate
 * (via campaign_sends.notification_id → notifications.is_read), 20%
 * exploration. Only meaningful for campaigns that carry altTitle/altBody —
 * callers with no alt copy never call this.
 */
export async function pickVariant(campaignId: string): Promise<'a' | 'b'> {
  const rows = (await getDb()
    .prepare(
      `SELECT cs.variant,
              COUNT(*)::int AS sent,
              COUNT(*) FILTER (WHERE n.is_read = 1)::int AS opened
         FROM campaign_sends cs
         LEFT JOIN notifications n ON n.id = cs.notification_id
        WHERE cs.campaign_id = ? AND cs.variant IS NOT NULL
        GROUP BY cs.variant`,
    )
    .all(campaignId)) as Array<{ variant: string; sent: number; opened: number }>;

  const a = rows.find((r) => r.variant === 'a');
  const b = rows.find((r) => r.variant === 'b');
  if ((a?.sent ?? 0) < AB_MIN_SAMPLE || (b?.sent ?? 0) < AB_MIN_SAMPLE) {
    return Math.random() < 0.5 ? 'a' : 'b';
  }

  const rateA = a!.sent > 0 ? a!.opened / a!.sent : 0;
  const rateB = b!.sent > 0 ? b!.opened / b!.sent : 0;
  const aWins = rateA >= rateB;
  const pA = aWins ? AB_EXPLOIT_WEIGHT : 1 - AB_EXPLOIT_WEIGHT;
  return Math.random() < pA ? 'a' : 'b';
}

/** One campaign's sweep. Returns how many users it reached. */
export async function runCampaign(c: Campaign, log?: FastifyBaseLogger): Promise<number> {
  if (c.retired) return 0;
  const now = Date.now();
  const rows = await candidates(c, now);
  let sent = 0;

  const actions = actionsFor(c);

  const hasVariants = Boolean(c.altTitle && c.altBody);

  for (const row of rows) {
    const variant = hasVariants ? await pickVariant(c.id) : null;
    const title = render(variant === 'b' ? c.altTitle! : c.title, row.subject);
    const body = render(variant === 'b' ? c.altBody! : c.body, row.subject);
    if (title === null || body === null) continue;

    try {
      if (!(await claim(row.id, c, now, variant))) continue;
      const notificationId = makeId('ntf');
      await getDb()
        .prepare(
          `INSERT INTO notifications (id, user_id, type, payload_json, created_at)
           VALUES (?, ?, 'campaign', ?, ?)`,
        )
        .run(
          notificationId,
          row.id,
          // title/body live in the payload because campaign copy has no actor
          // and no post to derive a summary from — the clients render these
          // two fields directly for a `campaign` row.
          JSON.stringify({ campaignId: c.id, route: c.route, title, body, actions }),
          now,
        );
      // Linked back so pickVariant() can compute open rate per variant.
      await getDb()
        .prepare(`UPDATE campaign_sends SET notification_id = ? WHERE user_id = ? AND campaign_id = ?`)
        .run(notificationId, row.id, c.id);
      // Fire-and-forget, like every other notification site: the row above is
      // the record, the push is best-effort.
      void pushTo(row.id, {
        title,
        body,
        type: 'campaign',
        route: c.route,
        campaignId: c.id,
        actions,
        category: c.category ?? 'feature_empty',
      });
      sent += 1;
    } catch (err) {
      // One user's failure must not stop the batch.
      log?.warn({ err, userId: row.id, campaign: c.id }, 'campaign send failed');
    }
  }

  if (sent > 0) log?.info({ campaign: c.id, sent }, 'campaign notifications sent');
  return sent;
}

/**
 * Record one tap on a campaign's buttons: `POST /notifications/:id/action`.
 *
 * Every answer becomes an `analytics_events` row, which is what makes a
 * multi-choice action set a poll — the counts are already queryable next to
 * every other product event, with no table of its own. The dismiss answer
 * additionally stamps the ledger, and that is the only one the sweep reads.
 *
 * Returns null for an id this campaign never offered, so the route can 400
 * rather than record an answer nobody was asked.
 */
export async function recordAction(
  userId: string,
  campaignId: string,
  actionId: string,
): Promise<CampaignAction | null> {
  const c = CAMPAIGNS.find((x) => x.id === campaignId);
  if (!c) return null;
  const action = actionsFor(c).find((a) => a.id === actionId);
  if (!action) return null;

  const now = Date.now();
  const db = getDb();
  if (action.dismiss) {
    await db
      .prepare(`UPDATE campaign_sends SET dismissed_at = ? WHERE user_id = ? AND campaign_id = ?`)
      .run(now, userId, campaignId);
  }
  await db
    .prepare(
      `INSERT INTO analytics_events (event, user_id, properties_json, created_at)
       VALUES ('campaign_action', ?, ?, ?)`,
    )
    .run(userId, JSON.stringify({ user_id: userId, campaign_id: campaignId, action_id: actionId }), now);

  return action;
}

/**
 * Sweep every campaign. Safe to call on a timer: outside the send window it
 * does nothing, and inside it the ledger bounds how often any one user hears
 * from us. Never rejects — a broken predicate in one campaign must not take
 * the scheduler down with it.
 */
export async function runCampaignJobs(log?: FastifyBaseLogger): Promise<number> {
  if (!withinSendWindow()) return 0;
  let total = 0;
  for (const c of CAMPAIGNS) {
    try {
      total += await runCampaign(c, log);
    } catch (err) {
      log?.error({ err, campaign: c.id }, 'campaign sweep failed');
    }
  }
  return total;
}
