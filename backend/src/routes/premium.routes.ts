import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { parseBody } from '../lib/validate.js';
import { createOrder, publicOrder } from '../lib/orders.js';
import { BadRequest, Conflict } from '../lib/errors.js';

const APPLE_PRODUCTS: Record<string, { tier: 'portfolio' | 'bureaucrat'; period: 'monthly' | 'yearly' }> = {
  'com.lokips.portfolio.monthly': { tier: 'portfolio', period: 'monthly' },
  'com.lokips.portfolio.yearly': { tier: 'portfolio', period: 'yearly' },
  'com.lokips.bureaucrat.monthly': { tier: 'bureaucrat', period: 'monthly' },
  'com.lokips.bureaucrat.yearly': { tier: 'bureaucrat', period: 'yearly' },
};

const APPLE_BUNDLE_ID = 'com.lokips.ios';

const AppleTransactionBody = z.object({ signedTransaction: z.string().min(20).max(20_000) }).strict();

function decodeJwsPayload(jws: string): Record<string, unknown> {
  const parts = jws.split('.');
  if (parts.length !== 3) throw BadRequest('signedTransaction is not a JWS');
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    throw BadRequest('signedTransaction payload is not decodable');
  }
}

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
      tier: order.status === 'paid' ? body.tier : undefined,
    };
  });

  app.post('/apple', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, AppleTransactionBody);
    const p = decodeJwsPayload(body.signedTransaction);

    const bundleId = String(p.bundleId ?? '');
    const productId = String(p.productId ?? '');
    const originalTransactionId = String(p.originalTransactionId ?? '');
    const expiresDate = Number(p.expiresDate ?? 0);
    const purchaseDate = Number(p.purchaseDate ?? Date.now());

    if (bundleId !== APPLE_BUNDLE_ID) throw BadRequest('transaction is for a different app');
    const product = APPLE_PRODUCTS[productId];
    if (!product) throw BadRequest('unknown product id');
    if (!originalTransactionId) throw BadRequest('transaction has no originalTransactionId');
    if (!expiresDate || expiresDate <= Date.now()) throw BadRequest('subscription is expired');

    const db = getDb();
    const claimed = (await db
      .prepare('SELECT id FROM users WHERE apple_original_transaction_id = ?')
      .get(originalTransactionId)) as { id: string } | undefined;
    if (claimed && claimed.id !== userId) {
      throw Conflict('This subscription is already linked to another Lokips account.');
    }

    await db
      .prepare(
        `UPDATE users SET subscription_tier = ?, subscription_started_at = ?,
                apple_original_transaction_id = ?, apple_expires_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(product.tier, purchaseDate, originalTransactionId, expiresDate, Date.now(), userId);

    return { ok: true, tier: product.tier, period: product.period, renewsAt: expiresDate };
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
