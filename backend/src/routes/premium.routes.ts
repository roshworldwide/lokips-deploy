import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { parseBody } from '../lib/validate.js';

const SubscribeBody = z.object({ tier: z.enum(['portfolio', 'bureaucrat']) }).strict();

const routes: FastifyPluginAsync = async (app) => {
  app.get('/me', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const row = getDb()
      .prepare('SELECT subscription_tier, subscription_started_at FROM users WHERE id = ?')
      .get(userId) as { subscription_tier: string; subscription_started_at: number | null };
    return {
      tier: row.subscription_tier,
      startedAt: row.subscription_started_at,
      renewsAt: row.subscription_started_at
        ? row.subscription_started_at + 1000 * 60 * 60 * 24 * 30
        : null,
    };
  });

  app.post('/subscribe', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, SubscribeBody);
    getDb()
      .prepare('UPDATE users SET subscription_tier = ?, subscription_started_at = ?, updated_at = ? WHERE id = ?')
      .run(body.tier, Date.now(), Date.now(), userId);
    return { ok: true, tier: body.tier };
  });

  app.post('/cancel', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    getDb()
      .prepare("UPDATE users SET subscription_tier = 'free', subscription_started_at = NULL, updated_at = ? WHERE id = ?")
      .run(Date.now(), userId);
    return { ok: true, tier: 'free' };
  });
};

export default routes;
