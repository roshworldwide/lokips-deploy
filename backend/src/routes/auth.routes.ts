import type { FastifyInstance, FastifyPluginAsync, FastifyRequest } from 'fastify';
import { v3Enabled } from '../lib/notifications/engine.js';
import { trackServer } from '../lib/analytics/track.js';
import { renderOrEmpty } from '../lib/notifications/render.js';
import { z } from 'zod';
import { getDb } from '../db.js';
import { hashPassword, verifyPassword } from '../auth/hash.js';
import { currentUserId, currentSessionId, requireUser } from '../auth/middleware.js';
import { AppError, Conflict, Unauthorized, BadRequest, NotFound } from '../lib/errors.js';
import { NAME_RULE_MESSAGE, nameHasBadgeSymbols } from '../lib/displayName.js';
import { parseBody, parseQuery } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { userByInviteCode } from '../lib/refer.js';
import { selfUser, safeParse, type UserRow } from '../lib/serializers.js';
import {
  assertNotLocked,
  clearAttempts,
  consumeOrThrow,
  spendAttempt,
  throttleKey,
  LOGIN_RULE,
  OTP_RULE,
  OTP_CONFIRM_RULE,
  RESET_RULE,
} from '../lib/authThrottle.js';
import { createSession, revokeSession, revokeAllSessions } from '../lib/sessions.js';
import { isCvPublished } from '../lib/cvPublished.js';
import { publishedSql, authorActiveSql } from './posts.routes.js';
import { permanentlyDeleteUser } from '../lib/accountLifecycle.js';
import { emailProvider, verificationEmail, passwordResetEmail } from '../providers/email.js';
import { smsProvider } from '../providers/sms.js';
import { env } from '../env.js';
import { pushTo } from '../lib/pushNotify.js';
import { notifyEngagement } from '../lib/engagementPush.js';
import {
  claimChallenge,
  createLoginChallenge,
  isEnabled as twoStepEnabled,
  LOGIN_CHALLENGE_TRIES,
  spendChallenge,
  useBackupCode,
  verifyCode,
} from '../lib/twoStep.js';
import { loginOptions as passkeyLoginOptions, verifyLogin as verifyPasskeyLogin } from '../lib/appPasskeys.js';
import { passkeysEnabled } from '../lib/settings.js';
import { maybeLoginAlert } from '../lib/loginAlerts.js';

const usernameRegex = /^[a-z][a-z0-9_]{2,19}$/;

/**
 * Password policy — checklist 1.4. The old rule was `min(8)` and nothing else,
 * so "password" was accepted. Complexity is deliberately modest (a letter plus
 * a digit-or-symbol, and not a well-known password): enough to kill the
 * dictionary hits that dominate credential-stuffing, without the
 * forced-symbol-and-uppercase rules that push people toward "Passw0rd!".
 *
 * Applied to signup, password reset and password change — never to LOGIN,
 * which must keep accepting whatever existing users already have.
 */
const WORST_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890',
  'qwerty123', 'qwertyui', 'iloveyou', 'admin123', 'welcome1', 'welcome123',
  'letmein1', 'abc12345', 'football', 'baseball', 'sunshine', 'princess',
  'trustno1', 'passw0rd', 'lokips123', 'monkey123', '11111111', '00000000',
]);

/**
 * Throws a BadRequest naming the rule that failed.
 *
 * Enforced here rather than as a Zod refinement because the shared `parse()`
 * helper collapses every schema failure to the message "validation failed" —
 * accurate, but it leaves a user staring at a rejected password with no idea
 * which rule they broke.
 */
function assertPasswordPolicy(password: string): void {
  if (password.length < 8) throw BadRequest('Password must be at least 8 characters.');
  if (!/[A-Za-z]/.test(password)) throw BadRequest('Password must contain at least one letter.');
  if (!/[0-9]/.test(password) && !/[^A-Za-z0-9]/.test(password)) {
    throw BadRequest('Password must contain a number or a symbol.');
  }
  if (WORST_PASSWORDS.has(password.toLowerCase())) {
    throw BadRequest('That password is too common — pick something less guessable.');
  }
}

/** Length/shape only; `assertPasswordPolicy` reports the specific rule. */
const passwordField = z.string().min(1).max(200);

/**
 * How long an unverified signup (and its emailed code's account details) lives
 * before the row is swept. It holds its EMAIL for that long, never its
 * username — see migration 051.
 */
const PENDING_SIGNUP_TTL_MS = 24 * 60 * 60 * 1000;
const EMAIL_OTP_TTL_MS = 10 * 60 * 1000;

/** Postgres unique-violation. */
const isUniqueViolation = (e: unknown): boolean => (e as { code?: string })?.code === '23505';

/**
 * Lazy TTL sweep. Called at the top of every signup (and on verify), which is
 * the only place stale rows can get in the way, so no background job is needed.
 */
