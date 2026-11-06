import { randomBytes } from 'node:crypto';
import { trackServer } from '../lib/analytics/track.js';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, Cursor, IdParam } from '../lib/validate.js';
import { decodeCursor, encodeCursor, makeId } from '../lib/paginate.js';
import {
  FEED_BATCH,
  PHASE1_MAX,
  PHASE2_TARGET,
  TRENDING_TAGS,
  scatterByAuthor,
  shuffle,
  trendingQuotas,
  videoCap,
} from '../lib/feedMix.js';
import { extractMentionHandles, extractHashtags, hashtagQueryTags, publicPost, safeParse, type PollShape, type PostRow, type UserRow } from '../lib/serializers.js';
import { mutedWordPatterns } from '../lib/mutedWords.js';
import { hiddenUserIds, isBlockedEitherWay } from '../lib/blocks.js';
import { hiddenAccountIds } from '../lib/accountStatus.js';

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
    // Media spec §2. Parallel to `media`, one entry per item; `null` where the
    // client could not measure. Optional, so a shipped build that knows nothing
    // about it still posts successfully — the post simply reports no dimensions
    // and clients fall back to measuring on load, as they all do today.
    mediaMeta: z
      .array(
        z
          .object({
            width: z.number().int().positive().max(100_000),
            height: z.number().int().positive().max(100_000),
            // Video only. Seconds; 24h is far past the 50MB size ceiling.
            duration: z.number().positive().max(86_400).optional(),
          })
          .strict()
          .nullable(),
      )
      .max(8)
      .optional(),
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

/**
 * No `contentType` = the mixed social feed; `social` = the same without video
 * posts; `video` = the Videos stream. `seed` only matters for `video`: it fixes
 * the stream's random order (the server picks one when absent, and carries it
 * in the cursor). `limit` / `cursor` are ignored by the social feed, which is
 * always a single batch of ≤20. `since` (epoch ms, social feed only) puts the
 * unseen posts that went live after it first — the "N new posts" pill's
 * refresh (see `GET /feed/new`).
 */
const FeedQuery = Cursor.extend({
  contentType: z.enum(['social', 'video']).optional(),
  seed: z.string().min(1).max(64).optional(),
  since: z.coerce.number().int().min(0).optional(),
  // The app's own muted words, one per line (iOS sends them; older servers
  // answered 400 and the app retried without).
  muted: z.string().max(4000).optional(),
}).strict();

/** `GET /feed/new`: `since` = when the viewer's feed was served (its `servedAt`). */
const NewPostsQuery = z
  .object({
    since: z.coerce.number().int().min(0),
    contentType: z.enum(['social']).optional(),
  })
  .strict();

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
export const VIDEO_SQL = `(COALESCE(p.media_type, '') = 'video' OR COALESCE(p.media_json, '') ~* '\\.(mp4|mov|m4v|webm|avi)')`;

/**
 * The post's media can still be loaded. Everything uploaded before the move to
 * S3 (~mid-September 2026) was stored on a Supabase project that has since been
 * deleted — its hostname no longer resolves — so those files are gone for good.
 * Discovery surfaces (the feeds, Clips, Search, hashtag and news lists) leave
 * such posts out, so no client — including installed builds without the Clips
 * skip — is handed a clip that can't play. The author's profile, Saved and a
 * direct link still list them: the text survives, only the media won't load.
 */
export const MEDIA_LIVE_SQL = `COALESCE(p.media_json, '') NOT LIKE '%zgiqrsxalklnhgcydcup.supabase.co%'`;

// A post is feed-visible only if it isn't a thread continuation. Heads have
// is_thread_head = 1 (the column default); continuations carry the head's id
// (or the web's synthetic thread-… key) in thread_id with is_thread_head = 0.
export const THREAD_HEAD_SQL = "(p.thread_id IS NULL OR p.is_thread_head = 1)";

const TRENDING_LIMIT = 20;

/**
 * The Trending section's list (`GET /trending/topics`): hashtags ranked by
 * DISTINCT live posts in the last 72h, widened to 7 days when that yields
 * fewer than 20 tags. Shared with the social feed, whose phase 2 draws from
 * the top 4 of exactly this list.
 */
