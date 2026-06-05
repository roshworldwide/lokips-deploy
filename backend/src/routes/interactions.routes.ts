import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { NotFound } from '../lib/errors.js';
import { parseBody, parseParams, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { pushTo } from '../lib/pushNotify.js';

const ShareBody = z.object({ channel: z.string().max(40).optional() }).strict();

function notifyAuthor(
  postId: string,
  actorId: string,
  type: 'like' | 'repost',
) {
  const db = getDb();
  const post = db.prepare('SELECT user_id, content FROM posts WHERE id = ?').get(postId) as
    | { user_id: string; content: string }
    | undefined;
  if (!post || post.user_id === actorId) return;
  const me = db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(actorId) as
    | { name: string; username: string; avatar_url: string | null }
    | undefined;
  db.prepare(
    `INSERT INTO notifications (id, user_id, actor_id, type, post_id, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    makeId('ntf'),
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
  // APNs push (no-op if APNS_* env not set).
  void pushTo(post.user_id, {
    title: me?.name ?? 'Someone',
    body: type === 'like' ? 'liked your post' : 'reposted your post',
    type,
    postId,
    actorId,
  });
}

function ensurePost(id: string) {
  const r = getDb().prepare('SELECT 1 FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!r) throw NotFound('post not found');
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/posts/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    ensurePost(id);
    const db = getDb();
    const exists = db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(id, userId);
    if (!exists) {
      db.prepare('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
      notifyAuthor(id, userId, 'like');
    }
    return { isLiked: true };
  });

  app.delete('/posts/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    getDb().prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(id, userId);
    return { isLiked: false };
  });

  app.post('/posts/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    ensurePost(id);
    getDb()
      .prepare('INSERT OR IGNORE INTO post_saves (post_id, user_id, saved_at) VALUES (?, ?, ?)')
      .run(id, userId, Date.now());
    return { isSaved: true };
  });

  app.delete('/posts/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    getDb().prepare('DELETE FROM post_saves WHERE post_id = ? AND user_id = ?').run(id, userId);
    return { isSaved: false };
  });

  app.post('/posts/:id/repost', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    ensurePost(id);
    const db = getDb();
    const exists = db.prepare('SELECT 1 FROM post_reposts WHERE post_id = ? AND user_id = ?').get(id, userId);
    if (!exists) {
      db.prepare('INSERT INTO post_reposts (post_id, user_id, created_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
      notifyAuthor(id, userId, 'repost');
    }
    return { isReposted: true };
  });

  app.delete('/posts/:id/repost', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    getDb().prepare('DELETE FROM post_reposts WHERE post_id = ? AND user_id = ?').run(id, userId);
    return { isReposted: false };
  });

  app.post('/posts/:id/share', { preHandler: optionalUser, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const userId = tryCurrentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, ShareBody);
    ensurePost(id);
    getDb()
      .prepare('INSERT INTO post_shares (post_id, user_id, channel, created_at) VALUES (?, ?, ?, ?)')
      .run(id, userId, body.channel ?? null, Date.now());
    return { ok: true };
  });

  app.post('/posts/:id/impression', { preHandler: optionalUser, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const userId = tryCurrentUserId(req);
    const { id } = parseParams(req, IdParam);
    ensurePost(id);
    getDb().prepare('INSERT INTO post_impressions (post_id, user_id, ts) VALUES (?, ?, ?)').run(id, userId, Date.now());
    return { ok: true };
  });
};

export default routes;
