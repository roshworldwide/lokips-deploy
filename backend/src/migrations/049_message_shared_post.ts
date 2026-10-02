import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 049 — a message can carry a shared post.
 *
 * Product spec: "Lokips — Send video & inbox share (v2)", 1 Oct 2026. Sharing a
 * post into a DM was previously impossible: `messages` could hold text, one
 * `media_url`, or a document, so the only way to send a post was to paste its
 * link into the body. The inbox share card the spec describes — media at its own
 * height, handle pill, type badge, tap-through to the original — needs to know
 * *which post* was sent, not just a URL that happens to look like one.
 *
 * `ON DELETE SET NULL`, deliberately, rather than CASCADE: when the author
 * deletes the underlying post the conversation must survive. The message stays,
 * the card degrades to unavailable. CASCADE would silently delete someone's
 * message out of a thread they did not write, which is not the author's call to
 * make.
 *
 * Additive in every sense — the column is nullable with no default, so every
 * existing row and every shipped iOS/Android build that knows nothing about it
 * keeps working unchanged.
 */
export const m049: Migration = {
  version: 49,
  name: 'message_shared_post',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE messages
        ADD COLUMN IF NOT EXISTS shared_post_id text REFERENCES posts(id) ON DELETE SET NULL;
    `);

    // Partial index: the overwhelming majority of messages share nothing, and
    // the only query that uses this column filters on IS NOT NULL (hydrating
    // cards for a page of a thread). Indexing the NULLs would be most of the
    // table for no reads.
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_messages_shared_post
        ON messages(shared_post_id) WHERE shared_post_id IS NOT NULL;
    `);
  },
};
