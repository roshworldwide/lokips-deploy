import type { FastifyInstance, FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { hashPassword, verifyPassword } from '../auth/hash.js';
import { currentUserId, currentSessionId, requireUser } from '../auth/middleware.js';
import { Conflict, Unauthorized, BadRequest } from '../lib/errors.js';
import { parseBody } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { publicUser, type UserRow } from '../lib/serializers.js';
import { createSession, revokeSession, revokeAllSessions } from '../lib/sessions.js';
import { emailProvider, verificationEmail, passwordResetEmail } from '../providers/email.js';
import { smsProvider } from '../providers/sms.js';
import { env } from '../env.js';

const usernameRegex = /^[a-z][a-z0-9_]{2,19}$/;

// A fixed OTP accepted ONLY in non-production, so developers can test verify
// flows without a live SMS/email provider. Never accepted when NODE_ENV=production.
const DEV_OTP = '000000';
const devBypass = (code: string) => env.NODE_ENV !== 'production' && code === DEV_OTP;

const SignupBody = z
  .object({
    name: z.string().trim().min(1).max(120),
    username: z.string().trim().toLowerCase().regex(usernameRegex, 'invalid username'),
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(8).max(200),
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

const PasswordResetRequestBody = z.object({ identifier: z.string().min(1).max(254) }).strict();
const PasswordResetConfirmBody = z
  .object({ token: z.string().min(8).max(200), password: z.string().min(8).max(200) })
  .strict();
const PasswordResetConfirmCodeBody = z
  .object({
    identifier: z.string().min(1).max(254),
    code: z.string().min(4).max(8),
    password: z.string().min(8).max(200),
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
    const db = getDb();

    const existsUsername = await db.prepare('SELECT 1 FROM users WHERE username = ?').get(body.username);
    if (existsUsername) throw Conflict('username already taken');
    const existsEmail = await db.prepare('SELECT 1 FROM users WHERE email = ?').get(body.email);
    if (existsEmail) throw Conflict('email already registered');

    const id = makeId('usr');
    const now = Date.now();
    const passwordHash = await hashPassword(body.password);
    const joined = new Date(now).toISOString();

    // Users are created UNVERIFIED (email_verified defaults to 0). They verify
    // via the email-verify flow which the client triggers after signup.
    const tx = db.transaction(async () => {
      await db.prepare(
        `INSERT INTO users (id, name, username, email, password_hash, type, joined_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, body.name, body.username, body.email, passwordHash, body.type, joined, now, now);
      const ins = db.prepare('INSERT INTO user_interests (user_id, interest) VALUES (?, ?) ON CONFLICT DO NOTHING');
      for (const i of body.interests) await ins.run(id, i);
    });
    await tx();

    const row = (await db.prepare('SELECT * FROM users WHERE id = ?').get(id)) as UserRow;
    const token = await issueToken(app, req, row);
    reply.code(201);
    return { token, user: publicUser(row, await loadUserExtras(id)) };
  });

  app.post('/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, LoginBody);
    const db = getDb();
    const ident = body.identifier.trim().toLowerCase();
    const row = (await db
      .prepare('SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1')
      .get(ident, ident)) as (UserRow & { password_hash: string }) | undefined;
    if (!row) throw Unauthorized('invalid credentials');
    if ((row as UserRow & { deleted_at?: number }).deleted_at) throw Unauthorized('invalid credentials');
    const ok = await verifyPassword(body.password, row.password_hash);
    if (!ok) throw Unauthorized('invalid credentials');
    const token = await issueToken(app, req, row);
    return { token, user: publicUser(row, await loadUserExtras(row.id)) };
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
    return { user: publicUser(row, await loadUserExtras(userId)) };
  });

  app.post('/password-reset/request', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, PasswordResetRequestBody);
    const db = getDb();
    const ident = body.identifier.trim().toLowerCase();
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
    const db = getDb();
    const ident = body.identifier.trim().toLowerCase();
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
    return { ok: true };
  });

  app.post('/email-verify/request', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, EmailVerifyRequestBody);
    const email = body.email.toLowerCase();
    const code = String(Math.floor(100000 + Math.random() * 900000));
    await getDb()
      .prepare(
        `INSERT INTO email_verifications (email, code, expires_at) VALUES (?, ?, ?)
         ON CONFLICT (email) DO UPDATE SET code = EXCLUDED.code, expires_at = EXCLUDED.expires_at`,
      )
      .run(email, code, Date.now() + 1000 * 60 * 15);
    const msg = verificationEmail(code);
    msg.to = email;
    try {
      await emailProvider().send(msg);
    } catch (err) {
      req.log.error({ err }, 'verification email failed to send');
    }
    if (env.NODE_ENV !== 'production') return { ok: true, devCode: code };
    return { ok: true };
  });

  app.post('/email-verify/confirm', async (req) => {
    const body = parseBody(req, EmailVerifyConfirmBody);
    const email = body.email.toLowerCase();
    const db = getDb();
    const row = (await db.prepare('SELECT code, expires_at FROM email_verifications WHERE email = ?').get(email)) as
      | { code: string; expires_at: number }
      | undefined;
    if (!devBypass(body.code)) {
      if (!row || row.code !== body.code || row.expires_at < Date.now()) throw BadRequest('invalid or expired code');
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
        // Hits the partial unique index → phone already verified by another user.
        throw Conflict('that phone number is already in use');
      }
      const userRow = (await db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) as UserRow;
      return { ok: true, user: publicUser(userRow, await loadUserExtras(userId)) };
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
    return { user: publicUser(row, await loadUserExtras(userId)) };
  });
};

export default routes;
