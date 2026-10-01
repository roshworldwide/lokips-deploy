import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { NotFound } from '../lib/errors.js';
import { clientIp } from '../lib/clientIp.js';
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
  void notifyEngagement(post.user_id, type, postId, {
    title: type === 'like' ? `${name} liked your post 🤙` : `${name} reposted you 🔥`,
    body:
      type === 'like'
        ? 'Post chal raha hai. Dekh le kya bola tune.'
        : 'Post aage badh raha hai. Reach thodi expand ho gayi.',
    actorId,
    notificationId,
  });
}

async function ensurePost(id: string) {
  const r = await getDb().prepare('SELECT 1 FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!r) throw NotFound('post not found');
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/posts/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await ensurePost(id);
    const db = getDb();
    const exists = await db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(id, userId);
    if (!exists) {
      await db.prepare('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
      await notifyAuthor(id, userId, 'like');
    }
    return { isLiked: true };
  });

  app.delete('/posts/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await getDb().prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(id, userId);
    return { isLiked: false };
  });

  app.post('/posts/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await ensurePost(id);
    await getDb()
      .prepare('INSERT INTO post_saves (post_id, user_id, saved_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
      .run(id, userId, Date.now());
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
    await ensurePost(id);
    const db = getDb();
    const exists = await db.prepare('SELECT 1 FROM post_reposts WHERE post_id = ? AND user_id = ?').get(id, userId);
    if (!exists) {
      await db.prepare('INSERT INTO post_reposts (post_id, user_id, created_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
      await notifyAuthor(id, userId, 'repost');
    }
    return { isReposted: true };
  });

  app.delete('/posts/:id/repost', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await getDb().prepare('DELETE FROM post_reposts WHERE post_id = ? AND user_id = ?').run(id, userId);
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
   * "This post was on screen." GET /feed builds on these — a post with one is
   * viewed and drops out of the viewer's feed — and the apps send them
   * fire-and-forget, so a 429 here quietly brings seen posts back. Hence a
   * limit per account rather than per address (carrier-grade NAT puts many
   * viewers behind one), roomy enough for a fast scroller; logged out, per
   * address. It runs after optionalUser so the account is known.
   */
  const impressionLimit = {
    max: 300,
    timeWindow: '1 minute',
    hook: 'preHandler' as const,
    keyGenerator: (req: FastifyRequest) => {
      const userId = tryCurrentUserId(req);
      return userId ? `user:${userId}` : clientIp(req);
    },
    // Loopback stays exempt, as in the global limiter (server.ts).
    allowList: (req: FastifyRequest) => clientIp(req) === '127.0.0.1',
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
