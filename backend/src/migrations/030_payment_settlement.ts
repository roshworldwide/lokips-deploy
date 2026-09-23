import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 030 — payment settlement details on `orders`.
 *
 * The Razorpay integration only ever stored the ORDER id, which is enough to
 * create a checkout and nothing else. In particular:
 *
 *  • `provider_payment_id` — Razorpay's `pay_…`, the id every refund, support
 *    query and dashboard lookup is keyed on. Without it a paid order could not
 *    be traced back to the actual payment.
 *  • `failure_reason` — a failed payment left the order at `created` forever,
 *    indistinguishable from "checkout never opened", so the web client polled
 *    for 90s and then gave up with no explanation. `orders.status` has always
 *    allowed `failed`; nothing ever wrote it.
 *  • `refunded_at` — same story for the `refunded` status.
 *  • `verified_at` — set when the browser's Checkout callback was signature-
 *    verified (`POST /payments/verify`), as distinct from settlement via the
 *    webhook. Both paths fulfil; keeping them distinguishable makes a missing
 *    webhook obvious in the data instead of invisible.
 */
export const m030: Migration = {
  version: 30,
  name: 'payment_settlement',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS provider_payment_id text;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS failure_reason      text;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS refunded_at         bigint;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS verified_at         bigint;
      CREATE INDEX IF NOT EXISTS idx_orders_provider_payment
        ON orders(provider_payment_id) WHERE provider_payment_id IS NOT NULL;
    `);
    // The webhook resolves our order by provider id — `SELECT id FROM orders
    // WHERE provider_order_id = ?` — and settles whatever comes back. That is
    // only sound if the mapping is one-to-one, which nothing enforced: a
    // duplicate would let one payer's webhook fulfil another payer's order.
    // Razorpay ids are globally unique and the dev provider derives its id
    // from our own primary key, so this can only tighten an invariant that
    // already holds. Free orders carry NULL and are excluded.
    await db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_provider_order_unique
        ON orders(provider_order_id) WHERE provider_order_id IS NOT NULL;
    `);
  },
};
