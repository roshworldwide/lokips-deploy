import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 034 — indexes and backfill the account-lifecycle sweeper needs.
 *
 * Migration 031 added the lifecycle columns but only indexed
 * `deletion_scheduled_at` unconditionally. The nightly job in
 * `lib/accountPurge.ts` scans `status = 'pending_deletion'`, so it gets a
 * partial index sized to exactly the rows awaiting deletion, plus a plain
 * `status` index for the "is this account hidden" reads on the feed paths.
 *
 * No status backfill: in this codebase a permanently deleted account is marked
 * by `deleted_at` and its `status` returns to 'active' (see
 * `permanentlyDeleteUser` in lib/accountLifecycle.ts). `status` tracks only the
 * reversible states, and every read path already pairs it with `deleted_at`.
 */
export const m034: Migration = {
  version: 34,
  name: 'account_status_index',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
      CREATE INDEX IF NOT EXISTS idx_users_deletion_pending
        ON users(deletion_scheduled_at)
        WHERE status = 'pending_deletion';
      CREATE INDEX IF NOT EXISTS idx_account_status_history_user_created
        ON account_status_history(user_id, created_at DESC);
    `);
  },
};