export async function trendingTags(): Promise<{ tag: string; count: number }[]> {
  const since = async (ms: number) =>
    (await getDb()
      .prepare(
        `SELECT h.tag, COUNT(DISTINCT h.post_id) AS count
           FROM post_hashtags h
           JOIN posts p ON p.id = h.post_id
          WHERE p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')}
            AND p.created_at >= ?
          GROUP BY h.tag
          ORDER BY count DESC, h.tag ASC
          LIMIT ?`,
      )
      .all(ms, TRENDING_LIMIT)) as { tag: string; count: number }[];
  const now = Date.now();
  const topics = await since(now - 72 * 60 * 60 * 1000);
  return topics.length < TRENDING_LIMIT ? since(now - 7 * 24 * 60 * 60 * 1000) : topics;
}

/** Live, visible thread heads, minus anyone the viewer mutes or has a block with, and muted words. */
async function feedBase(viewer: string | null, muted?: string): Promise<{ where: string; params: unknown[] }> {
  const where = ['p.deleted_at IS NULL', 'p.club_id IS NULL', publishedSql('p'), authorActiveSql('p'), THREAD_HEAD_SQL, MEDIA_LIVE_SQL];
  const params: unknown[] = [];
  if (viewer) {
    // Muting hides the muted account's posts from the muter's feed until unmuted.
    where.push('NOT EXISTS (SELECT 1 FROM user_mutes mu WHERE mu.muter_id = ? AND mu.muted_id = p.user_id)');
    where.push('NOT (p.user_id = ANY (?::text[]))');
    params.push(viewer, [...(await hiddenUserIds(viewer))]);
  }
  const patterns = await mutedWordPatterns(viewer, 'posts', muted);
  if (patterns.length > 0) {
    where.push('NOT (p.content ILIKE ANY (?::text[]))');
    params.push(patterns);
  }
  return { where: where.join(' AND '), params };
}

/** "The viewer has seen this post": any impression row of theirs (migration 045 indexes it). */
const SEEN_SQL = 'EXISTS (SELECT 1 FROM post_impressions i WHERE i.user_id = ? AND i.post_id = p.id)';
const FOLLOWS_AUTHOR_SQL = 'EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followed_id = p.user_id)';

/**
 * One social-feed batch of at most {@link FEED_BATCH} posts (client spec
 * 2026-09-30). Only posts the viewer hasn't seen yet, in three phases:
 *
 *   1. up to 5 from accounts they follow (and their own), newest first — if
 *      there's nothing new there, the batch goes straight to phase 2;
 *   2. 10 from the top 4 Trending hashtags, 2–3 per tag, in random order;
 *   3. the rest from accounts they don't follow, at random, with videos
 *      capped at 40% of these slots (fewer or none is fine).
 *
 * Only when no unseen post is left in any phase does the batch fill up with
 * posts they've already seen. There is no "next page": the client refreshes
 * for a new batch, and whatever the viewer scrolled past is now seen.
 * Phases 1–2 ignore the video cap. `textOnly` is `contentType=social`.
 */
