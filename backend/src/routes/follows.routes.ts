import type { FastifyPluginAsync } from 'fastify';
import { v3Enabled } from '../lib/notifications/engine.js';
import { trackServer } from '../lib/analytics/track.js';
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
import { followerCount } from '../lib/follows.js';
import { noteFriendProgress } from '../lib/refer.js';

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
  /**
   * Follow (public account) or request to follow (private account).
   *
   * Idempotent and race-safe: a double tap, a retry, or eight parallel calls
   * end in one follow / one request, and only the call whose INSERT actually
   * created the row writes the notification and sends the push. (The insert
   * used to be a check-then-insert: concurrent calls 500'd on the primary key,
   * and every repeat on a private account re-notified its owner.) 201 when
   * this call created something, 200 when it was already in place.
   *
   * `followers` is the target's count after the call, counted exactly as the
   * profile counts it, so a client shows this number instead of adding one
   * locally — the local +1 is what double-counted after a refresh (B7).
   */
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
      return { ok: true, isFollowing: true, pending: false, followers: await followerCount(userId) };
    }

    const meRow = (await db.prepare('SELECT name, username, avatar_url, invited_by_user_id FROM users WHERE id = ?').get(me)) as
      | { name: string; username: string; avatar_url: string | null; invited_by_user_id: string | null }
      | undefined;
    const payload = JSON.stringify({ userName: meRow?.name, userHandle: meRow?.username, userAvatar: meRow?.avatar_url });

    // Private target → hold a pending request (kept out of `follows` so existing
    // follower counts/feeds are unaffected until the owner approves).
    if (target.is_private) {
      const requested = await db
        .prepare(
          `INSERT INTO follow_requests (requester_id, target_id, created_at) VALUES (?, ?, ?)
           ON CONFLICT DO NOTHING RETURNING 1 AS ok`,
        )
        .get(me, userId, Date.now());
      if (requested) {
        await db.prepare(
          `INSERT INTO notifications (id, user_id, actor_id, type, payload_json, created_at)
           VALUES (?, ?, ?, 'follow_request', ?, ?)`,
        ).run(makeId('ntf'), userId, me, payload, Date.now());
        void pushTo(userId, { title: meRow?.name ?? 'Someone', body: 'requested to follow you', type: 'follow_request', actorId: me });
      }
      reply.code(requested ? 201 : 200);
      return { ok: true, isFollowing: false, pending: true, followers: await followerCount(userId) };
    }

    // Public target → instant follow.
    const followed = await db
      .prepare(
        `INSERT INTO follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)
         ON CONFLICT DO NOTHING RETURNING 1 AS ok`,
      )
      .get(me, userId, Date.now());
    if (followed) {
      // Only a follow of the person who invited them means anything here.
      if (meRow?.invited_by_user_id === userId) void noteFriendProgress(me, 'followed');
      const notificationId = makeId('ntf');
      await db.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, payload_json, created_at)
         VALUES (?, ?, ?, 'follow', ?, ?)`,
      ).run(notificationId, userId, me, payload, Date.now());
      // The v3 engine sends this type from its own trigger. Firing both would
      // push the same event twice during the rollout, so the v2 path runs
      // only while the engine is off.
      if (!v3Enabled()) {
        void notifyEngagement(userId, 'follow', 'follow', {
          title: `${meRow?.name ?? 'Someone'} started following you`,
          body: 'Nayaa fan mila. Follow back optional, no pressure.',
          actorId: me,
          notificationId,
        });
      }
      // Only when a row was actually inserted: re-following someone you
      // already follow returns 200 and must not emit a second event.
      trackServer('user_followed', me, { target_user_id: userId, source: 'other' }, req);
    }
    reply.code(followed ? 201 : 200);
    return { ok: true, isFollowing: true, pending: false, followers: await followerCount(userId) };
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
    // The follow row is created here, not when the request was sent, so this
    // is where a private account's follow is counted. The follower is the
    // requester, not the person tapping accept.
    trackServer('user_followed', userId, { target_user_id: me, source: 'profile' }, req);
    return { ok: true };
  });

  // POST /follows/:userId/decline — reject a pending request FROM :userId.
  app.post('/follows/:userId/decline', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    await getDb().prepare('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?').run(userId, me);
    return { ok: true };
  });

  /**
   * Unfollow — and, for a private account, withdraw a pending request (the
   * "Requested" button's undo). The request's notification goes with it, so
   * the owner isn't left with an Accept button for a request that no longer
   * exists, and a later re-request doesn't stack a second one beside it.
   */
  app.delete('/follows/:userId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    const db = getDb();
    await db.transaction(async () => {
      await db.prepare('DELETE FROM follows WHERE follower_id = ? AND followed_id = ?').run(me, userId);
      const withdrawn = await db
        .prepare('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ? RETURNING 1 AS ok')
        .get(me, userId);
      if (withdrawn) {
        await db
          .prepare(`DELETE FROM notifications WHERE user_id = ? AND actor_id = ? AND type = 'follow_request'`)
          .run(userId, me);
      }
    })();
    // After commit, per section 4.1. A withdrawn request never produced a
    // user_followed, so this may be the only event in that pair - which is
    // correct: nothing was ever followed.
    trackServer('user_unfollowed', me, { target_user_id: userId }, req);
    return { ok: true, isFollowing: false, pending: false, followers: await followerCount(userId) };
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
