import type { Migration } from './helpers.js';

/** Pending phone-verification OTPs, one active request per user. */
export const m008PhoneOtps: Migration = {
  version: 8,
  name: 'phone_otps',
  up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS phone_otps (
        user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        phone      TEXT NOT NULL,
        code       TEXT NOT NULL,
        attempts   INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
  },
};
