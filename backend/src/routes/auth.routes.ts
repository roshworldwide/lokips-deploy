import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { hashPassword, verifyPassword } from '../auth/hash.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { Conflict, Unauthorized, NotFound, BadRequest } from '../lib/errors.js';
import { parseBody } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { publicUser, type UserRow } from '../lib/serializers.js';

const usernameRegex = /^[a-z][a-z0-9_]{2,19}$/;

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

const EmailVerifyRequestBody = z.object({ email: z.string().email() }).strict();
const EmailVerifyConfirmBody = z
  .object({ email: z.string().email(), code: z.string().min(4).max(8) })
  .strict();

const OnboardingBody = z
  .object({
    interests: z.array(z.string().min(1).max(60)).min(1).max(50),
    follow: z.array(z.string().min(1).max(128)).max(200).default([]),
  })
  .strict();

function signToken(app: import('fastify').FastifyInstance, user: UserRow): string {
  return app.jwt.sign({ sub: user.id, username: user.username });
}

function loadUserExtras(userId: string) {
  const db = getDb();
  const followers = (db.prepare('SELECT COUNT(*) AS c FROM follows WHERE followed_id = ?').get(userId) as { c: number }).c;
  const following = (db.prepare('SELECT COUNT(*) AS c FROM follows WHERE follower_id = ?').get(userId) as { c: number }).c;
  const interests = (db.prepare('SELECT interest FROM user_interests WHERE user_id = ?').all(userId) as { interest: string }[]).map((r) => r.interest);
  const followingList = (db.prepare('SELECT followed_id AS id FROM follows WHERE follower_id = ?').all(userId) as { id: string }[]).map((r) => r.id);
  return { followers, following, interests, followingList };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/signup', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = parseBody(req, SignupBody);
    const db = getDb();

    const existsUsername = db.prepare('SELECT 1 FROM users WHERE username = ?').get(body.username);
    if (existsUsername) throw Conflict('username already taken');
    const existsEmail = db.prepare('SELECT 1 FROM users WHERE email = ?').get(body.email);
    if (existsEmail) throw Conflict('email already registered');

    const id = makeId('usr');
    const now = Date.now();
    const passwordHash = await hashPassword(body.password);
    const joined = new Date(now).toISOString();

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO users (id, name, username, email, password_hash, type, joined_date, created_at, updated_at, email_verified, email_verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      ).run(id, body.name, body.username, body.email, passwordHash, body.type, joined, now, now, now);
      const ins = db.prepare('INSERT OR IGNORE INTO user_interests (user_id, interest) VALUES (?, ?)');
      for (const i of body.interests) ins.run(id, i);
    });
    tx();

    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow;
    const token = signToken(app, row);
    reply.code(201);
    return { token, user: publicUser(row, loadUserExtras(id)) };
  });

  app.post('/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, LoginBody);
    const db = getDb();
    const ident = body.identifier.trim().toLowerCase();
    const row = db
      .prepare('SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1')
      .get(ident, ident) as UserRow & { password_hash: string } | undefined;
    if (!row) throw Unauthorized('invalid credentials');
    const ok = await verifyPassword(body.password, row.password_hash);
    if (!ok) throw Unauthorized('invalid credentials');
    const token = signToken(app, row);
    return { token, user: publicUser(row, loadUserExtras(row.id)) };
  });

  app.post('/logout', { preHandler: requireUser }, async () => {
    // Stateless JWT — clients drop the token. Endpoint exists for symmetry.
    return { ok: true };
  });

  app.get('/me', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const db = getDb();
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
    if (!row) throw Unauthorized('account no longer exists');
    return { user: publicUser(row, loadUserExtras(userId)) };
  });

  app.post('/password-reset/request', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, PasswordResetRequestBody);
    const db = getDb();
    const ident = body.identifier.trim().toLowerCase();
    const row = db.prepare('SELECT id FROM users WHERE email = ? OR username = ?').get(ident, ident) as { id: string } | undefined;
    // Always return ok; we deliberately don't leak whether the user exists.
    if (!row) return { ok: true };
    const token = makeId('rst');
    db.prepare('INSERT INTO password_resets (token, user_id, expires_at) VALUES (?, ?, ?)')
      .run(token, row.id, Date.now() + 1000 * 60 * 30); // 30 min
    // In a real deployment, email this token. For local dev we expose it in the response only when not production.
    if (process.env.NODE_ENV !== 'production') return { ok: true, devToken: token };
    return { ok: true };
  });

  app.post('/password-reset/confirm', async (req) => {
    const body = parseBody(req, PasswordResetConfirmBody);
    const db = getDb();
    const row = db.prepare('SELECT user_id, expires_at, used FROM password_resets WHERE token = ?').get(body.token) as
      | { user_id: string; expires_at: number; used: number }
      | undefined;
    if (!row || row.used || row.expires_at < Date.now()) throw BadRequest('invalid or expired token');
    const hash = await hashPassword(body.password);
    db.transaction(() => {
      db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hash, Date.now(), row.user_id);
      db.prepare('UPDATE password_resets SET used = 1 WHERE token = ?').run(body.token);
    })();
    return { ok: true };
  });

  app.post('/email-verify/request', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, EmailVerifyRequestBody);
    const code = String(Math.floor(100000 + Math.random() * 900000));
    getDb()
      .prepare('INSERT OR REPLACE INTO email_verifications (email, code, expires_at) VALUES (?, ?, ?)')
      .run(body.email.toLowerCase(), code, Date.now() + 1000 * 60 * 15);
    if (process.env.NODE_ENV !== 'production') return { ok: true, devCode: code };
    return { ok: true };
  });

  app.post('/email-verify/confirm', async (req) => {
    const body = parseBody(req, EmailVerifyConfirmBody);
    const db = getDb();
    const row = db.prepare('SELECT code, expires_at FROM email_verifications WHERE email = ?').get(body.email.toLowerCase()) as
      | { code: string; expires_at: number }
      | undefined;
    if (!row || row.code !== body.code || row.expires_at < Date.now()) throw BadRequest('invalid or expired code');
    db.prepare('UPDATE users SET email_verified = 1, email_verified_at = ?, updated_at = ? WHERE email = ?')
      .run(Date.now(), Date.now(), body.email.toLowerCase());
    db.prepare('DELETE FROM email_verifications WHERE email = ?').run(body.email.toLowerCase());
    return { ok: true };
  });

  app.post('/onboarding', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, OnboardingBody);
    const db = getDb();
    db.transaction(() => {
      db.prepare('DELETE FROM user_interests WHERE user_id = ?').run(userId);
      const ins = db.prepare('INSERT OR IGNORE INTO user_interests (user_id, interest) VALUES (?, ?)');
      for (const i of body.interests) ins.run(userId, i);
      const fol = db.prepare('INSERT OR IGNORE INTO follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)');
      const now = Date.now();
      for (const target of body.follow) {
        if (target === userId) continue;
        const exists = db.prepare('SELECT 1 FROM users WHERE id = ?').get(target);
        if (exists) fol.run(userId, target, now);
      }
      db.prepare('UPDATE users SET is_onboarded = 1, updated_at = ? WHERE id = ?').run(now, userId);
    })();
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
    return { user: publicUser(row, loadUserExtras(userId)) };
  });
};

export default routes;
