/**
 * Order pipeline. Amounts are computed SERVER-SIDE from a fixed price table —
 * never taken from the client. Entitlements are applied only when an order is
 * paid (auto in dev / free, via verified webhook in production).
 */
import type { Db } from '../db.js';
import { renderOrEmpty } from './notifications/render.js';
import { getDb } from '../db.js';
import { env } from '../env.js';
import { makeId } from './paginate.js';
import { BadRequest } from './errors.js';
import { paymentProvider } from '../providers/payments.js';
import { pushTo } from './pushNotify.js';

export type OrderKind = 'premium' | 'ads' | 'service_booking';

// Mirrors the pricing shown by the clients (web src/pages/Premium.tsx, iOS
// PremiumView.swift, Android PremiumScreen.kt). `group` is the company plan.
// Company prices per Blank 60.pdf (24 Sep 2026): ₹1,999 / ₹2,999 a month;
// yearly keeps the company convention of 12 × monthly (no yearly saving).
const PREMIUM_PRICES = {
  portfolio: { individual: { monthly: 499, yearly: 5499 }, group: { monthly: 1999, yearly: 23988 } },
  bureaucrat: { individual: { monthly: 999, yearly: 10999 }, group: { monthly: 2999, yearly: 35988 } },
} as const;

// Server-side service price table (mirrors src/pages/Services.tsx). ₹0 = free.
export const SERVICE_PRICES: Record<string, number> = {
  'srv-1': 199, // Developer Consultation
  'srv-2': 0, // Incorporation Certificate (free)
  'srv-3': 3999, // Startup Consultation
  'srv-4': 4999, // AI for Everyone
  'srv-5': 1499, // Mock Startup Pitch
  // 'srv-6' (A Day Before Interview) retired 2026-07-29 — no longer offered.
  'srv-7': 4999, // Pitch Your Project
  'srv-8': 4999, // Full Stack Web Development
  'srv-9': 7999, // Android/iOS Development
  'srv-10': 10, // Mental Health Consultation
};

export interface OrderRow {
  id: string;
  user_id: string;
  kind: string;
  ref_json: string;
  amount_inr: number;
  currency: string;
  provider: string;
  provider_order_id: string | null;
  status: string;
  created_at: number;
  paid_at: number | null;
  /** migration 030 — settlement details. */
  provider_payment_id?: string | null;
  failure_reason?: string | null;
  refunded_at?: number | null;
  verified_at?: number | null;
}

async function computeAmount(
  db: Db,
  userId: string,
  kind: OrderKind,
  ref: Record<string, unknown>,
): Promise<{ amount: number; normalizedRef: Record<string, unknown> }> {
  if (kind === 'premium') {
    const tier = ref.tier;
    if (tier !== 'portfolio' && tier !== 'bureaucrat') throw BadRequest('invalid subscription tier');
    // The plan follows the ACCOUNT, not the request: a company account pays the
    // company price. Letting the client choose meant a company could send
    // plan:'individual' (or omit it) and pay ₹499/₹999 for the same tier.
    const acct = (await db.prepare('SELECT type FROM users WHERE id = ?').get(userId)) as { type: string } | undefined;
    const plan = acct?.type === 'company' ? 'group' : 'individual';
    if (ref.plan !== undefined && ref.plan !== null && ref.plan !== plan) {
      throw BadRequest(plan === 'group' ? 'company accounts subscribe to the company plan' : 'the company plan is for company accounts');
    }
    const period = ref.period === 'yearly' ? 'yearly' : 'monthly';
    return { amount: PREMIUM_PRICES[tier][plan][period], normalizedRef: { tier, plan, period } };
  }
  if (kind === 'ads') {
    const campaignId = String(ref.campaignId ?? '');
    const c = (await db
      .prepare('SELECT owner_id, amount FROM ad_campaigns WHERE id = ?')
      .get(campaignId)) as { owner_id: string; amount: number } | undefined;
    if (!c) throw BadRequest('campaign not found');
    if (c.owner_id !== userId) throw BadRequest('not your campaign');
    return { amount: c.amount, normalizedRef: { campaignId } };
  }
  if (kind === 'service_booking') {
    const serviceId = String(ref.serviceId ?? '');
    const bookingId = String(ref.bookingId ?? '');
    if (!(serviceId in SERVICE_PRICES)) throw BadRequest('unknown service');
    return { amount: SERVICE_PRICES[serviceId], normalizedRef: { serviceId, bookingId } };
  }
  throw BadRequest('unknown order kind');
}

