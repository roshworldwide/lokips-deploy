/**
 * Accepting an invite — section 2.5.
 *
 * Three steps, because the member has to set a password *and* enrol an
 * authenticator before an account should exist at all:
 *
 *   check  → confirm the token and show whose email it is
 *   start  → take name and password, mint a TOTP secret, show the QR
 *   finish → prove the authenticator works, then create the account
 *
 * `admin_users` gains a row only at `finish`. If someone abandons the flow at
 * the QR screen there is no half-made account that can sign in with a password
 * and no second factor — which is what a row created at `start` would be.
 *
 * **The token travels in the body, never the path.** Section 2.5 is explicit
 * about why: a path lands in load-balancer and CDN access logs, and an invite
 * token in a log file is a credential in a log file.
 */
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../../db.js';
import { makeId } from '../../lib/paginate.js';
import { AdminError, AUTH_RATE_LIMIT } from '../app.js';
import { body } from '../validate.js';
import { hashPassword, MIN_PASSWORD_LENGTH } from '../password.js';
import { encryptSecret, decryptSecret, sha256Hex } from '../secrets.js';
import { generateSecret, otpauthUrl, verifyTotp } from '../totp.js';
import { isLocked, LOCKED_MESSAGE, recordFailure, clearEmailFailures } from '../lockout.js';
import { createSession } from '../session.js';
import { logSecurity } from '../activity.js';

const EXPIRED = 'This invite has expired. Ask a team member for a new one.';
/** Section 2.5: five wrong codes kill the token. */
const MAX_ATTEMPTS = 5;

const CheckBody = z.object({ token: z.string().min(1).max(256) }).strict();

const StartBody = z
  .object({
    token: z.string().min(1).max(256),
    name: z.string().trim().min(1).max(80),
    password: z.string().min(MIN_PASSWORD_LENGTH).max(512),
  })
  .strict();

const FinishBody = z
  .object({ token: z.string().min(1).max(256), code: z.string().trim().length(6) })
  .strict();

interface TokenRow {
  token_hash: string;
  email: string;
  pending_name: string | null;
  pending_password_hash: string | null;
  pending_totp_enc: string | null;
  attempts: number;
  expires_at: string | number;
  used_at: string | number | null;
}

/** A live invite, or null. One place, so the three steps cannot disagree. */
async function liveInvite(token: string, now: number): Promise<TokenRow | null> {
  const row = await getDb()
    .prepare(
      `SELECT token_hash, email, pending_name, pending_password_hash, pending_totp_enc,
              attempts, expires_at, used_at
         FROM admin_tokens
        WHERE token_hash = ? AND kind = 'invite'`,
    )
    .get<TokenRow>(sha256Hex(token));
  if (!row) return null;
  if (row.used_at !== null) return null;
  if (Number(row.expires_at) <= now) return null;
  if (row.attempts >= MAX_ATTEMPTS) return null;
  return row;
}

