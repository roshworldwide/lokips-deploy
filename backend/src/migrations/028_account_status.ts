import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 028 — deactivate / delete account (client spec 2026-08-24).
 *
 * The Settings "Deactivate" control was a mock. This adds the state it needs:
 * a lifecycle `status` on users plus the timestamps and reasons behind each
 * transition, and an append-only history table for the retention analytics the
 * spec asks for ("WHY users leave").
 *
 * `deleted_at` already existed for the old one-shot anonymise (DELETE /me) and
 * is kept as the marker for the FINAL purge, so a permanently-deleted row is
 * identifiable by either signal.
 *
 * The partial index on deletion_scheduled_at is what the nightly purge scans;
 * it stays tiny because it only covers rows actually awaiting deletion.
 */
export const m028: Migration = {
  version: 28,
  name: 'account_status',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivated_at bigint;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deletion_scheduled_at bigint;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivation_reason text;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deletion_reason text;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reason_other_text text;

      CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
      CREATE INDEX IF NOT EXISTS idx_users_deletion_scheduled
        ON users(deletion_scheduled_at)
        WHERE status = 'pending_deletion';

      CREATE TABLE IF NOT EXISTS account_status_history (
        id                text   PRIMARY KEY,
        user_id           text   NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        action            text   NOT NULL,
        reason            text,
        reason_other_text text,
        created_at        bigint NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_account_status_history_user
        ON account_status_history(user_id, created_at DESC);
    `);

    // Backfill: rows anonymised by the old DELETE /me are already gone for good.
    await db.exec(`UPDATE users SET status = 'deleted' WHERE deleted_at IS NOT NULL AND status = 'active';`);
  },
};
