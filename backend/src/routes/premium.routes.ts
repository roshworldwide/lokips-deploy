import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { parseBody } from '../lib/validate.js';
import { createOrder, publicOrder } from '../lib/orders.js';

const SubscribeBody = z
  .object({
    tier: z.enum(['portfolio', 'bureaucrat']),
    plan: z.enum(['individual', 'group']).optional(),
    period: z.enum(['monthly', 'yearly']).optional(),
  })
  .strict();

const routes: FastifyPluginAsync = async (app) => {
  app.get('/me', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const row = (await getDb()
      .prepare('SELECT subscription_tier, subscription_started_at FROM users WHERE id = ?')
      .get(userId)) as { subscription_tier: string; subscription_started_at: number | null };
    return {
      tier: row.subscription_tier,
      startedAt: row.subscription_started_at,
      renewsAt: row.subscription_started_at
        ? row.subscription_started_at + 1000 * 60 * 60 * 24 * 30
        : null,
    };
  });

  app.post('/subscribe', { preHandler: requireUser }, async (req, reply) => {
    // Subscriptions are now PAID: create an order. The tier is granted only when
    // the order is paid (auto in dev / via verified webhook in production).
    const userId = currentUserId(req);
    const body = parseBody(req, SubscribeBody);
    const { order, keyId } = await createOrder(userId, 'premium', {
      tier: body.tier,
      plan: body.plan ?? 'individual',
      period: body.period ?? 'monthly',
    });
    reply.code(201);
    return {
      order: publicOrder(order),
      razorpay:
        order.status === 'paid'
          ? null
          : { keyId, orderId: order.provider_order_id, amount: order.amount_inr * 100, currency: order.currency },
      // back-compat: present only when already settled (dev / free)
      tier: order.status === 'paid' ? body.tier : undefined,
    };
  });

  app.post('/cancel', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    await getDb()
      .prepare("UPDATE users SET subscription_tier = 'free', subscription_started_at = NULL, updated_at = ? WHERE id = ?")
      .run(Date.now(), userId);
    return { ok: true, tier: 'free' };
  });
};

export default routes;
