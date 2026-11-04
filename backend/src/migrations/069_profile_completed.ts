import type { Db } from '../db.js';
import type { Migration } from './helpers.js';
import { addColumn } from './helpers.js';

/**
 * Migration 069 — `users.profile_completed_at`, the once-per-user guard for
 * `profile_completed` (admin spec section 3).
 *
 * The spec says that event is "emitted once per user, the first time the
 * profile has a photo **and** a bio". Something has to remember it already
 * happened, and the alternative — asking `analytics_events` whether this user
 * has one — is a scan of a partitioned table on every profile save, for a
 * question a column answers immediately.
 *
 * A column also makes the funnel step answerable without the event stream at
 * all, which matters because events are kept 13 months and an account that
 * completed its profile two years ago must still read as completed.
 *
 * Backfilled for accounts that already qualify, so the admin's "Completed
 * profile" number is not zero on the day this ships and wrong for everyone
 * who finished earlier. Backfilled rows take the account's `updated_at`,
 * the closest honest answer available — the real moment was never recorded.
 * Nothing is replayed into the event stream: the backfill writes the column
 * only, so no automation fires for a profile completed months ago.
 */
export const m069: Migration = {
  version: 69,
  name: 'profile_completed',
  async up(db: Db): Promise<void> {
    await addColumn(db, 'users', 'profile_completed_at', 'bigint');
    await db
      .prepare(
        `UPDATE users
            SET profile_completed_at = COALESCE(updated_at, created_at)
          WHERE profile_completed_at IS NULL
            AND COALESCE(avatar_url, '') <> ''
            AND COALESCE(bio, '') <> ''`,
      )
      .run();
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_users_profile_completed_at
        ON users (profile_completed_at);
    `);
  },
};