async function socialBatch(viewer: string | null, textOnly: boolean, since?: number, muted?: string): Promise<PostRow[]> {
  const db = getDb();
  const base = await feedBase(viewer, muted);
  const where = textOnly ? `${base.where} AND NOT ${VIDEO_SQL}` : base.where;
  const taken = new Set<string>();
  // ponytail: ORDER BY random() scans the candidate set per query (~8 per
  // batch); switch to TABLESAMPLE or a precomputed pool if the feed gets slow.
  const pick = async (extra: string, params: unknown[], order: string, limit: number): Promise<PostRow[]> => {
    if (limit <= 0) return [];
    const rows = (await db
      .prepare(`SELECT p.* FROM posts p WHERE ${where}${extra} AND NOT (p.id = ANY (?::text[])) ORDER BY ${order} LIMIT ?`)
      .all(...base.params, ...params, [...taken], limit)) as PostRow[];
    for (const r of rows) taken.add(r.id);
    return rows;
  };
  const unseen = viewer ? ` AND NOT ${SEEN_SQL}` : '';
  const me = viewer ? [viewer] : [];

  // Phase 0 — only on the "N new posts" pill's refresh (`since`): the posts it
  // announced, newest first, ahead of everything else. The phases below share
  // what's left of the 20.
  const phase0: PostRow[] =
    since !== undefined
      ? await pick(
          `${unseen}${viewer ? ' AND p.user_id <> ?' : ''} AND ${PUBLISHED_AT_SQL} > ?`,
          [...me, ...me, since],
          `${PUBLISHED_AT_SQL} DESC, p.id DESC`,
          FEED_BATCH,
        )
      : [];
  const room = FEED_BATCH - phase0.length;

  // Phase 1 — followed accounts (and the viewer's own new posts).
  const phase1: PostRow[] = viewer
    ? await pick(
        `${unseen} AND (p.user_id = ? OR ${FOLLOWS_AUTHOR_SQL})`,
        [viewer, viewer, viewer],
        'p.created_at DESC, p.id DESC',
        Math.min(PHASE1_MAX, room),
      )
    : [];

  // Phase 2 — the top Trending hashtags. A thin tag leaves its share to the others.
  const tags = (await trendingTags()).slice(0, TRENDING_TAGS).map((t) => t.tag);
  const notOwn = viewer ? ' AND p.user_id <> ?' : '';
  const tagged = (tagSql: string) => `${unseen}${notOwn} AND EXISTS (SELECT 1 FROM post_hashtags h WHERE h.post_id = p.id AND ${tagSql})`;
  const phase2: PostRow[] = [];
  const phase2Target = Math.min(PHASE2_TARGET, room - phase1.length);
  const quotas = trendingQuotas(tags.length, phase2Target);
  for (let i = 0; i < tags.length; i++) {
    phase2.push(...(await pick(tagged('h.tag = ?'), [...me, ...me, tags[i]], 'random()', quotas[i])));
  }
  if (tags.length) {
    phase2.push(...(await pick(tagged('h.tag = ANY (?::text[])'), [...me, ...me, tags], 'random()', phase2Target - phase2.length)));
  }

  // Phase 3 gets the remaining slots. Of those slots at most 40% may go to
  // videos; a slot no non-video post can fill stays empty rather than going to
  // a video. The later fills below reuse the same slots and the same budget.
  const phase3Slots = room - phase1.length - phase2.length;
  const videoBudget = videoCap(phase3Slots);
  let videosUsed = 0;
  const mixed: PostRow[] = [];
  const pickMixed = async (extra: string, params: unknown[]): Promise<PostRow[]> => {
    const slots = phase3Slots - mixed.length;
    if (slots <= 0) return [];
    const videos: PostRow[] = textOnly
      ? []
      : await pick(`${extra} AND ${VIDEO_SQL}`, params, 'random()', Math.min(slots, videoBudget - videosUsed));
    videosUsed += videos.length;
    const others = await pick(`${extra} AND NOT ${VIDEO_SQL}`, params, 'random()', slots - videos.length);
    const got = [...videos, ...others];
    mixed.push(...got);
    return got;
  };

  // Phase 3 — random unseen posts from accounts the viewer doesn't follow.
  const notFollowed = viewer ? ` AND p.user_id <> ? AND NOT ${FOLLOWS_AUTHOR_SQL}` : '';
  await pickMixed(`${unseen}${notFollowed}`, [...me, ...me, ...me]);
  // Still short: any unseen post left over (followed beyond 5, trending beyond 10)…
  if (viewer) await pickMixed(unseen, me);
  // …and only then posts already seen.
  const older: PostRow[] = viewer ? await pickMixed(` AND ${SEEN_SQL}`, me) : [];

  const fresh = mixed.filter((p) => !older.includes(p));
  return [...phase0, ...phase1, ...shuffle(phase2), ...shuffle(fresh), ...shuffle(older)];
}

/**
 * Videos stream cursor, `vf2|<json>` base64url. The stream is a run of
 * passes: the videos the viewer hadn't seen when the pass began (`u`), then
 * the ones they had (`s`; logged out, the only kind, over every video), then
 * a new lap of both with a new seed — it never ends.
 *   s  the lap's seed, which orders its passes
 *   m  the pass: 'u' (unseen) or 's' (seen, or every video when logged out)
 *   t  when the pass began (epoch ms): it holds the videos of that instant
 *   i  how far into the pass the stream is
 *   d  videos just served when the pass began: they go last in it
 *   c  signed in: unseen videos that went live after this instant come before
 *      any more rewatches
 *   x  the last {@link RECENT_VIDEOS} videos served, oldest first
 *   a  authors of the last ≤3 videos served
 * A `vf|` cursor (before 2026-10-02) carries only s, m and a: its pass starts over.
 */
type VideoCursor = { s: string; m: 'u' | 's'; t: number; i?: number; d?: string[]; c?: number; x?: string[]; a?: string[] };

