/**
 * Order pipeline. Amounts are computed SERVER-SIDE from a fixed price table —
 * never taken from the client. Entitlements are applied only when an order is
 * paid (auto in dev / free, via verified webhook in production).
 */
import type { Database as DB } from 'better-sqlite3';
import { getDb } from '../db.js';
import { makeId } from './paginate.js';
import { BadRequest } from './errors.js';
import { paymentProvider } from '../providers/payments.js';

export type OrderKind = 'premium' | 'job_credits' | 'ads';

// Mirrors the pricing shown in src/pages/Premium.tsx and jobs.routes.ts.
const PREMIUM_PRICES = {
  portfolio: { individual: { monthly: 499, yearly: 5499 }, group: { monthly: 7000, yearly: 84000 } },
  bureaucrat: { individual: { monthly: 999, yearly: 10999 }, group: { monthly: 12000, yearly: 144000 } },
} as const;
const JOB_CREDIT_PRICES = { hot_job: 499, hot_app: 199 } as const;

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

function computeAmount(
  db: DB,
  userId: string,
  kind: OrderKind,
  ref: Record<string, unknown>,
): { amount: number; normalizedRef: Record<string, unknown> } {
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
    const c = db.prepare('SELECT owner_id, amount FROM ad_campaigns WHERE id = ?').get(campaignId) as
      | { owner_id: string; amount: number }
      | undefined;
    if (!c) throw BadRequest('campaign not found');
    if (c.owner_id !== userId) throw BadRequest('not your campaign');
    return { amount: c.amount, normalizedRef: { campaignId } };
  }
  throw BadRequest('unknown order kind');
}

export async function createOrder(
  userId: string,
  kind: OrderKind,
  ref: Record<string, unknown>,
): Promise<{ order: OrderRow; keyId: string | null }> {
  const db = getDb();
  const { amount, normalizedRef } = computeAmount(db, userId, kind, ref);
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

  db.prepare(
    `INSERT INTO orders (id, user_id, kind, ref_json, amount_inr, currency, provider, provider_order_id, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'INR', ?, ?, 'created', ?)`,
  ).run(id, userId, kind, JSON.stringify(normalizedRef), amount, provider.name, providerOrderId, now);

  // Free orders and the dev provider (no real charge) settle immediately.
  if (isFree || !provider.requiresConfirmation) markPaidAndFulfill(id);

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as OrderRow;
  return { order, keyId };
}

/** Transition created → paid and apply the entitlement. Idempotent. */
export function markPaidAndFulfill(orderId: string): boolean {
  const db = getDb();
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as OrderRow | undefined;
  if (!order) return false;
  if (order.status === 'paid') return true;
  db.transaction(() => {
    db.prepare("UPDATE orders SET status = 'paid', paid_at = ? WHERE id = ? AND status <> 'paid'").run(Date.now(), orderId);
    fulfill(db, order);
  })();
  return true;
}

function fulfill(db: DB, order: OrderRow): void {
  const ref = JSON.parse(order.ref_json) as Record<string, unknown>;
  const now = Date.now();
  if (order.kind === 'premium') {
    db.prepare('UPDATE users SET subscription_tier = ?, subscription_started_at = ?, updated_at = ? WHERE id = ?').run(
      ref.tier,
      now,
      now,
      order.user_id,
    );
  } else if (order.kind === 'job_credits') {
    const col = ref.creditKind === 'hot_job' ? 'hot_jobs_remaining' : 'hot_apps_remaining';
    db.prepare(
      'INSERT OR IGNORE INTO job_credits (user_id, hot_jobs_remaining, hot_apps_remaining, updated_at) VALUES (?, 0, 0, ?)',
    ).run(order.user_id, now);
    db.prepare(`UPDATE job_credits SET ${col} = ${col} + ?, updated_at = ? WHERE user_id = ?`).run(
      Number(ref.quantity) || 1,
      now,
      order.user_id,
    );
  } else if (order.kind === 'ads') {
    db.prepare("UPDATE ad_campaigns SET status = 'active' WHERE id = ? AND owner_id = ?").run(ref.campaignId, order.user_id);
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
