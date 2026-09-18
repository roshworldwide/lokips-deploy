import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { parseBody } from '../lib/validate.js';

const RegisterBody = z
  .object({
    apnsToken: z.string().min(32).max(256),
    platform: z.enum(['ios', 'android']).default('ios'),
  })
  .strict();

const UnregisterBody = z
  .object({
    apnsToken: z.string().min(32).max(256),
  })
  .strict();

const routes: FastifyPluginAsync = async (app) => {
  app.post('/register', { preHandler: requireUser }, async (req) => {
    const { apnsToken, platform } = parseBody(req, RegisterBody);
    const userId = currentUserId(req);
    const now = Date.now();
    const db = getDb();

    await db.prepare(
      `INSERT INTO devices (user_id, apns_token, platform, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (apns_token) DO UPDATE SET
         user_id = excluded.user_id,
         platform = excluded.platform,
         last_seen_at = excluded.last_seen_at`,
    ).run(userId, apnsToken, platform, now, now);

    return { ok: true };
  });

  app.post('/unregister', { preHandler: requireUser }, async (req) => {
    const { apnsToken } = parseBody(req, UnregisterBody);
    const userId = currentUserId(req);
    await getDb()
      .prepare('DELETE FROM devices WHERE user_id = ? AND apns_token = ?')
      .run(userId, apnsToken);
    return { ok: true };
  });
};

export default routes;
