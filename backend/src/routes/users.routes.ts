import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { NotFound, Forbidden, Unauthorized } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery } from '../lib/validate.js';
import { publicUser, selfUser, type UserRow } from '../lib/serializers.js';
import { isHiddenStatus } from '../lib/accountStatus.js';
import { hasBlockedViewer } from '../lib/blocks.js';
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
    address: z.string().max(400).nullable().optional(),
    birthday: z.string().max(40).nullable().optional(),
    skills: z.array(z.string().min(1).max(60)).max(80).optional(),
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
    whoCanMessage: z.enum(['everyone', 'following', 'followers']).optional(),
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
  address: 'address',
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
  whoCanMessage: 'who_can_message',
  birthday: 'birthday',
  // `skills` is an array → serialized to skills_json below, not via COL_MAP.
};

async function loadExtras(userId: string) {
  const db = getDb();
  return {
    // Counts exclude non-active accounts, so a deactivated follower stops
    // being counted on everyone else's profile (client spec 2026-08-24,
    // rule 5) and the number matches the list rendered beneath it.
    followers: ((await db
      .prepare(
        `SELECT COUNT(*) AS c FROM follows f JOIN users u ON u.id = f.follower_id
          WHERE f.followed_id = ? AND COALESCE(u.status, 'active') = 'active'`,
      )
      .get(userId)) as { c: number }).c,
    following: ((await db
      .prepare(
        `SELECT COUNT(*) AS c FROM follows f JOIN users u ON u.id = f.followed_id
          WHERE f.follower_id = ? AND COALESCE(u.status, 'active') = 'active'`,
      )
      .get(userId)) as { c: number }).c,
    interests: ((await db.prepare('SELECT interest FROM user_interests WHERE user_id = ?').all(userId)) as { interest: string }[]).map(
      (r) => r.interest,
    ),
    followingList: ((await db.prepare('SELECT followed_id AS id FROM follows WHERE follower_id = ?').all(userId)) as { id: string }[]).map(
      (r) => r.id,
    ),
  };
}

/**
 * Lokips' own accounts, offered to EVERY new signup before any personalised
 * data exists (client 2026-08-10). Handles that don't exist yet are skipped
 * silently, so this list can be edited without breaking the endpoint.
 */
const INTERNAL_ACCOUNT_HANDLES = [
  // Verified against production 2026-08-11. The client's list gave display
  // names rather than handles for two of these: "@bapuseth" is the account
  // named "Bapu Seth" whose handle is @bapu, and "Roshan tumara" is
  // @roshworldwide. Handles that don't resolve are skipped silently.
  'bapu',
  'quotes',
  'roshworldwide',
  'dailymotivation',
  'cartoonmate',
];

const SuggestedQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  /** Comma-separated interests — used at SIGNUP, before the row is saved. */
  interests: z.string().max(600).optional(),
  /** `signup` pins the internal accounts to the top; `general` does not. */
  context: z.enum(['signup', 'general']).default('general'),
});

