import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, Cursor, IdParam } from '../lib/validate.js';
import { decodeCursor, decodeFeedCursor, encodeCursor, encodeFeedCursor, makeId } from '../lib/paginate.js';
import { extractHashtags, publicPost, safeParse, type PostRow } from '../lib/serializers.js';
import { hiddenUserIds, isBlockedEitherWay } from '../lib/blocks.js';
import { hiddenAccountIds } from '../lib/accountStatus.js';

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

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
    poll: z.array(z.string().trim().min(1).max(80)).min(2).max(4).optional(),
    clubId: z.string().min(1).max(128).optional(),
    threadId: z.string().min(1).max(128).optional(),
    parentId: z.string().min(1).max(128).optional(),
    isThreadHead: z.boolean().default(true),
    replyPermission: z.enum(['everyone', 'following', 'mentioned', 'verified']).default('everyone'),
    scheduledAt: ScheduledAt.nullish(),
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
    scheduledAt: ScheduledAt.nullish(),
  })
  .strict();

const HashtagParam = z.object({ tag: z.string().min(1).max(60) }).strict();

const PollVoteBody = z.object({ optionIndex: z.number().int().min(0).max(3) }).strict();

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

const FeedQuery = Cursor.extend({
  contentType: z.enum(['social', 'video']).optional(),
  seed: z.string().min(1).max(64).optional(),
}).strict();

const ReportPostBody = z
  .object({
    reason: z.string().trim().min(1).max(120),
    details: z.string().trim().max(2000).optional(),
  })
  .strict();

export function publishedSql(alias?: string): string {
  const p = alias ? `${alias}.` : '';
  return `(${p}scheduled_at IS NULL OR ${p}scheduled_at <= (EXTRACT(EPOCH FROM now()) * 1000)::bigint)`;
}

const VIDEO_SQL = `(COALESCE(p.media_type, '') = 'video' OR COALESCE(p.media_json, '') ~* '\\.(mp4|mov|m4v|webm|avi)')`;
const THREAD_HEAD_SQL = "(p.thread_id IS NULL OR p.is_thread_head = 1)";

type InterleavePos = { createdAt?: number; h?: string; id: string };
type InterleaveCursor = Record<string, InterleavePos | string | undefined> & { s?: string };

function encodeInterleaveCursor(pos: InterleaveCursor): string {
  return Buffer.from(`v2|${JSON.stringify(pos)}`, 'utf8').toString('base64url');
}

