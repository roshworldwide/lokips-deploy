import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 024 — Web Network telemetry (2026-07-29 issue list).
 *
 *  • tool_views + tools.views_count — tool views were never recorded anywhere,
 *    so every card and detail page showed "0 views" on every platform. Mirrors
 *    the post_impressions design: an append-only row per view, deduped to one
 *    per viewer per hour by the route, with a trigger maintaining the counter
 *    so listing 50 tools stays one query.
 */
export const m024: Migration = {
  version: 24,
  name: 'tool_views',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE tools ADD COLUMN IF NOT EXISTS views_count integer NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS tool_views (
        id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        tool_id   text NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
        viewer_id text REFERENCES users(id) ON DELETE SET NULL,
        ts        bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_tool_views_tool ON tool_views(tool_id, ts);
      CREATE INDEX IF NOT EXISTS idx_tool_views_viewer ON tool_views(tool_id, viewer_id, ts);
    `);

    await db.exec(`
      CREATE OR REPLACE FUNCTION fn_tool_views_count() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP = 'INSERT' THEN
          UPDATE tools SET views_count = views_count + 1 WHERE id = NEW.tool_id;
        ELSIF TG_OP = 'DELETE' THEN
          UPDATE tools SET views_count = GREATEST(0, views_count - 1) WHERE id = OLD.tool_id;
        END IF;
        RETURN NULL;
      END;
      $$;
    `);

    await db.exec(`
      DO $trg$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_tool_views_count' AND NOT tgisinternal) THEN
          CREATE TRIGGER trg_tool_views_count AFTER INSERT OR DELETE ON tool_views FOR EACH ROW EXECUTE FUNCTION fn_tool_views_count();
        END IF;
      END $trg$;
    `);

    // Backfill so existing tools don't all read zero after the deploy.
    await db.exec(`
      UPDATE tools t SET views_count = COALESCE((SELECT COUNT(*) FROM tool_views v WHERE v.tool_id = t.id), 0);
    `);
  },
};
