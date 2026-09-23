import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 031 — deactivate / delete-with-grace-period account lifecycle.
 *
 * `DELETE /users/me` has always been a single, immediate, irreversible action
 * (migration 014's `deleted_at`). The client now offers two distinct actions —
 * "Deactivate" (reversible, hide-but-keep-everything) and "Delete" (a 31-day
 * grace period during which it behaves as deactivated, then permanent) — which
 * needs a real in-between state `deleted_at` alone can't express.
 *
 * `status` is the source of truth: 'active' | 'deactivated' | 'pending_deletion'.
 * A pending_deletion account whose `deletion_scheduled_at` has passed is treated
 * as fully deleted (see `isEffectivelyDeletedSql` in users.routes.ts) — no cron
 * required, same filter-not-sweep pattern `posts.scheduled_at` already uses
 * (posts.routes.ts `publishedSql`). The actual PII scrub/anonymize still needs to
 * run once when that happens; it's done lazily on the next touch of the account
 * (login attempt, `GET /users/me`) rather than a background job, for the same
 * reason — this codebase has no scheduler anywhere and the reversible window
 * means "touch" is rare compared to "just let it expire quietly".
 */
export const m031: Migration = {
  version: 31,
  name: 'account_lifecycle',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivated_at bigint;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deletion_scheduled_at bigint;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivation_reason text;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deletion_reason text;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reason_other_text text;
      CREATE INDEX IF NOT EXISTS idx_users_deletion_scheduled
        ON users(deletion_scheduled_at) WHERE deletion_scheduled_at IS NOT NULL;

      CREATE TABLE IF NOT EXISTS account_status_history (
        id            text PRIMARY KEY,
        user_id       text NOT NULL REFERENCES users(id),
        action        text NOT NULL, -- 'deactivated' | 'reactivated' | 'deletion_scheduled' | 'deletion_cancelled' | 'permanently_deleted'
        reason        text,
        reason_other_text text,
        created_at    bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_account_status_history_user ON account_status_history(user_id);
    `);
  },
};