export async function createOrder(
  userId: string,
  kind: OrderKind,
  ref: Record<string, unknown>,
): Promise<{ order: OrderRow; keyId: string | null }> {
  const db = getDb();
  const { amount, normalizedRef } = await computeAmount(db, userId, kind, ref);
  const provider = paymentProvider();
  const id = makeId('ord');
  const now = Date.now();
  const isFree = amount <= 0;

  let providerOrderId: string | null = null;
  let keyId: string | null = null;
  if (!isFree) {
    const po = await provider.createOrder(amount, id, { kind, userId });
    providerOrderId = po.providerOrderId;
    keyId = po.keyId;
  }

  await db
    .prepare(
      `INSERT INTO orders (id, user_id, kind, ref_json, amount_inr, currency, provider, provider_order_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'INR', ?, ?, 'created', ?)`,
    )
    .run(id, userId, kind, JSON.stringify(normalizedRef), amount, provider.name, providerOrderId, now);

  // Free orders and the dev provider (no real charge) settle immediately.
  if (isFree || !provider.requiresConfirmation) await markPaidAndFulfill(id);

  const order = (await db.prepare('SELECT * FROM orders WHERE id = ?').get(id)) as OrderRow;
  return { order, keyId };
}

/**
 * Transition created → paid and apply the entitlement. Idempotent, and safe to
 * race: the browser's verified Checkout callback and the provider's webhook
 * both call this for the same order, usually within a second of each other.
 *
 * @param providerPaymentId  Razorpay's `pay_…`. Recorded even when the order
 *   was already paid, because whichever path arrives second is often the one
 *   that actually carries it.
 * @param verified  True when this came from a signature-verified Checkout
 *   callback rather than the webhook, which stamps `verified_at`.
 */
export async function markPaidAndFulfill(
  orderId: string,
  providerPaymentId?: string | null,
  verified = false,
): Promise<boolean> {
  const db = getDb();
  const order = (await db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)) as
    | OrderRow
    | undefined;
  if (!order) return false;

  if (order.status === 'paid') {
    // Already settled by the other path — still backfill what we now know.
    if (providerPaymentId && !order.provider_payment_id) {
      await db.prepare('UPDATE orders SET provider_payment_id = ? WHERE id = ?').run(providerPaymentId, orderId);
    }
    if (verified && !order.verified_at) {
      await db.prepare('UPDATE orders SET verified_at = ? WHERE id = ?').run(Date.now(), orderId);
    }
    return true;
  }

  const now = Date.now();
  await db.transaction(async () => {
    // The `status <> 'paid'` guard is what makes a concurrent verify+webhook
    // safe: the loser's UPDATE matches no row, so `fulfill` runs once.
    const r = await db
      .prepare(
        `UPDATE orders
            SET status = 'paid', paid_at = ?,
                provider_payment_id = COALESCE(?, provider_payment_id),
                verified_at = CASE WHEN ? THEN ? ELSE verified_at END,
                failure_reason = NULL
          WHERE id = ? AND status <> 'paid'`,
      )
      .run(now, providerPaymentId ?? null, verified, now, orderId);
    if (r.changes === 0) return;
    await fulfill(db, order);
  })();
  return true;
}

