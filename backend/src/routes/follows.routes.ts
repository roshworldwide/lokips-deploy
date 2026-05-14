import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { BadRequest, NotFound } from '../lib/errors.js';
import { parseParams } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { publicUser, type UserRow } from '../lib/serializers.js';
import { pushTo } from '../lib/pushNotify.js';

const UserIdParam = z.object({ userId: z.string().min(1).max(128) }).strict();

function userExtras(userId: string) {
  const db = getDb();
  return {
    followers: (db.prepare('SELECT COUNT(*) AS c FROM follows WHERE followed_id = ?').get(userId) as { c: number }).c,
    following: (db.prepare('SELECT COUNT(*) AS c FROM follows WHERE follower_id = ?').get(userId) as { c: number }).c,
    interests: [] as string[],
    followingList: [] as string[],
  };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/follows/:userId', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    if (userId === me) throw BadRequest('cannot follow yourself');
    const db = getDb();
    const target = db.prepare('SELECT id, name, username, avatar_url FROM users WHERE id = ?').get(userId) as
      | { id: string; name: string; username: string; avatar_url: string | null }
      | undefined;
    if (!target) throw NotFound('user not found');

    const existed = db
      .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followed_id = ?')
      .get(me, userId);
    if (!existed) {
      db.prepare('INSERT INTO follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)').run(me, userId, Date.now());
      const meRow = db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(me) as
        | { name: string; username: string; avatar_url: string | null }
        | undefined;
      db.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, payload_json, created_at)
         VALUES (?, ?, ?, 'follow', ?, ?)`,
      ).run(
        makeId('ntf'),
        userId,
        me,
        JSON.stringify({ userName: meRow?.name, userHandle: meRow?.username, userAvatar: meRow?.avatar_url }),
        Date.now(),
      );
      // Fire-and-forget APNs push to the followed user.
      void pushTo(userId, {
        title: meRow?.name ?? 'Someone',
        body: 'started following you',
        type: 'follow',
        actorId: me,
      });
    }
    reply.code(existed ? 200 : 201);
    return { ok: true, isFollowing: true };
  });

  app.delete('/follows/:userId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    getDb().prepare('DELETE FROM follows WHERE follower_id = ? AND followed_id = ?').run(me, userId);
    return { ok: true, isFollowing: false };
  });

  app.get('/users/:userId/followers', async (req) => {
    const { userId } = parseParams(req, UserIdParam);
    const rows = getDb()
      .prepare(
        `SELECT u.* FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.followed_id = ? ORDER BY f.created_at DESC LIMIT 200`,
      )
      .all(userId) as UserRow[];
    return { users: rows.map((r) => publicUser(r, userExtras(r.id))) };
  });

  app.get('/users/:userId/following', async (req) => {
    const { userId } = parseParams(req, UserIdParam);
    const rows = getDb()
      .prepare(
        `SELECT u.* FROM follows f JOIN users u ON u.id = f.followed_id WHERE f.follower_id = ? ORDER BY f.created_at DESC LIMIT 200`,
      )
      .all(userId) as UserRow[];
    return { users: rows.map((r) => publicUser(r, userExtras(r.id))) };
  });
};

export default routes;
