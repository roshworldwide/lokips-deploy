import type { FastifyPluginAsync } from 'fastify';
import { trackServer } from '../lib/analytics/track.js';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { BadRequest, NotFound } from '../lib/errors.js';
import { parseParams } from '../lib/validate.js';
import { botBadge } from '../bots/badge.js';
import { stubBadges } from '../lib/serializers.js';

const UserIdParam = z.object({ userId: z.string().min(1).max(128) }).strict();

/**
 * Block / mute. A block is symmetric for visibility (see lib/blocks.ts) and also
 * severs messaging; a mute only silences notifications from that user.
 */
const routes: FastifyPluginAsync = async (app) => {
  // ── Blocks ────────────────────────────────────────────────────────────────
  app.get('/blocks', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const rows = (await getDb()
      .prepare(
        `SELECT u.id, u.name, u.username, u.avatar_url, u.is_bot, u.is_verified, u.subscription_tier, b.created_at
         FROM user_blocks b JOIN users u ON u.id = b.blocked_id
         WHERE b.blocker_id = ? ORDER BY b.created_at DESC`,
      )
      .all(me)) as {
      id: string; name: string; username: string; avatar_url: string | null; is_bot: number; is_verified: number; subscription_tier: string | null; created_at: number;
    }[];
    return {
      blocked: rows.map((r) => ({
        id: r.id,
        name: r.name,
        username: r.username,
        avatar: r.avatar_url,
        ...stubBadges(r),
        ...botBadge(r.is_bot),
        createdAt: r.created_at,
      })),
    };
  });

  app.post('/blocks/:userId', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    if (userId === me) throw BadRequest('cannot block yourself');
    const db = getDb();
    const target = await db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
    if (!target) throw NotFound('user not found');
    await db
      .prepare(
        `INSERT INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)
         ON CONFLICT (blocker_id, blocked_id) DO NOTHING`,
      )
      .run(me, userId, Date.now());
    // A block implies unfollow in both directions — a blocked user must not keep
    // receiving the blocker's posts through the follow graph.
    await db.prepare('DELETE FROM follows WHERE (follower_id = ? AND followed_id = ?) OR (follower_id = ? AND followed_id = ?)')
      .run(me, userId, userId, me);
    reply.code(201);
    trackServer('user_blocked', me, { target_user_id: userId }, req);
    return { ok: true, isBlocked: true };
  });

  app.delete('/blocks/:userId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    await getDb().prepare('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').run(me, userId);
    trackServer('user_unblocked', me, { target_user_id: userId }, req);
    return { ok: true, isBlocked: false };
  });

  // ── Mutes ─────────────────────────────────────────────────────────────────
  app.get('/mutes', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const rows = (await getDb()
      .prepare(
        `SELECT u.id, u.name, u.username, u.avatar_url, u.is_bot, u.is_verified, u.subscription_tier
         FROM user_mutes m JOIN users u ON u.id = m.muted_id
         WHERE m.muter_id = ? ORDER BY m.created_at DESC`,
      )
      .all(me)) as { id: string; name: string; username: string; avatar_url: string | null; is_bot: number; is_verified: number; subscription_tier: string | null }[];
    return {
      muted: rows.map((r) => ({
        id: r.id,
        name: r.name,
        username: r.username,
        avatar: r.avatar_url,
        ...stubBadges(r),
        ...botBadge(r.is_bot),
      })),
    };
  });

  app.post('/mutes/:userId', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    if (userId === me) throw BadRequest('cannot mute yourself');
    const db = getDb();
    const target = await db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
    if (!target) throw NotFound('user not found');
    await db
      .prepare(
        `INSERT INTO user_mutes (muter_id, muted_id, created_at) VALUES (?, ?, ?)
         ON CONFLICT (muter_id, muted_id) DO NOTHING`,
      )
      .run(me, userId, Date.now());
    reply.code(201);
    return { ok: true, isMuted: true };
  });

  app.delete('/mutes/:userId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    await getDb().prepare('DELETE FROM user_mutes WHERE muter_id = ? AND muted_id = ?').run(me, userId);
    return { ok: true, isMuted: false };
  });
};

export default routes;
