import type { FastifyPluginAsync } from 'fastify';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, Cursor, IdParam } from '../lib/validate.js';
import { decodeCursor, encodeCursor, makeId } from '../lib/paginate.js';
import { extractHashtags, publicPost, safeParse, type PollShape, type PostRow } from '../lib/serializers.js';
import { hiddenUserIds, isBlockedEitherWay } from '../lib/blocks.js';
import { hiddenAccountIds } from '../lib/accountStatus.js';
import { trendingTopics } from '../lib/trendingTopics.js';

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * `scheduledAt` accepts either epoch millis (UTC) or an ISO-8601 instant, and is
 * always normalized to epoch millis. Timezone choice is a client concern: the
 * client resolves the user's picked wall-clock time to an absolute instant and
 * sends that; the server only ever stores/compares UTC millis.
 */
const ScheduledAt = z
  .union([z.number().int(), z.string().min(1).max(64)])
  .transform((v) => (typeof v === 'number' ? v : Date.parse(v)))
  .refine((v) => Number.isFinite(v), { message: 'scheduledAt must be epoch millis or an ISO-8601 instant' })
  .refine((v) => v <= Date.now() + ONE_YEAR_MS, { message: 'scheduledAt is more than a year away' });

const CreatePostBody = z
  .object({
    content: z.string().max(5000).default(''),
    media: z.array(z.string().url()).max(8).default([]),
    mediaType: z.enum(['image', 'video']).optional(),
    clubId: z.string().min(1).max(128).optional(),
    threadId: z.string().min(1).max(128).optional(),
    parentId: z.string().min(1).max(128).optional(),
    isThreadHead: z.boolean().default(true),
    replyPermission: z.enum(['everyone', 'following', 'mentioned', 'verified']).default('everyone'),
    scheduledAt: ScheduledAt.nullish(),
    // 2-4 non-empty option labels. Every client has shipped a poll button
    // since launch, but this schema is `.strict()` and never accepted the key,
    // so the payload was dropped on the floor (migration 033).
    poll: z.array(z.string().trim().min(1).max(80)).min(2).max(4).optional(),
  })
  .strict()
  .refine((b) => b.content.trim().length > 0 || b.media.length > 0, {
    message: 'post must have content or media',
    path: ['content'],
  });

const UpdatePostBody = z
  .object({
    content: z.string().max(5000).optional(),
    media: z.array(z.string().url()).max(8).optional(),
    replyPermission: z.enum(['everyone', 'following', 'mentioned', 'verified']).optional(),
    // `null` publishes a scheduled post immediately; a value re-schedules it.
    scheduledAt: ScheduledAt.nullish(),
  })
  .strict();

const HashtagParam = z.object({ tag: z.string().min(1).max(60) }).strict();

const PollVoteBody = z.object({ optionIndex: z.number().int().min(0).max(3) }).strict();

/**
 * Hashtags that mark a post as "news" for `GET /posts/news`. Lowercased, i.e.
 * exactly how `post_hashtags.tag` stores tags.
 */
const NEWS_TAGS = [
  'news',
  'breaking',
  'breakingnews',
  'update',
  'updates',
  'headline',
  'headlines',
  'alert',
  'currentaffairs',
  'worldnews',
  'technews',
];

const NewsQuery = z
  .object({
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
const ByUserParam = z.object({ userId: z.string().min(1).max(128) }).strict();

/** Muted words: at most this many, each at most MUTED_WORD_MAX characters. */
const MUTED_MAX = 50;
const MUTED_WORD_MAX = 60;

/**
 * `muted` (client 2026-09-30): the viewer's muted words and phrases, one per
 * line. Each is trimmed and blank lines are ignored; more than MUTED_MAX, or
 * one longer than MUTED_WORD_MAX, is a 400. Parsed to the distinct words
 * (case-insensitively).
 */
const Muted = z
  .string()
  .max(8000)
  .transform((raw, ctx) => {
    const words = raw
      .split('\n')
      .map((w) => w.trim())
      .filter((w) => w.length > 0);
    if (words.length > MUTED_MAX) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `at most ${MUTED_MAX} muted words` });
      return z.NEVER;
    }
    if (words.some((w) => w.length > MUTED_WORD_MAX)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `a muted word is at most ${MUTED_WORD_MAX} characters` });
      return z.NEVER;
    }
    return [...new Map(words.map((w) => [w.toLowerCase(), w])).values()];
  });

/**
 * `social` = everything that is not a video post; `video` = the Videos tab.
 * `seed` (client 2026-08-17) seeds a Videos-tab session's random order when no
 * cursor is sent (the seed then rides inside the cursor). The social feed is a
 * fresh random draw on every request and ignores it; iOS still sends one.
 * `muted` leaves out every post whose text contains one of the words.
 */
const FeedQuery = Cursor.extend({
  contentType: z.enum(['social', 'video']).optional(),
  seed: z.string().min(1).max(64).optional(),
  muted: Muted.optional(),
}).strict();

const ReportPostBody = z
  .object({
    reason: z.string().trim().min(1).max(120),
    details: z.string().trim().max(2000).optional(),
  })
  .strict();

/**
 * SQL predicate: this post is live *right now*. A future `scheduled_at` keeps it
 * out of every read path until the instant passes, at which point the same
 * predicate starts matching — i.e. the post publishes itself. See the note on
 * `GET /feed` for why this is a filter rather than a background sweep.
 */
export function publishedSql(alias?: string): string {
  const p = alias ? `${alias}.` : '';
  return `(${p}scheduled_at IS NULL OR ${p}scheduled_at <= (EXTRACT(EPOCH FROM now()) * 1000)::bigint)`;
}

/**
 * SQL predicate: this post's author isn't deactivated / pending_deletion right
 * now. Applied everywhere `publishedSql` is (migration 031 — account
 * lifecycle) — a deactivated account's posts disappear from every feed/search/
 * profile surface, including its own, and reappear automatically the moment
 * the account is reactivated (same filter-not-sweep shape as `publishedSql`,
 * no extra bookkeeping needed on deactivate/reactivate).
 */
export function authorActiveSql(alias?: string): string {
  const p = alias ? `${alias}.` : '';
  return `NOT EXISTS (SELECT 1 FROM users u WHERE u.id = ${p}user_id AND u.status IN ('deactivated', 'pending_deletion'))`;
}

/** Single-row equivalent of {@link authorActiveSql}, for read paths that already have the id in hand. */
async function isAuthorUnavailable(userId: string): Promise<boolean> {
  const row = await getDb()
    .prepare(`SELECT 1 AS ok FROM users WHERE id = ? AND status IN ('deactivated', 'pending_deletion')`)
    .get(userId);
  return !!row;
}

/**
 * A post counts as "video" if the client tagged it `media_type = 'video'` OR any
 * attached media URL has a video extension (older posts predate media_type).
 * COALESCE keeps the expression 3-valued-logic-safe so `NOT (...)` works for the
 * social feed.
 */
const VIDEO_SQL = `(COALESCE(p.media_type, '') = 'video' OR COALESCE(p.media_json, '') ~* '\\.(mp4|mov|m4v|webm|avi)')`;

// A post is feed-visible only if it isn't a thread continuation. Heads have
// is_thread_head = 1 (the column default); continuations carry the head's id
// (or the web's synthetic thread-… key) in thread_id with is_thread_head = 0.
const THREAD_HEAD_SQL = "(p.thread_id IS NULL OR p.is_thread_head = 1)";

// ─── GET /feed ──────────────────────────────────────────────────────────────
// Owner spec 2026-09-30. The social feed is one server-built page in three
// phases; the Videos tab is a continuous, cursor-paged session. Both are built
// from posts the viewer has not been SHOWN yet — a `post_impressions` row,
// which the apps write when a post is actually on screen, means shown.

/** Social feed: one page, at most this many posts. */
const SOCIAL_FEED_MAX = 20;
/** Phase 1: followed accounts, newest first. */
const FOLLOWING_MAX = 5;
/** Phase 2: this many posts over the top TRENDING_TOPICS topics, ≤ PER_TOPIC_MAX each. */
const TRENDING_SLOTS = 10;
const TRENDING_TOPICS = 4;
const PER_TOPIC_MAX = 3;
/** Each topic's random picks come from its newest this-many candidates. */
const TOPIC_CANDIDATES = 50;
/** Phase 3's random picks come from the newest this-many candidates. */
const DISCOVER_CANDIDATES = 200;

