import type { Db } from '../db.js';
import type { Migration } from './helpers.js';
import { m052 } from './052_search_hero_cards.js';

/**
 * Migration 053 — the hashtag categorizer's phase 2 is xAI Grok, not Gemini.
 *
 * Product decision 2026-10-10: one AI vendor, using the GROK_API_KEY already in
 * production (lib/topicCategories.ts). 052 shipped `topic_categories.source`
 * with a CHECK naming 'phase2_gemini', and a shipped migration is never edited,
 * so this swaps the constraint for one naming 'phase2_grok'.
 *
 * Gemini was never configured anywhere, so no 'phase2_gemini' row should
 * exist; any that does is deleted (the job re-labels its tag within the hour)
 * rather than relabelled as something it wasn't. Postgres named 052's inline
 * column CHECK `topic_categories_source_check`.
 */
export const m053: Migration = {
  version: 53,
  name: 'topic_categories_grok',
  async up(db: Db): Promise<void> {
    // Production's schema_version already held a 52 — `052_user_language`
    // from feat/public-feed-anon-browsing — when 052_search_hero_cards
    // arrived, so 052 was skipped there and this crashed boot with
    // `relation "topic_categories" does not exist` (2026-10-10). 052's body is
    // idempotent (IF NOT EXISTS / OR REPLACE): run it first so the tables
    // exist wherever this runs.
    await m052.up(db);
    await db.exec(`
      DELETE FROM topic_categories WHERE source = 'phase2_gemini';
      ALTER TABLE topic_categories DROP CONSTRAINT IF EXISTS topic_categories_source_check;
      ALTER TABLE topic_categories ADD CONSTRAINT topic_categories_source_check CHECK (source IN (
        'phase1_rules', 'phase2_grok', 'phase1+phase2_agree', 'phase2_unavailable', 'manual'));
    `);
  },
};
