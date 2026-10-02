import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { BadRequest, Forbidden, NotFound } from '../lib/errors.js';
import { parseParams } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { publicUser, type UserRow } from '../lib/serializers.js';
import { pushTo } from '../lib/pushNotify.js';
import { notifyEngagement } from '../lib/engagementPush.js';
import { hasBlockedViewer } from '../lib/blocks.js';
import { activeUserSql } from '../lib/accountStatus.js';

const UserIdParam = z.object({ userId: z.string().min(1).max(128) }).strict();

/**
 * A private account's follower/following lists are visible only to the account
 * itself and its approved followers. Blocked viewers never see them. These
 * routes were previously unauthenticated and fully public.
 */
async function ensureListVisible(ownerId: string, viewerId: string | null) {
  const db = getDb();
  const owner = (await db.prepare('SELECT id, is_private FROM users WHERE id = ?').get(ownerId)) as
    | { id: string; is_private: number }
    | undefined;
  if (!owner) throw NotFound('user not found');
  if (viewerId === ownerId) return;
  if (await hasBlockedViewer(ownerId, viewerId)) throw Forbidden('not available');
  if (!owner.is_private) return;
  const follows = viewerId
    ? await db.prepare('SELECT 1 AS ok FROM follows WHERE follower_id = ? AND followed_id = ?').get(viewerId, ownerId)
    : null;
  if (!follows) throw Forbidden('this account is private');
}

