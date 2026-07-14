import type { Migration } from './helpers.js';

/**
 * Enforce uniqueness of VERIFIED phone numbers via a partial unique index.
 * Unverified/null phones are unconstrained. Before creating the index we demote
 * any pre-existing duplicate verified phones (keep the earliest signup) so the
 * migration is safe on existing data.
 */
export const m007UniqueVerifiedPhone: Migration = {
  version: 7,
  name: 'unique_verified_phone',
  up: (db) => {
    const dupes = db
      .prepare(
        `SELECT phone FROM users
          WHERE phone IS NOT NULL AND phone_verified = 1
          GROUP BY phone HAVING COUNT(*) > 1`,
      )
      .all() as { phone: string }[];
    const demote = db.prepare(
      `UPDATE users SET phone_verified = 0
        WHERE phone = ?
          AND id NOT IN (
            SELECT id FROM users WHERE phone = ? AND phone_verified = 1
            ORDER BY created_at ASC LIMIT 1
          )`,
    );
    for (const d of dupes) demote.run(d.phone, d.phone);

    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_verified_unique
        ON users(phone) WHERE phone IS NOT NULL AND phone_verified = 1;
    `);
  },
};
