import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 033 — polls on posts (client 2026-08-21, issue 5).
 *
 * The composer has shipped a poll button on every client since launch, but
 * nothing behind it: `CreatePostBody` is `.strict()` and never accepted a
 * `poll` key, so the web's `poll: [...]` payload was dropped on the floor and
 * iOS showed a "coming soon" toast. This adds the storage.
 *
 * Options live as a JSON array of strings on the post (2-4 of them, capped in
 * the route). Votes are a separate table rather than counters on the post so
 * that one account can only vote once — enforced by the composite primary key,
 * not by application code — and so a tally is always recomputable.
 */
export const m033: Migration = {
  version: 33,
  name: 'post_polls',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS poll_json text;

      CREATE TABLE IF NOT EXISTS post_poll_votes (
        post_id      text    NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        user_id      text    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        option_index integer NOT NULL,
        created_at   bigint  NOT NULL,
        PRIMARY KEY (post_id, user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_post_poll_votes_post ON post_poll_votes(post_id);
    `);
  },
};