const RECENT_VIDEOS = 20;
/** When a post went live: its scheduled instant, or when it was posted. */
const PUBLISHED_AT_SQL = 'GREATEST(p.created_at, COALESCE(p.scheduled_at, 0))';

function encodeVideoCursor(c: VideoCursor): string {
  return Buffer.from(`vf2|${JSON.stringify(c)}`, 'utf8').toString('base64url');
}

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');

function decodeVideoCursor(raw: string | undefined, now: number): VideoCursor | null {
  if (!raw) return null;
  try {
    const s = Buffer.from(raw, 'base64url').toString('utf8');
    const c = JSON.parse(s.slice(s.indexOf('|') + 1)) as Partial<VideoCursor> | null;
    if (!c || typeof c.s !== 'string' || (c.m !== 'u' && c.m !== 's')) return null;
    const a = isStrings(c.a) ? c.a.slice(-3) : [];
    // Its keyset belongs to the old order, so the pass starts over.
    if (s.startsWith('vf|')) return { s: c.s, m: c.m, t: now, c: now, a };
    if (!s.startsWith('vf2|') || typeof c.t !== 'number') return null;
    return {
      s: c.s,
      m: c.m,
      t: c.t,
      ...(Number.isInteger(c.i) && c.i! > 0 ? { i: c.i } : {}),
      ...(isStrings(c.d) ? { d: c.d.slice(-RECENT_VIDEOS) } : {}),
      ...(typeof c.c === 'number' ? { c: c.c } : {}),
      x: isStrings(c.x) ? c.x.slice(-RECENT_VIDEOS) : [],
      a,
    };
  } catch {
    return null;
  }
}

/**
 * A pass, in order: every video of its kind the viewer could see at `t`
 * (videos posted or watched since don't reshuffle what's still to come).
 *
 * The SQL spreads each account's videos evenly through the pass: an
 * account's r-th of n videos sits at (r − 1 + offset) / n, the offset random
 * per account and the order of its videos random too (both from the seed),
 * so a big account comes round more often but never in a clump. The videos
 * in `d` go last, the most recently served last of all. Then
 * {@link scatterByAuthor} settles whatever is still side by side: the same
 * account plays twice in a row only once nobody else's video is left.
 *
 * ponytail: the whole pass is read and ordered for every page — fine for the
 * hundreds of videos there are; past tens of thousands, cache the order per
 * seed instead.
 */
async function passOrder(
  pass: VideoCursor,
  viewer: string | null,
  base: { where: string; params: unknown[] },
): Promise<{ id: string; user_id: string }[]> {
  const seen = viewer
    ? ` AND ${pass.m === 'u' ? 'NOT ' : ''}EXISTS (SELECT 1 FROM post_impressions i WHERE i.user_id = ? AND i.post_id = p.id AND i.ts <= ?)`
    : '';
  const rows = (await getDb()
    .prepare(
      `SELECT p.id, p.user_id FROM posts p
        WHERE ${base.where} AND ${VIDEO_SQL} AND ${PUBLISHED_AT_SQL} <= ?${seen}
        ORDER BY (row_number() OVER (PARTITION BY p.user_id ORDER BY md5(? || p.id), p.id) - 1
                   + ('x' || substr(md5(? || p.user_id), 1, 8))::bit(32)::bigint / 4294967296.0)
                 / count(*) OVER (PARTITION BY p.user_id), p.id`,
    )
    .all(...base.params, pass.t, ...(viewer ? [viewer, pass.t] : []), pass.s, pass.s)) as { id: string; user_id: string }[];
  const last = new Map((pass.d ?? []).map((id, n) => [id, n + 1]));
  const ordered = [...rows.filter((r) => !last.has(r.id)), ...rows.filter((r) => last.has(r.id)).sort((p, q) => last.get(p.id)! - last.get(q.id)!)];
  return scatterByAuthor(ordered, [], 3, (r) => (last.has(r.id) ? 1 : 0));
}

