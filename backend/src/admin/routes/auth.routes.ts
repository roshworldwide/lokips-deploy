/**
 * Sign-in, sign-out and password reset — section 2.
 *
 * Every message in here is exact. `http.ts` on the frontend passes the server's
 * `message` straight through for auth calls, so these strings are the user
 * interface and changing one changes the product.
 */
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../../db.js';
import { env } from '../../env.js';
import { emailProvider } from '../../providers/email.js';
import { makeId } from '../../lib/paginate.js';
import { AdminError, AUTH_RATE_LIMIT, requireAdmin } from '../app.js';
import { body } from '../validate.js';
import {
  burnPasswordTime,
  hashPassword,
  MIN_PASSWORD_LENGTH,
  verifyPassword,
} from '../password.js';
import { decryptSecret, randomToken, sha256Hex } from '../secrets.js';
import { stepFor, verifyTotp } from '../totp.js';
import {
  clearEmailFailures,
  isLocked,
  LOCKED_MESSAGE,
  recordFailure,
} from '../lockout.js';
import {
  clearSessionCookie,
  createSession,
  describeDevice,
  readSession,
  revokeAllSessions,
  revokeSession,
} from '../session.js';
import { loginOptions, verifyLogin } from '../passkeys.js';
import { logSecurity } from '../activity.js';

/** Section 2.3: an unknown email and a wrong password answer identically. */
const WRONG_CREDENTIALS = 'Wrong email or password.';
const WRONG_CODE = "That code didn't work. Try again.";
const WRONG_PASSKEY = 'That passkey didn’t work. Try again or use your password.';

/** Section 2.3: a challenge lives 5 minutes and dies after 5 wrong codes. */
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_CHALLENGE_ATTEMPTS = 5;
/** Section 2.5: a reset link is single use and expires in 30 minutes. */
const RESET_TTL_MS = 30 * 60 * 1000;

const LoginBody = z
  .object({
    email: z.string().trim().min(3).max(254).email(),
    // NOT `.min(MIN_PASSWORD_LENGTH)`: rejecting a short password at the schema
    // tells the caller the policy and, worse, answers faster than a real
    // check — a timing signal that distinguishes "too short" from "wrong".
    password: z.string().min(1).max(512),
  })
  .strict();

const TwoFactorBody = z
  .object({ challengeId: z.string().min(1).max(128), code: z.string().trim().length(6) })
  .strict();

const PasskeyVerifyBody = z
  .object({ challengeId: z.string().min(1).max(128), response: z.record(z.unknown()) })
  .strict();

const ForgotBody = z.object({ email: z.string().trim().min(3).max(254).email() }).strict();

const ResetBody = z
  .object({
    token: z.string().min(1).max(256),
    password: z.string().min(MIN_PASSWORD_LENGTH).max(512),
  })
  .strict();

export function inviteBaseUrl(): string {
  return (env.ADMIN_INVITE_BASE_URL ?? env.ADMIN_WEB_ORIGIN).replace(/\/+$/, '');
}

