import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { AppError, NotFound, Forbidden, Unauthorized } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery } from '../lib/validate.js';
import { publicUser, selfUser, stubBadges, type UserRow } from '../lib/serializers.js';
import { botBadge } from '../bots/badge.js';
import { isCvPublished } from '../lib/cvPublished.js';
import { hasBlockedViewer } from '../lib/blocks.js';
import { activeUserSql } from '../lib/accountStatus.js';
import { permanentlyDeleteUser } from '../lib/accountLifecycle.js';
import { trackServer } from '../lib/analytics/track.js';
import {
  confirmPassword,
  deactivateAccount,
  restoreAccount,
  scheduleDeletion,
} from '../lib/accountActions.js';
import { pushTo } from '../lib/pushNotify.js';
import { followerCount, followState } from '../lib/follows.js';
import { publishedSql, authorActiveSql } from './posts.routes.js';
import { NAME_RULE_MESSAGE, nameHasBadgeSymbols } from '../lib/displayName.js';
import { dropsRing, dropsRingAs } from '../lib/dropRules.js';

/**
 * The interface languages the multilingual spec defines. English is the source
 * language and the fallback, so it is both a real choice and the default.
 *
 * Validated here rather than in the database on purpose: `users.language` is a
 * plain `text` column (migration 054), so adding the eighth language is a
 * backend deploy instead of an ALTER on a table with every user in it. Clients
 * already fall back to English for any code they do not recognise.
 */
export const LANGUAGE_CODES = ['en', 'hi', 'mr', 'bn', 'ta', 'te', 'kn'] as const;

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
    isPrivate: z.boolean().optional(),
    allowMessages: z.boolean().optional(),
    whoCanMessage: z.enum(['everyone', 'following', 'followers']).optional(),
    /** Opt-out for the automated campaign nudges (lib/campaigns.ts). Gates
     *  those only — likes, replies, follows and messages keep pushing. */
    campaignNotifications: z.boolean().optional(),
    interests: z.array(z.string().min(1).max(60)).max(50).optional(),
    /**
     * "Show my profile in search engines" (SEO spec sections 9.10, 10.4).
     * Off means the profile and the owner's posts go `noindex` and drop out of
     * the sitemaps. Their replies on other people's public posts are part of
     * THOSE posts, so they can still appear in search results there — the
     * settings copy says so.
     */
    searchVisible: z.boolean().optional(),

    language: z.enum(LANGUAGE_CODES).optional(),
  })
  .strict();

const AccountLifecycleBody = z
  .object({
    password: z.string().min(1).max(200),
    reason: z.string().trim().min(1).max(100),
    reasonOtherText: z.string().trim().max(500).optional(),
  })
  .strict();


const SearchQuery = z.object({ q: z.string().trim().min(1).max(80), limit: z.coerce.number().int().min(1).max(50).default(20) }).strict();
const UsernameParam = z.object({ username: z.string().min(1).max(60) }).strict();
const ViewAsQuery = z.object({ viewAs: z.enum(['public', 'follower']).default('public') }).strict();
const IdParam = z.object({ id: z.string().min(1).max(128) }).strict();

const COL_MAP: Record<string, string> = {
  name: 'name',
  language: 'language',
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
  searchVisible: 'search_visible',
  location: 'location',
  phone: 'phone',
  // phoneVerified intentionally NOT mapped: phone_verified can only be set via
  // the OTP flow (POST /auth/phone-verify/confirm). Clients may still send the
  // field (older iOS builds) — it is accepted by the schema but ignored here.
  isPrivate: 'is_private',
  allowMessages: 'allow_messages',
  whoCanMessage: 'who_can_message',
  campaignNotifications: 'campaign_push',
  birthday: 'birthday',
  // `skills` is an array → serialized to skills_json below, not via COL_MAP.
};