/** Unseen videos that went live after `since`, oldest first. */
async function freshVideos(
  viewer: string,
  base: { where: string; params: unknown[] },
  since: number,
  skip: string[],
  limit: number,
): Promise<(PostRow & { published_at: number })[]> {
  return (await getDb()
    .prepare(
      `SELECT p.*, ${PUBLISHED_AT_SQL} AS published_at FROM posts p
        WHERE ${base.where} AND ${VIDEO_SQL} AND NOT ${SEEN_SQL}
          AND ${PUBLISHED_AT_SQL} > ? AND NOT (p.id = ANY (?::text[]))
        ORDER BY published_at, p.id
        LIMIT ?`,
    )
    .all(...base.params, viewer, since, skip, limit)) as (PostRow & { published_at: number })[];
}

/**
 * The Videos section: an endless stream, not a batch (client spec 2026-09-30).
 * Videos the viewer hasn't watched come first, then the ones they have, then
 * the stream goes round again — see {@link VideoCursor} for the passes. The
 * same account never plays twice in a row while anyone else's video is left,
 * and where the mix allows not within 3, across pages too.
 */
async function videoFeed(
  q: { cursor?: string; limit: number; seed?: string; muted?: string },
  viewer: string | null,
): Promise<{ rows: PostRow[]; nextCursor: string | null }> {
  const now = Date.now();
  const base = await feedBase(viewer, q.muted);
  const cur = decodeVideoCursor(q.cursor, now);
  const recent = cur?.x ?? [];
  // The page's videos, one list per pass (and one for fresh uploads), in order.
  const batches: string[][] = [];
  const onPage = () => batches.flat();
  // A pass that begins now puts what was just on screen last.
  const begin = (seed: string, m: 'u' | 's', c?: number): VideoCursor => ({
    s: seed,
    m,
    t: now,
    d: [...recent, ...onPage()].slice(-RECENT_VIDEOS),
    ...(c !== undefined ? { c } : {}),
  });
  const newLap = (seed = randomBytes(8).toString('hex')) => begin(seed, viewer ? 'u' : 's', viewer ? now : undefined);
  let pass: VideoCursor = cur ? { s: cur.s, m: cur.m, t: cur.t, i: cur.i, d: cur.d, c: cur.c } : newLap(q.seed);

  let freshChecked = false;
  for (let passes = 0; onPage().length < q.limit && passes < 4; passes++) {
    // Rewatching: anything unseen that went live since `c` comes first.
    if (viewer && pass.m === 's' && !freshChecked) {
      freshChecked = true;
      const want = q.limit - onPage().length;
      const fresh = await freshVideos(viewer, base, pass.c ?? pass.t, [...recent, ...onPage()], want);
      if (fresh.length) batches.push(fresh.map((r) => r.id));
      pass.c = fresh.length === want ? fresh[fresh.length - 1].published_at : now;
      if (onPage().length >= q.limit) break;
    }
    const want = q.limit - onPage().length;
    const order = await passOrder(pass, viewer, base);
    const taken = new Set(onPage());
    const batch: string[] = [];
    let i = pass.i ?? 0;
    for (; i < order.length && batch.length < want; i++) if (!taken.has(order[i].id)) batch.push(order[i].id);
    if (batch.length) batches.push(batch);
    if (batch.length === want) {
      pass.i = i;
      break;
    }
    // This pass is used up and the next begins now: after the unseen, the
    // seen; after those, a new lap.
    pass = pass.m === 'u' ? begin(pass.s, 's', pass.c) : newLap();
  }
  const ids = onPage();
  if (!ids.length) return { rows: [], nextCursor: null };

  const byId = new Map(
    ((await getDb().prepare('SELECT p.* FROM posts p WHERE p.id = ANY (?::text[])').all(ids)) as PostRow[]).map((r) => [r.id, r]),
  );
  // Each pass is in order already: this only keeps an account apart where two
  // lists (or the previous page) meet. One list at a time, so the unseen stay
  // ahead of the rewatches.
  const rows: PostRow[] = [];
  const authors = [...(cur?.a ?? [])];
  for (const batch of batches) {
    const lot = batch.map((id) => byId.get(id)).filter((r): r is PostRow => !!r);
    for (const r of scatterByAuthor(lot, authors.slice(-1), 1)) {
      rows.push(r);
      authors.push(r.user_id);
    }
  }
  const x = [...recent, ...rows.map((r) => r.id)].slice(-RECENT_VIDEOS);
  return { rows, nextCursor: encodeVideoCursor({ ...pass, x, a: authors.slice(-3) }) };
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
    { name: string; username: string; avatar: string | null; subscriptionTier: string; isBot: number; isVerified: number }
  >();
  if (userIds.length === 0) return map;
  const ph = userIds.map(() => '?').join(',');
  const rows = (await getDb()
    .prepare(`SELECT id, name, username, avatar_url, subscription_tier, is_bot, is_verified FROM users WHERE id IN (${ph})`)
    .all(...userIds)) as {
    id: string;
    name: string;
    username: string;
    avatar_url: string | null;
    subscription_tier: string;
    is_bot: number;
    is_verified: number;
  }[];
  for (const r of rows)
    map.set(r.id, {
      name: r.name,
      username: r.username,
      avatar: r.avatar_url,
      subscriptionTier: r.subscription_tier,
      isBot: r.is_bot,
      isVerified: r.is_verified,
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

    /**
     * Section 3: `post_created.is_first_post` drives the admin's "First post"
     * trigger and the funnel step of the same name.
     *
     * Asked BEFORE the insert, or it is never true. A deleted first post still
     * counts as having posted, so this looks at every row the author has ever
     * written rather than the live ones.
     */
    const hasPostedBefore = await db
      .prepare('SELECT 1 AS x FROM posts WHERE user_id = ? LIMIT 1')
      .get(userId);

    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO posts (id, user_id, content, media_json, media_meta_json, media_type, hashtags_json, club_id, thread_id, parent_id, is_thread_head, reply_permission, created_at, scheduled_at, poll_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        userId,
        body.content,
        JSON.stringify(body.media),
        // Media spec §2. Trimmed to the media it describes, so a client that
        // sends a longer array cannot smuggle entries for items that are not
        // there; a shorter one stays short and reads as "unknown" per item.
        JSON.stringify((body.mediaMeta ?? []).slice(0, body.media.length)),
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

    // After the transaction commits (section 4.1). `type` follows the stored
    // media_type, with a quote post taking precedence because that is the
    // distinction the funnel cares about.
    const mentions = extractMentionHandles(body.content);
    // No 'quote' branch: this backend has no quote-post field on create, so
    // the catalogue's quote value is unreachable until one exists.
    const postType =
      body.mediaType === 'video' ? 'video' : body.mediaType === 'image' ? 'image' : 'text';
    trackServer(
      'post_created',
      userId,
      {
        post_id: id,
        type: postType,
        is_thread: !!body.threadId || !!body.isThreadHead,
        hashtag_count: hashtags.length,
        mention_count: mentions.length,
        is_first_post: !hasPostedBefore,
      },
      req,
    );
    // One event per mentioned user (section 7.2), and never the text itself.
    for (const handle of mentions) {
      const mentioned = (await db
        .prepare('SELECT id FROM users WHERE username = ? AND deleted_at IS NULL')
        .get(handle)) as { id: string } | undefined;
      if (mentioned && mentioned.id !== userId) {
        trackServer(
          'user_mentioned',
          userId,
          { source_type: 'post', source_id: id, mentioned_user_id: mentioned.id },
          req,
        );
      }
    }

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
    const createdRow = (await db.prepare('SELECT created_at FROM posts WHERE id = ?').get(id)) as
      | { created_at: number }
      | undefined;
    const deletedAt = Date.now();
    await db.prepare('UPDATE posts SET deleted_at = ? WHERE id = ?').run(deletedAt, id);
    trackServer(
      'post_deleted',
      userId,
      // How long it survived, which is what the funnel cares about - a post
      // deleted in 30 seconds is a different signal from one deleted a month on.
      { post_id: id, age_min: createdRow ? Math.round((deletedAt - createdRow.created_at) / 60000) : 0 },
      req,
    );
    return { ok: true };
  });

  /**
   * `GET /feed` — two different shapes behind one endpoint (client spec
   * 2026-09-30):
   *
   *  - Social (no `contentType`, or `social`): ONE batch of at most 20 posts
   *    the viewer hasn't seen — followed → trending → random — see
   *    {@link socialBatch}. No pagination: `nextCursor` is always null and the
   *    client refreshes for the next batch. A cursor from an older client that
   *    was mid-scroll just ends its list.
   *  - Videos (`contentType=video`): an endless stream, unwatched first, never
   *    the same account twice in a row — see {@link videoFeed}.
   *
   * Thread continuations never appear as standalone items — only the head
   * does; the rest render on the head's post page (client 2026-08-18).
   */
  app.get('/feed', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, FeedQuery);
    const viewer = tryCurrentUserId(req);
    if (q.contentType === 'video') {
      const { rows, nextCursor } = await videoFeed(q, viewer);
      return { posts: await decoratePosts(rows, viewer), nextCursor };
    }
    if (q.cursor) return { posts: [], nextCursor: null };
    // `servedAt` is the server's clock, for the client's next `GET /feed/new`.
    const servedAt = Date.now();
    const rows = await socialBatch(viewer, q.contentType === 'social', q.since, q.muted);
    return { posts: await decoratePosts(rows, viewer), nextCursor: null, servedAt };
  });

  /**
   * The "N new posts" pill (client spec 2026-10-03, like Twitter's): how many
   * posts the viewer hasn't seen went live after `since` — when their feed was
   * served — and up to three of their authors for the pill's avatars. Their own
   * posts don't count. A tap refreshes with the same `since`, which puts these
   * posts first. Clients ask every 2 minutes and when the feed comes back into
   * view.
   */
  app.get('/feed/new', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, NewPostsQuery);
    const viewer = tryCurrentUserId(req);
    const base = await feedBase(viewer);
    const where = q.contentType === 'social' ? `${base.where} AND NOT ${VIDEO_SQL}` : base.where;
    const rows = (await getDb()
      .prepare(
        `SELECT p.user_id FROM posts p
          WHERE ${where} AND ${PUBLISHED_AT_SQL} > ?${viewer ? ` AND p.user_id <> ? AND NOT ${SEEN_SQL}` : ''}
          ORDER BY ${PUBLISHED_AT_SQL} DESC, p.id DESC
          LIMIT 100`,
      )
      .all(...base.params, q.since, ...(viewer ? [viewer, viewer] : []))) as { user_id: string }[];
    const authorIds = [...new Set(rows.map((r) => r.user_id))].slice(0, 3);
    const authors = authorIds.length
      ? ((await getDb().prepare('SELECT * FROM users WHERE id = ANY (?::text[])').all(authorIds)) as UserRow[])
          .sort((a, b) => authorIds.indexOf(a.id) - authorIds.indexOf(b.id))
          .map((u) => ({ id: u.id, name: u.name, username: u.username, avatar: u.avatar_url ?? null }))
      : [];
    return { count: rows.length, authors };
  });

  app.get('/feed/following', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, FeedQuery);
    const cur = decodeCursor(q.cursor);
    const params: unknown[] = [me];
    let where = `p.deleted_at IS NULL AND p.club_id IS NULL AND f.follower_id = ? AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND ${MEDIA_LIVE_SQL}`;
    const patterns = await mutedWordPatterns(me, 'posts', q.muted);
    if (patterns.length > 0) {
      where += ' AND NOT (p.content ILIKE ANY (?::text[]))';
      params.push(patterns);
    }
    if (q.contentType === 'video') where += ` AND ${VIDEO_SQL}`;
    else if (q.contentType === 'social') where += ` AND NOT ${VIDEO_SQL}`;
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
         WHERE p.deleted_at IS NULL AND p.club_id IS NULL AND p.created_at >= ? AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND ${THREAD_HEAD_SQL} AND ${MEDIA_LIVE_SQL}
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

  /**
   * A hashtag's posts, newest first. `:tag` may name several — a curated Search
   * card's "#Delhi #Jantarmantar" — and a post with ANY of them counts, once;
   * case is ignored (`hashtagQueryTags`).
   */
  app.get('/posts/by-hashtag/:tag', { preHandler: optionalUser }, async (req) => {
    const { tag } = parseParams(req, HashtagParam);
    const q = parseQuery(req, Cursor);
    const tags = hashtagQueryTags(tag);
    if (!tags.length) return { posts: [] };
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM posts p
          WHERE EXISTS (SELECT 1 FROM post_hashtags h WHERE h.post_id = p.id AND h.tag = ANY (?::text[]))
            AND p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND ${THREAD_HEAD_SQL}
            AND ${MEDIA_LIVE_SQL}
          ORDER BY p.created_at DESC LIMIT ?`,
      )
      .all(tags, q.limit)) as PostRow[];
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
      AND ${MEDIA_LIVE_SQL} AND EXISTS (SELECT 1 FROM post_hashtags h WHERE h.post_id = p.id AND h.tag = ANY (?::text[]))`;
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
      trackServer('report_submitted', me, { target_type: 'post', reason: body.reason }, req);
    }
    return { ok: true };
  });
};

export default routes;
