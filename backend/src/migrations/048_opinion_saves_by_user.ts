import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 048 — look up a viewer's saved topics and opinions.
 *
 * The Saved page's Opinions tab (`GET /opinions/saved`) lists saves by user,
 * newest first. Both save tables are keyed (target, user), which only serves
 * "is this one saved", so the by-user list was a scan.
 */
export const m048: Migration = {
  version: 48,
  name: 'opinion_saves_by_user',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_opinion_saves_user ON opinion_saves (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ltopic_saves_user ON ltopic_saves (user_id, created_at DESC);
    `);
  },
};
