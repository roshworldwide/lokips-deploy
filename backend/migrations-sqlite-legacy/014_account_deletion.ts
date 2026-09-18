import type { Migration } from './helpers.js';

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
