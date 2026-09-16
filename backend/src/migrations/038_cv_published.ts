import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Corporate View opt-in (Bapu, 12 Sep 2026 — "Corporate View tag on Lokips
 * profile — published only").
 *
 * A Lokips profile must look 100% social until the user has BOTH saved
 * professional content AND explicitly published it. The content already lives
 * in `user_professional` / `users.skills_json`; this adds the explicit switch.
 *
 * It sits on `users`, not `user_professional`, because every profile render
 * reads it — a join on the hot path to decide whether to draw one button is
 * not worth it. The invariant "published ⇒ there is content" is kept on the
 * WRITE paths (professional.routes.ts), so readers can trust the flag alone.
 *
 * Nobody is published by default: a draft in Edit Profile is not a
 * publication, so existing users with professional details stay untagged
 * until they opt in.
 */
export const m038: Migration = {
  version: 38,
  name: 'cv_published',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS cv_published integer NOT NULL DEFAULT 0;
    `);
  },
};
