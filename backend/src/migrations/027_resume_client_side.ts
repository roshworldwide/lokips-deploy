import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 027 — resume parsing moved fully client-side.
 *
 * The resume file itself is no longer uploaded to or stored by the server:
 * extraction (PDF/DOCX → text) and the working copy of the file now live
 * only in the user's browser (IndexedDB). The server only ever sees the
 * extracted text for the duration of a single parse request — never
 * persisted — and keeps just a filename label + parsed timestamp so the
 * "Resume Import" section can show its status across sessions.
 *
 * `resume_url` is therefore dead: drop it rather than leave a column that
 * can no longer be written to without contradicting that guarantee.
 */
export const m027: Migration = {
  version: 27,
  name: 'resume_client_side',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE user_professional DROP COLUMN IF EXISTS resume_url;
    `);
  },
};
