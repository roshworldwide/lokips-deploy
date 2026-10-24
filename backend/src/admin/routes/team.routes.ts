/**
 * Team, activity, sessions and passkeys — sections 9, 2.4 and 2.5.
 *
 * Everything here needs a live session, so the plugin applies `requireAdmin`
 * once as a hook rather than per route: a new endpoint added to this file is
 * protected by default, and forgetting the preHandler cannot leave one open.
 *
 * **There are no roles.** Section 0: "Everyone who signs in has the same
 * access." So anyone can invite, anyone can remove anyone else, and the only
 * guards are the two the spec names — you cannot remove yourself, and you
 * cannot empty the team.
 */
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../../db.js';
import { emailProvider } from '../../providers/email.js';
import { AdminError, requireAdmin, SESSION_RATE_LIMIT } from '../app.js';
import { body, iso, params, query } from '../validate.js';
import { randomToken, sha256Hex } from '../secrets.js';
import { logActivity, logSecurity } from '../activity.js';
import { revokeAllSessions, revokeSession, sessionAgeMs } from '../session.js';
import { registerOptions, verifyRegistration } from '../passkeys.js';
import { inviteBaseUrl } from './auth.routes.js';

/** Section 2.5: an invite is single use and expires in 72 hours. */
const INVITE_TTL_MS = 72 * 60 * 60 * 1000;
/** Section 2.4: adding a passkey needs a session younger than 10 minutes. */
const FRESH_SESSION_MS = 10 * 60 * 1000;
const ACTIVITY_PAGE = 30;

const InviteBody = z.object({ email: z.string().trim().min(3).max(254).email() }).strict();
const IdParams = z.object({ id: z.string().min(1).max(128) }).strict();

const ActivityQuery = z
  .object({
    cursor: z.string().max(128).optional(),
    // Section 9: "The `actor` filter takes a member's name, as the UI sends it."
    actor: z.string().max(80).optional(),
    type: z.enum(['template', 'campaign', 'automation', 'rules', 'team']).optional(),
  })
  .strict();

const PasskeyVerifyBody = z
  .object({
    challengeId: z.string().min(1).max(128),
    response: z.record(z.unknown()),
    name: z.string().trim().min(1).max(60),
  })
  .strict();

