/**
 * Convert SQLite rows to the JSON shapes the frontend already expects.
 * The frontend types live in src/lib/index.ts and src/hooks/useAuth.ts;
 * keep these in sync if you rename anything there.
 */
import { authorBotBadge, botBadge } from '../bots/badge.js';

export type UserRow = {
  id: string;
  name: string;
  username: string;
  email: string;
  bio: string;
  avatar_url: string | null;
  banner_url: string | null;
  type: 'individual' | 'company' | 'club';
  is_verified: number;
  verified_at: number | null;
  is_onboarded: number;
  allow_messages: number;
  email_verified: number;
  email_verified_at: number | null;
  phone: string | null;
  phone_verified: number;
  joined_date: string;
  created_at: number;
  tagline: string | null;
  industry: string | null;
  company_size: string | null;
  country: string | null;
  city: string | null;
  address: string | null;
  description: string | null;
  current_role: string | null;
  professional_company: string | null;
  company_link: string | null;
  website: string | null;
  location: string | null;
  subscription_tier: 'free' | 'portfolio' | 'bureaucrat';
  subscription_started_at: number | null;
  // migration 031 — account lifecycle (deactivate / delete-with-grace-period).
  status?: 'active' | 'deactivated' | 'pending_deletion';
  deactivated_at?: number | null;
  deletion_scheduled_at?: number | null;
  // bots/schema.ts — house accounts run by src/bots.
  is_bot?: number;
};

/** Parse a JSON string column into a string[], never throwing on bad data. */
function safeJsonArray(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}

export type UserExtras = {
  /** True once the user has published a Corporate View (see lib/cvPublished.ts). */
  cvPublished?: boolean;
  followers?: number;
  following?: number;
  /** Own posts + own reposts — the count beside the back button on the profile. */
  postsCount?: number;
  interests?: string[];
  followingList?: string[];
};

/**
 * The user shape safe to hand to ANYONE - profiles, search, follower lists.
 *
 * Contact details (email, phone, postal address) and verification state are
 * deliberately absent: the security audit (checklist 2.3, Excessive Data
 * Exposure) found `GET /users/:username` returning every account's email
 * address to unauthenticated callers, which turns the public directory into a
 * scrapeable mailing list. Use `selfUser()` on endpoints that serve a user
 * their OWN record.
 */
export function publicUser(row: UserRow, extra: UserExtras = {}): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    bio: row.bio,
    avatar: row.avatar_url,
    banner: row.banner_url,
    type: row.type,
    isVerified: !!row.is_verified,
    verifiedAt: row.verified_at,
    isOnboarded: !!row.is_onboarded,
    allowMessages: !!row.allow_messages,
    joinedDate: row.joined_date,
    createdAt: row.created_at,
    tagline: row.tagline,
    industry: row.industry,
    companySize: row.company_size,
    country: row.country,
    city: row.city,
    description: row.description,
    currentRole: row.current_role,
    professionalCompany: row.professional_company,
    companyLink: row.company_link,
    website: row.website,
    location: row.location,
    // migration 023 — pinned post + individual-profile fields.
    pinnedPostId: (row as { pinned_post_id?: string | null }).pinned_post_id ?? null,
    birthday: (row as { birthday?: string | null }).birthday ?? null,
    skills: safeJsonArray((row as { skills_json?: string }).skills_json),
    isPrivate: !!(row as { is_private?: number }).is_private,
    whoCanMessage: (row as { who_can_message?: string }).who_can_message ?? 'everyone',
    subscriptionTier: row.subscription_tier,
    subscriptionStartedAt: row.subscription_started_at,
    accountStatus: row.status ?? 'active',
    deactivatedAt: row.deactivated_at ?? null,
    deletionScheduledAt: row.deletion_scheduled_at ?? null,
    cvPublished: extra.cvPublished ?? false,
    followers: extra.followers ?? 0,
    following: extra.following ?? 0,
    postsCount: extra.postsCount ?? 0,
    interests: extra.interests ?? [],
    followingList: extra.followingList ?? [],
    // Spec R2: `isBot` / `botLabel`, present only on a badged bot account.
    ...botBadge(row.is_bot),
  };
}

/** The two columns a person's badges are drawn from. */
export type BadgeSource = { is_verified?: number | null; subscription_tier?: string | null };

/**
 * The badge fields every person object carries (handoff 27 Oct 2026, "Badges
 * after every name", C1): the verified seal and the plan, read off the same two
 * `users` columns `publicUser` uses (`subscriptionTier` there, `plan` here, as
 * on the Drops viewers and share-recipients lists). `free` is the no-badge
 * plan; clients fold anything they don't know to it.
 */
