import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 017 — three independent, idempotent changes:
 *
 *  1. `posts.scheduled_at` (epoch millis, UTC). NULL = published immediately.
 *     Feeds filter `scheduled_at IS NULL OR scheduled_at <= now`, so a scheduled
 *     post is invisible until its instant passes and then publishes itself with
 *     no background job involved.
 *
 *  2. `pending_signups` — signups park here until the email OTP is confirmed, so
 *     an abandoned signup does not permanently take a username (P3).
 *
 *  3. Repair of the denormalized `posts.*_count` columns. They are trigger-
 *     maintained, but `schema.pg.sql` used to re-run `DROP TRIGGER` +
 *     `CREATE TRIGGER` on EVERY boot, so anything inserted inside that window
 *     (or during a data import) never incremented its counter — leaving e.g.
 *     `replies_count = 0` while the `replies` rows plainly existed. That is the
 *     "A replied to B's post, still shows 0 replies" bug. schema.pg.sql now
 *     creates each trigger only if it is absent, closing the window; this
 *     recomputes the damage already done. The reply count is additionally read
 *     live from `replies` (see loadCounts) so it can never regress again.
 *
 * Every statement is IF NOT EXISTS / idempotent, so it is also harmless on a
 * brand-new database created from schema.pg.sql (which already ships 1 and 2).
 */
export const m017: Migration = {
  version: 17,
  name: 'feed_personalization_pending_signups_scheduled_posts',
  async up(db: Db): Promise<void> {
    // 1. scheduled posts
    await db.exec(`
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS scheduled_at bigint;
      CREATE INDEX IF NOT EXISTS idx_posts_scheduled ON posts(scheduled_at) WHERE scheduled_at IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_posts_feed ON posts(created_at DESC, id DESC)
        WHERE deleted_at IS NULL AND club_id IS NULL;
    `);

    // 2. pending signups
    await db.exec(`
      CREATE TABLE IF NOT EXISTS pending_signups (
        id             text PRIMARY KEY,
        name           text NOT NULL,
        username       citext NOT NULL UNIQUE,
        email          citext NOT NULL UNIQUE,
        password_hash  text NOT NULL,
        type           text NOT NULL DEFAULT 'individual' CHECK(type IN ('individual','company','club')),
        interests_json text NOT NULL DEFAULT '[]',
        created_at     bigint NOT NULL,
        expires_at     bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pending_signups_expires ON pending_signups(expires_at);
    `);

    // 3. repair drifted engagement counters
    await db.exec(`
      UPDATE posts p
         SET replies_count     = c.replies,
             likes_count       = c.likes,
             reposts_count     = c.reposts,
             shares_count      = c.shares,
             impressions_count = c.impressions
        FROM (
          SELECT po.id,
                 (SELECT COUNT(*) FROM replies          x WHERE x.post_id = po.id) AS replies,
                 (SELECT COUNT(*) FROM post_likes       x WHERE x.post_id = po.id) AS likes,
                 (SELECT COUNT(*) FROM post_reposts     x WHERE x.post_id = po.id) AS reposts,
                 (SELECT COUNT(*) FROM post_shares      x WHERE x.post_id = po.id) AS shares,
                 (SELECT COUNT(*) FROM post_impressions x WHERE x.post_id = po.id) AS impressions
            FROM posts po
        ) c
       WHERE c.id = p.id
         AND (p.replies_count <> c.replies OR p.likes_count <> c.likes OR p.reposts_count <> c.reposts
              OR p.shares_count <> c.shares OR p.impressions_count <> c.impressions);
    `);
  },
};
