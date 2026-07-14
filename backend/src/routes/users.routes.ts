import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { NotFound, Forbidden, Unauthorized } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery } from '../lib/validate.js';
import { publicUser, type UserRow } from '../lib/serializers.js';
import { revokeAllSessions } from '../lib/sessions.js';

const UpdateMeBody = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    bio: z.string().max(500).optional(),
    avatar: z.string().url().max(2048).nullable().optional(),
    banner: z.string().url().max(2048).nullable().optional(),
    tagline: z.string().max(160).nullable().optional(),
    industry: z.string().max(80).nullable().optional(),
    companySize: z.string().max(40).nullable().optional(),
    country: z.string().max(80).nullable().optional(),
    city: z.string().max(80).nullable().optional(),
    description: z.string().max(2000).nullable().optional(),
    currentRole: z.string().max(120).nullable().optional(),
    professionalCompany: z.string().max(120).nullable().optional(),
    companyLink: z.string().url().max(2048).nullable().optional(),
    website: z.string().url().max(2048).nullable().optional(),
    location: z.string().max(120).nullable().optional(),
    phone: z.string().max(40).nullable().optional(),
    phoneVerified: z.boolean().optional(),
    openToWork: z.boolean().optional(),
    isHiring: z.boolean().optional(),
    isPrivate: z.boolean().optional(),
    allowMessages: z.boolean().optional(),
    interests: z.array(z.string().min(1).max(60)).max(50).optional(),
  })
  .strict();

const SearchQuery = z.object({ q: z.string().trim().min(1).max(80), limit: z.coerce.number().int().min(1).max(50).default(20) }).strict();
const UsernameParam = z.object({ username: z.string().min(1).max(60) }).strict();
const IdParam = z.object({ id: z.string().min(1).max(128) }).strict();

const COL_MAP: Record<string, string> = {
  name: 'name',
  bio: 'bio',
  avatar: 'avatar_url',
  banner: 'banner_url',
  tagline: 'tagline',
  industry: 'industry',
  companySize: 'company_size',
  country: 'country',
  city: 'city',
  description: 'description',
  currentRole: '"current_role"',
  professionalCompany: 'professional_company',
  companyLink: 'company_link',
  website: 'website',
  location: 'location',
  phone: 'phone',
  // phoneVerified intentionally NOT mapped: phone_verified can only be set via
  // the OTP flow (POST /auth/phone-verify/confirm). Clients may still send the
  // field (older iOS builds) — it is accepted by the schema but ignored here.
  openToWork: 'open_to_work',
  isHiring: 'is_hiring',
  isPrivate: 'is_private',
  allowMessages: 'allow_messages',
};

async function loadExtras(userId: string) {
  const db = getDb();
  return {
    followers: ((await db.prepare('SELECT COUNT(*) AS c FROM follows WHERE followed_id = ?').get(userId)) as { c: number }).c,
    following: ((await db.prepare('SELECT COUNT(*) AS c FROM follows WHERE follower_id = ?').get(userId)) as { c: number }).c,
    interests: ((await db.prepare('SELECT interest FROM user_interests WHERE user_id = ?').all(userId)) as { interest: string }[]).map(
      (r) => r.interest,
    ),
    followingList: ((await db.prepare('SELECT followed_id AS id FROM follows WHERE follower_id = ?').all(userId)) as { id: string }[]).map(
      (r) => r.id,
    ),
  };
}

