import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * SEO: per-user search visibility, old-handle redirects, and the indexes the
 * sitemap queries need.
 *
 * Spec: `Lokips_SEO_Implementation.md` section 10.1.
 *
 * ## Where this differs from the spec's SQL, and why
 *
 * The spec writes `boolean` and `timestamptz`. This schema uses neither:
 * every flag is `integer` 0/1 and every timestamp is `bigint` epoch millis
 * (see `users.is_private`, `users.deleted_at`, `posts.created_at`). Matching
 * the repo wins — a lone `boolean` column would be the only one of its kind,
 * and the `pg` type parser is configured around int8-to-number.
 *
 * **No `post_tombstones` table.** The spec adds one only "if posts are
 * hard-deleted today". They are not: `posts.deleted_at` is a soft delete, so a
 * deleted post's row is still there to be told apart from one that never
 * existed. A tombstone table would be dead weight.
 *
 * **`is_bot` is added here too**, idempotently. It is currently created by
 * `BOT_SCHEMA_SQL` in `src/bots/schema.ts`, which only runs where the bot
 * system is initialised — so a database without it would make every SEO query
 * fail on an unknown column. The statement is identical to the one in
 * `bots/schema.ts`, so whichever runs first wins and the other is a no-op.
 * House accounts must be `noindex` (decision 2.3: Google treats mass automated
 * content as spam, which can hurt the whole site), and that rule needs the
 * column to exist unconditionally.
 */
export const m055: Migration = {
  version: 55,
  name: 'seo_search_visibility',
  async up(db: Db): Promise<void> {
    await db.exec(`
      -- "Show my profile in search engines" (section 9.10). On by default for
      -- public accounts, which is decision 2.5. 1 = listed, 0 = opted out.
      ALTER TABLE users ADD COLUMN IF NOT EXISTS search_visible integer NOT NULL DEFAULT 1;
      -- Epoch millis of the last change, so support can tell "never touched it"
      -- from "turned it off", and so a future audit can date the choice.
      ALTER TABLE users ADD COLUMN IF NOT EXISTS search_visible_changed_at bigint;

      -- Needed by every SEO visibility check; see the note above.
      ALTER TABLE users ADD COLUMN IF NOT EXISTS is_bot integer NOT NULL DEFAULT 0;

      -- Old handles, so a renamed account's shared links still resolve with a
      -- 301 instead of a 404 (section 10.5). Keyed by the LOWERCASED handle:
      -- users.username is citext and the signup schema lowercases, so the
      -- canonical form is lowercase and the key must not be case-sensitive.
      -- ON DELETE CASCADE: once the account is gone there is nothing to
      -- redirect to, and the row would strand.
      CREATE TABLE IF NOT EXISTS handle_history (
        old_handle_lower text PRIMARY KEY,
        user_id          text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        changed_at       bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_handle_history_user ON handle_history(user_id);

      -- Sitemap queries (section 8.2). Profiles are bucketed by signup month
      -- and posts by creation day, so both scan a created_at range and then
      -- order by id for a stable split point.
      CREATE INDEX IF NOT EXISTS idx_users_created_seo
        ON users(created_at, id)
        WHERE is_bot = 0 AND is_private = 0 AND search_visible = 1;

      -- Partial on the live, published, top-level posts the sitemap can list.
      -- scheduled_at IS NULL keeps unpublished scheduled posts out, which is
      -- the same condition the feeds use.
      CREATE INDEX IF NOT EXISTS idx_posts_created_seo
        ON posts(created_at, id)
        WHERE deleted_at IS NULL AND scheduled_at IS NULL AND parent_id IS NULL;

      -- No clips index: there is no clips sitemap bucket and no SEO query
      -- filters on media_type, so an index here would be write amplification
      -- on the busiest table in the schema for no reader. Add it WITH the
      -- bucket if clips ever get their own sitemap.
    `);

    // Existing rows: NOT NULL DEFAULT 1 already backfilled search_visible, and
    // search_visible_changed_at stays NULL on purpose — nobody has made a
    // choice yet, and writing now() would claim they had.
  },
};