async function sweepExpiredPendingSignups(): Promise<void> {
  await getDb().prepare('DELETE FROM pending_signups WHERE expires_at <= ?').run(Date.now());
}

/** Store/refresh the email OTP and mail it. Shared by signup and resend. */
async function issueEmailOtp(req: FastifyRequest, email: string): Promise<{ code: string; expiresAt: number }> {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = Date.now() + EMAIL_OTP_TTL_MS;
  await getDb()
    .prepare(
      `INSERT INTO email_verifications (email, code, expires_at) VALUES (?, ?, ?)
       ON CONFLICT (email) DO UPDATE SET code = EXCLUDED.code, expires_at = EXCLUDED.expires_at`,
    )
    .run(email, code, expiresAt);
  const msg = verificationEmail(code);
  msg.to = email;
  try {
    await emailProvider().send(msg);
  } catch (err) {
    req.log.error({ err }, 'verification email failed to send');
  }
  return { code, expiresAt };
}

// A fixed OTP accepted ONLY in non-production, so developers can test verify
// flows without a live SMS/email provider. Never accepted when NODE_ENV=production.
const DEV_OTP = '000000';
const devBypass = (code: string) => env.NODE_ENV !== 'production' && code === DEV_OTP;

const SignupBody = z
  .object({
    name: z.string().trim().min(1).max(120),
    username: z.string().trim().toLowerCase().regex(usernameRegex, 'invalid username'),
    email: z.string().trim().toLowerCase().email().max(254),
    password: passwordField,
    type: z.enum(['individual', 'company', 'club']).default('individual'),
    interests: z.array(z.string().min(1).max(60)).max(50).default([]),
    /**
     * Refer & User Fest C3 (migration 070). Optional, and an unknown code
     * never fails sign-up — the response says `inviteCodeInvalid: true` and
     * the account is created anyway. Losing an account over a mistyped
     * referral code would be a far worse bug than losing the referral.
     *
     * This schema is `.strict()`, which is why the field had to exist here
     * before any client could send it.
     */
    inviteCode: z.string().trim().max(64).nullish(),
  })
  .strict();

const LoginBody = z
  .object({
    identifier: z.string().trim().min(1).max(254),
    password: z.string().min(1).max(200),
  })
  .strict();

const TwoStepLoginBody = z
  .object({
    challengeId: z.string().min(1).max(64),
    code: z.string().max(32).optional(),
    backupCode: z.string().max(64).optional(),
  })
  .strict();

const ExistsQuery = z.object({ identifier: z.string().trim().min(1).max(254) }).strict();
// No `max` on purpose: a value that isn't a valid username — however long, e.g.
// a paragraph pasted into the field — is answered 200 `invalid`, never a 400 the
// form would have to show as "couldn't check". Node's 16 KB header limit bounds
// it, and the check itself is signup's anchored regex.
const UsernameAvailableQuery = z.object({ username: z.string().default('') }).strict();

const PasswordResetRequestBody = z.object({ identifier: z.string().min(1).max(254) }).strict();
const PasswordResetConfirmBody = z
  .object({ token: z.string().min(8).max(200), password: passwordField })
  .strict();
const PasswordResetConfirmCodeBody = z
  .object({
    identifier: z.string().min(1).max(254),
    code: z.string().min(4).max(8),
    password: passwordField,
  })
  .strict();

const EmailVerifyRequestBody = z.object({ email: z.string().email() }).strict();
const EmailVerifyConfirmBody = z
  .object({ email: z.string().email(), code: z.string().min(4).max(8) })
  .strict();

const PhoneVerifyRequestBody = z.object({ phone: z.string().trim().min(6).max(20) }).strict();
const PhoneVerifyConfirmBody = z
  .object({ phone: z.string().trim().min(6).max(20), code: z.string().min(4).max(8) })
  .strict();

const OnboardingBody = z
  .object({
    interests: z.array(z.string().min(1).max(60)).min(1).max(50),
    follow: z.array(z.string().min(1).max(128)).max(200).default([]),
  })
  .strict();

/** Create a session row + sign a JWT that embeds its sid (so it can be revoked). */
async function issueToken(app: FastifyInstance, req: FastifyRequest, user: { id: string; username: string }): Promise<string> {
  const userAgent = (req.headers['user-agent'] as string | undefined) ?? null;
  const sid = await createSession(user.id, userAgent);
  void maybeLoginAlert(user.id, sid, userAgent); // Settings: security.login_alerts
  return app.jwt.sign({ sub: user.id, username: user.username, sid });
}

