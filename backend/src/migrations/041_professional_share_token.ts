import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 041 — Corporate View magic-link sharing.
 *
 * Corporate View used to be shared as `corporateview.lokips.com/@username` —
 * anyone who knew (or guessed) a username could view it. `share_token` is a
 * per-user, unguessable 20-char token generated on demand (see
 * `professional.routes.ts` `GET /me` / `POST /me/share-link`); Corporate
 * View is now shared and viewed via that token instead of the username.
 */
export const m041: Migration = {
  version: 41,
  name: 'professional_share_token',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE user_professional ADD COLUMN IF NOT EXISTS share_token text;
      CREATE UNIQUE INDEX IF NOT EXISTS user_professional_share_token_idx
        ON user_professional (share_token) WHERE share_token IS NOT NULL;
    `);
  },
};