const routes: FastifyPluginAsync = async (app) => {
  /**
   * Who to follow.
   *
   * Returns three tiers, in order, deduped, never including the viewer,
   * anyone they already follow, or a blocked party:
   *
   *   1. `internal`  — Lokips' own accounts (signup only, or as filler).
   *   2. `interest`  — people sharing the viewer's / the passed interests.
   *   3. `random`    — popular-then-random fill, so the panel is NEVER empty
   *                    while recommendation data is still being built.
   *
   * Each user carries `suggestionReason` so clients can group them
   * ("Recommended accounts" vs the fixed internal set).
   */
  app.get('/suggested', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, SuggestedQuery);
    const db = getDb();
    const viewerId = tryCurrentUserId(req);

    // Never suggest the viewer, anyone they already follow, or either side of
    // a block.
    const excluded = new Set<string>();
    if (viewerId) {
      excluded.add(viewerId);
      for (const r of (await db
        .prepare('SELECT followed_id FROM follows WHERE follower_id = ?')
        .all(viewerId)) as { followed_id: string }[]) {
        excluded.add(r.followed_id);
      }
      for (const r of (await db
        .prepare('SELECT blocker_id, blocked_id FROM user_blocks WHERE blocker_id = ? OR blocked_id = ?')
        .all(viewerId, viewerId)) as { blocker_id: string; blocked_id: string }[]) {
        excluded.add(r.blocker_id === viewerId ? r.blocked_id : r.blocker_id);
      }
    }

    const picked: { row: UserRow; reason: 'internal' | 'interest' | 'random' }[] = [];
    const take = (rows: UserRow[], reason: 'internal' | 'interest' | 'random') => {
      for (const row of rows) {
        if (picked.length >= q.limit) return;
        if (excluded.has(row.id)) continue;
        excluded.add(row.id);
        picked.push({ row, reason });
      }
    };

    // 1. Lokips' own accounts, in the order listed above.
    const internal = (await db
      .prepare(
        `SELECT * FROM users
         WHERE lower(username) = ANY(?::text[]) AND deleted_at IS NULL AND COALESCE(status, 'active') = 'active'`,
      )
      .all(INTERNAL_ACCOUNT_HANDLES)) as UserRow[];
    const byHandle = new Map(internal.map((u) => [u.username.toLowerCase(), u]));
    take(
      INTERNAL_ACCOUNT_HANDLES.map((h) => byHandle.get(h)).filter((u): u is UserRow => !!u),
      'internal',
    );

    // 2. People who share the viewer's interests. At signup the account has no
    //    saved interests yet, so the client passes them on the query string.
    const interests = q.interests
      ? q.interests.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20)
      : viewerId
        ? ((await db.prepare('SELECT interest FROM user_interests WHERE user_id = ?').all(viewerId)) as {
            interest: string;
          }[]).map((r) => r.interest)
        : [];
    if (interests.length && picked.length < q.limit) {
      const rows = (await db
        .prepare(
          `SELECT u.*, COUNT(DISTINCT ui.interest) AS shared,
                  (SELECT COUNT(*) FROM follows f WHERE f.followed_id = u.id) AS followers
             FROM users u
             JOIN user_interests ui ON ui.user_id = u.id
            WHERE ui.interest = ANY(?::text[]) AND u.deleted_at IS NULL AND COALESCE(u.status, 'active') = 'active' AND u.is_private = 0
            GROUP BY u.id
            ORDER BY shared DESC, followers DESC, random()
            LIMIT ?`,
        )
        .all(interests, q.limit * 3)) as UserRow[];
      take(rows, 'interest');
    }

    // 3. Fill with real accounts so the panel is never empty. Most-followed
    //    first, then random, so new users see active profiles rather than
    //    whoever happened to sign up first.
    if (picked.length < q.limit) {
      const rows = (await db
        .prepare(
          `SELECT u.*, (SELECT COUNT(*) FROM follows f WHERE f.followed_id = u.id) AS followers
             FROM users u
            WHERE u.deleted_at IS NULL AND COALESCE(u.status, 'active') = 'active' AND u.is_private = 0
            ORDER BY followers DESC, random()
            LIMIT ?`,
        )
        .all(q.limit * 4 + 20)) as UserRow[];
      take(rows, 'random');
    }

    return {
      users: await Promise.all(
        picked.map(async ({ row, reason }) => ({
          ...publicUser(row, await loadExtras(row.id)),
          suggestionReason: reason,
        })),
      ),
    };
  });

  app.get('/search', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const q = parseQuery(req, SearchQuery);
    const like = `%${q.q.replace(/[%_]/g, '')}%`;
    const rows = (await getDb()
      .prepare(
        `SELECT * FROM users
         WHERE (username ILIKE ? OR name ILIKE ?)
           AND deleted_at IS NULL AND COALESCE(status, 'active') = 'active'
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
      if (key === 'skills') {
        sets.push('skills_json = ?');
        vals.push(JSON.stringify(val ?? []));
        continue;
      }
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
    return { user: selfUser(row, await loadExtras(userId)) };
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
    return { user: selfUser(row, await loadExtras(userId)) };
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

    // Deactivated / pending deletion: the profile collapses to an anonymous
    // placeholder — no real name, handle, avatar, banner, bio or counts
    // (client spec 2026-08-24, rule 1). The OWNER still sees their own profile,
    // so someone inside the deletion grace period can look around before
    // deciding to cancel.
    if (isHiddenStatus(row.status) && viewer !== row.id) {
      return {
        user: {
          id: row.id,
          username: 'lokipsuser',
          name: 'Lokips User',
          avatar: null,
          banner: null,
          bio: '',
          followers: 0,
          following: 0,
          isUnavailable: true,
        },
        isUnavailable: true,
      };
    }

    // Blocked: the profile collapses to a stub so the client can render the
    // "@username has blocked you" screen and nothing else.
    if (await hasBlockedViewer(row.id, viewer)) {
      return {
        user: { id: row.id, username: row.username, name: row.name, hasBlockedYou: true },
        hasBlockedYou: true,
      };
    }
    // Private accounts only expose the full profile to approved followers
    // (previously the API served everything and the web notice was cosmetic).
    if ((row as { is_private?: number }).is_private && viewer !== row.id) {
      const follows = viewer
        ? await db.prepare('SELECT 1 AS ok FROM follows WHERE follower_id = ? AND followed_id = ?').get(viewer, row.id)
        : null;
      if (!follows) {
        const extras = await loadExtras(row.id);
        return {
          user: {
            id: row.id,
            username: row.username,
            name: row.name,
            avatar: row.avatar_url,
            isPrivate: true,
            isLocked: true,
            // Real counts (client 2026-08-17, issue 1): going private never
            // touches existing follows — but this trimmed payload used to omit
            // the counts entirely, so every client rendered the tolerant-decode
            // default of 0/0 ("it's making its followers and following zero")
            // and optimistic unfollows then counted down into -1, -2.
            followers: extras.followers,
            following: extras.following,
          },
          isLocked: true,
        };
      }
    }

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
    // Does the VIEWER block this profile? Lets the client flip Block↔Unblock
    // instantly and render the "You have blocked @user" banner.
    const blockedByMe = viewer
      ? !!(await db.prepare('SELECT 1 AS ok FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').get(viewer, row.id))
      : false;
    // A COMPANY account may publish a contact address. That is the company's
    // own `contact_email`, deliberately entered for the public to use — not the
    // login email, which `publicUser` no longer exposes for anyone (checklist
    // 2.3). The profile page previously rendered the login email here.
    let contactEmail: string | null = null;
    if (row.type === 'company') {
      const company = (await db
        .prepare('SELECT contact_email FROM companies WHERE owner_id = ? ORDER BY created_at LIMIT 1')
        .get(row.id)) as { contact_email: string | null } | undefined;
      contactEmail = company?.contact_email ?? null;
    }
    return { user: { ...publicUser(row, await loadExtras(row.id)), blockedByMe, contactEmail } };
  });
};

export default routes;