async function loadUserExtras(userId: string) {
  const db = getDb();
  const followers = ((await db.prepare('SELECT COUNT(*) AS c FROM follows WHERE followed_id = ?').get(userId)) as { c: number }).c;
  const following = ((await db.prepare('SELECT COUNT(*) AS c FROM follows WHERE follower_id = ?').get(userId)) as { c: number }).c;
  const interests = ((await db.prepare('SELECT interest FROM user_interests WHERE user_id = ?').all(userId)) as { interest: string }[]).map((r) => r.interest);
  const followingList = ((await db.prepare('SELECT followed_id AS id FROM follows WHERE follower_id = ?').all(userId)) as { id: string }[]).map((r) => r.id);
  // Must match users.routes.ts exactly. `selfUser` defaults a missing
  // postsCount to 0, so leaving it out here does not omit the field — it sends
  // a confident zero, and the iOS profile overwrites the real count with it on
  // every /auth/me refresh.
  const postsCount = ((await db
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
    .get(userId, userId)) as { c: number }).c;
  return { followers, following, postsCount, interests, followingList, cvPublished: await isCvPublished(userId) };
}

const routes: FastifyPluginAsync = async (app) => {
  /**
   * SIGNUP — parks the registration, it does NOT create an account.
   *
   * Previously this inserted a `users` row and handed back a JWT, so a user who
   * bailed out at the email-verification step had still permanently burned the
   * username. Now the registration lives in `pending_signups` (24h TTL) and the
   * real `users` row is created only by `POST /auth/email-verify/confirm`.
   *
   * A pending signup does NOT reserve its username (2026-10-04, migration 051):
   * until an email is verified the name is free for anyone, so two people may
   * both be mid-signup with it and the first to confirm their code gets it.
   *
   * Contract change for clients: the response contains NO `token` and NO `user`.
   *   201 { pending: true, email, expiresAt, devCode? }
   * The token + user arrive from `/auth/email-verify/confirm`.
   */
  app.post('/signup', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = parseBody(req, SignupBody);
    assertPasswordPolicy(body.password);
    if (nameHasBadgeSymbols(body.name)) throw new AppError(422, 'NameNotAllowed', NAME_RULE_MESSAGE);
    const db = getDb();

    await sweepExpiredPendingSignups();

    const existsUsername = await db.prepare('SELECT 1 FROM users WHERE username = ?').get(body.username);
    if (existsUsername) throw Conflict('username already taken');
    const existsEmail = await db.prepare('SELECT 1 FROM users WHERE email = ?').get(body.email);
    if (existsEmail) throw Conflict('email already registered');

    // Same person restarting signup (possibly with a different username):
    // drop their old reservation so it does not collide with itself.
    await db.prepare('DELETE FROM pending_signups WHERE email = ?').run(body.email);

    /**
     * Resolved here only to tell the client straight away; it is resolved
     * AGAIN at /auth/email-verify/confirm, because the inviter may delete
     * their account during the 24 hours in between and the code is stored
     * either way (users.invited_code outlives users.invited_by_user_id).
     */
    const inviteCode = body.inviteCode && body.inviteCode !== '' ? body.inviteCode : null;
    const inviteCodeInvalid = inviteCode ? !(await userByInviteCode(inviteCode)) : false;

    const now = Date.now();
    const passwordHash = await hashPassword(body.password);
    try {
      await db
        .prepare(
          `INSERT INTO pending_signups (id, name, username, email, password_hash, type, interests_json, created_at, expires_at, invite_code)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          makeId('psg'),
          body.name,
          body.username,
          body.email,
          passwordHash,
          body.type,
          JSON.stringify(body.interests),
          now,
          now + PENDING_SIGNUP_TTL_MS,
          inviteCode,
        );
    } catch (err) {
      // Lost a race against a concurrent signup for the same email (the only
      // unique column left on pending_signups).
      if (isUniqueViolation(err)) throw Conflict('email already registered');
      throw err;
    }

    const { code, expiresAt } = await issueEmailOtp(req, body.email);
    reply.code(201);
    const res: Record<string, unknown> = { pending: true, email: body.email, expiresAt };
    // Additive, and only when there is something to say: a client that knows
    // nothing about invite codes sees exactly the response it always did.
    if (inviteCodeInvalid) res.inviteCodeInvalid = true;
    if (env.NODE_ENV !== 'production') res.devCode = code;
    return res;
  });

  /**
   * The signup form's live "is this username free?" check (A1).
   *
   * Exact and case-insensitive (`users.username` is citext) against REGISTERED
   * accounts only — a pending signup never reserves its name (migration 051),
   * so this answers exactly what `POST /auth/signup` will decide. The clients
   * used to approximate it with the fuzzy user search, which could only ever
   * say "no match", never "taken".
   *
   *   200 { available: true,  reason: null }
   *   200 { available: false, reason: 'taken' }
   *   200 { available: false, reason: 'invalid' }  — fails signup's format rule
   *
   * Lenient limit: it fires as the user types, and it reveals no more than
   * signup itself already does.
   */
  app.get('/username-available', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const { username } = parseQuery(req, UsernameAvailableQuery);
    // Signup's own field schema, so "valid" can never drift from what it accepts.
    const parsed = SignupBody.shape.username.safeParse(username);
    if (!parsed.success) return { available: false, reason: 'invalid' };
    const taken = await getDb().prepare('SELECT 1 AS ok FROM users WHERE username = ?').get(parsed.data);
    return taken ? { available: false, reason: 'taken' } : { available: true, reason: null };
  });

  /**
   * Does this email/username exist? Used by the "add an existing account" flow
   * so the identifier step can say "not registered" BEFORE asking for a
   * password, instead of failing after it.
   *
   * This deliberately confirms account existence (the product asks for that
   * exact message), so it is rate-limited harder than login to blunt
   * enumeration sweeps, and returns nothing else about the account.
   */
  app.get('/exists', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const { identifier } = parseQuery(req, ExistsQuery);
    const ident = identifier.trim().toLowerCase().replace(/^@/, '');
    const row = (await getDb()
      .prepare('SELECT id FROM users WHERE (email = ? OR username = ?) AND deleted_at IS NULL LIMIT 1')
      .get(ident, ident)) as { id: string } | undefined;
    // `userId` lets the client check its own device's signed-in accounts
    // without a second round trip. It is not sensitive on its own.
    return { exists: !!row, userId: row?.id ?? null };
  });

  app.post('/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, LoginBody);
    const db = getDb();
    const ident = body.identifier.trim().toLowerCase();
    // Account lockout (checklist 1.3). Keyed on the identifier being attacked,
    // not on req.ip - the per-IP limiter above is bypassable by rotating
    // X-Forwarded-For, this is not. Checked before the user lookup so a locked
    // account gives the same answer whether or not it exists.
    const lockKey = throttleKey('login', ident);
    await assertNotLocked(lockKey);
    // Every try is counted up front, success included (cleared below), so
    // parallel guesses share the 5 — and "no such user" counts the same as a
    // wrong password, or username enumeration would be free.
    await spendAttempt(lockKey, LOGIN_RULE);
    const row = (await db
      .prepare('SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1')
      .get(ident, ident)) as (UserRow & { password_hash: string }) | undefined;
    if (!row || (row as UserRow & { deleted_at?: number }).deleted_at) {
      trackServer('login_failed', null, { method: 'password', reason: 'no_account' }, req);
      throw Unauthorized('invalid credentials');
    }
    // A pending_deletion account whose 31-day grace period has already passed is
    // due for the same permanent scrub DELETE /users/me performs — there's no
    // scheduler in this codebase to have done it automatically at the deadline
    // (see accountLifecycle.ts), so it runs now, on this login attempt, and the
    // attempt is then rejected exactly like any other deleted account.
    const lifecycle = row as UserRow & { status?: string; deletion_scheduled_at?: number | null };
    if (lifecycle.status === 'pending_deletion' && lifecycle.deletion_scheduled_at != null && lifecycle.deletion_scheduled_at <= Date.now()) {
      await permanentlyDeleteUser(row.id);
      throw Unauthorized('invalid credentials');
    }
    const ok = await verifyPassword(body.password, row.password_hash);
    if (!ok) {
      trackServer('login_failed', row.id, { method: 'password', reason: 'wrong_password' }, req);
      throw Unauthorized('invalid credentials');
    }
    await clearAttempts(lockKey); // a good password wipes the streak
    // Two-step on (iOS builds 51+): no session yet, the code comes next. The
    // app keeps challengeId in memory; nothing about the user is sent.
    if (await twoStepEnabled(row.id)) {
      return { challenge: 'two_step', challengeId: await createLoginChallenge(row.id) };
    }
    const token = await issueToken(app, req, row);
    trackServer('login_succeeded', row.id, { method: 'password' }, req);
    return { token, user: selfUser(row, await loadUserExtras(row.id)) };
  });

  /**
   * The second step of a two-step login: a 6-digit code or one backup code.
   *   200 { token, user }
   *   401 wrong code (the app shows "That code didn't work.")
   *   409 the challenge is used up (five wrong codes) or expired: log in again
   *   429 too many wrong codes for this account
   */
  app.post('/login/two-step', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, TwoStepLoginBody);
    // Both limits are spent BEFORE the code is checked, atomically, so
    // parallel guesses can't each see "no tries used yet".
    const claim = await claimChallenge(body.challengeId);
    if (!claim) throw Conflict('Too many attempts. Log in again.');
    const userId = claim.userId;
    const lockKey = throttleKey('two_step', userId);
    await assertNotLocked(lockKey);
    await spendAttempt(lockKey, LOGIN_RULE);
    const ok =
      body.code !== undefined
        ? await verifyCode(userId, body.code)
        : body.backupCode !== undefined
          ? await useBackupCode(userId, body.backupCode)
          : false;
    if (!ok) {
      trackServer('login_failed', userId, { method: 'two_step', reason: 'other' }, req);
      if (claim.attempts >= LOGIN_CHALLENGE_TRIES) throw Conflict('Too many attempts. Log in again.');
      throw Unauthorized("That code didn't work.");
    }
    if (!(await spendChallenge(body.challengeId))) throw Conflict('Too many attempts. Log in again.');
    await clearAttempts(lockKey);
    const row = (await getDb().prepare('SELECT * FROM users WHERE id = ?').get(userId)) as
      | (UserRow & { deleted_at?: number | null })
      | undefined;
    if (!row || row.deleted_at) throw Unauthorized('invalid credentials');
    const token = await issueToken(app, req, row);
    trackServer('login_succeeded', row.id, { method: 'two_step' }, req);
    return { token, user: selfUser(row, await loadUserExtras(row.id)) };
  });

  /** What the login screen may offer. Passkeys stay off until the app's
   *  webcredentials association exists (PASSKEYS_ENABLED). */
  app.get('/config', async () => ({ passkeys: passkeysEnabled() }));

  app.post('/passkey/options', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async () => {
    if (!passkeysEnabled()) throw NotFound('passkeys are not available');
    return passkeyLoginOptions();
  });

  // A passkey is a whole login on its own: it never asks for the two-step code.
  app.post('/passkey', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    if (!passkeysEnabled()) throw NotFound('passkeys are not available');
    const userId = await verifyPasskeyLogin(req.body as never);
    if (!userId) {
      trackServer('login_failed', null, { method: 'passkey', reason: 'other' }, req);
      throw Unauthorized('passkey not recognised');
    }
    const row = (await getDb().prepare('SELECT * FROM users WHERE id = ?').get(userId)) as
      | (UserRow & { deleted_at?: number | null; status?: string; deletion_scheduled_at?: number | null })
      | undefined;
    if (!row || row.deleted_at) throw Unauthorized('invalid credentials');
    if (row.status === 'pending_deletion' && row.deletion_scheduled_at != null && row.deletion_scheduled_at <= Date.now()) {
      await permanentlyDeleteUser(row.id);
      throw Unauthorized('invalid credentials');
    }
    const token = await issueToken(app, req, row);
    trackServer('login_succeeded', row.id, { method: 'passkey' }, req);
    return { token, user: selfUser(row, await loadUserExtras(row.id)) };
  });

  app.post('/logout', { preHandler: requireUser }, async (req) => {
    const sid = currentSessionId(req);
    if (sid) await revokeSession(sid); // server-side revocation: the JWT stops working
    return { ok: true };
  });

  app.post('/logout-all', { preHandler: requireUser }, async (req) => {
    await revokeAllSessions(currentUserId(req));
    return { ok: true };
  });

  app.get('/me', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const db = getDb();
    const row = (await db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) as UserRow | undefined;
    if (!row) throw Unauthorized('account no longer exists');
    return { user: selfUser(row, await loadUserExtras(userId)) };
  });

  /**
   * In-place password change for a signed-in user: current password verified,
   * new one set - no OTP round trip. The Settings "Change password" page uses
   * this; the OTP reset flow stays for users who FORGOT the current password.
   *
   * The current password is required even though the caller already holds a
   * valid session (checklist 5.2): a stolen token must not be enough to lock
   * the real owner out of their own account.
   */
  app.post(
    '/change-password',
    { preHandler: requireUser, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req) => {
      const userId = currentUserId(req);
      const body = parseBody(
        req,
        z
          .object({
            currentPassword: z.string().min(1).max(200),
            newPassword: passwordField,
          })
          .strict(),
      );
      assertPasswordPolicy(body.newPassword);
      const db = getDb();
      const row = (await db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId)) as
        | { password_hash: string }
        | undefined;
      if (!row) throw NotFound('user not found');
      // Wrong current-password guesses count against the same lockout budget as
      // login, so an open session can't be used as an unmetered password oracle.
      const changeKey = throttleKey('pwchange', userId);
      await assertNotLocked(changeKey);
      // Counted before checking, so parallel guesses share the budget.
      await spendAttempt(changeKey, LOGIN_RULE);
      const ok = await verifyPassword(body.currentPassword, row.password_hash);
      if (!ok) throw BadRequest('Current password is incorrect.');
      await clearAttempts(changeKey);
      const hash = await hashPassword(body.newPassword);
      await db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hash, Date.now(), userId);
      // Changing the password invalidates every OTHER session, but not this one.
      await revokeAllSessions(userId, currentSessionId(req));
      return { ok: true };
    },
  );

  app.post('/password-reset/request', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, PasswordResetRequestBody);
    const db = getDb();
    const ident = body.identifier.trim().toLowerCase();
    // Per-identifier cap (checklist 1.6 / 1.2): bounds reset-mail bombing of a
    // single account regardless of source IP. Consumed before the existence
    // check so the throttle can't be used to probe which accounts are real.
    await consumeOrThrow(throttleKey('pwreset', ident), RESET_RULE);
    const row = (await db.prepare('SELECT id, email FROM users WHERE email = ? OR username = ?').get(ident, ident)) as
      | { id: string; email: string }
      | undefined;
    // Always return ok; we deliberately don't leak whether the user exists.
    if (!row) return { ok: true };
    const token = makeId('rst');
    const code = String(Math.floor(100000 + Math.random() * 900000));
    await db.prepare('INSERT INTO password_resets (token, user_id, code, expires_at) VALUES (?, ?, ?, ?)')
      .run(token, row.id, code, Date.now() + 1000 * 60 * 30); // 30 min
    const link = `${env.APP_BASE_URL.replace(/\/$/, '')}/#/reset-password?token=${encodeURIComponent(token)}`;
    const msg = passwordResetEmail(link, code);
    msg.to = row.email;
    try {
      await emailProvider().send(msg);
    } catch (err) {
      req.log.error({ err }, 'password reset email failed to send');
    }
    if (env.NODE_ENV !== 'production') return { ok: true, devToken: token, devCode: code };
    return { ok: true };
  });

  // Reset using the 6-digit code from the email (in-app flow).
  app.post('/password-reset/confirm-code', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, PasswordResetConfirmCodeBody);
    assertPasswordPolicy(body.password);
    const db = getDb();
    const ident = body.identifier.trim().toLowerCase();
    // A 6-digit reset code is a 10^6 keyspace; without a per-identifier cap it
    // can be walked exhaustively by someone who can't read the mail (1.6).
    const guessKey = throttleKey('pwreset-code', ident);
    await assertNotLocked(guessKey);
    // Counted before checking: a burst of parallel guesses shares the cap
    // instead of each reading "no guesses yet".
    await spendAttempt(guessKey, OTP_CONFIRM_RULE);
    const user = (await db.prepare('SELECT id FROM users WHERE email = ? OR username = ?').get(ident, ident)) as
      | { id: string }
      | undefined;
    if (!user) throw BadRequest('invalid or expired code');
    const row = (await db
      .prepare(
        `SELECT token FROM password_resets
          WHERE user_id = ? AND code = ? AND used = 0 AND expires_at > ?
          ORDER BY expires_at DESC LIMIT 1`,
      )
      .get(user.id, body.code, Date.now())) as { token: string } | undefined;
    if (!row) throw BadRequest('invalid or expired code');
    await clearAttempts(guessKey);
    const hash = await hashPassword(body.password);
    await db.transaction(async () => {
      await db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hash, Date.now(), user.id);
      await db.prepare('UPDATE password_resets SET used = 1 WHERE token = ?').run(row.token);
      await revokeAllSessions(user.id);
    })();
    return { ok: true };
  });

  app.post('/password-reset/confirm', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, PasswordResetConfirmBody);
    assertPasswordPolicy(body.password);
    const db = getDb();
    const row = (await db.prepare('SELECT user_id, expires_at, used FROM password_resets WHERE token = ?').get(body.token)) as
      | { user_id: string; expires_at: number; used: number }
      | undefined;
    if (!row || row.used || row.expires_at < Date.now()) throw BadRequest('invalid or expired token');
    const hash = await hashPassword(body.password);
    await db.transaction(async () => {
      await db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hash, Date.now(), row.user_id);
      await db.prepare('UPDATE password_resets SET used = 1 WHERE token = ?').run(body.token);
      // Reset-of-password revokes all existing sessions for safety.
      await revokeAllSessions(row.user_id);
    })();
    // After commit. With NOTIF_V3 on, the engine's tx_password_changed
    // trigger listens to this and sends the push itself.
    trackServer('password_reset_completed', row.user_id, {}, req);

    // The v2 push only fires while the engine is off, so exactly one
    // notification goes out either way rather than two during the rollout.
    if (!v3Enabled()) {
      void pushTo(row.user_id, {
        title: renderOrEmpty('tx_password_changed', 'A').title,
        body: renderOrEmpty('tx_password_changed', 'A').body,
        type: 'password_reset_completed',
        category: 'transactional',
      });
    }
    return { ok: true };
  });

  /** Send (or re-send) the email OTP. Works for a pending signup and for an
   *  existing user re-verifying their address — both are keyed by email. */
  app.post('/email-verify/request', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, EmailVerifyRequestBody);
    const email = body.email.toLowerCase();
    // Per-address cap (checklist 1.2). The per-IP limit above is bypassable by
    // rotating X-Forwarded-For; this one bounds how much mail any single
    // address can be made to receive, whoever asks for it.
    await consumeOrThrow(throttleKey('emailotp', email), OTP_RULE);
    const { code } = await issueEmailOtp(req, email);
    if (env.NODE_ENV !== 'production') return { ok: true, devCode: code };
    return { ok: true };
  });

  /**
   * CONFIRM the email OTP. Two cases, distinguished by whether a pending signup
   * exists for the address:
   *
   *   a) pending signup → the `users` row is created HERE, and the response
   *      carries the auth token + user:  { ok: true, token, user }
   *   b) existing user  → marks the address verified (old behaviour):
   *      { ok: true }
   *
   * Clients drive the whole signup off (a): read `token`/`user` from this call.
   */
  app.post('/email-verify/confirm', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, EmailVerifyConfirmBody);
    const email = body.email.toLowerCase();
    const db = getDb();
    // The signup OTP is 6 digits and gates account CREATION, so it must not be
    // walkable. Wrong guesses lock the address (checklist 1.2).
    const guessKey = throttleKey('emailotp-confirm', email);
    await assertNotLocked(guessKey);
    await spendAttempt(guessKey, OTP_CONFIRM_RULE); // counted before checking, as above
    const row = (await db.prepare('SELECT code, expires_at FROM email_verifications WHERE email = ?').get(email)) as
      | { code: string; expires_at: number }
      | undefined;
    if (!devBypass(body.code)) {
      if (!row || row.code !== body.code || row.expires_at < Date.now()) throw BadRequest('invalid or expired code');
    }
    await clearAttempts(guessKey);

    await sweepExpiredPendingSignups();
    const pending = (await db
      .prepare('SELECT * FROM pending_signups WHERE email = ?')
      .get(email)) as
      | {
          id: string;
          name: string;
          username: string;
          email: string;
          password_hash: string;
          type: string;
          interests_json: string;
          invite_code: string | null;
        }
      | undefined;

    if (pending) {
      // The username was never reserved, so someone else may have verified
      // with it since this signup started. Say so in words the clients route
      // on (/username/ → back to the username step); the pending row stays, so
      // a retry of POST /auth/signup with a new name just replaces it.
      if (await db.prepare('SELECT 1 FROM users WHERE username = ?').get(pending.username)) {
        throw Conflict(`username @${pending.username} was just taken — go back and choose another`);
      }
      const id = makeId('usr');
      const now = Date.now();
      const joined = new Date(now).toISOString();
      const interests = (safeParse<string[]>(pending.interests_json) ?? []).slice(0, 50);
      /**
       * Refer & User Fest C3. Resolved here, not at sign-up, because up to 24
       * hours pass in between and the inviter may have deleted their account.
       * The code is stored whatever the answer: `invited_code` is the record
       * that an invite happened, and it outlives `invited_by_user_id` (whose
       * FK is ON DELETE SET NULL).
       */
      const inviter = pending.invite_code ? await userByInviteCode(pending.invite_code) : null;
      try {
        await db.transaction(async () => {
          await db
            .prepare(
              `INSERT INTO users (id, name, username, email, password_hash, type, joined_date, created_at, updated_at, email_verified, email_verified_at,
                                  invited_by_user_id, invited_code, invited_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
            )
            .run(
              id,
              pending.name,
              pending.username,
              pending.email,
              pending.password_hash,
              pending.type,
              joined,
              now,
              now,
              now,
              inviter?.id ?? null,
              pending.invite_code,
              pending.invite_code ? now : null,
            );
          const ins = db.prepare('INSERT INTO user_interests (user_id, interest) VALUES (?, ?) ON CONFLICT DO NOTHING');
          for (const i of interests) await ins.run(id, i);
          await db.prepare('DELETE FROM pending_signups WHERE id = ?').run(pending.id);
          await db.prepare('DELETE FROM email_verifications WHERE email = ?').run(email);
        })();
      } catch (err) {
        if (isUniqueViolation(err)) throw Conflict('username or email already registered');
        throw err;
      }
      /**
       * The account exists as of this line, so this is where signup completes
       * — `POST /auth/signup` only parks a `pending_signups` row, and someone
       * who never enters the code never became a user.
       *
       * Without this the admin portal's "New signups" and "Day-7 retention"
       * cards read "Not live yet" forever: both are built from
       * `signup_completed` (lib/adminMetrics.ts), the automation catalogue has
       * a `signup_completed` trigger that could never fire, and nothing
       * anywhere errored to say so.
       */
      trackServer('signup_completed', id, { method: 'email' }, req);

      const userRow = (await db.prepare('SELECT * FROM users WHERE id = ?').get(id)) as UserRow;
      const token = await issueToken(app, req, userRow);
      return { ok: true, token, user: selfUser(userRow, await loadUserExtras(id)) };
    }

    await db.prepare('UPDATE users SET email_verified = 1, email_verified_at = ?, updated_at = ? WHERE email = ?')
      .run(Date.now(), Date.now(), email);
    await db.prepare('DELETE FROM email_verifications WHERE email = ?').run(email);
    return { ok: true };
  });

  app.post(
    '/phone-verify/request',
    { preHandler: requireUser, config: { rateLimit: { max: 3, timeWindow: '1 minute' } } },
    async (req) => {
      const userId = currentUserId(req);
      const body = parseBody(req, PhoneVerifyRequestBody);
      const phone = body.phone.trim();
      const db = getDb();
      // Per-number cap on top of the per-IP limit: SMS costs real money, and a
      // signed-in attacker could otherwise pump codes at any handset (1.2).
      await consumeOrThrow(throttleKey('phoneotp', phone), OTP_RULE);
      const taken = await db.prepare('SELECT 1 FROM users WHERE phone = ? AND phone_verified = 1 AND id <> ?').get(phone, userId);
      if (taken) throw Conflict('that phone number is already in use');
      const code = String(Math.floor(100000 + Math.random() * 900000));
      const now = Date.now();
      await db.prepare(
        `INSERT INTO phone_otps (user_id, phone, code, attempts, expires_at, created_at)
           VALUES (?, ?, ?, 0, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           phone = excluded.phone, code = excluded.code, attempts = 0,
           expires_at = excluded.expires_at, created_at = excluded.created_at`,
      ).run(userId, phone, code, now + 1000 * 60 * 10, now);
      try {
        await smsProvider().sendOtp(phone, code);
      } catch (err) {
        req.log.error({ err }, 'OTP SMS failed to send');
      }
      if (env.NODE_ENV !== 'production') return { ok: true, devCode: code };
      return { ok: true };
    },
  );

  app.post(
    '/phone-verify/confirm',
    { preHandler: requireUser, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (req) => {
      const userId = currentUserId(req);
      const body = parseBody(req, PhoneVerifyConfirmBody);
      const phone = body.phone.trim();
      const db = getDb();
      const row = (await db.prepare('SELECT phone, code, attempts, expires_at FROM phone_otps WHERE user_id = ?').get(userId)) as
        | { phone: string; code: string; attempts: number; expires_at: number }
        | undefined;
      if (!devBypass(body.code)) {
        if (!row || row.phone !== phone) throw BadRequest('request a verification code first');
        if (row.expires_at < Date.now()) throw BadRequest('code expired — request a new one');
        if (row.attempts >= 5) throw BadRequest('too many attempts — request a new code');
        if (row.code !== body.code) {
          await db.prepare('UPDATE phone_otps SET attempts = attempts + 1 WHERE user_id = ?').run(userId);
          throw BadRequest('invalid code');
        }
      }
      const now = Date.now();
      try {
        await db.transaction(async () => {
          await db.prepare('UPDATE users SET phone = ?, phone_verified = 1, updated_at = ? WHERE id = ?').run(phone, now, userId);
          await db.prepare('DELETE FROM phone_otps WHERE user_id = ?').run(userId);
        })();
      } catch {
        // Hits the partial unique index → phone already verified by another user.
        throw Conflict('that phone number is already in use');
      }
      const userRow = (await db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) as UserRow;
      return { ok: true, user: selfUser(userRow, await loadUserExtras(userId)) };
    },
  );

  app.post('/onboarding', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, OnboardingBody);
    const db = getDb();
    const followed: string[] = [];
    await db.transaction(async () => {
      await db.prepare('DELETE FROM user_interests WHERE user_id = ?').run(userId);
      const ins = db.prepare('INSERT INTO user_interests (user_id, interest) VALUES (?, ?) ON CONFLICT DO NOTHING');
      for (const i of body.interests) await ins.run(userId, i);
      const fol = db.prepare('INSERT INTO follows (follower_id, followed_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING');
      const now = Date.now();
      for (const target of body.follow) {
        if (target === userId) continue;
        const exists = await db.prepare('SELECT 1 FROM users WHERE id = ?').get(target);
        if (exists) {
          await fol.run(userId, target, now);
          followed.push(target);
        }
      }
      await db.prepare('UPDATE users SET is_onboarded = 1, updated_at = ? WHERE id = ?').run(now, userId);
    })();

    // Same "you got a new follower" notification the regular follow endpoint
    // sends (follows.routes.ts) — the mandatory onboarding follow screen was
    // silently skipping it. Fired after the transaction commits, same reason
    // pushTo() itself detaches: a fire-and-forget query must never share a
    // connection that's about to be released back to the pool.
    if (followed.length > 0) {
      const meRow = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(userId)) as
        | { name: string; username: string; avatar_url: string | null }
        | undefined;
      const payload = JSON.stringify({ userName: meRow?.name, userHandle: meRow?.username, userAvatar: meRow?.avatar_url });
      for (const target of followed) {
        const notificationId = makeId('ntf');
        await db.prepare(
          `INSERT INTO notifications (id, user_id, actor_id, type, payload_json, created_at)
           VALUES (?, ?, ?, 'follow', ?, ?)`,
        ).run(notificationId, target, userId, payload, Date.now());
        void notifyEngagement(target, 'follow', 'follow', {
          title: `${meRow?.name ?? 'Someone'} started following you`,
          body: 'Nayaa fan mila. Follow back optional, no pressure.',
          actorId: userId,
          notificationId,
        });
      }
    }

    const row = (await db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) as UserRow;
    return { user: selfUser(row, await loadUserExtras(userId)) };
  });
};

export default routes;
