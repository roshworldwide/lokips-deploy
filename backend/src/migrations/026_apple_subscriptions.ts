import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 026 — Apple In-App Purchase subscriptions (launch guide 2026-08-21).
 *
 * The iOS app now sells Portfolio/Bureaucrat through StoreKit auto-renewable
 * subscriptions. The server records which Apple subscription backs a user's
 * tier so that:
 *   • the tier survives reinstalls/devices (Restore Purchases replays the
 *     transaction to `POST /premium/apple`),
 *   • one Apple subscription can never unlock more than one Lokips account
 *     (UNIQUE on the original transaction id — Apple keeps that id stable for
 *     the whole life of a subscription, across renewals),
 *   • expiry is enforceable server-side (`apple_expires_at`).
 */
export const m026: Migration = {
  version: 26,
  name: 'apple_subscriptions',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_original_transaction_id text;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_expires_at bigint;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_apple_original_txn
        ON users(apple_original_transaction_id)
        WHERE apple_original_transaction_id IS NOT NULL;
    `);
  },
};
