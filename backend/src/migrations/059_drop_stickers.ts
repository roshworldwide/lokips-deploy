import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 059 — what the Drops composer places on a drop.
 *
 * `stickers_json` is the composer's overlay list (text, GIF, poll, time,
 * hashtag, location, mention, link, graphic), validated by `Stickers` in
 * drops.routes.ts and returned as-is; NULL means none. It is JSON in a text
 * column rather than a table because it is only ever read back whole, with the
 * drop, and every window of a split video shares it.
 *
 * `replies_off` is the composer's "Disable reply": nobody can reply to that
 * drop, and `canReply` says so up front.
 */
export const m059: Migration = {
  version: 59,
  name: 'drop_stickers',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE drops ADD COLUMN IF NOT EXISTS stickers_json text;
      ALTER TABLE drops ADD COLUMN IF NOT EXISTS replies_off boolean NOT NULL DEFAULT false;
    `);
  },
};
