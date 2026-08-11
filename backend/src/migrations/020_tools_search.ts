import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 020 — relevance-ranked search for the Web Network tools catalogue.
 *
 * Before this, `GET /tools?q=` was a bare ILIKE over name/tagline/description
 * ordered by created_at — no ranking, no typo tolerance, tags/categories not
 * searched. With 800+ tools that made search effectively random.
 *
 * Infrastructure added:
 *  1. `pg_trgm` extension — trigram similarity for typo tolerance. Wrapped in an
 *     exception guard: if the host disallows it, the search code detects the
 *     missing extension at boot and degrades to FTS-only (no boot failure).
 *  2. `tools.search_tsv` — a STORED generated tsvector: name weighted A,
 *     tagline + category weighted B, description weighted C. The two-arg
 *     to_tsvector('english', …) form is IMMUTABLE, which generated columns
 *     require.
 *  3. GIN indexes: FTS on search_tsv, trigram on name; btree on tool_tags.tag
 *     for tag-match boosts.
 */
export const m020: Migration = {
  version: 20,
  name: 'tools_relevance_search',
  async up(db: Db): Promise<void> {
    await db.exec(`
      DO $ext$ BEGIN
        CREATE EXTENSION IF NOT EXISTS pg_trgm;
      EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'pg_trgm unavailable — tools search degrades to FTS-only';
      END $ext$;

      ALTER TABLE tools ADD COLUMN IF NOT EXISTS search_tsv tsvector
        GENERATED ALWAYS AS (
          setweight(to_tsvector('english', coalesce(name, '')), 'A') ||
          setweight(to_tsvector('english', coalesce(tagline, '')), 'B') ||
          setweight(to_tsvector('english', coalesce(category, '')), 'B') ||
          setweight(to_tsvector('english', coalesce(description, '')), 'C')
        ) STORED;

      CREATE INDEX IF NOT EXISTS idx_tools_search_tsv ON tools USING GIN (search_tsv);
      CREATE INDEX IF NOT EXISTS idx_tool_tags_tag ON tool_tags (tag);

      DO $trgmidx$ BEGIN
        IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
          CREATE INDEX IF NOT EXISTS idx_tools_name_trgm ON tools USING GIN (name gin_trgm_ops);
        END IF;
      END $trgmidx$;
    `);
  },
};
