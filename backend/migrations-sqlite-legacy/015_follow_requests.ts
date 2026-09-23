import type { Migration } from './helpers.js';

/**
 * Private accounts + follow requests. A request to follow a private account is
 * held in `follow_requests` until approved; only on approval does it become a
 * real row in `follows`. Keeping pending requests in a SEPARATE table means the
 * existing `follows` queries (counts, feeds, isFollowing) are untouched.
 */
export const m015FollowRequests: Migration = {
  version: 15,
  name: 'follow_requests',
  up: (db) => {
    const cols = db.prepare(`PRAGMA table_info(users)`).all() as { name: string }[];
    if (!cols.some((c) => c.name === 'is_private')) {
      db.exec(`ALTER TABLE users ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0;`);
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS follow_requests (
        requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        target_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at   INTEGER NOT NULL,
        PRIMARY KEY (requester_id, target_id),
        CHECK (requester_id <> target_id)
      );
      CREATE INDEX IF NOT EXISTS idx_follow_requests_target ON follow_requests(target_id, created_at DESC);
    `);
  },
};
