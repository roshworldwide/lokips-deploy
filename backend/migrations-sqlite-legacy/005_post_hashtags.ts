import type { Migration } from './helpers.js';

/**
 * Normalized post_hashtags table so #tag lookups use an index instead of a
 * `hashtags_json LIKE '%"tag"%'` scan. Backfills from the existing JSON column;
 * routes maintain it on create/update.
 */
export const m005PostHashtags: Migration = {
  version: 5,
  name: 'post_hashtags',
  up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS post_hashtags (
        post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        tag     TEXT NOT NULL,
        PRIMARY KEY (post_id, tag)
      );
      CREATE INDEX IF NOT EXISTS idx_post_hashtags_tag ON post_hashtags(tag);
    `);

    const posts = db.prepare('SELECT id, hashtags_json FROM posts').all() as {
      id: string;
      hashtags_json: string;
    }[];
    const ins = db.prepare('INSERT OR IGNORE INTO post_hashtags (post_id, tag) VALUES (?, ?)');
    for (const p of posts) {
      let tags: unknown = [];
      try {
        tags = JSON.parse(p.hashtags_json);
      } catch {
        tags = [];
      }
      if (!Array.isArray(tags)) continue;
      for (const t of tags) {
        if (typeof t === 'string' && t.trim()) ins.run(p.id, t.toLowerCase());
      }
    }
  },
};