export const adminAuthRoutes: FastifyPluginAsync = async (app) => {
  /**
   * Password, step one of two. Returns only a challenge id — no session, and
   * nothing that says whether the email exists.
   */
  app.post('/admin/auth/login', { config: AUTH_RATE_LIMIT }, async (req) => {
    const { email, password } = body(req, LoginBody);
    const now = Date.now();

    if (await isLocked(email, req.ip, now)) throw new AdminError(429, LOCKED_MESSAGE);

    const db = getDb();
    const user = await db
      .prepare(
        `SELECT id, password_hash, removed_at FROM admin_users WHERE email = ?`,
      )
      .get<{ id: string; password_hash: string; removed_at: string | number | null }>(email);

    /**
     * A removed member is treated exactly like an unknown email, including the
     * time it takes (section 2.3). Short-circuiting on `removed_at` before
     * hashing would make removal detectable by timing alone.
     */
    const usable = user && user.removed_at === null ? user : null;
    const ok = usable
      ? await verifyPassword(password, usable.password_hash)
      : await burnPasswordTime(password);

    if (!ok || !usable) {
      await recordFailure(email, req.ip, now);
      await logSecurity(email, 'signin_failed', '', 'password');
      throw new AdminError(401, WRONG_CREDENTIALS);
    }

    const challengeId = makeId('alc');
    await db
      .prepare(
        `INSERT INTO admin_login_challenges (id, admin_user_id, expires_at) VALUES (?, ?, ?)`,
      )
      .run(challengeId, usable.id, now + CHALLENGE_TTL_MS);

    return { challengeId };
  });

  /** Password, step two: the TOTP code. This is where the session is created. */
  app.post('/admin/auth/2fa', { config: AUTH_RATE_LIMIT }, async (req, reply) => {
    const { challengeId, code } = body(req, TwoFactorBody);
    const now = Date.now();
    const db = getDb();

    const row = await db
      .prepare(
        `SELECT c.id, c.admin_user_id, c.attempts, c.expires_at, c.used_at,
                u.email, u.name, u.totp_secret_enc, u.totp_last_step, u.removed_at
           FROM admin_login_challenges c
           JOIN admin_users u ON u.id = c.admin_user_id
          WHERE c.id = ?`,
      )
      .get<{
        id: string;
        admin_user_id: string;
        attempts: number;
        expires_at: string | number;
        used_at: string | number | null;
        email: string;
        name: string;
        totp_secret_enc: string;
        totp_last_step: string | number | null;
        removed_at: string | number | null;
      }>(challengeId);

    // An unknown, used, expired or exhausted challenge, and a member removed
    // between the two steps, all answer the same thing.
    if (
      !row ||
      row.used_at !== null ||
      Number(row.expires_at) <= now ||
      row.attempts >= MAX_CHALLENGE_ATTEMPTS ||
      row.removed_at !== null
    ) {
      throw new AdminError(401, WRONG_CODE);
    }

    // The per-email lockout is checked here too: section 2.3 requires wrong
    // codes to count, which is pointless unless they are also enforced.
    if (await isLocked(row.email, req.ip, now)) throw new AdminError(429, LOCKED_MESSAGE);

    const result = verifyTotp(decryptSecret(row.totp_secret_enc), code, now);

    /**
     * Replay guard. A code is valid for up to 90 seconds, so without this an
     * observer who sees one code — over a shoulder, in a screenshot — can use
     * it themselves inside that window. Rejecting any step at or before the
     * last accepted one makes each code usable exactly once.
     */
    const replayed =
      result !== null &&
      row.totp_last_step !== null &&
      result.step <= Number(row.totp_last_step);

    if (!result || replayed) {
      await db
        .prepare('UPDATE admin_login_challenges SET attempts = attempts + 1 WHERE id = ?')
        .run(row.id);
      await recordFailure(row.email, req.ip, now);
      await logSecurity(row.email, 'signin_failed', '', replayed ? 'totp replay' : 'totp');
      // One more failure than the limit allows locks the email; say so, rather
      // than letting the next attempt be the first the person hears of it.
      if (await isLocked(row.email, req.ip, now)) {
        await logSecurity(row.email, 'signin_locked');
        throw new AdminError(429, LOCKED_MESSAGE);
      }
      throw new AdminError(401, WRONG_CODE);
    }

    await db
      .prepare('UPDATE admin_login_challenges SET used_at = ? WHERE id = ? AND used_at IS NULL')
      .run(now, row.id);
    await db
      .prepare('UPDATE admin_users SET totp_last_step = ?, last_active_at = ? WHERE id = ?')
      .run(result.step, now, row.admin_user_id);
    await clearEmailFailures(row.email);
    await createSession(row.admin_user_id, req.headers['user-agent'], reply, now);
    await logSecurity(row.email, 'signin_password', describeDevice(req.headers['user-agent']));

    return { user: { id: row.admin_user_id, name: row.name, email: row.email } };
  });

  /**
   * Passkey sign-in, step one. No email and no body: discoverable credentials
   * mean the browser already knows which passkeys it holds for this rpID.
   */
  app.post('/admin/auth/passkey/options', { config: AUTH_RATE_LIMIT }, async (req) => {
    // Section 2.4: the per-email limit does not apply to passkeys — otherwise
    // someone guessing Bapu's password could lock him out of the one factor
    // they cannot phish. The per-IP limit still does.
    if (await isLocked(null, req.ip)) throw new AdminError(429, LOCKED_MESSAGE);
    return loginOptions();
  });

  /** Passkey sign-in, step two. Counts as both factors (section 2.3). */
  app.post('/admin/auth/passkey/verify', { config: AUTH_RATE_LIMIT }, async (req, reply) => {
    const { challengeId, response } = body(req, PasskeyVerifyBody);
    const now = Date.now();

    if (await isLocked(null, req.ip, now)) throw new AdminError(429, LOCKED_MESSAGE);

    const result = await verifyLogin(challengeId, response as never, now);
    if (!result) {
      await recordFailure(null, req.ip, now);
      // No email: a failed discoverable-credential assertion does not identify
      // an account, and inventing one here would be a guess in an audit log.
      await logSecurity('', 'signin_failed', '', 'passkey');
      throw new AdminError(401, WRONG_PASSKEY);
    }

    const user = await getDb()
      .prepare('SELECT id, name, email FROM admin_users WHERE id = ? AND removed_at IS NULL')
      .get<{ id: string; name: string; email: string }>(result.adminUserId);
    if (!user) throw new AdminError(401, WRONG_PASSKEY);

    await getDb().prepare('UPDATE admin_users SET last_active_at = ? WHERE id = ?').run(now, user.id);
    await createSession(user.id, req.headers['user-agent'], reply, now);
    await logSecurity(user.email, 'signin_passkey', describeDevice(req.headers['user-agent']));
    return { user };
  });

  /**
   * The frontend's current single-call passkey sign-in (`POST
   * /admin/auth/passkey`). Section 10.1 replaces it with the two-step flow
   * above, and this answers until that ships so the old bundle fails with a
   * sentence rather than a 404 and "Something went wrong."
   */
  app.post('/admin/auth/passkey', { config: AUTH_RATE_LIMIT }, async () => {
    throw new AdminError(
      400,
      'This version of the portal is out of date. Reload the page and try again.',
    );
  });

  app.post('/admin/auth/logout', async (req, reply) => {
    // No session is not an error: the button should work on a page whose
    // session has already expired, and it must still clear the cookie.
    const session = await readSession(req);
    if (session) {
      await revokeSession(session.sessionId);
      await logSecurity(session.user.email, 'signout');
    }
    clearSessionCookie(reply);
    return {};
  });

  app.get('/admin/me', { preHandler: requireAdmin }, async (req) => req.admin!.user);

  /**
   * Section 2.5: always 200, whether or not the account exists. Anything else
   * is a free account-enumeration endpoint that needs no password at all.
   */
  app.post('/admin/auth/forgot', { config: AUTH_RATE_LIMIT }, async (req) => {
    const { email } = body(req, ForgotBody);
    const now = Date.now();
    const db = getDb();

    const user = await db
      .prepare('SELECT id, name FROM admin_users WHERE email = ? AND removed_at IS NULL')
      .get<{ id: string; name: string }>(email);

    if (user) {
      const token = randomToken();
      // One live reset per email: a new request replaces the old one, so a
      // link someone forwarded by mistake stops working.
      await db.prepare(`DELETE FROM admin_tokens WHERE email = ? AND kind = 'reset'`).run(email);
      await db
        .prepare(
          `INSERT INTO admin_tokens (token_hash, kind, email, expires_at) VALUES (?, 'reset', ?, ?)`,
        )
        .run(sha256Hex(token), email, now + RESET_TTL_MS);

      const link = `${inviteBaseUrl()}/reset?token=${encodeURIComponent(token)}`;
      await emailProvider().send({
        to: email,
        subject: 'Reset your Lokips Admin password',
        text:
          `Reset it here: ${link}. This link expires in 30 minutes. ` +
          `If you didn't ask for this, ignore this email.`,
      });
    }

    return {};
  });

  /** Section 2.5: sets the password and revokes all of that member's sessions. */
  app.post('/admin/auth/reset', { config: AUTH_RATE_LIMIT }, async (req) => {
    const { token, password } = body(req, ResetBody);
    const now = Date.now();
    const db = getDb();

    // Claim the token in one statement, so two submissions of the same link
    // cannot both set a password.
    const claimed = await db
      .prepare(
        `UPDATE admin_tokens SET used_at = ?
          WHERE token_hash = ? AND kind = 'reset' AND used_at IS NULL AND expires_at > ?
        RETURNING email`,
      )
      .get<{ email: string }>(now, sha256Hex(token), now);

    if (!claimed) {
      throw new AdminError(410, 'This link has expired. Ask for a new one.');
    }

    const user = await db
      .prepare('SELECT id, name, email FROM admin_users WHERE email = ? AND removed_at IS NULL')
      .get<{ id: string; name: string; email: string }>(claimed.email);
    // The token was valid, so this only happens if the member was removed in
    // the last 30 minutes. Same answer: the link no longer works.
    if (!user) throw new AdminError(410, 'This link has expired. Ask for a new one.');

    await db
      .prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?')
      .run(await hashPassword(password), user.id);
    // Whoever knew the old password is signed out everywhere. This is the point
    // of a reset and it is why `except` is null here.
    await revokeAllSessions(user.id, null, now);
    await clearEmailFailures(claimed.email);
    // Security log, not the activity feed (section 9).
    await logSecurity(user.email, 'password_reset');

    // No session is created: section 2.3's "both factors are always needed"
    // means a reset link must not be a way in on its own.
    return {};
  });
};