function decodeInterleaveCursor(raw?: string): InterleaveCursor | null {
  if (!raw) return null;
  try {
    const s = Buffer.from(raw, 'base64url').toString('utf8');
    if (!s.startsWith('v2|')) return null;
    const parsed = JSON.parse(s.slice(3)) as InterleaveCursor;
    return typeof parsed === 'object' && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}

export function interestTokens(interests: string[]): string[] {
  const out = new Set<string>();
  for (const raw of interests) {
    const lower = raw.trim().toLowerCase();
    if (!lower) continue;
    out.add(lower);
    const squashed = lower.replace(/[^a-z0-9]/g, '');
    if (squashed) out.add(squashed);
    for (const w of lower.split(/[^a-z0-9]+/)) if (w.length >= 3) out.add(w);
  }
  return [...out];
}

async function loadInterestTokens(userId: string): Promise<string[]> {
  const rows = (await getDb().prepare('SELECT interest FROM user_interests WHERE user_id = ?').all(userId)) as {
    interest: string;
  }[];
  return interestTokens(rows.map((r) => r.interest));
}

type Counts = { likes: number; reposts: number; comments: number; shares: number; impressions: number };

async function loadCounts(postIds: string[]): Promise<Map<string, Counts>> {
  const out = new Map<string, Counts>();
  if (postIds.length === 0) return out;
  const db = getDb();
  for (const id of postIds) out.set(id, { likes: 0, reposts: 0, comments: 0, shares: 0, impressions: 0 });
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
    { name: string; username: string; avatar: string | null; subscriptionTier: string }
  >();
  if (userIds.length === 0) return map;
  const ph = userIds.map(() => '?').join(',');
  const rows = (await getDb()
    .prepare(`SELECT id, name, username, avatar_url, subscription_tier FROM users WHERE id IN (${ph})`)
    .all(...userIds)) as {
    id: string;
    name: string;
    username: string;
    avatar_url: string | null;
    subscription_tier: string;
  }[];
  for (const r of rows)
    map.set(r.id, {
      name: r.name,
      username: r.username,
      avatar: r.avatar_url,
      subscriptionTier: r.subscription_tier,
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

async function loadPolls(
  rows: PostRow[],
  viewerId: string | null,
): Promise<Map<string, { options: string[]; votes: number[]; totalVotes: number; myVote: number | null }>> {
  const out = new Map<string, { options: string[]; votes: number[]; totalVotes: number; myVote: number | null }>();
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
    .prepare(`SELECT post_id, option_index, COUNT(*)::int AS n FROM post_poll_votes WHERE post_id IN (${ph}) GROUP BY post_id, option_index`)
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
  const hidden = await hiddenUserIds(viewerId);
  if (hidden.size > 0) rows = rows.filter((r) => !hidden.has(r.user_id));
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
  app.post('/posts', { preHandler: requireUser, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreatePostBody);
    const id = makeId('pst');
    const now = Date.now();
    const hashtags = extractHashtags(body.content);
    const db = getDb();

    if (body.clubId) {
      const member = await db.prepare("SELECT 1 FROM club_members WHERE club_id = ? AND user_id = ? AND status = 'active'").get(body.clubId, userId);
      if (!member) throw Forbidden('not a club member');
    }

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
    if (row.scheduled_at && row.scheduled_at > Date.now() && row.user_id !== viewer) throw NotFound('post not found');
    if (await isBlockedEitherWay(viewer, row.user_id)) throw NotFound('post not found');
    return { post: (await decoratePosts([row], viewer))[0] };
  });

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
    let where = `(p.id = ? OR p.thread_id = ?) AND p.deleted_at IS NULL AND ${publishedSql('p')}`;
    if (viewer) {
      where = `(p.id = ? OR p.thread_id = ?) AND p.deleted_at IS NULL AND (${publishedSql('p')} OR p.user_id = ?)`;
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

  app.get('/feed', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, FeedQuery);
    const viewer = tryCurrentUserId(req);

    const base = ['p.deleted_at IS NULL', 'p.club_id IS NULL', publishedSql('p'), THREAD_HEAD_SQL];
    if (q.contentType === 'video') base.push(VIDEO_SQL);
    else if (q.contentType === 'social') base.push(`NOT ${VIDEO_SQL}`);
    const muteParams: unknown[] = [];
    if (viewer) {
      base.push('NOT EXISTS (SELECT 1 FROM user_mutes mu WHERE mu.muter_id = ? AND mu.muted_id = p.user_id)');
      muteParams.push(viewer);
    }

    const TRENDING_SQL = `(p.created_at > ? AND EXISTS (SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id))`;
    const trendingSince = Date.now() - 7 * 24 * 60 * 60 * 1000;

    const tierParams: unknown[] = [];
    let tierSql: string;
    if (viewer) {
      const tokens = await loadInterestTokens(viewer);
      tierParams.push(viewer, viewer, tokens, trendingSince);
      tierSql = `CASE
            WHEN p.user_id = ? THEN 0
            WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followed_id = p.user_id) THEN 0
            WHEN EXISTS (
              SELECT 1 FROM post_hashtags h
               WHERE h.post_id = p.id AND h.tag = ANY (?::text[])
            ) THEN 1
            WHEN ${TRENDING_SQL} THEN 2
            ELSE 3
          END`;
    } else {
      tierParams.push(trendingSince);
      tierSql = `CASE WHEN ${TRENDING_SQL} THEN 2 ELSE 3 END`;
    }

    const legacyCur = q.cursor && !decodeInterleaveCursor(q.cursor) ? decodeFeedCursor(q.cursor) : null;
    if (legacyCur) {
      const params: unknown[] = [...tierParams, ...muteParams];
      let outer: string;
      if (legacyCur.tier !== null) {
        outer =
          '(ranked.feed_tier > ? OR (ranked.feed_tier = ? AND (ranked.created_at < ? OR (ranked.created_at = ? AND ranked.id < ?))))';
        params.push(legacyCur.tier, legacyCur.tier, legacyCur.createdAt, legacyCur.createdAt, legacyCur.id);
      } else {
        outer = '(ranked.created_at < ? OR (ranked.created_at = ? AND ranked.id < ?))';
        params.push(legacyCur.createdAt, legacyCur.createdAt, legacyCur.id);
      }
      const rows = (await getDb()
        .prepare(
          `SELECT * FROM (
               SELECT p.*, ${tierSql} AS feed_tier
                 FROM posts p
                WHERE ${base.join(' AND ')}
             ) ranked
            WHERE ${outer}
            ORDER BY ranked.feed_tier ASC, ranked.created_at DESC, ranked.id DESC
            LIMIT ?`,
        )
        .all(...params, q.limit)) as (PostRow & { feed_tier: number })[];
      const last = rows[rows.length - 1];
      const next = rows.length === q.limit ? encodeFeedCursor(Number(last.feed_tier), last.created_at, last.id) : null;
      return { posts: await decoratePosts(rows, viewer), nextCursor: next };
    }

    const cursorPos = decodeInterleaveCursor(q.cursor) ?? {};
    const seed = q.seed ?? (typeof cursorPos.s === 'string' ? cursorPos.s : undefined);
    const db = getDb();
    const tiers = viewer ? [0, 1, 2, 3] : [2, 3];

    type FeedRow = PostRow & { feed_tier: number; shuffle_key?: string };
    const pools = new Map<number, FeedRow[]>();
    await Promise.all(
      tiers.map(async (t) => {
        const shuffleSelect = seed ? 'md5(? || p.id) AS shuffle_key, ' : '';
        const params: unknown[] = seed
          ? [seed, ...tierParams, ...muteParams, t]
          : [...tierParams, ...muteParams, t];
        let keyset = 'TRUE';
        const pos = cursorPos[t] as InterleavePos | undefined;
        if (pos && seed && pos.h) {
          keyset = '(ranked.shuffle_key > ? OR (ranked.shuffle_key = ? AND ranked.id > ?))';
          params.push(pos.h, pos.h, pos.id);
        } else if (pos && !seed && pos.createdAt !== undefined) {
          keyset = '(ranked.created_at < ? OR (ranked.created_at = ? AND ranked.id < ?))';
          params.push(pos.createdAt, pos.createdAt, pos.id);
        }
        const order = seed
          ? 'ranked.shuffle_key ASC, ranked.id ASC'
          : 'ranked.created_at DESC, ranked.id DESC';
        const rows = (await db
          .prepare(
            `SELECT * FROM (
                 SELECT ${shuffleSelect}p.*, ${tierSql} AS feed_tier
                   FROM posts p
                  WHERE ${base.join(' AND ')}
               ) ranked
              WHERE ranked.feed_tier = ? AND ${keyset}
              ORDER BY ${order}
              LIMIT ?`,
          )
          .all(...params, q.limit)) as FeedRow[];
        pools.set(t, rows);
      }),
    );

    const BLOCK = 3;
    const idx = new Map<number, number>(tiers.map((t) => [t, 0]));
    const page: FeedRow[] = [];
    while (page.length < q.limit) {
      let progressed = false;
      for (const t of tiers) {
        const pool = pools.get(t)!;
        let i = idx.get(t)!;
        let took = 0;
        while (took < BLOCK && i < pool.length && page.length < q.limit) {
          page.push(pool[i]);
          i++;
          took++;
        }
        idx.set(t, i);
        if (took > 0) progressed = true;
        if (page.length >= q.limit) break;
      }
      if (!progressed) break;
    }

    const nextPos: InterleaveCursor = {};
    if (seed) nextPos.s = seed;
    let anyRemaining = false;
    for (const t of tiers) {
      const pool = pools.get(t)!;
      const consumed = idx.get(t)!;
      if (consumed > 0) {
        const lastRow = pool[consumed - 1];
        nextPos[t] = seed
          ? { h: lastRow.shuffle_key, id: lastRow.id }
          : { createdAt: lastRow.created_at, id: lastRow.id };
      } else if (cursorPos[t]) {
        nextPos[t] = cursorPos[t];
      }
      if (consumed < pool.length || pool.length === q.limit) anyRemaining = true;
    }
    const next = page.length === q.limit && anyRemaining ? encodeInterleaveCursor(nextPos) : null;
    return { posts: await decoratePosts(page, viewer), nextCursor: next };
  });

  app.get('/feed/following', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, FeedQuery);
    const cur = decodeCursor(q.cursor);
    const params: unknown[] = [me];
    let where = `p.deleted_at IS NULL AND p.club_id IS NULL AND f.follower_id = ? AND ${publishedSql('p')}`;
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
    const since = Date.now() - 1000 * 60 * 60 * 48;
    const rows = (await getDb()
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) * 1
              + (SELECT COUNT(*) FROM post_reposts r WHERE r.post_id = p.id) * 2
              + (SELECT COUNT(*) FROM replies   c WHERE c.post_id = p.id) * 3 AS score
         FROM posts p
         WHERE p.deleted_at IS NULL AND p.club_id IS NULL AND p.created_at >= ? AND ${publishedSql('p')} AND ${THREAD_HEAD_SQL}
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
    if (await isBlockedEitherWay(viewer, userId)) return { posts: [], nextCursor: null };
    const params: unknown[] = [userId];
    let where = 'user_id = ? AND deleted_at IS NULL AND club_id IS NULL';
    if (viewer !== userId) where += ` AND ${publishedSql()}`;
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

  app.get('/posts/reposts-by-user/:userId', { preHandler: optionalUser }, async (req) => {
    const { userId } = parseParams(req, ByUserParam);
    const q = parseQuery(req, Cursor);
    if (await isBlockedEitherWay(tryCurrentUserId(req), userId)) return { posts: [], nextCursor: null };
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM post_reposts r
           JOIN posts p ON p.id = r.post_id
          WHERE r.user_id = ? AND p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')}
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
          WHERE h.tag = ? AND p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${THREAD_HEAD_SQL}
          ORDER BY p.created_at DESC LIMIT ?`,
      )
      .all(tag.toLowerCase(), q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, tryCurrentUserId(req)) };
  });

  app.get('/posts/news', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, NewsQuery);
    const cur = decodeCursor(q.cursor);
    const viewer = tryCurrentUserId(req);
    const params: unknown[] = [NEWS_TAGS];
    let where = `p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${THREAD_HEAD_SQL}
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
         WHERE s.user_id = ? AND p.deleted_at IS NULL AND ${publishedSql('p')}
         ORDER BY s.saved_at DESC LIMIT ?`,
      )
      .all(me, q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, me) };
  });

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
    return { poll: { options, votes, totalVotes, myVote: optionIndex } };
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

  app.delete('/posts/:id/pin', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await getDb().prepare('UPDATE users SET pinned_post_id = NULL WHERE id = ? AND pinned_post_id = ?').run(me, id);
    return { ok: true, isPinned: false, pinnedPostId: null };
  });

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
