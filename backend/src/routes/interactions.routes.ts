import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { v3Enabled } from '../lib/notifications/engine.js';
import { renderOrEmpty } from '../lib/notifications/render.js';
import { formatName } from '../lib/notifications/render.js';
import { trackServer } from '../lib/analytics/track.js';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { NotFound } from '../lib/errors.js';
import { parseBody, parseParams, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { notifyEngagement } from '../lib/engagementPush.js';

const ShareBody = z.object({ channel: z.string().max(40).optional() }).strict();

async function notifyAuthor(
  postId: string,
  actorId: string,
  type: 'like' | 'repost',
) {
  const db = getDb();
  const post = (await db.prepare('SELECT user_id, content FROM posts WHERE id = ?').get(postId)) as
    | { user_id: string; content: string }
    | undefined;
  if (!post || post.user_id === actorId) return;
  const me = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(actorId)) as
    | { name: string; username: string; avatar_url: string | null }
    | undefined;
  const notificationId = makeId('ntf');
  await db.prepare(
    `INSERT INTO notifications (id, user_id, actor_id, type, post_id, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    notificationId,
    post.user_id,
    actorId,
    type,
    postId,
    JSON.stringify({
      userName: me?.name,
      userHandle: me?.username,
      userAvatar: me?.avatar_url,
      postPreview: post.content.slice(0, 240),
    }),
    Date.now(),
  );
  // Batched, capped push (lib/engagementPush.ts) — the notifications row
  // above is unconditional, this is best-effort and subject to the copy
  // deck v2 frequency caps.
  const name = me?.name ?? 'Someone';
  // The v3 engine sends this type from its own trigger. Firing both would
  // push the same event twice during the rollout, so the v2 path runs
  // only while the engine is off.
  if (!v3Enabled()) {
    void notifyEngagement(post.user_id, type, postId, {
      title: renderOrEmpty(type === 'like' ? 'post_like' : 'post_repost', 'B', { name: formatName(name) }).title,
      body: renderOrEmpty(type === 'like' ? 'post_like' : 'post_repost', 'B', {
        name: formatName(name),
      }).body,
      actorId,
      notificationId,
    });
  }
}

async function ensurePost(id: string): Promise<{ authorId: string }> {
  // Returns the author because every tracked interaction event carries
  // `author_id`, and this query already has the row in hand.
  const r = (await getDb()
    .prepare('SELECT user_id FROM posts WHERE id = ? AND deleted_at IS NULL')
    .get(id)) as { user_id: string } | undefined;
  if (!r) throw NotFound('post not found');
  return { authorId: r.user_id };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/posts/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { authorId } = await ensurePost(id);
    const db = getDb();
    const exists = await db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(id, userId);
    if (!exists) {
      await db.prepare('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
      await notifyAuthor(id, userId, 'like');
      // Only on a real state change: re-liking an already-liked post is a
      // no-op and must not emit a second event.
      trackServer('post_liked', userId, { post_id: id, author_id: authorId }, req);
    }
    return { isLiked: true };
  });

  app.delete('/posts/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { authorId } = await ensurePost(id);
    await getDb().prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(id, userId);
    trackServer('post_unliked', userId, { post_id: id, author_id: authorId }, req);
    return { isLiked: false };
  });

  app.post('/posts/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await ensurePost(id);
    await getDb()
      .prepare('INSERT INTO post_saves (post_id, user_id, saved_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
      .run(id, userId, Date.now());
    trackServer('post_saved', userId, { post_id: id }, req);
    return { isSaved: true };
  });

  app.delete('/posts/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await getDb().prepare('DELETE FROM post_saves WHERE post_id = ? AND user_id = ?').run(id, userId);
    return { isSaved: false };
  });

  app.post('/posts/:id/repost', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { authorId } = await ensurePost(id);
    const db = getDb();
    const exists = await db.prepare('SELECT 1 FROM post_reposts WHERE post_id = ? AND user_id = ?').get(id, userId);
    if (!exists) {
      await db.prepare('INSERT INTO post_reposts (post_id, user_id, created_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
      await notifyAuthor(id, userId, 'repost');
      trackServer('post_reposted', userId, { post_id: id, author_id: authorId }, req);
    }
    return { isReposted: true };
  });

  app.delete('/posts/:id/repost', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { authorId } = await ensurePost(id);
    await getDb().prepare('DELETE FROM post_reposts WHERE post_id = ? AND user_id = ?').run(id, userId);
    trackServer('post_unreposted', userId, { post_id: id, author_id: authorId }, req);
    return { isReposted: false };
  });

  app.post('/posts/:id/share', { preHandler: optionalUser, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const userId = tryCurrentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, ShareBody);
    await ensurePost(id);
    await getDb()
      .prepare('INSERT INTO post_shares (post_id, user_id, channel, created_at) VALUES (?, ?, ?, ?)')
      .run(id, userId, body.channel ?? null, Date.now());
    return { ok: true };
  });

  /**
   * One impression arrives per post scrolled past, and a dropped one brings a
   * seen post back into the feeds, so the allowance is per account: many
   * phones share one carrier-NAT address. Logged out, it is per address. A
   * preHandler, so `optionalUser` has named the caller first; loopback stays
   * exempt as it is from the global limit.
   */
  const impressionLimit = {
    max: 300,
    timeWindow: '1 minute',
    hook: 'preHandler' as const,
    keyGenerator: (req: FastifyRequest) => {
      const userId = tryCurrentUserId(req);
      return userId ? `user:${userId}` : req.ip;
    },
    allowList: (req: FastifyRequest) => req.ip === '127.0.0.1',
  };
  app.post('/posts/:id/impression', { preHandler: optionalUser, config: { rateLimit: impressionLimit } }, async (req) => {
    const userId = tryCurrentUserId(req);
    const { id } = parseParams(req, IdParam);
    await ensurePost(id);
    await getDb().prepare('INSERT INTO post_impressions (post_id, user_id, ts) VALUES (?, ?, ?)').run(id, userId, Date.now());
    return { ok: true };
  });
};

export default routes;
