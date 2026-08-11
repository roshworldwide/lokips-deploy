import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 019 — allow `club_members.status = 'declined'`.
 *
 * Denying a club join request used to DELETE the membership row, which silently
 * reset the user to "can request again" with no visible declined state. The
 * deny path now flips the pending row to 'declined' (and a later re-join flips
 * it back to 'pending'), so the status CHECK constraint must admit the new
 * value. Drop-then-add keeps this idempotent for fresh databases whose baseline
 * schema already ships the widened constraint.
 */
export const m019: Migration = {
  version: 19,
  name: 'club_member_declined_status',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE club_members DROP CONSTRAINT IF EXISTS club_members_status_check;
      ALTER TABLE club_members ADD CONSTRAINT club_members_status_check
        CHECK(status IN ('active','pending','banned','declined'));
    `);
  },
};
