import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Repair `user_professional` in databases where the table already existed
 * before migration 023 defined it.
 *
 * 023 creates the table complete, with `resume_url`, `resume_name` and
 * `parsed_at` — but it does so with CREATE TABLE IF NOT EXISTS. On a database
 * that already had an earlier, narrower `user_professional`, that statement is
 * a silent no-op and the three resume columns were never added. Production was
 * in exactly that state: every resume upload reached `save()` and died with
 *
 *   column "resume_url" of relation "user_professional" does not exist
 *
 * returning a 500 that the client showed as a generic upload failure, for
 * every user and every file format.
 *
 * ADD COLUMN IF NOT EXISTS so this is a no-op wherever 023 did create the
 * table properly.
 *
 * Numbered 35, not 30: production's schema_version already reads 34 — higher
 * than anything in this directory — and the runner skips `version <= cur`, so
 * a 30 was accepted, logged as applied, and never executed. The gap between 29
 * and 34 is unexplained and worth chasing separately; what matters here is that
 * a repair migration has to sit above the live watermark to run at all.
 */
export const m035: Migration = {
  version: 35,
  name: 'user_professional_resume_columns',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS user_professional (
        user_id        text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        resume_url     text,
        resume_name    text,
        parsed_at      bigint,
        data_json      text NOT NULL DEFAULT '{}',
        updated_at     bigint NOT NULL
      );

      ALTER TABLE user_professional ADD COLUMN IF NOT EXISTS resume_url  text;
      ALTER TABLE user_professional ADD COLUMN IF NOT EXISTS resume_name text;
      ALTER TABLE user_professional ADD COLUMN IF NOT EXISTS parsed_at   bigint;
      ALTER TABLE user_professional ADD COLUMN IF NOT EXISTS data_json   text NOT NULL DEFAULT '{}';
    `);
  },
};
