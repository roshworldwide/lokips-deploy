/**
 * Order pipeline. Amounts are computed SERVER-SIDE from a fixed price table —
 * never taken from the client. Entitlements are applied only when an order is
 * paid (auto in dev / free, via verified webhook in production).
 */
import type { Db } from '../db.js';
import { getDb } from '../db.js';
import { makeId } from './paginate.js';
import { BadRequest } from './errors.js';
import { paymentProvider } from '../providers/payments.js';

export type OrderKind = 'premium' | 'job_credits' | 'ads' | 'service_booking';

// Mirrors the pricing shown in src/pages/Premium.tsx and jobs.routes.ts.
const PREMIUM_PRICES = {
  portfolio: { individual: { monthly: 499, yearly: 5499 }, group: { monthly: 7000, yearly: 84000 } },
  bureaucrat: { individual: { monthly: 999, yearly: 10999 }, group: { monthly: 12000, yearly: 144000 } },
} as const;
const JOB_CREDIT_PRICES = { hot_job: 499, hot_app: 199 } as const;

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
    const plan = ref.plan === 'group' ? 'group' : 'individual';
    const period = ref.period === 'yearly' ? 'yearly' : 'monthly';
    return { amount: PREMIUM_PRICES[tier][plan][period], normalizedRef: { tier, plan, period } };
  }
  if (kind === 'job_credits') {
    const creditKind = ref.creditKind;
    if (creditKind !== 'hot_job' && creditKind !== 'hot_app') throw BadRequest('invalid credit kind');
    const quantity = Math.max(1, Math.min(50, Math.floor(Number(ref.quantity) || 1)));
    return { amount: JOB_CREDIT_PRICES[creditKind] * quantity, normalizedRef: { creditKind, quantity } };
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

/** Transition created → paid and apply the entitlement. Idempotent. */
export async function markPaidAndFulfill(orderId: string): Promise<boolean> {
  const db = getDb();
  const order = (await db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)) as
    | OrderRow
    | undefined;
  if (!order) return false;
  if (order.status === 'paid') return true;
  await db.transaction(async () => {
    await db
      .prepare("UPDATE orders SET status = 'paid', paid_at = ? WHERE id = ? AND status <> 'paid'")
      .run(Date.now(), orderId);
    await fulfill(db, order);
  })();
  return true;
}

async function fulfill(db: Db, order: OrderRow): Promise<void> {
  const ref = JSON.parse(order.ref_json) as Record<string, unknown>;
  const now = Date.now();
  if (order.kind === 'premium') {
    await db
      .prepare(
        'UPDATE users SET subscription_tier = ?, subscription_started_at = ?, updated_at = ? WHERE id = ?',
      )
      .run(ref.tier, now, now, order.user_id);
  } else if (order.kind === 'job_credits') {
    const col = ref.creditKind === 'hot_job' ? 'hot_jobs_remaining' : 'hot_apps_remaining';
    await db
      .prepare(
        `INSERT INTO job_credits (user_id, hot_jobs_remaining, hot_apps_remaining, updated_at)
         VALUES (?, 0, 0, ?) ON CONFLICT (user_id) DO NOTHING`,
      )
      .run(order.user_id, now);
    await db
      .prepare(`UPDATE job_credits SET ${col} = ${col} + ?, updated_at = ? WHERE user_id = ?`)
      .run(Number(ref.quantity) || 1, now, order.user_id);
  } else if (order.kind === 'ads') {
    await db
      .prepare("UPDATE ad_campaigns SET status = 'active' WHERE id = ? AND owner_id = ?")
      .run(ref.campaignId, order.user_id);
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
    createdAt: o.created_at,
    paidAt: o.paid_at,
  };
}