/**
 * How a candidate query treats what the viewer was already shown:
 *   unviewed — only posts never shown to them (the normal case);
 *   rewatch  — every post, the never-shown first, then least recently shown
 *              first (once nothing unviewed can make a feed);
 *   any      — logged out, nothing to track.
 */
type ViewMode = 'unviewed' | 'rewatch' | 'any';

type FeedScope = {
  viewer: string | null;
  /** Blocked either way. decoratePosts drops them too, but only filtering in
   *  SQL keeps phase sizes and author spacing exact. */
  hidden: string[];
  /** Muted words as LIKE patterns (`mutedPatterns`). A muted post is left
   *  out like a deleted one: never shown, and never counted as unviewed. */
  muted: string[];
  contentType?: 'social' | 'video';
  excludeOwn: boolean;
};

const UNVIEWED_SQL = 'NOT EXISTS (SELECT 1 FROM post_impressions i WHERE i.user_id = ? AND i.post_id = p.id)';
/**
 * `seen.last_seen`: when the viewer was last shown post `p` (NULL = never),
 * two ways (both index-only on idx_post_impressions_user_post):
 *
 *   LAST_SEEN_JOIN — one probe per candidate, for narrow candidate sets (the
 *     phase-1 and phase-2 queries; ~13 ms for 4 topics of 400 posts, where
 *     the aggregate below, run once per topic, took ~55 ms).
 *   SEEN_AGG_JOIN — the viewer's history aggregated once and hash-joined, for
 *     queries over every post or every video (phase 3, the Videos tab; ~30 ms
 *     over 60k posts where 60k probes take ~290 ms). Never inside a per-row
 *     or per-topic subquery, where it would be recomputed on every loop.
 */
const LAST_SEEN_JOIN =
  'LEFT JOIN LATERAL (SELECT MAX(i.ts) AS last_seen FROM post_impressions i WHERE i.user_id = ? AND i.post_id = p.id) seen ON TRUE';
const SEEN_AGG_JOIN =
  'LEFT JOIN (SELECT i.post_id, MAX(i.ts) AS last_seen FROM post_impressions i WHERE i.user_id = ? GROUP BY i.post_id) seen ON seen.post_id = p.id';
/**
 * Muted words: a case-insensitive substring match on the post's text. The
 * same match as ILIKE ANY, but the text is lowercased once per post rather
 * than once per pattern (50 patterns: ~6x faster over every post), and the
 * patterns once per query (an initplan). lower() leaves the `\` escapes alone.
 */
const NOT_MUTED_SQL =
  "NOT (lower(COALESCE(p.content, '')) LIKE ANY (ARRAY(SELECT lower(w) FROM unnest(?::text[]) AS m(w))))";