async function userExtras(userId: string) {
  const db = getDb();
  return {
    followers: ((await db.prepare('SELECT COUNT(*) AS c FROM follows WHERE followed_id = ?').get(userId)) as { c: number }).c,
    following: ((await db.prepare('SELECT COUNT(*) AS c FROM follows WHERE follower_id = ?').get(userId)) as { c: number }).c,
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
    const target = (await db.prepare('SELECT id, name, username, avatar_url, is_private FROM users WHERE id = ?').get(userId)) as
      | { id: string; name: string; username: string; avatar_url: string | null; is_private: number }
      | undefined;
    if (!target) throw NotFound('user not found');

    const existed = await db
      .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followed_id = ?')
      .get(me, userId);
    if (existed) {
      reply.code(200);
      return { ok: true, isFollowing: true, pending: false };
    }

    const meRow = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(me)) as
      | { name: string; username: string; avatar_url: string | null }
      | undefined;
    const payload = JSON.stringify({ userName: meRow?.name, userHandle: meRow?.username, userAvatar: meRow?.avatar_url });

    // Private target → hold a pending request (kept out of `follows` so existing
    // follower counts/feeds are unaffected until the owner approves).
    if (target.is_private) {
      await db.prepare('INSERT INTO follow_requests (requester_id, target_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(me, userId, Date.now());
      await db.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, payload_json, created_at)
         VALUES (?, ?, ?, 'follow_request', ?, ?)`,
      ).run(makeId('ntf'), userId, me, payload, Date.now());
      void pushTo(userId, { title: meRow?.name ?? 'Someone', body: 'requested to follow you', type: 'follow_request', actorId: me });
      reply.code(201);
      return { ok: true, isFollowing: false, pending: true };
    }

    // Public target → instant follow.
    await db.prepare('INSERT INTO follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)').run(me, userId, Date.now());
    const notificationId = makeId('ntf');
    await db.prepare(
      `INSERT INTO notifications (id, user_id, actor_id, type, payload_json, created_at)
       VALUES (?, ?, ?, 'follow', ?, ?)`,
    ).run(notificationId, userId, me, payload, Date.now());
    void notifyEngagement(userId, 'follow', 'follow', {
      title: `${meRow?.name ?? 'Someone'} started following you`,
      body: 'Nayaa fan mila. Follow back optional, no pressure.',
      actorId: me,
      notificationId,
    });
    reply.code(201);
    return { ok: true, isFollowing: true, pending: false };
  });

  // GET /follows/requests — pending requests TO the signed-in user.
  app.get('/follows/requests', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const rows = (await getDb()
      .prepare(
        `SELECT u.* , fr.created_at AS requested_at
           FROM follow_requests fr JOIN users u ON u.id = fr.requester_id
          WHERE fr.target_id = ? ORDER BY fr.created_at DESC`,
      )
      .all(me)) as (UserRow & { requested_at: number })[];
    return { requests: rows.map((r) => ({ ...publicUser(r), requestedAt: r.requested_at })) };
  });

  // POST /follows/:userId/accept — approve a pending request FROM :userId.
  app.post('/follows/:userId/accept', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    const db = getDb();
    const pending = await db.prepare('SELECT 1 FROM follow_requests WHERE requester_id = ? AND target_id = ?').get(userId, me);
    if (!pending) throw NotFound('no pending request');
    await db.prepare('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?').run(userId, me);
    await db.prepare('INSERT INTO follows (follower_id, followed_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(userId, me, Date.now());
    const meRow = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(me)) as
      | { name: string; username: string; avatar_url: string | null } | undefined;
    await db.prepare(
      `INSERT INTO notifications (id, user_id, actor_id, type, payload_json, created_at)
       VALUES (?, ?, ?, 'follow_accepted', ?, ?)`,
    ).run(makeId('ntf'), userId, me, JSON.stringify({ userName: meRow?.name, userHandle: meRow?.username, userAvatar: meRow?.avatar_url }), Date.now());
    void pushTo(userId, { title: meRow?.name ?? 'Someone', body: 'accepted your follow request', type: 'follow_accepted', actorId: me });
    return { ok: true };
  });

  // POST /follows/:userId/decline — reject a pending request FROM :userId.
  app.post('/follows/:userId/decline', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    await getDb().prepare('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?').run(userId, me);
    return { ok: true };
  });

  app.delete('/follows/:userId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    await getDb().prepare('DELETE FROM follows WHERE follower_id = ? AND followed_id = ?').run(me, userId);
    return { ok: true, isFollowing: false };
  });

  /**
   * Remove a FOLLOWER — the mirror of unfollow. `userId` is the person who
   * follows me; this drops their follow of my account. Works for private and
   * public, individual and company accounts alike.
   */
  app.delete('/follows/followers/:userId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    await getDb().prepare('DELETE FROM follows WHERE follower_id = ? AND followed_id = ?').run(userId, me);
    return { ok: true, removed: true };
  });

  // Deactivated and pending-deletion accounts are left out, as they are from
  // the follower / following counts on the profile: the list matches its
  // number, and nobody taps through to an account that's gone.
  app.get('/users/:userId/followers', { preHandler: optionalUser }, async (req) => {
    const { userId } = parseParams(req, UserIdParam);
    await ensureListVisible(userId, tryCurrentUserId(req));
    const rows = (await getDb()
      .prepare(
        `SELECT u.* FROM follows f JOIN users u ON u.id = f.follower_id
          WHERE f.followed_id = ? AND ${activeUserSql('u')} ORDER BY f.created_at DESC LIMIT 200`,
      )
      .all(userId)) as UserRow[];
    return { users: await Promise.all(rows.map(async (r) => publicUser(r, await userExtras(r.id)))) };
  });

  app.get('/users/:userId/following', { preHandler: optionalUser }, async (req) => {
    const { userId } = parseParams(req, UserIdParam);
    await ensureListVisible(userId, tryCurrentUserId(req));
    const rows = (await getDb()
      .prepare(
        `SELECT u.* FROM follows f JOIN users u ON u.id = f.followed_id
          WHERE f.follower_id = ? AND ${activeUserSql('u')} ORDER BY f.created_at DESC LIMIT 200`,
      )
      .all(userId)) as UserRow[];
    return { users: await Promise.all(rows.map(async (r) => publicUser(r, await userExtras(r.id)))) };
  });
};

export default routes;