async function loadExtras(userId: string) {
  const db = getDb();
  return {
    cvPublished: await isCvPublished(userId),
    // Counts exclude non-active accounts, so a deactivated follower stops being
    // counted on everyone else's profile and the number matches the list
    // rendered beneath it. Shared with the follow/unfollow responses.
    followers: await followerCount(userId),
    following: ((await db
      .prepare(
        `SELECT COUNT(*) AS c FROM follows f JOIN users u ON u.id = f.followed_id
          WHERE f.follower_id = ? AND ${activeUserSql('u')}`,
      )
      .get(userId)) as { c: number }).c,
    // Total posts INCLUDING this user's reposts — the figure beside the back
    // button on the profile screen.
    //
    // The filters mirror GET /posts/by-user and /posts/reposts-by-user so the
    // number agrees with the list underneath it: no deleted posts, no club
    // posts, nothing from a deactivated author, and thread continuations count
    // once (the clients render a thread as its head, so counting every segment
    // would overshoot). Scheduled-but-unpublished posts are excluded even for
    // the author: this count is public, so it has to read the same to everyone.
    postsCount: ((await db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM posts p
             WHERE p.user_id = ? AND p.deleted_at IS NULL AND p.club_id IS NULL
               AND (p.thread_id IS NULL OR p.is_thread_head = 1)
               AND ${publishedSql('p')} AND ${authorActiveSql('p')})
           +
           (SELECT COUNT(*) FROM post_reposts r JOIN posts p ON p.id = r.post_id
             WHERE r.user_id = ? AND p.deleted_at IS NULL AND p.club_id IS NULL
               AND ${publishedSql('p')} AND ${authorActiveSql('p')}) AS c`,
      )
      .get(userId, userId)) as { c: number }).c,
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
         WHERE lower(username) = ANY(?::text[]) AND deleted_at IS NULL`,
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
            WHERE ui.interest = ANY(?::text[]) AND u.deleted_at IS NULL AND u.is_private = 0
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
            WHERE u.deleted_at IS NULL AND u.is_private = 0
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
    if (body.name !== undefined && nameHasBadgeSymbols(body.name)) throw new AppError(422, 'NameNotAllowed', NAME_RULE_MESSAGE);
    const db = getDb();

    /**
     * The before-state, for the two events section 3 asks for.
     *
     * `photo_added` is "went from no photo to a photo", and
     * `profile_completed` is "has a photo AND a bio for the first time" — both
     * are transitions, so neither can be read off the row after the update.
     */
    const before = (await db
      .prepare('SELECT avatar_url, bio, profile_completed_at FROM users WHERE id = ?')
      .get(userId)) as
      | { avatar_url: string | null; bio: string | null; profile_completed_at: number | string | null }
      | undefined;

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
        // Date the search-visibility choice, so support can tell "never asked"
        // (NULL) from "deliberately turned off".
        if (body.searchVisible !== undefined) {
          sets.push('search_visible_changed_at = ?');
          vals.push(Date.now());
        }
        await db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals, userId);
      }
      if (body.interests) {
        await db.prepare('DELETE FROM user_interests WHERE user_id = ?').run(userId);
        const ins = db.prepare('INSERT INTO user_interests (user_id, interest) VALUES (?, ?) ON CONFLICT DO NOTHING');
        for (const i of body.interests) await ins.run(userId, i);
      }
    })();
    const row = (await db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) as UserRow;

    /**
     * Section 3. Both of these feed admin automation triggers ("Profile photo
     * added", "Completed profile") and the signup funnel, and neither had an
     * emitter — so both triggers could never fire.
     *
     * After the transaction, never inside it: a rollback would otherwise leave
     * an event behind claiming something happened.
     */
    const had = (v: string | null | undefined) => (v ?? '').trim() !== '';
    const photoAdded = !had(before?.avatar_url) && had(row.avatar_url);
    // Only when something actually changed. A PATCH that sets nothing — the
    // clients send one on a few screens — is not a profile update, and
    // counting it would put a step in the funnel that nobody took.
    if (sets.length > 0 || body.interests) {
      trackServer('profile_updated', userId, { photo_added: photoAdded }, req);
    }

    // Once per user, guarded by the column rather than by counting events:
    // the event stream is kept 13 months and an account that completed its
    // profile two years ago must still read as completed.
    if (before?.profile_completed_at == null && had(row.avatar_url) && had(row.bio)) {
      await db
        .prepare('UPDATE users SET profile_completed_at = ? WHERE id = ? AND profile_completed_at IS NULL')
        .run(Date.now(), userId);
      trackServer('profile_completed', userId, {}, req);
    }

    return { user: selfUser(row, await loadExtras(userId)) };
  });

  // DELETE /users/me — IMMEDIATE, irreversible account deletion (Apple
  // Guideline 5.1.1(v)), kept for any caller that still wants the old
  // one-step behaviour. The client's Settings UI now offers the two-tier
  // deactivate / schedule-deletion flow below instead.
  app.delete('/me', { preHandler: requireUser }, async (req, reply) => {
    await permanentlyDeleteUser(currentUserId(req));
    reply.code(204);
  });

  // POST /users/me/deactivate — reversible: profile/posts hidden, credentials
  // + everything else preserved. Signing back in restores it (auth.routes.ts
  // login leaves deactivated/pending_deletion accounts able to authenticate;
  // only `deleted_at` blocks login).
  //
  // The transitions themselves live in lib/accountActions.ts because the
  // `/account/*` routes expose the same four actions to clients written
  // against that path — one implementation, two surfaces.
  app.post('/me/deactivate', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, AccountLifecycleBody);
    await confirmPassword(userId, body.password);
    await deactivateAccount(req, userId, body);
    const row = (await getDb().prepare('SELECT * FROM users WHERE id = ?').get(userId)) as UserRow;
    return { user: selfUser(row, await loadExtras(userId)) };
  });

  // POST /users/me/schedule-deletion — behaves as deactivated for the grace
  // period, then `permanentlyDeleteUser` runs from the hourly job in
  // accountPurge.ts (or lazily on the next login attempt past the deadline).
  app.post('/me/schedule-deletion', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, AccountLifecycleBody);
    await confirmPassword(userId, body.password);
    const deletionScheduledAt = await scheduleDeletion(req, userId, body);
    const row = (await getDb().prepare('SELECT * FROM users WHERE id = ?').get(userId)) as UserRow;
    return { user: selfUser(row, await loadExtras(userId)), deletionScheduledAt };
  });

  // POST /users/me/reactivate + /me/cancel-deletion — both restore the SAME
  // 'active' state; the grace window is a deadline layered on top of
  // "deactivated", not a separate state to unwind differently. Two endpoints
  // exist only so the client's two distinct confirmation screens each call
  // something that reads correctly.
  async function restore(req: FastifyRequest, historyAction: 'reactivated' | 'deletion_cancelled') {
    const userId = currentUserId(req);
    await restoreAccount(req, userId, historyAction);
    const row = (await getDb().prepare('SELECT * FROM users WHERE id = ?').get(userId)) as UserRow;
    return { user: selfUser(row, await loadExtras(userId)) };
  }

  app.post('/me/reactivate', { preHandler: requireUser }, async (req) => restore(req, 'reactivated'));
  app.post('/me/cancel-deletion', { preHandler: requireUser }, async (req) => restore(req, 'deletion_cancelled'));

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

  /**
   * Settings → "View profile as" (iOS builds 51+): the caller's own profile as
   * someone who doesn't follow them (`public`) or a follower sees it, with the
   * same rules as GET /users/:username — a private account is the locked stub
   * to a non-follower. A bare user, with `isLocked` and `dropsRing` inside.
   */
  app.get('/me/profile', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { viewAs } = parseQuery(req, ViewAsQuery);
    const row = (await getDb().prepare('SELECT * FROM users WHERE id = ?').get(me)) as UserRow | undefined;
    if (!row) throw Unauthorized('account no longer exists');
    const ring = await dropsRingAs(me, viewAs);
    if ((row as { is_private?: number }).is_private && viewAs === 'public') {
      return {
        id: row.id,
        username: row.username,
        name: row.name,
        avatar: row.avatar_url,
        isPrivate: true,
        isLocked: true,
        ...botBadge(row.is_bot),
        dropsRing: ring,
      };
    }
    return { ...publicUser(row, await loadExtras(me)), isLocked: false, dropsRing: ring };
  });

  app.get('/:id/profile-views', { preHandler: requireUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const me = currentUserId(req);
    if (id !== me) throw Forbidden('cannot view others’ profile views');
    const rows = (await getDb()
      .prepare(
        `SELECT pv.ts, u.id, u.name, u.username, u.avatar_url, u.is_verified, u.subscription_tier
         FROM profile_views pv LEFT JOIN users u ON u.id = pv.viewer_id
         WHERE pv.viewed_id = ? ORDER BY pv.ts DESC LIMIT 100`,
      )
      .all(id)) as { ts: number; id: string | null; name: string | null; username: string | null; avatar_url: string | null; is_verified: number | null; subscription_tier: string | null }[];
    return {
      views: rows.map((r) => ({
        ts: r.ts,
        viewer: r.id ? { id: r.id, name: r.name, username: r.username, avatar: r.avatar_url, ...stubBadges(r) } : null,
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

    // Deactivated / pending_deletion: collapses to an anonymized stub for
    // everyone but the account itself — same shape as the block/private stubs
    // below, so the client's existing "trimmed profile" rendering covers this
    // for free. Checked first: unavailable trumps block/private display.
    if ((row.status === 'deactivated' || row.status === 'pending_deletion') && viewer !== row.id) {
      return {
        user: { id: row.id, username: 'lokipsuser', name: 'Lokips User', avatar: null, isUnavailable: true },
        isUnavailable: true,
      };
    }

    // Blocked: the profile collapses to a stub so the client can render the
    // "@username has blocked you" screen and nothing else.
    if (await hasBlockedViewer(row.id, viewer)) {
      return {
        user: { id: row.id, username: row.username, name: row.name, hasBlockedYou: true, ...botBadge(row.is_bot) },
        hasBlockedYou: true,
      };
    }
    // The signed-in viewer's own relationship to this account — `isFollowing`,
    // `isFollowRequested`, `followsYou` — on the full profile and the locked
    // stub alike, so the follow button is drawn from the server's answer on
    // every load. Clients that derived it from a cached following list showed
    // "Follow" again after a refresh (B7). Absent for anonymous requests.
    const relation = viewer ? await followState(viewer, row.id) : null;
    // Private accounts only expose the full profile to approved followers
    // (previously the API served everything and the web notice was cosmetic).
    if ((row as { is_private?: number }).is_private && viewer !== row.id) {
      if (!relation?.isFollowing) {
        return {
          user: {
            id: row.id,
            username: row.username,
            name: row.name,
            avatar: row.avatar_url,
            isPrivate: true,
            isLocked: true,
            ...botBadge(row.is_bot),
            ...(relation ?? {}),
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

      // Corporate View opened by a company account (copy deck v2 §7) —
      // real-time, capped once/day/viewed-user by the push_log 'money'... no,
      // by the profile_digest-style category cooldown below.
      // ponytail: caps once/day per VIEWED user, not per (company, viewed)
      // pair — a second company viewing the same day is silent. Simpler than
      // a bespoke cooldown key, and the daily digest campaign covers repeats.
      const viewerRow = (await db.prepare('SELECT type, name FROM users WHERE id = ?').get(viewer)) as
        | { type: string; name: string }
        | undefined;
      // The "a company checked your CV" push is gone with the rest of the
      // Corporate View copy (Notifications v3, section 15). Profile views are
      // still counted; they surface through profile_views_digest instead,
      // which is capped and covers repeats properly.
      void viewerRow;
    }
    // Does the VIEWER block this profile? Lets the client flip Block↔Unblock
    // instantly and render the "You have blocked @user" banner.
    const blockedByMe = viewer
      ? !!(await db.prepare('SELECT 1 AS ok FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').get(viewer, row.id))
      : false;
    // A COMPANY account may publish a contact address. That is the company's
    // own `contact_email`, deliberately entered for the public to use - not the
    // login email, which `publicUser` no longer exposes for anyone (checklist
    // 2.3). The profile page previously rendered the login email here.
    let contactEmail: string | null = null;
    if (row.type === 'company') {
      const company = (await db
        .prepare('SELECT contact_email FROM companies WHERE owner_id = ? ORDER BY created_at LIMIT 1')
        .get(row.id)) as { contact_email: string | null } | undefined;
      contactEmail = company?.contact_email ?? null;
    }
    // The account holder viewing their own profile still gets their own record.
    const shape = viewer === row.id ? selfUser : publicUser;
    return {
      user: {
        ...shape(row, await loadExtras(row.id)),
        blockedByMe,
        contactEmail,
        ...(relation ?? {}),
        // The ring around the photo, as this viewer sees it (lib/dropRules.ts).
        dropsRing: await dropsRing(row.id, viewer),
      },
    };
  });
};

export default routes;