/** Muted words as LIKE patterns, with `%`, `_` and `\` taken literally. */
function mutedPatterns(words: string[]): string[] {
  return words.map((w) => `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
}

/** The eligibility rules every feed candidate query shares, binds in text order. */
function feedWhere(scope: FeedScope, mode: ViewMode): { sql: string; params: unknown[] } {
  // Thread continuations never appear as standalone feed items — only the
  // head does; the rest render on the head's post page (client 2026-08-18).
  const where = ['p.deleted_at IS NULL', 'p.club_id IS NULL', publishedSql('p'), authorActiveSql('p'), THREAD_HEAD_SQL];
  const params: unknown[] = [];
  if (scope.contentType === 'video') where.push(VIDEO_SQL);
  else if (scope.contentType === 'social') where.push(`NOT ${VIDEO_SQL}`);
  if (scope.muted.length > 0) {
    where.push(NOT_MUTED_SQL);
    params.push(scope.muted);
  }
  if (scope.viewer) {
    // Muting a user hides their posts from the muter's feed entirely, until
    // they unmute (it used to only suppress push notifications).
    where.push('NOT EXISTS (SELECT 1 FROM user_mutes mu WHERE mu.muter_id = ? AND mu.muted_id = p.user_id)');
    params.push(scope.viewer);
    if (scope.excludeOwn) {
      where.push('p.user_id <> ?');
      params.push(scope.viewer);
    }
    if (scope.hidden.length > 0) {
      where.push('p.user_id <> ALL (?::text[])');
      params.push(scope.hidden);
    }
    if (mode === 'unviewed') {
      where.push(UNVIEWED_SQL);
      params.push(scope.viewer);
    }
  }
  return { sql: where.join(' AND '), params };
}

/**
 * Candidate source and order: newest first, or (rewatch) never shown first,
 * then least recently shown first, with the last-shown time selected as
 * `feed_last_seen`. `broad`: the query ranges over every post (phase 3).
 * `join` binds before the WHERE.
 */
function feedSource(
  scope: FeedScope,
  mode: ViewMode,
  broad = false,
): { select: string; join: string; params: unknown[]; order: string } {
  if (mode === 'rewatch' && scope.viewer) {
    return {
      select: ', seen.last_seen AS feed_last_seen',
      join: broad ? SEEN_AGG_JOIN : LAST_SEEN_JOIN,
      params: [scope.viewer],
      order: 'seen.last_seen ASC NULLS FIRST, p.created_at DESC, p.id DESC',
    };
  }
  return { select: '', join: '', params: [], order: 'p.created_at DESC, p.id DESC' };
}

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * THE SOCIAL FEED. One page of at most 20, built in three phases:
 *
 *   1. up to 5 posts by accounts the viewer follows, newest first;
 *   2. 10 posts over the top 4 trending topics (`trendingTopics()`, the list
 *      GET /trending/topics serves) — 2 or 3 random posts per topic, each
 *      topic's posts together, topics in random order;
 *   3. random posts by accounts the viewer does NOT follow, filling the page
 *      to 20, with videos at most 40% of this phase.
 *
 * Only posts the viewer has not been shown count, and there is no padding: a
 * short phase just leaves its slots to the next, and 4 unviewed posts make a
 * 4-post feed. Only when the unviewed posts can't make a feed at all does it
 * fall back to the same three phases over every post: the never-shown first,
 * then least recently shown — so unviewed videos, which the 40% rule kept out
 * of a text-less phase 3, can take that share beside rewatched text. The
 * viewer's own posts, and posts with a muted word, are never part of it.
 * Logged out: phases 2 and 3.
 */
async function buildSocialFeed(
  viewer: string | null,
  contentType: 'social' | undefined,
  size: number,
  muted: string[],
): Promise<PostRow[]> {
  const scope: FeedScope = {
    viewer,
    hidden: [...(await hiddenUserIds(viewer))],
    muted: mutedPatterns(muted),
    contentType,
    excludeOwn: true,
  };
  const tags = (await trendingTopics()).slice(0, TRENDING_TOPICS).map((t) => t.tag);
  if (!viewer) return assembleSocialFeed(scope, 'any', tags, size);
  const fresh = await assembleSocialFeed(scope, 'unviewed', tags, size);
  return fresh.length > 0 ? fresh : assembleSocialFeed(scope, 'rewatch', tags, size);
}

async function assembleSocialFeed(scope: FeedScope, mode: ViewMode, tags: string[], size: number): Promise<PostRow[]> {
  const db = getDb();
  const where = feedWhere(scope, mode);
  const src = feedSource(scope, mode);

  // ── phase 1: following ─────────────────────────────────────────────────
  let following: PostRow[] = [];
  if (scope.viewer) {
    following = (await db
      .prepare(
        `SELECT p.* FROM posts p ${src.join}
          WHERE ${where.sql}
            AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followed_id = p.user_id)
          ORDER BY ${src.order} LIMIT ?`,
      )
      .all(...src.params, ...where.params, scope.viewer, Math.min(FOLLOWING_MAX, size))) as PostRow[];
    // A rewatch draws the least recently shown; the phase still reads newest first.
    following.sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? 1 : -1));
  }
  const used = following.map((r) => r.id);

  // ── phase 2: trending topics ───────────────────────────────────────────
  let trending: PostRow[] = [];
  const trendingSlots = Math.min(TRENDING_SLOTS, size - following.length);
  if (tags.length > 0 && trendingSlots > 0) {
    const rows = (await db
      .prepare(
        `SELECT c.* FROM unnest(?::text[]) AS t(tag)
          CROSS JOIN LATERAL (
            SELECT p.*, t.tag AS feed_topic
              FROM post_hashtags h JOIN posts p ON p.id = h.post_id ${src.join}
             WHERE h.tag = t.tag AND ${where.sql} AND p.id <> ALL (?::text[])
             ORDER BY ${src.order} LIMIT ?
          ) c`,
      )
      .all(tags, ...src.params, ...where.params, used, TOPIC_CANDIDATES)) as (PostRow & { feed_topic: string })[];
    trending = pickTrending(tags, rows, trendingSlots);
    used.push(...trending.map((r) => r.id));
  }

  // ── phase 3: accounts the viewer doesn't follow ───────────────────────
  let discover: PostRow[] = [];
  const discoverSlots = size - following.length - trending.length;
  if (discoverSlots > 0) {
    const notFollowed = scope.viewer
      ? 'AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followed_id = p.user_id)'
      : '';
    const followParams = scope.viewer ? [scope.viewer] : [];
    const wide = feedSource(scope, mode, true);
    const candidates = async (extra: string, exclude: string[], limit: number) =>
      (await db
        .prepare(
          `SELECT p.*, ${VIDEO_SQL} AS is_video ${wide.select} FROM posts p ${wide.join}
            WHERE ${where.sql} ${notFollowed} AND p.id <> ALL (?::text[]) ${extra}
            ORDER BY ${wide.order} LIMIT ?`,
        )
        .all(...wide.params, ...where.params, ...followParams, exclude, limit)) as DiscoverRow[];
    const pool = await candidates('', used, DISCOVER_CANDIDATES);
    // A video-heavy window would shrink the phase under the 40% rule while
    // older non-video posts sit unused — top the pool up with those.
    const nonVideo = pool.filter((r) => !r.is_video).length;
    if (nonVideo < discoverSlots && pool.length === DISCOVER_CANDIDATES) {
      pool.push(...(await candidates(`AND NOT ${VIDEO_SQL}`, [...used, ...pool.map((r) => r.id)], discoverSlots - nonVideo)));
    }
    discover = pickDiscover(pool, discoverSlots);
  }

  return [...following, ...trending, ...discover];
}

/**
 * Phase 2's picks: `slots` random posts over `tags`, grouped by topic, topics
 * in random order. The slots split evenly with the remainder going to random
 * topics (10 over 4 = two topics × 3, two × 2); a topic short of posts hands
 * its slots to the others, still at most PER_TOPIC_MAX each. What no topic can
 * take is left for phase 3.
 */
function pickTrending(tags: string[], rows: (PostRow & { feed_topic: string })[], slots: number): PostRow[] {
  const order = shuffle(tags);
  const pools = new Map(order.map((t) => [t, shuffle(rows.filter((r) => r.feed_topic === t))]));
  const picked = new Map<string, PostRow[]>(order.map((t) => [t, []]));
  const taken = new Set<string>();
  let total = 0;
  // A post under two trending tags is served once, by whichever topic draws it first.
  const draw = (t: string): boolean => {
    const pool = pools.get(t)!;
    while (pool.length > 0) {
      const r = pool.shift()!;
      if (taken.has(r.id)) continue;
      taken.add(r.id);
      picked.get(t)!.push(r);
      total++;
      return true;
    }
    return false;
  };
  const bonus = new Set(shuffle(order).slice(0, slots % order.length));
  for (const t of order) {
    const quota = Math.min(PER_TOPIC_MAX, Math.floor(slots / order.length) + (bonus.has(t) ? 1 : 0));
    while (picked.get(t)!.length < quota && draw(t));
  }
  for (let progressed = true; total < slots && progressed; ) {
    progressed = false;
    for (const t of shuffle(order)) {
      if (total < slots && picked.get(t)!.length < PER_TOPIC_MAX && draw(t)) progressed = true;
    }
  }
  return order.flatMap((t) => picked.get(t)!);
}

type DiscoverRow = PostRow & { is_video: boolean; feed_last_seen?: number | null };

/**
 * Phase 3's picks: up to `slots` random posts from the pool with videos at
 * most 40% of what is taken (videos·5 ≤ total·2). Short of non-video posts,
 * the phase shrinks rather than exceed the share. In a fallback feed the
 * never-shown posts are taken before the seen ones (and the seen videos are
 * the first to go when the share has to shrink), then the picks are shuffled.
 */
function pickDiscover(pool: DiscoverRow[], slots: number): DiscoverRow[] {
  const out: DiscoverRow[] = [];
  let videos = 0;
  const unseen = pool.filter((r) => r.feed_last_seen == null);
  const seenBefore = pool.filter((r) => r.feed_last_seen != null);
  for (const r of [...shuffle(unseen), ...shuffle(seenBefore)]) {
    if (out.length >= slots) break;
    if (r.is_video) {
      if (5 * (videos + 1) > 2 * slots) continue;
      videos++;
    }
    out.push(r);
  }
  while (5 * videos > 2 * out.length) {
    out.splice(out.map((r) => r.is_video).lastIndexOf(true), 1);
    videos--;
  }
  return shuffle(out);
}

/**
 * Videos-tab session cursor, base64url JSON:
 *   s — seed of the current pass's random order;
 *   m — pass: `u` (unviewed videos, in random order) or `r` (rewatch: seen
 *       videos, least recently shown first);
 *   k — keyset [sortKey, id] of the last stream position consumed;
 *   d — videos behind the keyset, held back to keep authors apart, served first;
 *   x — videos served ahead of the keyset to keep authors apart, skipped when
 *       the stream reaches them (random-order passes only);
 *   p — the previous page's videos, never served on the next one: their views
 *       may not have reached the server yet;
 *   a — authors of the last ≤3 videos served, oldest first;
 *   t — when the current rewatch lap began (epoch ms; 0 outside a rewatch).
 *       Absent in cursors from before 2026-09-30, read as 0.
 * Anything else (the tiered cursors of older apps) starts a fresh session.
 */
type VideoCursor = {
  v: 3;
  s: string;
  m: 'u' | 'r';
  k: [string, string] | null;
  d: string[];
  x: string[];
  p: string[];
  a: string[];
  t: number;
};
type VideoRow = PostRow & { sort_key: string };

const RECENT_AUTHORS = 3;
/** The id lists ride in the URL: each at most this long (held-back: 2 × limit). */
const HELD_MAX = 40;

function encodeVideoCursor(c: VideoCursor): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

function decodeVideoCursor(raw?: string): VideoCursor | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    const str = (x: unknown, max: number): x is string => typeof x === 'string' && x.length > 0 && x.length <= max;
    const ids = (x: unknown, max: number) =>
      Array.isArray(x) && x.every((y) => str(y, 128)) ? (x as string[]).slice(0, max) : null;
    if (!c || c.v !== 3 || !str(c.s, 64) || (c.m !== 'u' && c.m !== 'r')) return null;
    const k = c.k === null ? null : Array.isArray(c.k) && str(c.k[0], 64) && str(c.k[1], 128) ? c.k : undefined;
    const [d, x, p] = [ids(c.d, HELD_MAX), ids(c.x, HELD_MAX), ids(c.p, HELD_MAX)];
    const a = ids(c.a, RECENT_AUTHORS);
    const t = c.t === undefined ? 0 : Number.isSafeInteger(c.t) && c.t >= 0 ? (c.t as number) : undefined;
    if (k === undefined || !d || !x || !p || !a || t === undefined) return null;
    return { v: 3, s: c.s, m: c.m, k: k && [k[0], k[1]], d, x, p, a, t };
  } catch {
    return null;
  }
}

/** A random-order pass's sort key, computed here: the twin of SQL `md5(seed || id)`. */
function shuffleKey(seed: string, id: string): string {
  return createHash('md5').update(seed + id, 'utf8').digest('hex');
}

/** Drop the ahead-served ids the keyset has since passed (random-order passes). */
function pruneAhead(ids: string[], seed: string, after: [string, string] | null): string[] {
  if (!after) return ids;
  return ids.filter((id) => {
    const key = shuffleKey(seed, id);
    return key > after[0] || (key === after[0] && id > after[1]);
  });
}

/**
 * A pass's sort key: the session's seeded shuffle, or least recently shown
 * first. The key binds before `join`, which binds before the WHERE.
 */
function videoSortKey(
  scope: FeedScope,
  mode: 'u' | 'r',
  seed: string,
): { sql: string; join: string; params: unknown[] } {
  if (mode === 'r' && scope.viewer) {
    // Shown videos whose impression never came back sort after every seen one.
    return {
      sql: `lpad(COALESCE(seen.last_seen, 9999999999999999)::text, 16, '0') || md5(? || p.id)`,
      join: SEEN_AGG_JOIN,
      params: [seed, scope.viewer],
    };
  }
  return { sql: 'md5(? || p.id)', join: '', params: [seed] };
}

/**
 * The next `limit` videos of a pass after keyset `after`, skipping `exclude`
 * (and, when given, every video by `notAuthor`).
 */
async function videoStream(
  scope: FeedScope,
  mode: 'u' | 'r',
  seed: string,
  after: [string, string] | null,
  exclude: string[],
  limit: number,
  notAuthor?: string,
): Promise<VideoRow[]> {
  const key = videoSortKey(scope, mode, seed);
  const where = feedWhere(scope, mode === 'u' ? 'unviewed' : 'rewatch');
  const params: unknown[] = [...key.params, ...where.params, exclude];
  let byAuthor = '';
  if (notAuthor !== undefined) {
    byAuthor = 'AND p.user_id <> ?';
    params.push(notAuthor);
  }
  let keyset = '';
  if (after) {
    keyset = 'WHERE (c.sort_key > ? OR (c.sort_key = ? AND c.id > ?))';
    params.push(after[0], after[0], after[1]);
  }
  return (await getDb()
    .prepare(
      `SELECT * FROM (
           SELECT p.*, (${key.sql}) COLLATE "C" AS sort_key
             FROM posts p ${key.join}
            WHERE ${where.sql} AND p.id <> ALL (?::text[]) ${byAuthor}
         ) c ${keyset}
        ORDER BY c.sort_key, c.id
        LIMIT ?`,
    )
    .all(...params, limit)) as VideoRow[];
}

/**
 * How many videos each of `authors` has left in a random-order pass: those
 * videoStream would still return after keyset `after`, skipping `exclude`.
 * Only the authors asked about are counted (the idx_posts_user index), not
 * every video in the pass.
 */
async function authorsLeft(
  scope: FeedScope,
  mode: 'u' | 'r',
  seed: string,
  after: [string, string] | null,
  exclude: string[],
  authors: string[],
): Promise<Map<string, number>> {
  if (authors.length === 0) return new Map();
  const where = feedWhere(scope, mode === 'u' ? 'unviewed' : 'rewatch');
  const params: unknown[] = [...where.params, exclude, authors];
  let keyset = '';
  if (after) {
    keyset = `AND (md5(? || p.id) COLLATE "C" > ? OR (md5(? || p.id) COLLATE "C" = ? AND p.id > ?))`;
    params.push(seed, after[0], seed, after[0], after[1]);
  }
  const rows = (await getDb()
    .prepare(
      `SELECT p.user_id, COUNT(*)::int AS n FROM posts p
        WHERE ${where.sql} AND p.id <> ALL (?::text[]) AND p.user_id = ANY (?::text[]) ${keyset}
        GROUP BY p.user_id`,
    )
    .all(...params)) as { user_id: string; n: number }[];
  return new Map(rows.map((r) => [r.user_id, r.n]));
}

/** Held-back videos, in cursor order, minus any no longer eligible. */
async function heldVideos(scope: FeedScope, mode: 'u' | 'r', ids: string[]): Promise<PostRow[]> {
  if (ids.length === 0) return [];
  const where = feedWhere(scope, mode === 'u' ? 'unviewed' : 'rewatch');
  const rows = (await getDb()
    .prepare(`SELECT p.* FROM posts p WHERE ${where.sql} AND p.id = ANY (?::text[])`)
    .all(...where.params, ids)) as PostRow[];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/**
 * Whether any video the viewer has not been shown is left, `exclude` aside —
 * of every video, or (`since` > 0) of those published after `since`, a
 * narrow range the created_at / scheduled_at indexes find. A lookup per video
 * (NOT EXISTS), deliberately: under LIMIT 1 an anti-join against the
 * aggregated history can be planned as a rescan of the whole history per video.
 */
async function hasUnviewedVideo(scope: FeedScope, exclude: string[], since = 0): Promise<boolean> {
  const where = feedWhere(scope, 'unviewed');
  const params: unknown[] = [...where.params, exclude];
  let recent = '';
  if (since > 0) {
    // A post's created_at is its publish time, except one re-scheduled later
    // (PATCH), which publishes at scheduled_at.
    recent = 'AND (p.created_at > ? OR p.scheduled_at > ?)';
    params.push(since, since);
  }
  const row = await getDb()
    .prepare(`SELECT 1 AS ok FROM posts p WHERE ${where.sql} AND p.id <> ALL (?::text[]) ${recent} LIMIT 1`)
    .get(...params);
  return !!row;
}

/** Of `ids`, the ones the viewer has been shown (one index probe each). */
async function viewedOf(viewer: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = (await getDb()
    .prepare('SELECT DISTINCT post_id FROM post_impressions WHERE user_id = ? AND post_id = ANY (?::text[])')
    .all(viewer, ids)) as { post_id: string }[];
  return new Set(rows.map((r) => r.post_id));
}

/**
 * Serve up to `want` videos from `window` (held-back videos first, then the
 * stream in order), keeping authors apart. Each pick is by anyone but the
 * last author shown: the one with the most videos left in the pass (`left`,
 * counted down as they are served) — the greedy that leaves the fewest
 * back-to-back pairs over the whole pass, since the account with the most
 * videos is the one that would otherwise pile up at the end — then, on a
 * tie, one not in `recent` (the last three shown), then the earliest. A
 * rewatch passes no counts: its order (least recently shown first) is the
 * point, so only the last author, and then the last three, move it.
 * Only when every video that can be served in order is by the last author
 * does it look further on in the pass — the rest of the window, then
 * `lookahead` past its end — and serve another account's video out of order
 * (`ahead`, at most `aheadRoom`). So the same account comes twice in a row
 * only when no other account's video is left anywhere in the pass, or the
 * out-of-order room has run out. `recent` and `left` are updated in place.
 *
 * Serving a stream video in order obliges every earlier unserved one to be
 * held back (the keyset moves past them), so an in-order pick is only
 * considered while the held-back list stays within `heldMax` — the earliest
 * unserved video always qualifies. Stream videos after the last one served in
 * order go back to the stream.
 */
async function spaceAuthors(
  window: PostRow[],
  heldCount: number,
  want: number,
  heldMax: number,
  recent: string[],
  left: Map<string, number>,
  aheadRoom: number,
  lookahead: ((notAuthor: string, skip: string[]) => Promise<{ rows: PostRow[]; left: Map<string, number> }>) | null,
): Promise<{ picks: PostRow[]; ahead: string[]; held: string[]; lastStream: VideoRow | null }> {
  const served = window.map(() => false);
  const picks: PostRow[] = [];
  const ahead: string[] = [];
  let boundary = heldCount - 1; // every unserved index ≤ boundary is held back
  let beyond: PostRow[] = []; // lookahead past the window, other authors only
  let lookups = 0;
  const heldIfServed = (i: number) => {
    let n = 0;
    for (let j = 0; j <= Math.max(boundary, i); j++) if (!served[j] && j !== i) n++;
    return n;
  };
  /** Anyone but the last author: most videos left, then not among the last three, then earliest. */
  const choose = <T>(items: T[], author: (t: T) => string): T | undefined => {
    const last = recent[recent.length - 1];
    let best: T | undefined;
    let bestRank = -1;
    for (const t of items) {
      const a = author(t);
      if (a === last) continue;
      const rank = 2 * (left.get(a) ?? 0) + (recent.includes(a) ? 0 : 1);
      if (rank > bestRank) [best, bestRank] = [t, rank];
    }
    return best;
  };
  const serve = (row: PostRow) => {
    picks.push(row);
    recent.push(row.user_id);
    if (recent.length > RECENT_AUTHORS) recent.shift();
    left.set(row.user_id, Math.max(0, (left.get(row.user_id) ?? 0) - 1));
  };
  const serveAhead = (row: PostRow) => {
    ahead.push(row.id);
    serve(row);
  };

  while (picks.length < want) {
    const unserved = window.flatMap((_, i) => (served[i] ? [] : [i]));
    const open = unserved.filter((i) => heldIfServed(i) <= heldMax);
    const i = choose(open, (j) => window[j].user_id);
    if (i !== undefined) {
      served[i] = true;
      boundary = Math.max(boundary, i);
      serve(window[i]);
      continue;
    }
    // Everything that can be served in order is by the last author: find
    // another account's video further on before accepting a repeat.
    const last = recent[recent.length - 1];
    if (last !== undefined && ahead.length < aheadRoom) {
      const j = choose(
        unserved.filter((k) => !open.includes(k)),
        (k) => window[k].user_id,
      );
      if (j !== undefined) {
        served[j] = true;
        serveAhead(window[j]);
        continue;
      }
      if (lookahead) {
        let b = choose(beyond, (r) => r.user_id);
        if (b === undefined && lookups < 2) {
          lookups++;
          const found = await lookahead(last, picks.map((r) => r.id));
          beyond = found.rows;
          // An author seen only past the window: all of its videos left are there.
          for (const [a, n] of found.left) if (!left.has(a)) left.set(a, n);
          b = choose(beyond, (r) => r.user_id);
        }
        if (b !== undefined) {
          beyond = beyond.filter((r) => r !== b);
          serveAhead(b);
          continue;
        }
      }
    }
    if (open.length === 0) break;
    served[open[0]] = true;
    boundary = Math.max(boundary, open[0]);
    serve(window[open[0]]);
  }
  return {
    picks,
    ahead,
    held: window.filter((_, j) => j <= boundary && !served[j]).map((r) => r.id),
    // The keyset's new position, when a stream video was consumed in order.
    lastStream: boundary >= heldCount ? (window[boundary] as VideoRow) : null,
  };
}

/**
 * THE VIDEOS TAB. A continuous session, paged by cursor: videos the viewer has
 * not been shown come first, in a random order seeded per pass (the seed
 * rides in the cursor, so pages never repeat one). Authors are kept apart —
 * never the same account twice in a row while another account's video is left
 * anywhere in the pass, and the account with the most videos left goes first
 * whenever it may, so its videos are spread through the pass rather than
 * piled up at the end — across page boundaries too. When nothing unviewed is
 * left, the session carries on with videos already seen, least recently shown
 * first, so scrolling never dead-ends while any video exists. That rewatch
 * goes round in laps: every page checks for videos published since the lap
 * began (new uploads), and each new lap first checks for every unviewed video
 * (one served but never on screen, too); either starts a new unviewed pass.
 * The social feed's 20-post cap and 40% video rule do not apply here.
 */
async function videoFeedPage(
  viewer: string | null,
  q: { cursor?: string; limit: number; seed?: string; muted?: string[] },
): Promise<{ rows: PostRow[]; nextCursor: string | null }> {
  const scope: FeedScope = {
    viewer,
    hidden: [...(await hiddenUserIds(viewer))],
    muted: mutedPatterns(q.muted ?? []),
    contentType: 'video',
    excludeOwn: false,
  };
  const newSeed = () => randomBytes(8).toString('hex');
  const cur: VideoCursor = decodeVideoCursor(q.cursor) ?? {
    v: 3,
    s: q.seed ?? newSeed(),
    m: 'u',
    k: null,
    d: [],
    x: [],
    p: [],
    a: [],
    t: 0,
  };
  let { s: seed, m: mode, k: after, x: ahead, t: lapStart } = cur;
  // All of the held-back list, even past this request's own cap: the keyset
  // is already past these, so one dropped here would never be served.
  let held = cur.d;
  const heldMax = Math.max(Math.min(2 * q.limit, HELD_MAX), held.length);
  const recent = [...cur.a];
  const page: PostRow[] = [];
  let previous = cur.p;
  const startPass = (m: 'u' | 'r', at: number) => {
    mode = m;
    seed = newSeed();
    after = null;
    ahead = [];
    lapStart = m === 'r' ? at : 0;
  };
  const unviewedLeft = async (since = 0) =>
    viewer !== null && (await hasUnviewedVideo(scope, [...previous, ...page.map((r) => r.id), ...held], since));
  // Signed in, a video served out of order and since shown is left out of
  // the unviewed stream anyway: only those whose views are still on the way
  // need remembering, which keeps the list well inside its cap.
  if (viewer && mode === 'u' && ahead.length > 0) {
    const shown = await viewedOf(viewer, ahead);
    ahead = ahead.filter((id) => !shown.has(id));
  }

  const fill = async () => {
    if (mode === 'r' && viewer) {
      // The rewatch queue has reached videos shown since its lap began (or
      // ones never shown, which sort last), or the cursor has no lap (an
      // older one): the lap is over. Otherwise only new uploads need
      // checking — never the whole catalogue per page.
      const lapOver = lapStart === 0 || (after !== null && Number(after[0].slice(0, 16)) >= lapStart);
      const at = Date.now();
      if (await unviewedLeft(lapOver ? 0 : lapStart)) startPass('u', at);
      else if (lapOver) startPass('r', at);
    }
    for (let step = 0; step < 4 && page.length < q.limit; step++) {
      const passStart = after === null;
      const stepAt = Date.now();
      const want = q.limit - page.length;
      const fetched = want + heldMax;
      const skip = [...held, ...ahead, ...previous, ...page.map((r) => r.id)];
      // A random-order pass (every pass logged out); the rewatch is ordered.
      const shuffled = mode === 'u' || !viewer;
      const heldRows = await heldVideos(scope, mode, held);
      const stream = await videoStream(scope, mode, seed, after, skip, fetched);
      // A full stream fetch always fills the page; a short one ran the pass dry.
      const dry = stream.length < fetched;
      const end = stream[stream.length - 1];
      // How many videos each author on this shortlist has left in the pass:
      // those after the keyset, plus its held-back ones behind it.
      const window = [...heldRows, ...stream];
      let left = new Map<string, number>();
      if (shuffled) {
        left = await authorsLeft(scope, mode, seed, after, skip, [...new Set(window.map((r) => r.user_id))]);
        for (const r of heldRows) left.set(r.user_id, (left.get(r.user_id) ?? 0) + 1);
      }
      const r = await spaceAuthors(
        window,
        heldRows.length,
        want,
        heldMax,
        recent,
        left,
        // A rewatch pass keeps no list: a video once shown re-sorts to the
        // back of the queue by itself.
        shuffled ? HELD_MAX - ahead.length : Infinity,
        dry
          ? null
          : async (notAuthor, served) => {
              const rows = await videoStream(scope, mode, seed, [end.sort_key, end.id], [...skip, ...served], want, notAuthor);
              const fresh = [...new Set(rows.map((x) => x.user_id))].filter((a) => !left.has(a));
              return { rows, left: shuffled ? await authorsLeft(scope, mode, seed, after, skip, fresh) : new Map() };
            },
      );
      page.push(...r.picks);
      held = r.held;
      if (r.lastStream) after = [r.lastStream.sort_key, r.lastStream.id];
      if (shuffled) ahead = pruneAhead([...ahead, ...r.ahead], seed, after);
      if (page.length >= q.limit || !dry) break;
      if (mode === 'r' && passStart) break; // every seen video is already on this page
      // The pass ran dry: unviewed videos left out of it (behind its keyset,
      // or served but never on screen) get a pass of their own, then rewatch.
      // An unviewed pass that began here and found nothing has already
      // looked at every one of them (a caught-up viewer's first page).
      if (mode === 'u' && passStart && stream.length === 0 && ahead.length === 0) startPass('r', stepAt);
      else {
        const at = Date.now();
        startPass((await unviewedLeft()) ? 'u' : 'r', at);
      }
    }
  };
  await fill();
  // Only the previous page's videos are left: serve them again rather than
  // dead-end.
  if (page.length === 0 && previous.length > 0) {
    previous = [];
    await fill();
  }

  const next: VideoCursor = {
    v: 3,
    s: seed,
    m: mode,
    k: after,
    d: held,
    x: ahead,
    p: page.slice(-HELD_MAX).map((r) => r.id),
    a: recent,
    t: lapStart,
  };
  return { rows: page, nextCursor: page.length > 0 ? encodeVideoCursor(next) : null };
}

type Counts = { likes: number; reposts: number; comments: number; shares: number; impressions: number };

async function loadCounts(postIds: string[]): Promise<Map<string, Counts>> {
  const out = new Map<string, Counts>();
  if (postIds.length === 0) return out;
  const db = getDb();
  for (const id of postIds) out.set(id, { likes: 0, reposts: 0, comments: 0, shares: 0, impressions: 0 });
  // Likes/reposts/shares/impressions come from the denormalized trigger-maintained
  // counters (one query instead of four GROUP BY scans per page).
  //
  // The reply count deliberately does NOT: it is counted live from `replies`,
  // the table the replies actually live in. `posts.replies_count` was silently
  // drifting to 0 for rows whose reply was inserted while the trigger was not
  // installed (see migration 017), which is the "A replied to B's post, still
  // shows 0 replies" bug — and it showed up in the feed, the post detail view
  // and the profile alike because every read path funnels through here. The
  // live count also matches what `GET /posts/:id/replies` returns, since both
  // exclude replies the post author has hidden.
  const ph = postIds.map(() => '?').join(',');
  const rows = (await db
    .prepare(
      `SELECT p.id,
              p.likes_count, p.reposts_count, p.shares_count, p.impressions_count,
              (SELECT COUNT(*) FROM replies r WHERE r.post_id = p.id AND r.is_hidden = 0) AS replies_live
         FROM posts p WHERE p.id IN (${ph})`,
    )
    .all(...postIds)) as {
    id: string;
    likes_count: number;
    reposts_count: number;
    replies_live: number;
    shares_count: number;
    impressions_count: number;
  }[];
  for (const r of rows) {
    out.set(r.id, {
      likes: r.likes_count,
      reposts: r.reposts_count,
      comments: Number(r.replies_live) || 0,
      shares: r.shares_count,
      impressions: r.impressions_count,
    });
  }
  return out;
}

async function loadAuthors(userIds: string[]) {
  const map = new Map<
    string,
    { name: string; username: string; avatar: string | null; subscriptionTier: string; isBot: number }
  >();
  if (userIds.length === 0) return map;
  const ph = userIds.map(() => '?').join(',');
  const rows = (await getDb()
    .prepare(`SELECT id, name, username, avatar_url, subscription_tier, is_bot FROM users WHERE id IN (${ph})`)
    .all(...userIds)) as {
    id: string;
    name: string;
    username: string;
    avatar_url: string | null;
    subscription_tier: string;
    is_bot: number;
  }[];
  for (const r of rows)
    map.set(r.id, {
      name: r.name,
      username: r.username,
      avatar: r.avatar_url,
      subscriptionTier: r.subscription_tier,
      isBot: r.is_bot,
    });
  return map;
}

async function loadViewerState(viewerId: string | null, postIds: string[]) {
  const out = new Map<string, { isLiked: boolean; isReposted: boolean; isSaved: boolean }>();
  for (const id of postIds) out.set(id, { isLiked: false, isReposted: false, isSaved: false });
  if (!viewerId || postIds.length === 0) return out;
  const ph = postIds.map(() => '?').join(',');
  const db = getDb();
  for (const r of (await db.prepare(`SELECT post_id FROM post_likes WHERE user_id = ? AND post_id IN (${ph})`).all(viewerId, ...postIds)) as { post_id: string }[]) {
    const v = out.get(r.post_id);
    if (v) v.isLiked = true;
  }
  for (const r of (await db.prepare(`SELECT post_id FROM post_reposts WHERE user_id = ? AND post_id IN (${ph})`).all(viewerId, ...postIds)) as { post_id: string }[]) {
    const v = out.get(r.post_id);
    if (v) v.isReposted = true;
  }
  for (const r of (await db.prepare(`SELECT post_id FROM post_saves WHERE user_id = ? AND post_id IN (${ph})`).all(viewerId, ...postIds)) as { post_id: string }[]) {
    const v = out.get(r.post_id);
    if (v) v.isSaved = true;
  }
  return out;
}

/**
 * Poll tallies for a page of posts: the per-option vote counts plus the
 * viewer's own choice (null when they have not voted, or are logged out).
 * Two queries for the whole page, never one per post.
 */
async function loadPolls(rows: PostRow[], viewerId: string | null): Promise<Map<string, PollShape>> {
  const out = new Map<string, PollShape>();
  const pollRows = rows.filter((r) => r.poll_json);
  if (pollRows.length === 0) return out;
  for (const r of pollRows) {
    const options = safeParse<string[]>(r.poll_json ?? null);
    if (!options || options.length < 2) continue;
    out.set(r.id, { options, votes: options.map(() => 0), totalVotes: 0, myVote: null });
  }
  const ids = [...out.keys()];
  if (ids.length === 0) return out;
  const ph = ids.map(() => '?').join(',');
  const db = getDb();
  const tallies = (await db
    .prepare(
      `SELECT post_id, option_index, COUNT(*)::int AS n FROM post_poll_votes
        WHERE post_id IN (${ph}) GROUP BY post_id, option_index`,
    )
    .all(...ids)) as { post_id: string; option_index: number; n: number }[];
  for (const t of tallies) {
    const poll = out.get(t.post_id);
    if (!poll || t.option_index < 0 || t.option_index >= poll.votes.length) continue;
    poll.votes[t.option_index] = t.n;
    poll.totalVotes += t.n;
  }
  if (viewerId) {
    const mine = (await db
      .prepare(`SELECT post_id, option_index FROM post_poll_votes WHERE user_id = ? AND post_id IN (${ph})`)
      .all(viewerId, ...ids)) as { post_id: string; option_index: number }[];
    for (const m of mine) {
      const poll = out.get(m.post_id);
      if (poll) poll.myVote = m.option_index;
    }
  }
  return out;
}

export async function decoratePosts(rows: PostRow[], viewerId: string | null) {
  // Single choke point for every post read path (feed, trending, by-user,
  // by-hashtag, saved), so a block hides content everywhere consistently.
  const hidden = await hiddenUserIds(viewerId);
  if (hidden.size > 0) rows = rows.filter((r) => !hidden.has(r.user_id));
  // Deactivated / pending-deletion authors vanish from EVERY post surface —
  // feed, profile, hashtag, trending, search, saved — because they all funnel
  // through here. A post outliving the decision to deactivate is the failure
  // this prevents.
  const inactive = await hiddenAccountIds(rows.map((r) => r.user_id));
  if (inactive.size > 0) rows = rows.filter((r) => !inactive.has(r.user_id));
  const ids = rows.map((r) => r.id);
  const counts = await loadCounts(ids);
  const authors = await loadAuthors([...new Set(rows.map((r) => r.user_id))]);
  const state = await loadViewerState(viewerId, ids);
  const polls = await loadPolls(rows, viewerId);
  return rows.map((r) =>
    publicPost(
      r,
      authors.get(r.user_id) ?? null,
      counts.get(r.id) ?? { likes: 0, reposts: 0, comments: 0, shares: 0, impressions: 0 },
      state.get(r.id) ?? { isLiked: false, isReposted: false, isSaved: false },
      polls.get(r.id) ?? null,
    ),
  );
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/posts', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreatePostBody);
    const id = makeId('pst');
    const now = Date.now();
    const hashtags = extractHashtags(body.content);
    const db = getDb();

    if (body.clubId) {
      const member = (await db
        .prepare("SELECT muted_until FROM club_members WHERE club_id = ? AND user_id = ? AND status = 'active'")
        .get(body.clubId, userId)) as { muted_until: number | null } | undefined;
      if (!member) throw Forbidden('not a club member');
      // A club mute has to actually stop them posting — otherwise the admin
      // action is a toast and nothing else (migration 028). `muted_until = 0`
      // means indefinitely; any other value expires on its own.
      const muted = member.muted_until !== null && (member.muted_until === 0 || member.muted_until > now);
      if (muted) throw Forbidden('you are muted in this club');
    }

    // A scheduled instant that has already passed is just "post now".
    const scheduledAt = body.scheduledAt != null && body.scheduledAt > now ? body.scheduledAt : null;

    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO posts (id, user_id, content, media_json, media_type, hashtags_json, club_id, thread_id, parent_id, is_thread_head, reply_permission, created_at, scheduled_at, poll_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        userId,
        body.content,
        JSON.stringify(body.media),
        body.mediaType ?? null,
        JSON.stringify(hashtags),
        body.clubId ?? null,
        body.threadId ?? null,
        body.parentId ?? null,
        body.isThreadHead ? 1 : 0,
        body.replyPermission,
        // A scheduled post is stamped with its SCHEDULED time — the audience
        // sees "4:00 PM" on a post that went live at 4:00 PM, not the moment
        // the author pressed Schedule (client 2026-08-04, issue 5). Ordering
        // and the live-gate both key off these columns and stay consistent.
        scheduledAt ?? now,
        scheduledAt,
        body.poll ? JSON.stringify(body.poll) : null,
      );
      const insTag = db.prepare('INSERT INTO post_hashtags (post_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING');
      for (const t of hashtags) await insTag.run(id, t);
    })();

    const row = (await db.prepare('SELECT * FROM posts WHERE id = ?').get(id)) as PostRow;
    reply.code(201);
    return { post: (await decoratePosts([row], userId))[0] };
  });

  // The author's own not-yet-published posts, soonest first. Everyone else is
  // served by the `published` filter and never sees these.
  app.get('/posts/scheduled', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, Cursor);
    const rows = (await getDb()
      .prepare(
        `SELECT * FROM posts
          WHERE user_id = ? AND deleted_at IS NULL
            AND scheduled_at IS NOT NULL AND scheduled_at > (EXTRACT(EPOCH FROM now()) * 1000)::bigint
          ORDER BY scheduled_at ASC, id ASC LIMIT ?`,
      )
      .all(me, q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, me), nextCursor: null };
  });

  app.get('/posts/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const viewer = tryCurrentUserId(req);
    const row = (await getDb().prepare('SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL').get(id)) as PostRow | undefined;
    if (!row) throw NotFound('post not found');
    // A future-scheduled post exists only for its author until it publishes.
    if (row.scheduled_at && row.scheduled_at > Date.now() && row.user_id !== viewer) throw NotFound('post not found');
    // A block hides content in BOTH directions everywhere. The feed already
    // filtered this author out; the direct read has to agree or a cached id /
    // deep link keeps the post reachable (client 2026-08-16, issue 13).
    if (await isBlockedEitherWay(viewer, row.user_id)) throw NotFound('post not found');
    if (await isAuthorUnavailable(row.user_id)) throw NotFound('post not found');
    return { post: (await decoratePosts([row], viewer))[0] };
  });

  /**
   * The full thread a post belongs to, oldest first — the x.com "view post"
   * page renders these connected under the head, before the replies (client
   * 2026-08-18, issue 4: threads existed in the data but nothing ever served
   * them back, so the thread "vanished" after posting).
   *
   * Thread key: continuations carry `thread_id` = the head's id (mobile) or
   * the web's synthetic `thread-…` key; a mobile head's own thread_id is NULL,
   * so the key is COALESCE(thread_id, id). Returns every member INCLUDING the
   * head; a post with no thread returns `{ posts: [] }`.
   */
  app.get('/posts/:id/thread', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const viewer = tryCurrentUserId(req);
    const db = getDb();
    const row = (await db.prepare('SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL').get(id)) as PostRow | undefined;
    if (!row) throw NotFound('post not found');
    if (row.scheduled_at && row.scheduled_at > Date.now() && row.user_id !== viewer) throw NotFound('post not found');
    if (await isBlockedEitherWay(viewer, row.user_id)) throw NotFound('post not found');

    const key = row.thread_id ?? row.id;
    const hasThread =
      row.thread_id !== null ||
      !!(await db.prepare('SELECT 1 FROM posts WHERE thread_id = ? AND deleted_at IS NULL LIMIT 1').get(key));
    if (!hasThread) return { posts: [] };

    const params: unknown[] = [key, key];
    let where = `(p.id = ? OR p.thread_id = ?) AND p.deleted_at IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')}`;
    if (viewer) {
      // Authors see their own still-scheduled continuations.
      where = `(p.id = ? OR p.thread_id = ?) AND p.deleted_at IS NULL AND (${publishedSql('p')} OR p.user_id = ?) AND ${authorActiveSql('p')}`;
      params.push(viewer);
    }
    const rows = (await db
      .prepare(`SELECT p.* FROM posts p WHERE ${where} ORDER BY p.created_at ASC, p.id ASC LIMIT 25`)
      .all(...params)) as PostRow[];
    return { posts: await decoratePosts(rows, viewer) };
  });

  app.patch('/posts/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, UpdatePostBody);
    const db = getDb();
    const row = (await db.prepare('SELECT user_id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id)) as { user_id: string } | undefined;
    if (!row) throw NotFound('post not found');
    if (row.user_id !== userId) throw Forbidden('not your post');
    const sets: string[] = [];
    const vals: unknown[] = [];
    let newHashtags: string[] | null = null;
    if (body.content !== undefined) {
      newHashtags = extractHashtags(body.content);
      sets.push('content = ?', 'hashtags_json = ?');
      vals.push(body.content, JSON.stringify(newHashtags));
    }
    if (body.media) {
      sets.push('media_json = ?');
      vals.push(JSON.stringify(body.media));
    }
    if (body.replyPermission) {
      sets.push('reply_permission = ?');
      vals.push(body.replyPermission);
    }
    // `scheduledAt: null` publishes now; a future instant re-schedules; a past
    // instant is treated as "publish now".
    if (body.scheduledAt !== undefined) {
      sets.push('scheduled_at = ?');
      vals.push(body.scheduledAt != null && body.scheduledAt > Date.now() ? body.scheduledAt : null);
    }
    await db.transaction(async () => {
      if (sets.length > 0) await db.prepare(`UPDATE posts SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
      if (newHashtags) {
        await db.prepare('DELETE FROM post_hashtags WHERE post_id = ?').run(id);
        const insTag = db.prepare('INSERT INTO post_hashtags (post_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING');
        for (const t of newHashtags) await insTag.run(id, t);
      }
    })();
    const updated = (await db.prepare('SELECT * FROM posts WHERE id = ?').get(id)) as PostRow;
    return { post: (await decoratePosts([updated], userId))[0] };
  });

  app.delete('/posts/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT user_id FROM posts WHERE id = ?').get(id)) as { user_id: string } | undefined;
    if (!row) throw NotFound('post not found');
    if (row.user_id !== userId) throw Forbidden('not your post');
    await db.prepare('UPDATE posts SET deleted_at = ? WHERE id = ?').run(Date.now(), id);
    return { ok: true };
  });

  /**
   * `GET /feed` — the social feed (no contentType; `social` is the same feed
   * without video posts) and, with `contentType=video`, the Videos tab. The
   * two contracts are on buildSocialFeed and videoFeedPage above.
   */
  app.get('/feed', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, FeedQuery);
    const viewer = tryCurrentUserId(req);
    if (q.contentType === 'video') {
      const { rows, nextCursor } = await videoFeedPage(viewer, q);
      return { posts: await decoratePosts(rows, viewer), nextCursor };
    }
    // One feed per request and never a second page: a refresh builds a new
    // one, different because what was shown has dropped out. Load-more from
    // older apps gets an empty page, which ends their scroll.
    if (q.cursor) return { posts: [], nextCursor: null };
    const rows = await buildSocialFeed(viewer, q.contentType, Math.min(q.limit, SOCIAL_FEED_MAX), q.muted ?? []);
    return { posts: await decoratePosts(rows, viewer), nextCursor: null };
  });

  app.get('/feed/following', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, FeedQuery);
    const cur = decodeCursor(q.cursor);
    const params: unknown[] = [me];
    let where = `p.deleted_at IS NULL AND p.club_id IS NULL AND f.follower_id = ? AND ${publishedSql('p')} AND ${authorActiveSql('p')}`;
    if (q.contentType === 'video') where += ` AND ${VIDEO_SQL}`;
    else if (q.contentType === 'social') where += ` AND NOT ${VIDEO_SQL}`;
    // FeedQuery's muted words hold here too.
    if (q.muted?.length) {
      where += ` AND ${NOT_MUTED_SQL}`;
      params.push(mutedPatterns(q.muted));
    }
    if (cur) {
      where += ' AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM posts p JOIN follows f ON f.followed_id = p.user_id
         WHERE ${where} AND ${THREAD_HEAD_SQL} ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
      )
      .all(...params, q.limit)) as PostRow[];
    const next = rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    return { posts: await decoratePosts(rows, me), nextCursor: next };
  });

  app.get('/feed/trending', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, Cursor);
    const since = Date.now() - 1000 * 60 * 60 * 48; // 48h
    const rows = (await getDb()
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) * 1
              + (SELECT COUNT(*) FROM post_reposts r WHERE r.post_id = p.id) * 2
              + (SELECT COUNT(*) FROM replies   c WHERE c.post_id = p.id) * 3 AS score
         FROM posts p
         WHERE p.deleted_at IS NULL AND p.club_id IS NULL AND p.created_at >= ? AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND ${THREAD_HEAD_SQL}
         ORDER BY score DESC, p.created_at DESC LIMIT ?`,
      )
      .all(since, q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, tryCurrentUserId(req)) };
  });

  app.get('/posts/by-user/:userId', { preHandler: optionalUser }, async (req) => {
    const { userId } = parseParams(req, ByUserParam);
    const q = parseQuery(req, Cursor);
    const cur = decodeCursor(q.cursor);
    const viewer = tryCurrentUserId(req);
    // Blocked either way -> the author has no visible posts for this viewer.
    if (await isBlockedEitherWay(viewer, userId)) return { posts: [], nextCursor: null };
    const params: unknown[] = [userId];
    let where = 'user_id = ? AND deleted_at IS NULL AND club_id IS NULL';
    // Authors see their own pending scheduled posts on their profile; nobody else does.
    if (viewer !== userId) where += ` AND ${publishedSql()}`;
    // A deactivated/pending_deletion author's posts hide from EVERYONE, self
    // included — matches the profile-withhold above, which already turns this
    // whole endpoint moot for a viewer (they get the anonymized stub instead).
    where += ` AND ${authorActiveSql()}`;
    if (cur) {
      where += ' AND (created_at < ? OR (created_at = ? AND id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(`SELECT * FROM posts WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ?`)
      .all(...params, q.limit)) as PostRow[];
    const next = rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    return { posts: await decoratePosts(rows, viewer), nextCursor: next };
  });

  // Posts a user has reposted (web Profile "Reposts" tab). Ordered by repost time.
  app.get('/posts/reposts-by-user/:userId', { preHandler: optionalUser }, async (req) => {
    const { userId } = parseParams(req, ByUserParam);
    const q = parseQuery(req, Cursor);
    if (await isBlockedEitherWay(tryCurrentUserId(req), userId)) return { posts: [], nextCursor: null };
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM post_reposts r
           JOIN posts p ON p.id = r.post_id
          WHERE r.user_id = ? AND p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')}
          ORDER BY r.created_at DESC LIMIT ?`,
      )
      .all(userId, q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, tryCurrentUserId(req)), nextCursor: null };
  });

  app.get('/posts/by-hashtag/:tag', { preHandler: optionalUser }, async (req) => {
    const { tag } = parseParams(req, HashtagParam);
    const q = parseQuery(req, Cursor);
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM posts p
           JOIN post_hashtags h ON h.post_id = p.id
          WHERE h.tag = ? AND p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND ${THREAD_HEAD_SQL}
          ORDER BY p.created_at DESC LIMIT ?`,
      )
      .all(tag.toLowerCase(), q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, tryCurrentUserId(req)) };
  });

  /**
   * Recent posts carrying any news-ish hashtag (NEWS_TAGS). Same visibility
   * rules as the feed — published, not deleted, not club posts, blocked users
   * hidden by decoratePosts — with the standard keyset cursor over
   * (created_at DESC, id DESC). Response: `{ posts, nextCursor }`.
   */
  app.get('/posts/news', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, NewsQuery);
    const cur = decodeCursor(q.cursor);
    const viewer = tryCurrentUserId(req);
    const params: unknown[] = [NEWS_TAGS];
    let where = `p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND ${THREAD_HEAD_SQL}
      AND EXISTS (SELECT 1 FROM post_hashtags h WHERE h.post_id = p.id AND h.tag = ANY (?::text[]))`;
    if (cur) {
      where += ' AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(`SELECT p.* FROM posts p WHERE ${where} ORDER BY p.created_at DESC, p.id DESC LIMIT ?`)
      .all(...params, q.limit)) as PostRow[];
    const next = rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    return { posts: await decoratePosts(rows, viewer), nextCursor: next };
  });

  app.get('/posts/saved', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, Cursor);
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM posts p JOIN post_saves s ON s.post_id = p.id
         WHERE s.user_id = ? AND p.deleted_at IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')}
         ORDER BY s.saved_at DESC LIMIT ?`,
      )
      .all(me, q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, me) };
  });

  /**
   * PIN a post to the author's profile. One at a time — pinning replaces any
   * previous pin. Only the post's author may pin it. `users.pinned_post_id`
   * holds the pin; the profile feed lifts that post to the top.
   */
  /**
   * Cast (or change) this account's vote on a post's poll. One row per
   * (post, user) — the composite primary key makes a second vote an UPDATE,
   * so a user can switch their choice but never stuff the ballot.
   * Returns the fresh tally so the client renders results without a refetch.
   */
  app.post('/posts/:id/poll/vote', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { optionIndex } = parseBody(req, PollVoteBody);
    const db = getDb();
    const row = (await db.prepare('SELECT id, user_id, poll_json FROM posts WHERE id = ?').get(id)) as
      | { id: string; user_id: string; poll_json: string | null }
      | undefined;
    if (!row) throw NotFound('post not found');
    if (await isBlockedEitherWay(userId, row.user_id)) throw NotFound('post not found');
    const options = safeParse<string[]>(row.poll_json);
    if (!options || options.length < 2) throw NotFound('post has no poll');
    if (optionIndex >= options.length) throw Forbidden('option out of range');
    await db
      .prepare(
        `INSERT INTO post_poll_votes (post_id, user_id, option_index, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (post_id, user_id) DO UPDATE SET option_index = EXCLUDED.option_index, created_at = EXCLUDED.created_at`,
      )
      .run(id, userId, optionIndex, Date.now());
    const tallies = (await db
      .prepare('SELECT option_index, COUNT(*)::int AS n FROM post_poll_votes WHERE post_id = ? GROUP BY option_index')
      .all(id)) as { option_index: number; n: number }[];
    const votes = options.map(() => 0);
    let totalVotes = 0;
    for (const t of tallies) {
      if (t.option_index >= 0 && t.option_index < votes.length) {
        votes[t.option_index] = t.n;
        totalVotes += t.n;
      }
    }
    const poll: PollShape = { options, votes, totalVotes, myVote: optionIndex };
    return { poll };
  });

  app.post('/posts/:id/pin', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT user_id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id)) as
      | { user_id: string }
      | undefined;
    if (!row) throw NotFound('post');
    if (row.user_id !== me) throw Forbidden('you can only pin your own posts');
    await db.prepare('UPDATE users SET pinned_post_id = ? WHERE id = ?').run(id, me);
    return { ok: true, isPinned: true, pinnedPostId: id };
  });

  /** Unpin — clears the pin only when it still points at this post. */
  app.delete('/posts/:id/pin', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await getDb().prepare('UPDATE users SET pinned_post_id = NULL WHERE id = ? AND pinned_post_id = ?').run(me, id);
    return { ok: true, isPinned: false, pinnedPostId: null };
  });

  /**
   * REPORT a post — recorded for the Lokips moderation team (mirrors the tools
   * report flow). Idempotent per reporter+post so a double tap doesn't spam.
   */
  app.post('/posts/:id/report', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, ReportPostBody);
    const db = getDb();
    const exists = await db.prepare('SELECT 1 AS ok FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
    if (!exists) throw NotFound('post');
    const already = await db
      .prepare("SELECT 1 AS ok FROM post_reports WHERE post_id = ? AND reporter_id = ? AND status = 'open'")
      .get(id, me);
    if (!already) {
      await db
        .prepare('INSERT INTO post_reports (post_id, reporter_id, reason, details, status, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, me, body.reason, body.details ?? null, 'open', Date.now());
    }
    return { ok: true };
  });
};

export default routes;
