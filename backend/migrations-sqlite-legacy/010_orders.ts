import type { Migration } from './helpers.js';

/** Payment orders + webhook event log (Razorpay / dev provider). */
export const m010Orders: Migration = {
  version: 10,
  name: 'orders',
  up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS orders (
        id                TEXT PRIMARY KEY,
        user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind              TEXT NOT NULL,                 -- premium | job_credits | ads | service
        ref_json          TEXT NOT NULL DEFAULT '{}',    -- kind-specific params
        amount_inr        INTEGER NOT NULL,
        currency          TEXT NOT NULL DEFAULT 'INR',
        provider          TEXT NOT NULL,                 -- razorpay | dev
        provider_order_id TEXT,
        status            TEXT NOT NULL DEFAULT 'created'
                            CHECK(status IN ('created','paid','failed','refunded')),
        created_at        INTEGER NOT NULL,
        paid_at           INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_orders_provider ON orders(provider_order_id);

      CREATE TABLE IF NOT EXISTS payment_events (
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id          TEXT REFERENCES orders(id) ON DELETE SET NULL,
        provider_event_id TEXT,
        kind              TEXT,
        payload_json      TEXT NOT NULL DEFAULT '{}',
        created_at        INTEGER NOT NULL
      );
      -- Idempotency: a given provider event is processed at most once.
      CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_events_eventid
        ON payment_events(provider_event_id) WHERE provider_event_id IS NOT NULL;
    `);
  },
};
