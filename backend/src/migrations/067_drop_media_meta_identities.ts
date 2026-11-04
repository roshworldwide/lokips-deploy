import type { Db } from '../db.js';
import type { Migration } from './helpers.js';
import { addColumn } from './helpers.js';

/**
 * Migration 067 - Android handoff (27 Oct 2026).
 *
 * drops.color / drops.poster_url   the media's dominant colour ('#RRGGBB') and a video's first
 *                                  frame, both computed on the phone (the server has no image or
 *                                  video decoder) and sent with the upload.
 * user_identities                  linked Google / Apple sign-ins (Settings > Linked sign-ins).
 */
export const m067: Migration = {
  version: 67,
  name: 'drop_media_meta_identities',
  async up(db: Db): Promise<void> {
    await addColumn(db, 'drops', 'color', 'text');
    await addColumn(db, 'drops', 'poster_url', 'text');
    await db.exec(`
      CREATE TABLE IF NOT EXISTS user_identities (
        user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider   text NOT NULL CHECK (provider IN ('google', 'apple')),
        subject    text NOT NULL,
        email      text,
        created_at bigint NOT NULL,
        PRIMARY KEY (user_id, provider),
        UNIQUE (provider, subject)
      );
    `);
  },
};