export const adminTeamRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', requireAdmin);

  /**
   * "Numbers last updated at", shown in the portal header.
   *
   * Falls back to null rather than `now()` when the refresh job has never run.
   * Reporting the current time would tell the reader the numbers are fresh at
   * exactly the moment they are most likely to be missing.
   */
  app.get('/admin/meta/last-updated', { config: SESSION_RATE_LIMIT }, async () => {
    const row = await getDb()
      .prepare(`SELECT value, updated_at FROM admin_meta WHERE key = 'metrics_refreshed_at'`)
      .get<{ value: string; updated_at: string | number }>();
    return { at: row ? iso(row.value ?? row.updated_at) : null };
  });

  // ─── Team ──────────────────────────────────────────────────────────────────

  app.get('/admin/team', { config: SESSION_RATE_LIMIT }, async () => {
    const rows = await getDb()
      .prepare(
        `SELECT id, name, email, last_active_at
           FROM admin_users
          WHERE removed_at IS NULL
          ORDER BY name ASC`,
      )
      .all<{ id: string; name: string; email: string; last_active_at: string | number }>();
    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        lastActiveAt: iso(r.last_active_at),
      })),
    };
  });

  app.post('/admin/team/invite', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { email } = body(req, InviteBody);
    const actor = req.admin!.user;
    const now = Date.now();
    const db = getDb();

    const existing = await db
      .prepare('SELECT id, removed_at FROM admin_users WHERE email = ?')
      .get<{ id: string; removed_at: string | number | null }>(email);
    // Section 2.5: inviting an active member is a 409; inviting a removed one
    // is how you bring them back, so it is allowed.
    if (existing && existing.removed_at === null) {
      throw new AdminError(409, "They're already on the team.");
    }

    const token = randomToken();
    await db.transaction(async () => {
      // "A new invite to the same email replaces the old one" — so an older
      // link in an older inbox stops working.
      await db.prepare(`DELETE FROM admin_tokens WHERE email = ? AND kind = 'invite'`).run(email);
      await db
        .prepare(
          `INSERT INTO admin_tokens (token_hash, kind, email, created_by, expires_at)
           VALUES (?, 'invite', ?, ?, ?)`,
        )
        .run(sha256Hex(token), email, actor.id, now + INVITE_TTL_MS);
    })();

    const link = `${inviteBaseUrl()}/invite?token=${encodeURIComponent(token)}`;
    await emailProvider().send({
      to: email,
      subject: "You're invited to Lokips Admin",
      text:
        `${actor.name} invited you to Lokips Admin. Set up your account: ${link}. ` +
        `This link expires in 72 hours.`,
    });

    await logActivity(actor, 'team', 'invited', email);
    return { invited: true as const };
  });

  app.delete('/admin/team/:id', { config: SESSION_RATE_LIMIT }, async (req, reply) => {
    const { id } = params(req, IdParams);
    const actor = req.admin!.user;
    const now = Date.now();
    const db = getDb();

    if (id === actor.id) throw new AdminError(409, "You can't remove yourself.");

    const target = await db
      .prepare('SELECT id, name, email FROM admin_users WHERE id = ? AND removed_at IS NULL')
      .get<{ id: string; name: string; email: string }>(id);
    if (!target) throw new AdminError(404, 'That member is not on the team.');

    const row = await db
      .prepare('SELECT COUNT(*) AS n FROM admin_users WHERE removed_at IS NULL')
      .get<{ n: string | number }>();
    if (Number(row?.n ?? 0) <= 1) {
      throw new AdminError(409, 'The team needs at least one member.');
    }

    /**
     * "Removal is immediate: set `removed_at`, revoke their sessions and delete
     * their passkeys." All three together, or a removed member keeps working
     * until their cookie expires — up to 12 hours of access after being
     * removed, which is the whole thing this is supposed to prevent.
     *
     * Passkeys are deleted rather than disabled because `readSession` and
     * `verifyLogin` both already exclude removed members; keeping the
     * credentials would only matter if someone cleared `removed_at` by hand,
     * and a re-invite mints new ones anyway.
     */
    await db.transaction(async () => {
      await db.prepare('UPDATE admin_users SET removed_at = ? WHERE id = ?').run(now, id);
      await db
        .prepare('UPDATE admin_sessions SET revoked_at = ? WHERE admin_user_id = ? AND revoked_at IS NULL')
        .run(now, id);
      await db.prepare('DELETE FROM admin_passkeys WHERE admin_user_id = ?').run(id);
      // Any outstanding invite or reset for them dies too, or a 71-hour-old
      // link quietly reinstates someone who was just removed.
      await db.prepare('DELETE FROM admin_tokens WHERE email = ?').run(target.email);
    })();

    await logActivity(actor, 'team', 'removed', target.email);
    return reply.code(204).send();
  });

  // ─── Activity ──────────────────────────────────────────────────────────────

  app.get('/admin/activity', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { cursor, actor, type } = query(req, ActivityQuery);
    const db = getDb();

    /**
     * Keyset pagination on `(at DESC, id DESC)`, matching the index.
     *
     * Not OFFSET: the feed grows while someone is reading it, and an offset
     * page silently repeats or skips rows as new entries arrive at the top.
     * The cursor is the last row's `at` and `id`.
     */
    const where: string[] = [];
    const args: unknown[] = [];
    if (cursor) {
      const [atRaw, id] = cursor.split('|');
      const at = Number(atRaw);
      if (!Number.isFinite(at) || !id) throw new AdminError(400, 'Bad cursor.');
      where.push('(a.at < ? OR (a.at = ? AND a.id < ?))');
      args.push(at, at, id);
    }
    if (actor) {
      where.push('a.actor_name = ?');
      args.push(actor);
    }
    if (type) {
      where.push('a.type = ?');
      args.push(type);
    }

    const rows = await db
      .prepare(
        `SELECT a.id, a.at, a.actor_name, a.action, a.target
           FROM admin_activity a
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY a.at DESC, a.id DESC
          LIMIT ?`,
      )
      .all<{
        id: string;
        at: string | number;
        actor_name: string;
        action: string;
        target: string;
      }>(...args, ACTIVITY_PAGE + 1);

    // One extra row is fetched to know whether there is a next page without a
    // second COUNT query.
    const hasMore = rows.length > ACTIVITY_PAGE;
    const page = hasMore ? rows.slice(0, ACTIVITY_PAGE) : rows;
    const last = page[page.length - 1];

    return {
      items: page.map((r) => ({
        id: r.id,
        at: iso(r.at),
        actor: r.actor_name,
        action: r.action,
        target: r.target,
      })),
      nextCursor: hasMore && last ? `${Number(last.at)}|${last.id}` : null,
    };
  });

  // ─── Sessions ──────────────────────────────────────────────────────────────

  app.get('/admin/account/sessions', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { sessionId, user } = req.admin!;
    const now = Date.now();
    const rows = await getDb()
      .prepare(
        `SELECT id, device, location, last_active_at
           FROM admin_sessions
          WHERE admin_user_id = ?
            AND revoked_at IS NULL
            AND expires_at > ?
            AND last_active_at > ?
          ORDER BY last_active_at DESC`,
      )
      .all<{ id: string; device: string; location: string; last_active_at: string | number }>(
        user.id,
        now,
        // Same idle rule as readSession, so the list cannot show a session that
        // would be refused on its next request.
        now - 30 * 60 * 1000,
      );

    return {
      items: rows.map((r) => ({
        id: r.id,
        device: r.device,
        location: r.location,
        lastActiveAt: iso(r.last_active_at),
        current: r.id === sessionId,
      })),
    };
  });

  app.delete('/admin/account/sessions/:id', { config: SESSION_RATE_LIMIT }, async (req, reply) => {
    const { id } = params(req, IdParams);
    const { user } = req.admin!;
    // Scoped to this member: the id is opaque, but an endpoint that revokes
    // any session by id is an endpoint that signs out other admins.
    const owned = await getDb()
      .prepare('SELECT id FROM admin_sessions WHERE id = ? AND admin_user_id = ?')
      .get<{ id: string }>(id, user.id);
    if (!owned) throw new AdminError(404, 'That session is already signed out.');

    await revokeSession(id);
    await logSecurity(user.email, 'session_revoked');
    return reply.code(204).send();
  });

  app.post('/admin/account/sessions/revoke-all', { config: SESSION_RATE_LIMIT }, async (req, reply) => {
    const { sessionId, user } = req.admin!;
    // Section 9: every session EXCEPT the current one, so the person pressing
    // the button is not signed out by it.
    const n = await revokeAllSessions(user.id, sessionId);
    await logSecurity(user.email, 'sessions_revoked_all', '', String(n));
    return reply.code(204).send();
  });

  // ─── Passkeys (section 2.4) ────────────────────────────────────────────────

  app.get('/admin/account/passkeys', { config: SESSION_RATE_LIMIT }, async (req) => {
    const rows = await getDb()
      .prepare(
        `SELECT id, name, created_at, last_used_at
           FROM admin_passkeys WHERE admin_user_id = ? ORDER BY created_at DESC`,
      )
      .all<{
        id: string;
        name: string;
        created_at: string | number;
        last_used_at: string | number | null;
      }>(req.admin!.user.id);
    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        createdAt: iso(r.created_at),
        lastUsedAt: iso(r.last_used_at),
      })),
    };
  });

  /**
   * Adding a passkey needs a session less than 10 minutes old (section 2.4).
   *
   * Enrolling a credential is the one action that creates a *new* way in, so it
   * is gated on having just proved who you are — otherwise a borrowed unlocked
   * laptop with an 11-hour-old session is a permanent account takeover.
   */
  const requireFreshSession = async (sessionId: string): Promise<void> => {
    if ((await sessionAgeMs(sessionId)) > FRESH_SESSION_MS) {
      throw new AdminError(403, 'Sign in again to add a passkey.');
    }
  };

  app.post('/admin/account/passkeys/options', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { sessionId, user } = req.admin!;
    await requireFreshSession(sessionId);
    return registerOptions(user.id, user.email, user.name);
  });

  app.post('/admin/account/passkeys/verify', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { challengeId, response, name } = body(req, PasskeyVerifyBody);
    const { sessionId, user } = req.admin!;
    await requireFreshSession(sessionId);

    const created = await verifyRegistration(challengeId, user.id, response as never, name);
    if (!created) throw new AdminError(400, "That passkey couldn't be added. Try again.");

    await logSecurity(user.email, 'passkey_added', name);
    return created;
  });

  app.delete('/admin/account/passkeys/:id', { config: SESSION_RATE_LIMIT }, async (req, reply) => {
    const { id } = params(req, IdParams);
    const { user } = req.admin!;
    const res = await getDb()
      .prepare('DELETE FROM admin_passkeys WHERE id = ? AND admin_user_id = ?')
      .run(id, user.id);
    if (!res.changes) throw new AdminError(404, 'That passkey is already gone.');

    await logSecurity(user.email, 'passkey_removed');
    return reply.code(204).send();
  });
};