/**
 * Transition created → failed. Without this an order that Razorpay rejected
 * sat at `created` indefinitely, which the clients cannot tell apart from
 * "checkout was never opened" — so they polled for 90 seconds and gave up
 * with no reason to show the payer.
 *
 * A paid order is never downgraded: a late `payment.failed` for one attempt
 * must not undo a later successful one on the same order.
 */
export async function markFailed(orderId: string, reason: string | null): Promise<boolean> {
  const r = await getDb()
    .prepare("UPDATE orders SET status = 'failed', failure_reason = ? WHERE id = ? AND status = 'created'")
    .run(reason ? reason.slice(0, 500) : null, orderId);
  return r.changes > 0;
}

/**
 * Mark a paid order refunded. The entitlement is NOT automatically revoked —
 * a refund is a finance event and revoking a subscription or spent job credit
 * is a product decision, so this records the fact and leaves the reversal to
 * whoever issued the refund.
 */
export async function markRefunded(orderId: string): Promise<boolean> {
  const r = await getDb()
    .prepare("UPDATE orders SET status = 'refunded', refunded_at = ? WHERE id = ? AND status = 'paid'")
    .run(Date.now(), orderId);
  return r.changes > 0;
}

async function fulfill(db: Db, order: OrderRow): Promise<void> {
  const ref = JSON.parse(order.ref_json) as Record<string, unknown>;
  const now = Date.now();
  if (order.kind === 'premium') {
    await db
      .prepare(
        // A plan they paid for outranks a gift: the gift's end date must not take it back.
        'UPDATE users SET subscription_tier = ?, subscription_started_at = ?, updated_at = ?, gift_plan_ends_at = NULL, gift_plan_previous_tier = NULL WHERE id = ?',
      )
      .run(ref.tier, now, now, order.user_id);
    // Transactional (copy deck v2 §15) — bypasses quiet hours/caps.
    void pushTo(order.user_id, {
      title: renderOrEmpty('tx_subscription_started', 'A', { plan_name: String(ref.tier ?? '') }).title,
      body: renderOrEmpty('tx_subscription_started', 'A', { plan_name: String(ref.tier ?? '') }).body,
      type: 'subscription_started',
      route: 'premium',
      category: 'transactional',
    });
  } else if (order.kind === 'ads') {
    await db
      .prepare("UPDATE ad_campaigns SET status = 'active' WHERE id = ? AND owner_id = ?")
      .run(ref.campaignId, order.user_id);
    const campaign = (await db
      .prepare('SELECT duration_days FROM ad_campaigns WHERE id = ?')
      .get(ref.campaignId)) as { duration_days: number } | undefined;
    // "tool_promoted" (copy deck v2 §15) — the closest real trigger this
    // codebase has to a dedicated tool-boost purchase is an ad campaign going
    // active, so this fires for any ad type, not tool-only boosts.
    void pushTo(order.user_id, {
      title: renderOrEmpty('tx_tool_promoted', 'A', { tool: '', duration: '' }).title,
      body: `${campaign?.duration_days ?? '?'} din tak feed pe top. Reach expand hogi.`,
      type: 'tool_promoted',
      route: 'ads/campaigns',
      category: 'transactional',
    });
  } else if (order.kind === 'service_booking') {
    if (ref.bookingId) {
      await db
        .prepare("UPDATE service_bookings SET status = 'paid' WHERE id = ? AND user_id = ?")
        .run(ref.bookingId, order.user_id);
    }
  }
}

export function publicOrder(o: OrderRow) {
  return {
    id: o.id,
    kind: o.kind,
    amountInr: o.amount_inr,
    currency: o.currency,
    status: o.status,
    provider: o.provider,
    providerOrderId: o.provider_order_id,
    providerPaymentId: o.provider_payment_id ?? null,
    /** Present on a failed order — the clients show this to the payer. */
    failureReason: o.failure_reason ?? null,
    createdAt: o.created_at,
    paidAt: o.paid_at,
    refundedAt: o.refunded_at ?? null,
  };
}
