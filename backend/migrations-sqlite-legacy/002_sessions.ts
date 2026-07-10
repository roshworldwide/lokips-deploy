import type { Migration } from './helpers.js';

/** Server-side sessions so JWTs can be revoked (logout / logout-all). */
export const m002Sessions: Migration = {
  version: 2,
  name: 'sessions',
  up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id           TEXT PRIMARY KEY,
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at   INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        revoked_at   INTEGER,
        user_agent   TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, revoked_at);
    `);
  },
};
