import type { FastifyPluginAsync } from 'fastify';
import { trackServer } from '../lib/analytics/track.js';
import { v3Enabled } from '../lib/notifications/engine.js';
import { renderOrEmpty } from '../lib/notifications/render.js';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { parseBody } from '../lib/validate.js';
import { createOrder, publicOrder } from '../lib/orders.js';
import { BadRequest, Conflict } from '../lib/errors.js';
import { makeId } from '../lib/paginate.js';
import { pushTo } from '../lib/pushNotify.js';

/**
 * StoreKit product ids (launch guide 2026-08-21) → tier + period. The ids are
 * the contract with App Store Connect — copy exactly, never re-derive.
 */
const APPLE_PRODUCTS: Record<string, { tier: 'portfolio' | 'bureaucrat'; period: 'monthly' | 'yearly' }> = {
  'com.lokips.portfolio.monthly': { tier: 'portfolio', period: 'monthly' },
  'com.lokips.portfolio.yearly': { tier: 'portfolio', period: 'yearly' },
  'com.lokips.bureaucrat.monthly': { tier: 'bureaucrat', period: 'monthly' },
  'com.lokips.bureaucrat.yearly': { tier: 'bureaucrat', period: 'yearly' },
};

const APPLE_BUNDLE_ID = 'com.lokips.ios';

const AppleTransactionBody = z.object({ signedTransaction: z.string().min(20).max(20_000) }).strict();

/** Decode the payload segment of a StoreKit 2 signed transaction (JWS). */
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
    // Subscriptions are now PAID: create an order. The tier is granted only when
    // the order is paid (auto in dev / via verified webhook in production).
    const userId = currentUserId(req);
    const body = parseBody(req, SubscribeBody);
    const { order, keyId } = await createOrder(userId, 'premium', {
      tier: body.tier,
      // Omitted → derived from the account type in computeAmount.
      ...(body.plan ? { plan: body.plan } : {}),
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

  /**
   * Apple In-App Purchase redemption (launch guide 2026-08-21). The iOS app
   * verifies the transaction ON DEVICE with StoreKit 2 (`VerificationResult`
   * cryptographic check) and forwards the signed transaction here so the tier
   * exists server-side — surviving reinstalls and applying on web/Android too.
   *
   * Validation here: JWS payload decodes, bundle id matches, the product id is
   * one of ours, the subscription hasn't expired, and the ORIGINAL transaction
   * id isn't already attached to a different account (an Apple subscription
   * unlocks exactly one Lokips account; Restore on the same account is
   * idempotent).
   *
   * HARDENING TODO (flagged at launch): the JWS signature chain is not yet
   * re-verified server-side — device-side StoreKit verification is trusted.
   * Follow up with App Store Server API lookup or x5c chain verification.
   */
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
                apple_original_transaction_id = ?, apple_expires_at = ?, updated_at = ?,
                gift_plan_ends_at = NULL, gift_plan_previous_tier = NULL
         WHERE id = ?`,
      )
      .run(product.tier, purchaseDate, originalTransactionId, expiresDate, Date.now(), userId);

    trackServer(
      'subscription_started',
      userId,
      // `plan` is the plan id string from the product, per v3's change note -
      // not a fixed enum, so a new tier needs no code change here.
      // The product carries no price here (Apple owns that side of the
      // purchase); amount 0 means 'not known at this call site' rather
      // than free, and the receipt is the authority on what was charged.
      { plan: product.tier, amount: 0, period: product.period },
      req,
    );

    // Transactional (spec §15) — bypasses quiet hours/caps, still respects
    // is_internal/push_muted (see lib/pushNotify.ts's gate).
    // The v3 engine sends this type from its own trigger. Firing both would
    // push the same event twice during the rollout, so the v2 path runs
    // only while the engine is off.
    if (!v3Enabled()) {
      void pushTo(userId, {
        title: renderOrEmpty('tx_subscription_started', 'A', { plan_name: product.tier }).title,
        body: renderOrEmpty('tx_subscription_started', 'A', { plan_name: product.tier }).body,
        type: 'subscription_started',
        route: 'premium',
        category: 'transactional',
      });
    }

    return { ok: true, tier: product.tier, period: product.period, renewsAt: expiresDate };
  });

  app.post('/cancel', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const now = Date.now();
    await getDb()
      .prepare(
        "UPDATE users SET gift_plan_ends_at = NULL, gift_plan_previous_tier = NULL, subscription_tier = 'free', subscription_started_at = NULL, subscription_cancelled_at = ?, updated_at = ? WHERE id = ?",
      )
      .run(now, now, userId);
    trackServer('subscription_cancelled', userId, { plan: 'premium' }, req);
    // In-app-only confirmation (spec §8) — no push, the 14-day winback
    // campaign (lib/campaigns.ts: subscription_cancel_winback) is the push.
    await getDb()
      .prepare(
        `INSERT INTO notifications (id, user_id, type, payload_json, created_at)
         VALUES (?, ?, 'subscription_cancelled', ?, ?)`,
      )
      .run(
        makeId('ntf'),
        userId,
        JSON.stringify(renderOrEmpty('tx_subscription_cancelled', 'A', { end_date: '' })),
        now,
      );
    return { ok: true, tier: 'free' };
  });
};

export default routes;
