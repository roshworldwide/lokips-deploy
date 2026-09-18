import type { Migration } from './helpers.js';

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
