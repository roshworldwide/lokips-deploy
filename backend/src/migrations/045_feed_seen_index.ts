import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 045 — "already seen" lookups for the feed.
 *
 * The social feed and the Videos stream skip posts the viewer has already
 * seen (client spec 2026-09-30), i.e. `NOT EXISTS (post_impressions WHERE
 * user_id = viewer AND post_id = p.id)` for every candidate post. The table was
 * only indexed by (post_id, ts), which makes that a scan per candidate.
 */
export const m045: Migration = {
  version: 45,
  name: 'feed_seen_index',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_post_impressions_user_post
        ON post_impressions (user_id, post_id) WHERE user_id IS NOT NULL;
    `);
  },
};
