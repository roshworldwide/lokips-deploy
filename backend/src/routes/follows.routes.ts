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
    const target = db.prepare('SELECT id, name, username, avatar_url, is_private FROM users WHERE id = ?').get(userId) as
      | { id: string; name: string; username: string; avatar_url: string | null; is_private: number }
      | undefined;
    if (!target) throw NotFound('user not found');

    const existed = db
      .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followed_id = ?')
      .get(me, userId);
    if (existed) {
      reply.code(200);
      return { ok: true, isFollowing: true, pending: false };
    }

    const meRow = db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(me) as
      | { name: string; username: string; avatar_url: string | null }
      | undefined;
    const payload = JSON.stringify({ userName: meRow?.name, userHandle: meRow?.username, userAvatar: meRow?.avatar_url });

    // Private target → hold a pending request (kept out of `follows` so existing
    // follower counts/feeds are unaffected until the owner approves).
    if (target.is_private) {
      db.prepare('INSERT OR IGNORE INTO follow_requests (requester_id, target_id, created_at) VALUES (?, ?, ?)').run(me, userId, Date.now());
      db.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, payload_json, created_at)
         VALUES (?, ?, ?, 'follow_request', ?, ?)`,
      ).run(makeId('ntf'), userId, me, payload, Date.now());
      void pushTo(userId, { title: meRow?.name ?? 'Someone', body: 'requested to follow you', type: 'follow_request', actorId: me });
      reply.code(201);
      return { ok: true, isFollowing: false, pending: true };
    }

    // Public target → instant follow.
    db.prepare('INSERT INTO follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)').run(me, userId, Date.now());
    db.prepare(
      `INSERT INTO notifications (id, user_id, actor_id, type, payload_json, created_at)
       VALUES (?, ?, ?, 'follow', ?, ?)`,
    ).run(makeId('ntf'), userId, me, payload, Date.now());
    void pushTo(userId, { title: meRow?.name ?? 'Someone', body: 'started following you', type: 'follow', actorId: me });
    reply.code(201);
    return { ok: true, isFollowing: true, pending: false };
  });

  // GET /follows/requests — pending requests TO the signed-in user.
  app.get('/follows/requests', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const rows = getDb()
      .prepare(
        `SELECT u.* , fr.created_at AS requested_at
           FROM follow_requests fr JOIN users u ON u.id = fr.requester_id
          WHERE fr.target_id = ? ORDER BY fr.created_at DESC`,
      )
      .all(me) as (UserRow & { requested_at: number })[];
    return { requests: rows.map((r) => ({ ...publicUser(r), requestedAt: r.requested_at })) };
  });

  // POST /follows/:userId/accept — approve a pending request FROM :userId.
  app.post('/follows/:userId/accept', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    const db = getDb();
    const pending = db.prepare('SELECT 1 FROM follow_requests WHERE requester_id = ? AND target_id = ?').get(userId, me);
    if (!pending) throw NotFound('no pending request');
    db.prepare('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?').run(userId, me);
    db.prepare('INSERT OR IGNORE INTO follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)').run(userId, me, Date.now());
    const meRow = db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(me) as
      | { name: string; username: string; avatar_url: string | null } | undefined;
    db.prepare(
      `INSERT INTO notifications (id, user_id, actor_id, type, payload_json, created_at)
       VALUES (?, ?, ?, 'follow_accepted', ?, ?)`,
    ).run(makeId('ntf'), userId, me, JSON.stringify({ userName: meRow?.name, userHandle: meRow?.username, userAvatar: meRow?.avatar_url }), Date.now());
    return { ok: true };
  });

  // POST /follows/:userId/decline — reject a pending request FROM :userId.
  app.post('/follows/:userId/decline', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    getDb().prepare('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?').run(userId, me);
    return { ok: true };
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