export const adminInviteRoutes: FastifyPluginAsync = async (app) => {
  app.post('/admin/invites/check', { config: AUTH_RATE_LIMIT }, async (req) => {
    const { token } = body(req, CheckBody);
    const row = await liveInvite(token, Date.now());
    if (!row) throw new AdminError(410, EXPIRED);
    return { email: row.email };
  });

  /**
   * Collect the name and password and mint the TOTP secret.
   *
   * The secret is stored encrypted on the token row, not handed out and
   * forgotten: `finish` has to check a code against the *same* secret the QR
   * encoded, and a secret that only lived in the response could not survive a
   * page reload between the QR screen and the code screen.
   *
   * Replayable on purpose. Someone who reloads the QR screen gets a fresh
   * secret, and the previous one is overwritten — so a half-scanned
   * authenticator is fixed by starting the step again rather than by support.
   */
  app.post('/admin/invites/start', { config: AUTH_RATE_LIMIT }, async (req) => {
    const { token, name, password } = body(req, StartBody);
    const now = Date.now();
    const row = await liveInvite(token, now);
    if (!row) throw new AdminError(410, EXPIRED);

    const secret = generateSecret();
    await getDb()
      .prepare(
        `UPDATE admin_tokens
            SET pending_name = ?, pending_password_hash = ?, pending_totp_enc = ?
          WHERE token_hash = ? AND used_at IS NULL`,
      )
      .run(name, await hashPassword(password), encryptSecret(secret), row.token_hash);

    // The secret is returned once, for the QR code and the text beneath it.
    // It is never logged (see the `redact` config in app.ts).
    return { otpauthUrl: otpauthUrl(secret, row.email), secret };
  });

  /** Prove the authenticator works, create the account, sign them in. */
  app.post('/admin/invites/finish', { config: AUTH_RATE_LIMIT }, async (req, reply) => {
    const { token, code } = body(req, FinishBody);
    const now = Date.now();
    const db = getDb();

    const row = await liveInvite(token, now);
    if (!row) throw new AdminError(410, EXPIRED);
    if (!row.pending_name || !row.pending_password_hash || !row.pending_totp_enc) {
      throw new AdminError(400, 'Set a name and password first.');
    }

    // Section 2.3 requires wrong codes here to count toward the lockout, so
    // the lockout has to be honoured here too.
    if (await isLocked(row.email, req.ip, now)) throw new AdminError(429, LOCKED_MESSAGE);

    const result = verifyTotp(decryptSecret(row.pending_totp_enc), code, now);
    if (!result) {
      await db
        .prepare('UPDATE admin_tokens SET attempts = attempts + 1 WHERE token_hash = ?')
        .run(row.token_hash);
      await recordFailure(row.email, req.ip, now);
      if (await isLocked(row.email, req.ip, now)) throw new AdminError(429, LOCKED_MESSAGE);
      throw new AdminError(401, "That code didn't work. Try again.");
    }

    /**
     * Create or reactivate, and consume the token, in one transaction.
     *
     * Reactivation rather than insert matters because a removed member keeps
     * their row — `admin_activity` references it, and that history should not
     * change its mind about who did what. Everything else about them is
     * replaced: new name, new password, new secret, and `removed_at` cleared.
     */
    const existing = await db
      .prepare('SELECT id FROM admin_users WHERE email = ?')
      .get<{ id: string }>(row.email);
    const userId = existing?.id ?? makeId('au');

    await db.transaction(async () => {
      if (existing) {
        await db
          .prepare(
            `UPDATE admin_users
                SET name = ?, password_hash = ?, totp_secret_enc = ?, totp_last_step = ?,
                    removed_at = NULL, last_active_at = ?
              WHERE id = ?`,
          )
          .run(
            row.pending_name,
            row.pending_password_hash,
            row.pending_totp_enc,
            result.step,
            now,
            userId,
          );
      } else {
        await db
          .prepare(
            `INSERT INTO admin_users
               (id, email, name, password_hash, totp_secret_enc, totp_last_step,
                created_at, last_active_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            userId,
            row.email,
            row.pending_name,
            row.pending_password_hash,
            row.pending_totp_enc,
            result.step,
            now,
            now,
          );
      }
      // Single use. Inside the transaction, so a crash between the two leaves
      // neither an account without a consumed token nor the reverse.
      await db
        .prepare('UPDATE admin_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL')
        .run(now, row.token_hash);
    })();

    const user = { id: userId, name: row.pending_name, email: row.email };
    await clearEmailFailures(row.email);
    await createSession(userId, req.headers['user-agent'], reply, now);
    // Finishing an invite signs the member in, so it is a security event and
    // stays out of the activity feed (section 9). The "invited" row that the
    // team DOES see was written when the invite was sent.
    await logSecurity(row.email, 'invite_accepted', '', existing ? 'rejoined' : 'new');

    return { user };
  });
};
