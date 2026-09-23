import type { Migration } from './helpers.js';

/**
 * Reply saves (bookmarks). Mirrors reply_likes / reply_reposts so viewers can
 * bookmark individual replies. Kept as a separate join table like the other
 * reply interactions; existing reply queries are untouched.
 */
export const m016ReplySaves: Migration = {
  version: 16,
  name: 'reply_saves',
  up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS reply_saves (
        reply_id   TEXT NOT NULL REFERENCES replies(id) ON DELETE CASCADE,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        saved_at   INTEGER NOT NULL,
        PRIMARY KEY (reply_id, user_id)
      );
    `);
  },
};