const routes: FastifyPluginAsync = async (app) => {
  app.get('/search', async (req) => {
    const q = parseQuery(req, SearchQuery);
    const like = `%${q.q.replace(/[%_]/g, '')}%`;
    const rows = (await getDb()
      .prepare(
        `SELECT * FROM users
         WHERE username ILIKE ? OR name ILIKE ?
         ORDER BY is_verified DESC, name ASC
         LIMIT ?`,
      )
      .all(like, like, q.limit)) as UserRow[];
    return { users: await Promise.all(rows.map(async (r) => publicUser(r, await loadExtras(r.id)))) };
  });

  app.patch('/me', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, UpdateMeBody);
    const db = getDb();

    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [key, val] of Object.entries(body)) {
      if (key === 'interests') continue;
      const col = COL_MAP[key];
      if (!col) continue;
      sets.push(`${col} = ?`);
      vals.push(typeof val === 'boolean' ? (val ? 1 : 0) : val);
    }
    await db.transaction(async () => {
      if (sets.length > 0) {
        sets.push('updated_at = ?');
        vals.push(Date.now());
        await db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals, userId);
      }
      if (body.interests) {
        await db.prepare('DELETE FROM user_interests WHERE user_id = ?').run(userId);
        const ins = db.prepare('INSERT INTO user_interests (user_id, interest) VALUES (?, ?) ON CONFLICT DO NOTHING');
        for (const i of body.interests) await ins.run(userId, i);
      }
    })();
    const row = (await db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) as UserRow;
    return { user: publicUser(row, await loadExtras(userId)) };
  });

  // DELETE /users/me — account deletion (Apple Guideline 5.1.1(v)).
  // Soft-delete: keep the row (posts/replies reference user_id) but stamp
  // deleted_at, anonymize PII, free the email/username, and revoke all sessions
  // so every device is signed out and the credentials can't log back in.
  app.delete('/me', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const db = getDb();
    const now = Date.now();
    await db.prepare(
      `UPDATE users
         SET deleted_at = ?, name = 'Deleted account', bio = '',
             email = ?, username = ?, avatar_url = NULL, banner_url = NULL,
             phone = NULL, phone_verified = 0, is_verified = 0, updated_at = ?
       WHERE id = ?`,
    ).run(now, `deleted+${userId}@deleted.lokips`, `deleted_${userId}`, now, userId);
    await revokeAllSessions(userId);
    reply.code(204);
  });

  app.post('/me/verify', { preHandler: requireUser }, async (req) => {
    // Verified badge is a PAID perk — only non-free subscription tiers may
    // self-grant it (premium subscriptions become paid-gated in Phase 3).
    const userId = currentUserId(req);
    const db = getDb();
    const u = (await db.prepare('SELECT subscription_tier FROM users WHERE id = ?').get(userId)) as
      | { subscription_tier: string }
      | undefined;
    if (!u) throw Unauthorized('account no longer exists');
    if (u.subscription_tier === 'free') {
      throw Forbidden('the verified badge requires a paid plan — upgrade in Premium first');
    }
    const now = Date.now();
    await db.prepare('UPDATE users SET is_verified = 1, verified_at = ?, updated_at = ? WHERE id = ?').run(now, now, userId);
    const row = (await db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) as UserRow;
    return { user: publicUser(row, await loadExtras(userId)) };
  });

  app.get('/:id/profile-views', { preHandler: requireUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const me = currentUserId(req);
    if (id !== me) throw Forbidden('cannot view others’ profile views');
    const rows = (await getDb()
      .prepare(
        `SELECT pv.ts, u.id, u.name, u.username, u.avatar_url
         FROM profile_views pv LEFT JOIN users u ON u.id = pv.viewer_id
         WHERE pv.viewed_id = ? ORDER BY pv.ts DESC LIMIT 100`,
      )
      .all(id)) as { ts: number; id: string | null; name: string | null; username: string | null; avatar_url: string | null }[];
    return {
      views: rows.map((r) => ({
        ts: r.ts,
        viewer: r.id ? { id: r.id, name: r.name, username: r.username, avatar: r.avatar_url } : null,
      })),
    };
  });

  // Last route: by username. Placed last so it doesn't shadow `/search`, `/me`, `/:id/profile-views`.
  app.get('/:username', { preHandler: optionalUser }, async (req) => {
    const { username } = parseParams(req, UsernameParam);
    const db = getDb();
    const row = (await db.prepare('SELECT * FROM users WHERE username = ?').get(username)) as UserRow | undefined;
    if (!row) throw NotFound('user not found');

    const viewer = tryCurrentUserId(req);
    if (viewer && viewer !== row.id) {
      // Cap to at most one recorded view per viewer/viewed per hour.
      const now = Date.now();
      const oneHourAgo = now - 1000 * 60 * 60;
      await db.prepare(
        `INSERT INTO profile_views (viewer_id, viewed_id, ts)
           SELECT ?, ?, ?
           WHERE NOT EXISTS (
             SELECT 1 FROM profile_views WHERE viewer_id = ? AND viewed_id = ? AND ts > ?
           )`,
      ).run(viewer, row.id, now, viewer, row.id, oneHourAgo);
    }
    return { user: publicUser(row, await loadExtras(row.id)) };
  });
};

export default routes;
