import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 046 — make "has this viewer already seen this post?" cheap.
 *
 * The phased social feed (`GET /feed`) excludes posts the viewer already has an
 * impression on, via `NOT EXISTS (SELECT 1 FROM post_impressions pi WHERE
 * pi.user_id = ? AND pi.post_id = p.id)` evaluated against every candidate post.
 *
 * `post_impressions` shipped with exactly one index, `(post_id, ts)`, which
 * serves the analytics direction ("who saw post X"). The feed asks the opposite
 * question — "which posts has user X seen" — and nothing indexed the `user_id`
 * side, so each candidate row meant a sequential scan of an append-only table
 * that grows by one row per post-view forever. That is the single query the
 * whole feed hangs off, so it needs the covering index, not a filter applied
 * after the fact.
 *
 * `(user_id, post_id)` rather than `(user_id, post_id, ts)`: the semi-join stops
 * at the first match and never reads `ts`, so the third column would only add
 * bytes. Leading with `user_id` also partially serves `lib/campaigns.ts:189`,
 * which already filtered `pi.user_id = u.id AND pi.ts > …` with no index at all.
 *
 * Partial on `user_id IS NOT NULL` because impressions are recorded under
 * `optionalUser` — logged-out views land with a NULL `user_id`, form a single
 * enormous equality group, and can never match a viewer's filter. Excluding
 * them keeps the index proportional to signed-in traffic.
 *
 * Note this is a plain `CREATE INDEX`, not `CONCURRENTLY`: the migration runner
 * wraps every `up()` in a transaction (`migrations/index.ts:86`) and Postgres
 * forbids CONCURRENTLY inside one. The build therefore takes a SHARE lock,
 * which blocks INSERTs into `post_impressions` — i.e. impression logging stalls
 * — until it finishes. Reads are unaffected. At the table's current size that
 * is a blip; if this ever needs re-running against a very large table, do it by
 * hand with CONCURRENTLY outside the runner and let the IF NOT EXISTS below
 * turn the migration into a no-op.
 */
export const m046: Migration = {
  version: 46,
  name: 'impressions_seen_index',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_post_impressions_viewer
        ON post_impressions(user_id, post_id)
        WHERE user_id IS NOT NULL;
    `);
  },
};
