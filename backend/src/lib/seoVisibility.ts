/**
 * Who goes into Google. The single source of truth.
 *
 * Spec: `Lokips_SEO_Implementation.md` sections 4 and 10.2. Used by the SEO
 * read API (`routes/seo.routes.ts`) and by the sitemap queries, so a page and
 * its sitemap entry can never disagree about whether it is indexable.
 *
 * Everything here is a **pure function**. No database, no clock of its own
 * (callers pass `now`), no I/O — so every row of the section 4 tables can be
 * unit-tested without a Postgres, which `seoVisibility.test.ts` does.
 *
 * ## This schema is not the spec's schema
 *
 * The spec's sketches assume columns this backend does not have. The real
 * shape, and what each rule maps onto:
 *
 * | Spec assumes | Reality here |
 * |---|---|
 * | `users.suspended_at`, `banned_at` | Neither exists. `users.status` is `'active' \| 'deactivated' \| 'pending_deletion'`, plus `users.deleted_at` |
 * | `posts.visibility = 'public'` | No per-post visibility. A post is public exactly when its author is not private |
 * | `posts.removed_at` (moderation) | Does not exist. Reports exist; acting on one does not remove the row. Nothing can return 410 for moderation yet |
 * | `posts.kind = 'drop' \| 'clip'` | No `kind`. A clip is `media_type = 'video'`. **Drops do not exist in this backend at all** |
 * | `posts.text` | `posts.content` |
 * | `posts.thumbnail_url` | Does not exist — see `clipHasThumbnail` |
 * | booleans / timestamptz | `integer` 0/1 and `bigint` epoch millis |
 *
 * Two consequences worth stating plainly:
 *
 *  - **Drops now exist** (migrations 058/059), in their own `drops` table with
 *    an `expires_at` — not in `posts`. They are backend + Android only, so
 *    there is no web URL for one yet and `dropState` has no caller; it is
 *    written anyway so the rule is executable rather than prose, because
 *    "never index Drops" is exactly the kind of decision that gets lost.
 *    No SEO endpoint touches the `drops` table, and none should.
 *  - **Moderation removal cannot 410.** A post removed by a moderator is
 *    indistinguishable from a live one here. When a `removed_at` column
 *    arrives, add it to `postState` before `deleted_at`.
 */

/** Robots values, keyed by the indexable states (spec section 10.2). */
export const ROBOTS = {
  index: 'index, follow, max-image-preview:large',
  noindex: 'noindex, follow',
  'noindex-nofollow': 'noindex, nofollow',
} as const;

export type IndexableState = keyof typeof ROBOTS;

/** `unavailable` → HTTP 404, `gone` → HTTP 410. */
export type State = IndexableState | 'unavailable' | 'gone';

/** The embed states for a post shown inside another page (section 4.3). */
export type EmbedState = 'full' | 'link' | 'unavailable';

/**
 * The only user columns any SEO decision may read.
 *
 * Deliberately narrow: the queries select exactly these, so a careless
 * `SELECT *` cannot leak email, phone, date of birth or `is_internal` into an
 * SEO response (section 10.3).
 */
export type SeoUser = {
  id: string;
  username: string;
  name: string;
  bio: string | null;
  /** `'active' | 'deactivated' | 'pending_deletion'` */
  status: string;
  /** Epoch millis, set when a permanent delete completes. */
  deleted_at: number | null;
  /** 0/1 */
  is_private: number;
  /** 0/1 */
  is_bot: number;
  /** 0/1 */
  search_visible: number;
};

/** The only post columns any SEO decision may read. */
export type SeoPost = {
  id: string;
  user_id: string;
  content: string;
  /** JSON array of media URLs, as stored in `posts.media_json`. */
  media: string[];
  /** `'video'` marks a clip; null or anything else is a normal post. */
  media_type: string | null;
  created_at: number;
  deleted_at: number | null;
  /** Epoch millis; non-null and in the future means not yet published. */
  scheduled_at: number | null;
  /**
   * Non-null when this post is a continuation of a THREAD.
   *
   * It is not a reply link: replies live in their own `replies` table. The
   * thread chain is `thread_id` + `is_thread_head` + `parent_id`.
   */
  parent_id: string | null;
  /**
   * Non-null for a post made inside a Club.
   *
   * Club posts are NOT public: every public surface in `posts.routes.ts`
   * filters `club_id IS NULL`, and Clubs is an iOS-only feature. Without this
   * the SEO API would have indexed club content.
   */
  club_id: string | null;
};

const truthy = (n: number | null | undefined): boolean => n === 1;

