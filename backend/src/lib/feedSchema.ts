import type { Db } from '../db.js';

/**
 * Indexes `GET /feed` depends on (owner spec 2026-09-30: viewed posts drop out
 * of the feed).
 *
 * Applied by `initDb()` on EVERY boot, after the versioned migrations, like
 * bots/schema.ts and for the same reason: the migration runner skips any
 * version at or below MAX(schema_version), which once left a table missing in
 * production.
 *
 * "Has this viewer been shown this post?" — the unviewed filter on every feed
 * candidate query, and the viewer's last-view time (MAX(ts), index-only thanks
 * to the trailing ts) for the least-recently-viewed order once nothing is left
 * unviewed. Anonymous impressions (user_id NULL) are never looked up this way.
 */
export const FEED_INDEX_SQL = `CREATE INDEX IF NOT EXISTS idx_post_impressions_user_post
  ON post_impressions(user_id, post_id, ts) WHERE user_id IS NOT NULL`;

/**
 * Above this, boot does not build the index. A plain CREATE INDEX blocks
 * writes to post_impressions while it runs (≈4.6 s per 120 MB / 1M rows on a
 * laptop), and every impression INSERT — from the instance still serving —
 * would wait on it with a pooled connection held.
 */
const BOOT_BUILD_MAX_BYTES = 32 * 1024 * 1024;

/**
 * Why not CREATE INDEX CONCURRENTLY here: initDb runs under a cross-instance
 * advisory lock, and another booting instance waits for that lock inside a
 * `SELECT pg_advisory_lock()` that holds a snapshot. CONCURRENTLY's last phase
 * waits for every older snapshot, so the two wait on each other through an
 * edge the deadlock detector can't see — boot hangs. Run after the lock
 * instead, the next instance's schema.pg.sql queues a SHARE lock on
 * post_impressions behind the build while holding SHARE locks on every table
 * indexed before it (blocking their writes), and the build ends in "deadlock
 * detected", leaving an INVALID index that IF NOT EXISTS then skips for good.
 * So a big table is indexed by hand, once, before the deploy:
 *
 *   CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_post_impressions_user_post
 *     ON post_impressions(user_id, post_id, ts) WHERE user_id IS NOT NULL;
 *
 * and boot only builds it where that is cheap (fresh and test databases).
 */
export async function applyFeedSchema(db: Db): Promise<void> {
  const row = (await db
    .prepare(
      `SELECT (SELECT i.indisvalid FROM pg_index i WHERE i.indexrelid = to_regclass('idx_post_impressions_user_post')) AS valid,
              pg_relation_size('post_impressions') AS bytes`,
    )
    .get()) as { valid: boolean | null; bytes: number };
  if (row.valid === true) return;
  if (row.valid === false) {
    console.warn(
      '[feed] idx_post_impressions_user_post is INVALID (a failed CONCURRENTLY build); drop it and build it again by hand — see lib/feedSchema.ts',
    );
    return;
  }
  if (row.bytes > BOOT_BUILD_MAX_BYTES) {
    console.warn(
      `[feed] idx_post_impressions_user_post is missing and post_impressions is ${Math.round(row.bytes / 1048576)} MB, too big to index at boot; build it by hand with CONCURRENTLY — see lib/feedSchema.ts`,
    );
    return;
  }
  await db.exec(FEED_INDEX_SQL);
}
