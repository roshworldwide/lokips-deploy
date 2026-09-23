import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 042 — resumes are kept, not thrown away.
 *
 * Migration 027 moved resume parsing client-side and stopped storing the
 * uploaded file at all (only the filename label survived). That's reversed
 * here: `POST /me/resume` now persists the original file as a PRIVATE object
 * (see `lib/storage.ts` putPrivateObject — S3 with no public-read policy on
 * its prefix, never a public URL) so the user's original resume — not just
 * the parsed record — can be downloaded back later.
 */
export const m042: Migration = {
  version: 42,
  name: 'resume_file_storage',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE user_professional ADD COLUMN IF NOT EXISTS resume_ref text;
    `);
  },
};
