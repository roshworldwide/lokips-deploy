import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 048 — a post remembers the shape of its media.
 *
 * Product spec: "Lokips — Media format (video and image posts)" §2, 1 Oct 2026:
 * "On upload store width, height, and for video also duration."
 *
 * Until now `posts.media_json` was a bare array of URLs, so no client could know
 * a file's aspect until it had downloaded enough of it to measure. Every surface
 * therefore had to hold a neutral box and resize once metadata landed — a visible
 * jump on every card in the feed. Storing the dimensions removes the guess: the
 * card can be laid out at the right shape before a single byte of media arrives.
 *
 * `media_meta_json` is an array PARALLEL to `media_json`, one entry per item:
 *
 *   [{"width":1920,"height":1080},{"width":1080,"height":1920,"duration":12.5}]
 *
 * A parallel array rather than a richer `media_json`, because `media_json` is a
 * plain string array in every shipped iOS and Android build. Changing its
 * element type would break clients already on user devices that cannot be
 * redeployed. Entries may be `null` where the size is unknown (an older post, or
 * a video uploaded before the client sent dimensions), and the array may be
 * shorter than `media_json` — readers must treat a missing entry as "unknown"
 * and fall back to measuring, exactly as they do today.
 *
 * NOT NULL DEFAULT '[]' so every existing row is immediately valid and no
 * backfill is required. Old posts simply report no dimensions, which is the
 * state all of them are in right now.
 */
export const m048: Migration = {
  version: 48,
  name: 'post_media_meta',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE posts
        ADD COLUMN IF NOT EXISTS media_meta_json text NOT NULL DEFAULT '[]';
    `);
  },
};
