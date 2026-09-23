import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 043 — resume parses are cached by content hash so the same resume
 * always yields the same JSON (see lib/resumeParse.ts). Keyed on a sha256 of
 * prompt version + model + document, so it holds no personal identifier.
 */
export const m043: Migration = {
  version: 43,
  name: 'resume_parse_cache',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS resume_parse_cache (
        hash text PRIMARY KEY,
        data_json text NOT NULL,
        created_at bigint NOT NULL
      );
    `);
  },
};
