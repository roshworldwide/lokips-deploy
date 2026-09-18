import type { FastifyInstance, FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { hashPassword, verifyPassword } from '../auth/hash.js';
import { currentUserId, currentSessionId, requireUser } from '../auth/middleware.js';
import { Conflict, Unauthorized, BadRequest, NotFound } from '../lib/errors.js';
import { parseBody, parseQuery } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { publicUser, selfUser, safeParse, type UserRow } from '../lib/serializers.js';
import {
  assertNotLocked,
  recordAttempt,
  clearAttempts,
  consumeOrThrow,
  throttleKey,
  LOGIN_RULE,
  OTP_RULE,
  OTP_CONFIRM_RULE,
  RESET_RULE,
} from '../lib/authThrottle.js';
import { createSession, revokeSession, revokeAllSessions } from '../lib/sessions.js';
import { emailProvider, verificationEmail, passwordResetEmail } from '../providers/email.js';
import { smsProvider } from '../providers/sms.js';
import { env } from '../env.js';

const usernameRegex = /^[a-z][a-z0-9_]{2,19}$/;

const WORST_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890',
  'qwerty123', 'qwertyui', 'iloveyou', 'admin123', 'welcome1', 'welcome123',
  'letmein1', 'abc12345', 'football', 'baseball', 'sunshine', 'princess',
  'trustno1', 'passw0rd', 'lokips123', 'monkey123', '11111111', '00000000',
]);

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

const passwordField = z.string().min(1).max(200);

const PENDING_SIGNUP_TTL_MS = 24 * 60 * 60 * 1000;
const EMAIL_OTP_TTL_MS = 10 * 60 * 1000;

const isUniqueViolation = (e: unknown): boolean => (e as { code?: string })?.code === '23505';

async function sweepExpiredPendingSignups(): Promise<void> {
  await getDb().prepare('DELETE FROM pending_signups WHERE expires_at <= ?').run(Date.now());
}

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
  })
  .strict();

const LoginBody = z
  .object({
    identifier: z.string().trim().min(1).max(254),
    password: z.string().min(1).max(200),
  })
  .strict();

const ExistsQuery = z.object({ identifier: z.string().trim().min(1).max(254) }).strict();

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

async function issueToken(app: FastifyInstance, req: FastifyRequest, user: { id: string; username: string }): Promise<string> {
  const sid = await createSession(user.id, (req.headers['user-agent'] as string | undefined) ?? null);
  return app.jwt.sign({ sub: user.id, username: user.username, sid });
}