export function personBadges(row: BadgeSource): { isVerified: boolean; plan: string } {
  return { isVerified: !!row.is_verified, plan: row.subscription_tier ?? 'free' };
}

/**
 * [personBadges] for a person object that the Android/iOS clients decode as a
 * user stub, which reads the plan as `subscriptionTier` (the key `publicUser`
 * and every notification actor already use). Additive: both keys are sent.
 */
export function stubBadges(row: BadgeSource): { isVerified: boolean; plan: string; subscriptionTier: string } {
  const b = personBadges(row);
  return { ...b, subscriptionTier: b.plan };
}

/**
 * The user's own record - `publicUser` plus the contact/verification fields
 * they are entitled to see about themselves. Only for endpoints already gated
 * to the account holder (`/auth/me`, login, the verification flows, settings).
 */
export function selfUser(row: UserRow, extra: UserExtras = {}): Record<string, unknown> {
  return {
    ...publicUser(row, extra),
    email: row.email,
    emailVerified: !!row.email_verified,
    emailVerifiedAt: row.email_verified_at,
    phone: row.phone,
    phoneVerified: !!row.phone_verified,
    address: row.address,
    // Private preference — the owner's own record only, never publicUser().
    // Defaults on: existing accounts predate the column and have never been
    // asked, and the column itself defaults to 1.
    campaignNotifications: (row as { campaign_push?: number }).campaign_push !== 0,
    // migration 054 — the account's interface language. Owner-only: it is a
    // personal preference, not public profile data, and nothing else needs it.
    // Defaulted here as well as in the column so a row read back from an older
    // snapshot still resolves to the source language rather than undefined.
    language: (row as { language?: string }).language ?? 'en',
    // migration 055 — "Show my profile in search engines". Owner-only: it is
    // a preference, and publicUser() must not advertise who has opted out.
    // Defaults on, matching the column, so a row from an older snapshot does
    // not read as opted out.
    searchVisible: (row as { search_visible?: number }).search_visible !== 0,

    // Owner-only: putting it in publicUser() would unmask every opinion.
    opinionId: (row as { opinion_id?: string }).opinion_id ?? null,
  };
}

export type PostRow = {
  id: string;
  user_id: string;
  content: string;
  media_json: string;
  /** Migration 050. Optional on the type: rows selected by queries written
   *  before the column existed simply won't carry it. */
  media_meta_json?: string | null;
  media_type: string | null;
  hashtags_json: string;
  club_id: string | null;
  thread_id: string | null;
  parent_id: string | null;
  is_thread_head: number;
  reply_permission: 'everyone' | 'following' | 'mentioned' | 'verified';
  created_at: number;
  /** Epoch millis (UTC) the post becomes visible. NULL = already published. */
  scheduled_at?: number | null;
  /** JSON array of 2-4 option labels (migration 033). NULL = no poll. */
  poll_json?: string | null;
};

/**
 * A poll as the clients render it: option labels with a parallel tally, plus
 * the viewer's own choice so they can show results instead of buttons.
 */
export type PollShape = {
  options: string[];
  votes: number[];
  totalVotes: number;
  myVote: number | null;
};

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|avi)$/i;
const IMAGE_EXT = /\.(jpe?g|png|gif|webp|heic)$/i;

/**
 * A post's media type as every client should read it: the stored
 * `media_type` when the composer recorded one, otherwise inferred from the
 * FIRST media URL's extension (query string and fragment ignored).
 *
 * Older posts — and anything a client posted without the field — carry a NULL
 * `media_type`, and each client used to guess differently from there. That is
 * how a shared clip reached the inbox labelled "📷 Photo" and opened nothing:
 * the guess said image. One server-side rule means the feed card, the share
 * card and the inbox row all agree. Read-time only; no rows are rewritten.
 */
