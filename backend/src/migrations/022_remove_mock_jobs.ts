import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 022 — remove the seeded mock job postings from the Work section.
 *
 * Early builds seeded placeholder jobs titled "Engineer <epoch-millis>" under
 * the company name "Lokips". They were never real listings. The pattern is
 * deliberately narrow (exact title shape + exact company) so no genuine
 * posting can match.
 */
export const m022: Migration = {
  version: 22,
  name: 'remove_mock_jobs',
  async up(db: Db): Promise<void> {
    await db
      .prepare(`DELETE FROM jobs WHERE title ~ '^Engineer [0-9]{10,}$' AND company = 'Lokips'`)
      .run();
  },
};
