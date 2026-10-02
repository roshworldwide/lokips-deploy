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
  // migration 045 — the pseudonym this account writes opinions under.
  // Owner-visible only: `selfUser()` exposes it, `publicUser()` must not.
  opinion_handle?: string;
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
    // migration 045 — the pseudonym this account's opinions carry.
    //
    // **This belongs to `selfUser()` and must never be added to
    // `publicUser()`**, nor to any search / follower / mention / profile
    // response. The pseudonym only protects anyone while the mapping from
    // Opinion ID back to account stays server-side: publish it once next to a
    // username and every opinion that account has ever written becomes
    // attributable by name, retroactively and permanently.
    opinionId: row.opinion_handle ?? null,
  };
}

export type PostRow = {
  id: string;
  user_id: string;
  content: string;
  media_json: string;
  /** Migration 048. Optional on the type: rows selected by queries written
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

export function publicPost(
  row: PostRow,
  author: { name: string; username: string; avatar: string | null; subscriptionTier?: string; isBot?: number } | null,
  counts: { likes: number; reposts: number; comments: number; shares: number; impressions: number },
  state: { isLiked: boolean; isReposted: boolean; isSaved: boolean } = {
    isLiked: false,
    isReposted: false,
    isSaved: false,
  },
  poll?: PollShape | null,
): Record<string, unknown> {
  return {
    id: row.id,
    userId: row.user_id,
    authorName: author?.name ?? 'Unknown',
    authorHandle: author?.username ?? 'unknown',
    authorAvatar: author?.avatar ?? null,
    authorSubscriptionTier: author?.subscriptionTier ?? 'free',
    ...authorBotBadge(author?.isBot),
    content: row.content,
    media: safeParse<unknown[]>(row.media_json) ?? [],
    // Media spec §2 (migration 048). Parallel to `media`; entries may be null
    // and the array may be shorter, so a client must index defensively and
    // treat anything missing as "measure it on load" — which is exactly what
    // every client does today, so this is additive in practice as well as in
    // shape. Absent entirely on a row written before the migration.
    mediaMeta: safeParse<unknown[]>(row.media_meta_json ?? null) ?? [],
    mediaType: row.media_type,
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

// ─── L.TOPICS + ANONYMOUS OPINIONS (migration 044) ───────────────────────────

export type TopicRow = {
  id: string;
  creator_id: string;
  title: string;
  description: string;
  category: string | null;
  opinions_count: number;
  created_at: number;
};

/**
 * An L.Topic. The creator is public and deliberately so — topics are attributed
 * and are listed on the creator's profile. This is the opposite of an opinion.
 */
export function publicTopic(
  row: TopicRow,
  creator: { id: string; name: string; username: string; avatar: string | null; isVerified?: boolean } | null,
): Record<string, unknown> {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    opinionsCount: row.opinions_count,
    createdAt: row.created_at,
    creator: creator
      ? {
          id: creator.id,
          name: creator.name,
          username: creator.username,
          avatar: creator.avatar,
          isVerified: creator.isVerified ?? false,
        }
      : null,
  };
}

export type OpinionRow = {
  id: string;
  topic_id: string;
  /** PRIVATE — the real account. Must not appear in the returned object. */
  author_id: string;
  body: string;
  agree_count: number;
  disagree_count: number;
  created_at: number;
  /**
   * The author's Opinion ID, from `JOIN users u ON u.id = o.author_id`.
   * This one IS published — it is the pseudonym, not the identity.
   */
  author_opinion_handle?: string | null;
};

/**
 * An opinion, as any client is allowed to see it.
 *
 * **Opinions are pseudonymous, not anonymous** (migration 045). Each one
 * carries its author's stable Opinion ID — `opinion` + 6 alphanumerics — so a
 * reader can tell that two opinions came from the same person, in any topic,
 * forever. What this serializer still withholds is the *identity* behind that
 * pseudonym: no user id, no username, no name, no avatar, no bot badge.
 * `OpinionRow.author_id` is read from the database and deliberately dropped.
 *
 * The whole scheme rests on one rule, and this is the file that has to hold it:
 *
 *   **Nothing may publish an Opinion ID next to the account it belongs to.**
 *
 * `users.opinion_handle` is exposed by `selfUser()` — the owner's own record —
 * and nowhere else. It is absent from `publicUser()` and must stay absent from
 * every profile, search, follower and mention response. A single leak is
 * retroactive and total: it does not expose one opinion, it attributes every
 * opinion that account has ever written, including ones posted before the leak.
 * You cannot un-publish an association a client has already seen and cached.
 *
 * For the same reason there is still no "opinions by user X" endpoint and no
 * opinion count on a profile — either would let a caller correlate a named
 * account with a body of pseudonymous text without ever seeing the ID itself.
 * `GET /opinions/mine` is the sole way to reach your own, gated to you.
 *
 * `isMine` and `myVote` are viewer-relative: computed against the caller's own
 * id, they say something to *you* about your own row and reveal nothing to
 * anyone else.
 */
export function publicOpinion(
  row: OpinionRow,
  state: { isMine?: boolean; myVote?: -1 | 1 | null } = {},
): Record<string, unknown> {
  return {
    id: row.id,
    topicId: row.topic_id,
    body: row.body,
    agreeCount: row.agree_count,
    disagreeCount: row.disagree_count,
    createdAt: row.created_at,
    // The pseudonym — published. Never `author_id`, which is the real account.
    opinionId: row.author_opinion_handle ?? null,
    // Viewer-relative only — see the doc comment.
    isMine: state.isMine ?? false,
    myVote: state.myVote ?? null,
  };
}

export function safeParse<T>(json: string | null): T | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export function extractHashtags(content: string): string[] {
  const out = new Set<string>();
  const re = /#([a-zA-Z0-9_]{1,40})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) out.add(m[1].toLowerCase());
  return [...out];
}
