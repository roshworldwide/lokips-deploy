import type { Migration } from './helpers.js';

/**
 * Signup now creates UNVERIFIED users. This one-time backfill grandfathers every
 * pre-existing user as verified so the new gate doesn't lock anyone out. It runs
 * exactly once (the version gate prevents re-runs), so genuinely-unverified
 * sign-ups created afterward are NOT re-verified on reboot.
 */
export const m006EmailVerifiedBackfill: Migration = {
  version: 6,
  name: 'mark_existing_users_email_verified',
  up: (db) => {
    db.prepare(
      `UPDATE users
         SET email_verified = 1,
             email_verified_at = COALESCE(email_verified_at, ?)
       WHERE email_verified = 0`,
    ).run(Date.now());
  },
};
