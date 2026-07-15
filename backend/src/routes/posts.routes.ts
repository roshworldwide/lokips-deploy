import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, Cursor, IdParam } from '../lib/validate.js';
import { decodeCursor, encodeCursor, makeId } from '../lib/paginate.js';
import { extractHashtags, publicPost, type PostRow } from '../lib/serializers.js';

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
  })
  .strict();

const HashtagParam = z.object({ tag: z.string().min(1).max(60) }).strict();
const ByUserParam = z.object({ userId: z.string().min(1).max(128) }).strict();

type Counts = { likes: number; reposts: number; comments: number; shares: number; impressions: number };

async function loadCounts(postIds: string[]): Promise<Map<string, Counts>> {
  const out = new Map<string, Counts>();
  if (postIds.length === 0) return out;
  const db = getDb();
  for (const id of postIds) out.set(id, { likes: 0, reposts: 0, comments: 0, shares: 0, impressions: 0 });
  // Read the denormalized counters maintained by triggers (one query instead of
  // five GROUP BY scans per page). Signature unchanged for callers.
  const ph = postIds.map(() => '?').join(',');
  const rows = (await db
    .prepare(
      `SELECT id, likes_count, reposts_count, replies_count, shares_count, impressions_count
         FROM posts WHERE id IN (${ph})`,
    )
    .all(...postIds)) as {
    id: string;
    likes_count: number;
    reposts_count: number;
    replies_count: number;
    shares_count: number;
    impressions_count: number;
  }[];
  for (const r of rows) {
    out.set(r.id, {
      likes: r.likes_count,
      reposts: r.reposts_count,
      comments: r.replies_count,
      shares: r.shares_count,
      impressions: r.impressions_count,
    });
  }
  return out;
}

async function loadAuthors(userIds: string[]) {
  const map = new Map<
    string,
    { name: string; username: string; avatar: string | null; openToWork: boolean; isHiring: boolean; subscriptionTier: string }
  >();
  if (userIds.length === 0) return map;
  const ph = userIds.map(() => '?').join(',');
  const rows = (await getDb()
    .prepare(`SELECT id, name, username, avatar_url, open_to_work, is_hiring, subscription_tier FROM users WHERE id IN (${ph})`)
    .all(...userIds)) as {
    id: string;
    name: string;
    username: string;
    avatar_url: string | null;
    open_to_work: number;
    is_hiring: number;
    subscription_tier: string;
  }[];
  for (const r of rows)
    map.set(r.id, {
      name: r.name,
      username: r.username,
      avatar: r.avatar_url,
      openToWork: !!r.open_to_work,
      isHiring: !!r.is_hiring,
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

export async function decoratePosts(rows: PostRow[], viewerId: string | null) {
  const ids = rows.map((r) => r.id);
  const counts = await loadCounts(ids);
  const authors = await loadAuthors([...new Set(rows.map((r) => r.user_id))]);
  const state = await loadViewerState(viewerId, ids);
  return rows.map((r) =>
    publicPost(
      r,
      authors.get(r.user_id) ?? null,
      counts.get(r.id) ?? { likes: 0, reposts: 0, comments: 0, shares: 0, impressions: 0 },
      state.get(r.id) ?? { isLiked: false, isReposted: false, isSaved: false },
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
      const member = await db.prepare("SELECT 1 FROM club_members WHERE club_id = ? AND user_id = ? AND status = 'active'").get(body.clubId, userId);
      if (!member) throw Forbidden('not a club member');
    }

    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO posts (id, user_id, content, media_json, media_type, hashtags_json, club_id, thread_id, parent_id, is_thread_head, reply_permission, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        now,
      );
      const insTag = db.prepare('INSERT INTO post_hashtags (post_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING');
      for (const t of hashtags) await insTag.run(id, t);
    })();

    const row = (await db.prepare('SELECT * FROM posts WHERE id = ?').get(id)) as PostRow;
    reply.code(201);
    return { post: (await decoratePosts([row], userId))[0] };
  });

  app.get('/posts/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL').get(id)) as PostRow | undefined;
    if (!row) throw NotFound('post not found');
    return { post: (await decoratePosts([row], tryCurrentUserId(req)))[0] };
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
    const q = parseQuery(req, Cursor);
    const cur = decodeCursor(q.cursor);
    const viewer = tryCurrentUserId(req);
    const params: unknown[] = [];
    let where = 'deleted_at IS NULL AND club_id IS NULL';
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

  app.get('/feed/following', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, Cursor);
    const cur = decodeCursor(q.cursor);
    const params: unknown[] = [me];
    let where = 'p.deleted_at IS NULL AND p.club_id IS NULL AND f.follower_id = ?';
    if (cur) {
      where += ' AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM posts p JOIN follows f ON f.followed_id = p.user_id
         WHERE ${where} ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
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
         WHERE p.deleted_at IS NULL AND p.club_id IS NULL AND p.created_at >= ?
         ORDER BY score DESC, p.created_at DESC LIMIT ?`,
      )
      .all(since, q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, tryCurrentUserId(req)) };
  });

  app.get('/posts/by-user/:userId', { preHandler: optionalUser }, async (req) => {
    const { userId } = parseParams(req, ByUserParam);
    const q = parseQuery(req, Cursor);
    const cur = decodeCursor(q.cursor);
    const params: unknown[] = [userId];
    let where = 'user_id = ? AND deleted_at IS NULL AND club_id IS NULL';
    if (cur) {
      where += ' AND (created_at < ? OR (created_at = ? AND id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(`SELECT * FROM posts WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ?`)
      .all(...params, q.limit)) as PostRow[];
    const next = rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    return { posts: await decoratePosts(rows, tryCurrentUserId(req)), nextCursor: next };
  });

  // Posts a user has reposted (web Profile "Reposts" tab). Ordered by repost time.
  app.get('/posts/reposts-by-user/:userId', { preHandler: optionalUser }, async (req) => {
    const { userId } = parseParams(req, ByUserParam);
    const q = parseQuery(req, Cursor);
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM post_reposts r
           JOIN posts p ON p.id = r.post_id
          WHERE r.user_id = ? AND p.deleted_at IS NULL AND p.club_id IS NULL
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
          WHERE h.tag = ? AND p.deleted_at IS NULL AND p.club_id IS NULL
          ORDER BY p.created_at DESC LIMIT ?`,
      )
      .all(tag.toLowerCase(), q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, tryCurrentUserId(req)) };
  });

  app.get('/posts/saved', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, Cursor);
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM posts p JOIN post_saves s ON s.post_id = p.id
         WHERE s.user_id = ? AND p.deleted_at IS NULL ORDER BY s.saved_at DESC LIMIT ?`,
      )
      .all(me, q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, me) };
  });
};

export default routes;
