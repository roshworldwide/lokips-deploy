import type { Migration } from './helpers.js';

/**
 * Account deletion (Apple Guideline 5.1.1(v)). Soft-delete: a `deleted_at`
 * timestamp marks the account gone; the row stays so posts/replies keep their
 * author reference, but PII is anonymized by the DELETE /users/me handler and
 * all sessions are revoked.
 */
export const m014AccountDeletion: Migration = {
  version: 14,
  name: 'account_deletion',
  up: (db) => {
    const cols = db.prepare(`PRAGMA table_info(users)`).all() as { name: string }[];
    if (!cols.some((c) => c.name === 'deleted_at')) {
      db.exec(`ALTER TABLE users ADD COLUMN deleted_at INTEGER;`);
    }
  },
};
