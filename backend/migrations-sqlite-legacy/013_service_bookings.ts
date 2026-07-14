import type { Migration } from './helpers.js';

/** Service bookings (was localStorage). Paid services flow through orders. */
export const m013ServiceBookings: Migration = {
  version: 13,
  name: 'service_bookings',
  up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS service_bookings (
        id          TEXT PRIMARY KEY,
        user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        service_id  TEXT NOT NULL,
        form_json   TEXT NOT NULL DEFAULT '{}',
        amount_inr  INTEGER NOT NULL DEFAULT 0,
        order_id    TEXT REFERENCES orders(id) ON DELETE SET NULL,
        status      TEXT NOT NULL DEFAULT 'pending'
                      CHECK(status IN ('pending','paid','completed','cancelled')),
        created_at  INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_service_bookings_user ON service_bookings(user_id, created_at DESC);
    `);
  },
};