/**
 * The account is usable.
 *
 * Mirrors `authorActiveSql` in `routes/posts.routes.ts` — the statuses that
 * hide an account everywhere else — and adds `deleted_at` for an account whose
 * grace period has run out. There is no suspended or banned state in this
 * backend; if one is added, it belongs here and nowhere else.
 */
export function isActive(u: SeoUser): boolean {
  if (u.deleted_at) return false;
  return u.status !== 'deactivated' && u.status !== 'pending_deletion';
}

/**
 * The author is eligible for their content to be indexed in full.
 *
 * Used for embedded posts (section 4.3), where the decision is about the
 * AUTHOR rather than the post: a bot's reply under someone's post still shows
 * in the app, but must not be rendered in full into indexable HTML.
 */
export function authorEligible(u: SeoUser): boolean {
  return (
    isActive(u) && !truthy(u.is_private) && !truthy(u.is_bot) && truthy(u.search_visible)
  );
}

/**
 * A profile's state (section 4.1).
 *
 * `publicPostCount` is the count of the owner's own indexable posts. An empty
 * profile is `noindex` (decision 2.6): a page with a name and nothing else is
 * thin content, and thousands of them drag the whole site's quality signal
 * down.
 *
 * Order matters. Inactive first, because a deactivated account must 404 rather
 * than leak a name. Then the opt-outs, which still render a profile for a
 * human who follows the link but tell Google not to list it.
 */
export function userState(u: SeoUser, publicPostCount: number): State {
  if (!isActive(u)) return 'unavailable';
  if (truthy(u.is_bot) || truthy(u.is_private) || !truthy(u.search_visible)) return 'noindex';
  if (publicPostCount === 0 && !u.bio?.trim()) return 'noindex';
  return 'index';
}

/**
 * Count graphemes, so the 20-character threshold is about what a reader sees.
 *
 * `.length` would count a single emoji as 2 and a Devanagari cluster as
 * several, letting a one-emoji post clear a threshold meant to exclude it, and
 * pushing a short Hindi post over it. `Intl.Segmenter` is in Node 20.
 */
const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

export function graphemeLength(s: string): number {
  if (!s) return 0;
  return segmenter ? Array.from(segmenter.segment(s)).length : Array.from(s).length;
}

/** A clip is a post the client tagged `media_type = 'video'`. */
export function isClip(p: SeoPost): boolean {
  return p.media_type === 'video';
}

/**
 * Whether a clip has a poster frame.
 *
 * There is no `thumbnail_url` column. The media pipeline derives a poster from
 * the video itself, so the only honest check available is "it has media at
 * all". A clip whose row has no media URL cannot be rendered or previewed, and
 * section 4.2 keeps it out of the index.
 *
 * When a real thumbnail column lands, this is the one place to change.
 */
export function clipHasThumbnail(p: SeoPost): boolean {
  return p.media.length > 0;
}

/** Published, as the feeds define it: no schedule, or a schedule now past. */
export function isPublished(p: SeoPost, now: number): boolean {
  return p.scheduled_at === null || p.scheduled_at <= now;
}

/**
 * A post's state (section 4.2). Only call this when the row exists — a missing
 * row is the caller's 404, and a soft-deleted row reaches here and returns
 * `gone`.
 *
 * The order encodes the privacy rules, so do not reshuffle it:
 *
 *  1. Deleted → 410. The content is gone whoever is asking.
 *  2. Not yet published (a scheduled post) → 404. It does not exist publicly
 *     yet, and 410 would wrongly say it once did.
 *  3. Author inactive or private → 404, **not** 403 and not a 200 with a
 *     stub. A private account's post must not even confirm it exists.
 *  4. Author is a bot or opted out → `noindex`, but still 200: a human with
 *     the link should still see it.
 *  5. Thin content → `noindex`.
 */
export function postState(p: SeoPost, author: SeoUser | null, now: number): State {
  if (p.deleted_at) return 'gone';
  if (!author) return 'unavailable';
  // A club post is not public content. 404, not a stub: it must not confirm
  // that a given post exists inside a club.
  if (p.club_id) return 'unavailable';
  if (!isPublished(p, now)) return 'unavailable';
  if (!isActive(author) || truthy(author.is_private)) return 'unavailable';
  if (truthy(author.is_bot) || !truthy(author.search_visible)) return 'noindex';
  if (isClip(p) && !clipHasThumbnail(p)) return 'noindex';
  // Thin content: under 20 graphemes and nothing to look at.
  if (graphemeLength(p.content ?? '') < 20 && p.media.length === 0) return 'noindex';
  return 'index';
}