async function loadUserExtras(userId: string) {
  const db = getDb();
  const followers = ((await db.prepare('SELECT COUNT(*) AS c FROM follows WHERE followed_id = ?').get(userId)) as { c: number }).c;
  const following = ((await db.prepare('SELECT COUNT(*) AS c FROM follows WHERE follower_id = ?').get(userId)) as { c: number }).c;
  const interests = ((await db.prepare('SELECT interest FROM user_interests WHERE user_id = ?').all(userId)) as { interest: string }[]).map((r) => r.interest);
  const followingList = ((await db.prepare('SELECT followed_id AS id FROM follows WHERE follower_id = ?').all(userId)) as { id: string }[]).map((r) => r.id);
  return { followers, following, interests, followingList };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/signup', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = parseBody(req, SignupBody);
    assertPasswordPolicy(body.password);
    const db = getDb();

    await sweepExpiredPendingSignups();

    const existsUsername = await db.prepare('SELECT 1 FROM users WHERE username = ?').get(body.username);
    if (existsUsername) throw Conflict('username already taken');
    const existsEmail = await db.prepare('SELECT 1 FROM users WHERE email = ?').get(body.email);
    if (existsEmail) throw Conflict('email already registered');

    await db.prepare('DELETE FROM pending_signups WHERE email = ?').run(body.email);

    const pendingUsername = await db.prepare('SELECT 1 FROM pending_signups WHERE username = ?').get(body.username);
    if (pendingUsername) throw Conflict('username already taken');

    const now = Date.now();
    const passwordHash = await hashPassword(body.password);
    try {
      await db
        .prepare(
          `INSERT INTO pending_signups (id, name, username, email, password_hash, type, interests_json, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        );
    } catch (err) {
      if (isUniqueViolation(err)) throw Conflict('username already taken');
      throw err;
    }

    const { code, expiresAt } = await issueEmailOtp(req, body.email);
    reply.code(201);
    const res: Record<string, unknown> = { pending: true, email: body.email, expiresAt };
    if (env.NODE_ENV !== 'production') res.devCode = code;
    return res;
  });

  app.get('/exists', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const { identifier } = parseQuery(req, ExistsQuery);
    const ident = identifier.trim().toLowerCase().replace(/^@/, '');
    const row = (await getDb()
      .prepare('SELECT id FROM users WHERE (email = ? OR username = ?) AND deleted_at IS NULL LIMIT 1')
      .get(ident, ident)) as { id: string } | undefined;
    return { exists: !!row, userId: row?.id ?? null };
  });

  app.post('/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, LoginBody);
    const db = getDb();
    const ident = body.identifier.trim().toLowerCase();
    const lockKey = throttleKey('login', ident);
    await assertNotLocked(lockKey);
    const row = (await db
      .prepare('SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1')
      .get(ident, ident)) as (UserRow & { password_hash: string }) | undefined;
    if (!row || (row as UserRow & { deleted_at?: number }).deleted_at) {
      await recordAttempt(lockKey, LOGIN_RULE);
      throw Unauthorized('invalid credentials');
    }
    const ok = await verifyPassword(body.password, row.password_hash);
    if (!ok) {
      await recordAttempt(lockKey, LOGIN_RULE);
      throw Unauthorized('invalid credentials');
    }
    await clearAttempts(lockKey);
    const token = await issueToken(app, req, row);
    return { token, user: selfUser(row, await loadUserExtras(row.id)) };
  });

  app.post('/logout', { preHandler: requireUser }, async (req) => {
    const sid = currentSessionId(req);
    if (sid) await revokeSession(sid);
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

  app.post('/change-password', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(
      req,
      z.object({
        currentPassword: z.string().min(1).max(200),
        newPassword: passwordField,
      }).strict(),
    );
    assertPasswordPolicy(body.newPassword);
    const db = getDb();
    const row = (await db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId)) as
      | { password_hash: string }
      | undefined;
    if (!row) throw NotFound('user not found');
    const ok = await verifyPassword(body.currentPassword, row.password_hash);
    if (!ok) throw BadRequest('Current password is incorrect.');
    const hash = await hashPassword(body.newPassword);
    await db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hash, Date.now(), userId);
    return { ok: true };
  });

  app.post('/password-reset/request', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, PasswordResetRequestBody);
    const db = getDb();
    const ident = body.identifier.trim().toLowerCase();
    await consumeOrThrow(throttleKey('pwreset', ident), RESET_RULE);
    const row = (await db.prepare('SELECT id, email FROM users WHERE email = ? OR username = ?').get(ident, ident)) as
      | { id: string; email: string }
      | undefined;
    if (!row) return { ok: true };
    const token = makeId('rst');
    const code = String(Math.floor(100000 + Math.random() * 900000));
    await db.prepare('INSERT INTO password_resets (token, user_id, code, expires_at) VALUES (?, ?, ?, ?)')
      .run(token, row.id, code, Date.now() + 1000 * 60 * 30);
    const msg = passwordResetEmail(code);
    msg.to = row.email;
    try {
      await emailProvider().send(msg);
    } catch (err) {
      req.log.error({ err }, 'password reset email failed to send');
    }
    if (env.NODE_ENV !== 'production') return { ok: true, devToken: token, devCode: code };
    return { ok: true };
  });

  app.post('/password-reset/confirm-code', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, PasswordResetConfirmCodeBody);
    assertPasswordPolicy(body.password);
    const db = getDb();
    const ident = body.identifier.trim().toLowerCase();
    const codeKey = throttleKey('resetconfirm', ident);
    await assertNotLocked(codeKey);
    const user = (await db.prepare('SELECT id FROM users WHERE email = ? OR username = ?').get(ident, ident)) as
      | { id: string }
      | undefined;
    if (!user) {
      await recordAttempt(codeKey, OTP_CONFIRM_RULE);
      throw BadRequest('invalid or expired code');
    }
    const row = (await db
      .prepare(
        `SELECT token FROM password_resets
          WHERE user_id = ? AND code = ? AND used = 0 AND expires_at > ?
          ORDER BY expires_at DESC LIMIT 1`,
      )
      .get(user.id, body.code, Date.now())) as { token: string } | undefined;
    if (!row) {
      await recordAttempt(codeKey, OTP_CONFIRM_RULE);
      throw BadRequest('invalid or expired code');
    }
    await clearAttempts(codeKey);
    const hash = await hashPassword(body.password);
    await db.transaction(async () => {
      await db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hash, Date.now(), user.id);
      await db.prepare('UPDATE password_resets SET used = 1 WHERE token = ?').run(row.token);
      await revokeAllSessions(user.id);
    })();
    return { ok: true };
  });

  app.post('/password-reset/confirm', async (req) => {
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
      await revokeAllSessions(row.user_id);
    })();
    return { ok: true };
  });

  app.post('/email-verify/request', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, EmailVerifyRequestBody);
    const email = body.email.toLowerCase();
    await consumeOrThrow(throttleKey('otp', email), OTP_RULE);
    const { code } = await issueEmailOtp(req, email);
    if (env.NODE_ENV !== 'production') return { ok: true, devCode: code };
    return { ok: true };
  });

  app.post('/email-verify/confirm', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, EmailVerifyConfirmBody);
    const email = body.email.toLowerCase();
    const otpKey = throttleKey('otpconfirm', email);
    await assertNotLocked(otpKey);
    const db = getDb();
    const row = (await db.prepare('SELECT code, expires_at FROM email_verifications WHERE email = ?').get(email)) as
      | { code: string; expires_at: number }
      | undefined;
    if (!devBypass(body.code)) {
      if (!row || row.code !== body.code || row.expires_at < Date.now()) {
        await recordAttempt(otpKey, OTP_CONFIRM_RULE);
        throw BadRequest('invalid or expired code');
      }
    }
    await clearAttempts(otpKey);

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
        }
      | undefined;

    if (pending) {
      const id = makeId('usr');
      const now = Date.now();
      const joined = new Date(now).toISOString();
      const interests = (safeParse<string[]>(pending.interests_json) ?? []).slice(0, 50);
      try {
        await db.transaction(async () => {
          await db
            .prepare(
              `INSERT INTO users (id, name, username, email, password_hash, type, joined_date, created_at, updated_at, email_verified, email_verified_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
            )
            .run(id, pending.name, pending.username, pending.email, pending.password_hash, pending.type, joined, now, now, now);
          const ins = db.prepare('INSERT INTO user_interests (user_id, interest) VALUES (?, ?) ON CONFLICT DO NOTHING');
          for (const i of interests) await ins.run(id, i);
          await db.prepare('DELETE FROM pending_signups WHERE id = ?').run(pending.id);
          await db.prepare('DELETE FROM email_verifications WHERE email = ?').run(email);
        })();
      } catch (err) {
        if (isUniqueViolation(err)) throw Conflict('username or email already registered');
        throw err;
      }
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
    await db.transaction(async () => {
      await db.prepare('DELETE FROM user_interests WHERE user_id = ?').run(userId);
      const ins = db.prepare('INSERT INTO user_interests (user_id, interest) VALUES (?, ?) ON CONFLICT DO NOTHING');
      for (const i of body.interests) await ins.run(userId, i);
      const fol = db.prepare('INSERT INTO follows (follower_id, followed_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING');
      const now = Date.now();
      for (const target of body.follow) {
        if (target === userId) continue;
        const exists = await db.prepare('SELECT 1 FROM users WHERE id = ?').get(target);
        if (exists) await fol.run(userId, target, now);
      }
      await db.prepare('UPDATE users SET is_onboarded = 1, updated_at = ? WHERE id = ?').run(now, userId);
    })();
    const row = (await db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) as UserRow;
    return { user: selfUser(row, await loadUserExtras(userId)) };
  });
};

export default routes;