export function effectiveMediaType(stored: string | null | undefined, media: unknown): string | null {
  if (stored) return stored;
  const first = Array.isArray(media) ? media[0] : undefined;
  const url =
    typeof first === 'string'
      ? first
      : first && typeof (first as { url?: unknown }).url === 'string'
        ? (first as { url: string }).url
        : null;
  if (url) {
    const path = url.split(/[?#]/, 1)[0];
    if (VIDEO_EXT.test(path)) return 'video';
    if (IMAGE_EXT.test(path)) return 'image';
  }
  return stored ?? null;
}

export function publicPost(
  row: PostRow,
  author: { name: string; username: string; avatar: string | null; subscriptionTier?: string; isBot?: number; isVerified?: number } | null,
  counts: { likes: number; reposts: number; comments: number; shares: number; impressions: number },
  state: { isLiked: boolean; isReposted: boolean; isSaved: boolean } = {
    isLiked: false,
    isReposted: false,
    isSaved: false,
  },
  poll?: PollShape | null,
): Record<string, unknown> {
  const media = safeParse<unknown[]>(row.media_json) ?? [];
  return {
    id: row.id,
    userId: row.user_id,
    authorName: author?.name ?? 'Unknown',
    authorHandle: author?.username ?? 'unknown',
    authorAvatar: author?.avatar ?? null,
    authorSubscriptionTier: author?.subscriptionTier ?? 'free',
    // The author's verified badge (iOS builds 51+ draw it beside the name).
    authorIsVerified: author?.isVerified === 1,
    ...authorBotBadge(author?.isBot),
    content: row.content,
    media,
    // Media spec §2 (migration 050). Parallel to `media`; entries may be null
    // and the array may be shorter, so a client must index defensively and
    // treat anything missing as "measure it on load" — which is exactly what
    // every client does today, so this is additive in practice as well as in
    // shape. Absent entirely on a row written before the migration.
    mediaMeta: safeParse<unknown[]>(row.media_meta_json ?? null) ?? [],
    // Normalised (see effectiveMediaType): a NULL stored type is inferred from
    // the first URL, so clients never have to guess.
    mediaType: effectiveMediaType(row.media_type, media),
    hashtags: safeParse<string[]>(row.hashtags_json) ?? [],
    clubId: row.club_id,
    threadId: row.thread_id,
    parentId: row.parent_id,
    isThreadHead: !!row.is_thread_head,
    replySettings: { permission: row.reply_permission, canChange: true },
    timestamp: new Date(row.created_at).toISOString(),
    createdAt: row.created_at,
    // Scheduled publishing: absolute UTC instant in epoch millis, null once the
    // post is live (or if it was never scheduled). `isScheduled` is the derived
    // convenience flag clients render the "Scheduled" chip from.
    scheduledAt: row.scheduled_at ?? null,
    isScheduled: !!row.scheduled_at && row.scheduled_at > Date.now(),
    likes: counts.likes,
    reposts: counts.reposts,
    comments: counts.comments,
    shares: counts.shares,
    impressions: counts.impressions,
    isLiked: state.isLiked,
    isReposted: state.isReposted,
    isSaved: state.isSaved,
    // Null (not an empty object) on posts that carry no poll, so `poll == null`
    // is the single check every client makes.
    poll: poll ?? pollFromRow(row),
  };
}

/**
 * Poll with a zeroed tally, for call sites that have not counted votes — the
 * options still render, and the counts fill in once a tally is supplied.
 */
function pollFromRow(row: PostRow): PollShape | null {
  const options = safeParse<string[]>(row.poll_json ?? null);
  if (!options || options.length < 2) return null;
  return { options, votes: options.map(() => 0), totalVotes: 0, myVote: null };
}

export function safeParse<T>(json: string | null): T | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

/**
 * Bare @handles in a body of text, lowercased and de-duplicated.
 *
 * Used to count and resolve mentions for tracking (`user_mentioned`). It
 * returns handles, never the surrounding text: no event may carry anything a
 * user typed (Event Tracking v3, section 5.2).
 */
export function extractMentionHandles(content: string): string[] {
  if (!content) return [];
  const out = new Set<string>();
  // Same handle grammar as the username column: letters, digits, underscore.
  for (const m of content.matchAll(/(?:^|[^\w@])@([A-Za-z0-9_]{1,30})/g)) {
    out.add(m[1].toLowerCase());
  }
  return [...out];
}

export function extractHashtags(content: string): string[] {
  const out = new Set<string>();
  const re = /#([a-zA-Z0-9_]{1,40})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) out.add(m[1].toLowerCase());
  return [...out];
}

/**
 * The tags a query that IS hashtags names: every word, with or without its
 * `#` ("#Delhi #Jantarmantar", "Delhi #Jantarmantar", "delhi, protest"),
 * lowercased like `post_hashtags` — so matching ignores case. For a hashtag
 * feed and `GET /search?type=hashtags`: the Android app sends a hashtag query
 * with its first `#` taken off, and a curated Search card's "#Delhi
 * #Jantarmantar" went as "Delhi #Jantarmantar", which found no #delhi posts
 * (boss's report, 2026-10-11).
 */
export function hashtagQueryTags(query: string): string[] {
  return extractHashtags(
    query
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((word) => `#${word.replace(/^#+/, '')}`)
      .join(' '),
  );
}