/**
 * A post shown inside another page: a reply, a parent, a quote, a profile list
 * item, a "More from" link (section 4.3).
 *
 * `link` is the interesting case. The post is genuinely visible to a
 * logged-out visitor, but its author is a bot or has opted out — so it gets a
 * bare "View post on Lokips" link and no structured data, instead of having
 * its text rendered into a page we are asking Google to index. That is what
 * stops an opt-out being undone by someone else's page quoting them.
 */
export function embedState(p: SeoPost | null, author: SeoUser | null, now: number): EmbedState {
  if (!p || !author) return 'unavailable';
  const s = postState(p, author, now);
  if (s === 'gone' || s === 'unavailable' || s === 'noindex-nofollow') return 'unavailable';
  return authorEligible(author) ? 'full' : 'link';
}

/**
 * On a profile page, the owner's own posts are shown in full whenever the
 * profile itself is shown (section 4.3's exception).
 *
 * The profile's own robots value already covers them, so re-deciding per post
 * would hide an opted-out user's posts from their own profile — which is not
 * what opting out of *search* means.
 */
export function ownPostEmbedState(p: SeoPost, owner: SeoUser, now: number): EmbedState {
  const s = postState(p, owner, now);
  if (s === 'gone' || s === 'unavailable') return 'unavailable';
  return 'full';
}

/** Hashtag page (section 4.4): needs 3 indexable posts in the last 30 days. */
export function hashtagState(indexablePostsLast30Days: number): IndexableState {
  return indexablePostsLast30Days >= 3 ? 'index' : 'noindex';
}

/** Trending is always indexable — it is a hub page and never empty in practice. */
export function trendingState(): IndexableState {
  return 'index';
}

/**
 * Opinions topic (section 4.4, decision 2.4).
 *
 * Gated on `SEO_INDEX_OPINIONS` as well as a minimum of 3 visible opinions, so
 * the whole surface can be pulled out of search with one env var if the
 * anonymity trade-off is ever reconsidered.
 */
export function opinionsTopicState(
  visibleOpinionCount: number,
  indexOpinions: boolean,
): IndexableState {
  if (!indexOpinions) return 'noindex';
  return visibleOpinionCount >= 3 ? 'index' : 'noindex';
}

/** Web Network home: always indexable. */
export function networkHomeState(): IndexableState {
  return 'index';
}

/**
 * A Web Network tool.
 *
 * The spec wants a removed tool to 410, because "permanently gone" drops a URL
 * from the index faster than a 404 does. **That is not representable here:**
 * `tools` has no `deleted_at` column, so a removed tool is a deleted row and is
 * indistinguishable from one that never existed. Removal therefore 404s, which
 * is correct but slower to take effect.
 *
 * `is_published = 0` is the only "exists but not live" state, and it is
 * `noindex` rather than 404: the row is still there and an owner previewing
 * their unpublished tool should see it.
 *
 * If a `deleted_at` is ever added to `tools`, add the `gone` branch here.
 */
export function toolState(t: { isPublished: boolean }): State {
  return t.isPublished ? 'index' : 'noindex';
}

/** A tool category: indexable once it has at least one live tool. */
export function toolCategoryState(liveToolCount: number): IndexableState {
  return liveToolCount >= 1 ? 'index' : 'noindex';
}

/**
 * A Drop (decision 2.7): **never listed in search.**
 *
 * `noindex, nofollow` while live — not merely `noindex` — because every link
 * out of a Drop leads to more ephemeral content, so there is nothing worth
 * following. Once expired it is `gone` (410) rather than 404: it did exist,
 * and 410 drops it from the index faster.
 *
 * Drops live in their own `drops` table with `expires_at`, so this never
 * reaches `postState`. It has **no caller today** — Drops are backend and
 * Android only, with no web URL. When a web route lands, call this; the
 * matching `noindex, nofollow` route entry is already in
 * `web/src/routes.ts`.
 */
export function dropState(d: { expires_at: number }, now: number): State {
  return d.expires_at <= now ? 'gone' : 'noindex-nofollow';
}

/** Map a state to its HTTP status. */
export function statusFor(s: State): 200 | 404 | 410 {
  if (s === 'unavailable') return 404;
  if (s === 'gone') return 410;
  return 200;
}

/** The robots value for an indexable state, or null for 404/410. */
export function robotsFor(s: State): string | null {
  return s === 'unavailable' || s === 'gone' ? null : ROBOTS[s];
}
