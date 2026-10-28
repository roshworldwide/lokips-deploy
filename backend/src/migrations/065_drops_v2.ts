import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 065 — Drops v2 (iOS builds 51+): mentions, reshares and reports.
 *
 * drops.mentions_json  iOS's `meta.mentions`: [{userId, x, y, scale, rotation}]
 *                      with x/y as 0–1 of the media and rotation in radians.
 *                      Android keeps its own `stickers_json` (migration 059);
 *                      the two formats are converted on the way out.
 * drops.reshare_json   `meta.reshare`: {dropId, rect{x,y,w,h}, rotation} — the
 *                      original drop baked into this photo.
 *
 * drop_reports         one row per report. `client_report_id` makes a retry of
 *                      the same report answer the first result again.
 *                      `media_url` groups the windows of a split video: a
 *                      report hides every segment of that drop from the
 *                      reporter.
 */
export const m065: Migration = {
  version: 65,
  name: 'drops_v2',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE drops ADD COLUMN IF NOT EXISTS mentions_json text;
      ALTER TABLE drops ADD COLUMN IF NOT EXISTS reshare_json text;

      CREATE TABLE IF NOT EXISTS drop_reports (
        id               text PRIMARY KEY,
        reporter_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        drop_id          text NOT NULL,
        author_id        text REFERENCES users(id) ON DELETE SET NULL,
        media_url        text NOT NULL,
        client_report_id text NOT NULL,
        reason           text NOT NULL,
        details          text,
        event_id         text,
        reasons_version  integer NOT NULL DEFAULT 1,
        status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed','actioned','dismissed')),
        created_at       bigint NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_drop_reports_client
        ON drop_reports(reporter_id, client_report_id);
      -- One report per person per drop (every window of a split video shares
      -- its media_url), even when two arrive at once.
      CREATE UNIQUE INDEX IF NOT EXISTS idx_drop_reports_reporter ON drop_reports(reporter_id, media_url);
    `);
  },
};
