import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Web Network media analysis (dev guide §10).
 *
 * `media_uploads` is a processing ledger, NOT a media store: it keeps the
 * signed storage URL and the AI output for debugging + cost tracking, and the
 * hourly cleanup job (lib/webNetworkMedia.ts) deletes the storage object and
 * stamps `deleted_at` once `expires_at` passes. `grok_analysis` / `openai_insight`
 * are JSON text (this codebase stores JSON as text everywhere — see
 * analytics_events.properties_json).
 *
 * `usage_tracking` enforces the monthly per-plan limits (free 5/10, portfolio
 * 15/50, bureaucrat 50/200). One row per user per calendar month; the counter
 * resets simply by a new month's row not existing yet.
 */
export const m038: Migration = {
  version: 38,
  name: 'web_network_media',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS media_uploads (
        id                  text PRIMARY KEY,
        user_id             text NOT NULL,
        media_type          text NOT NULL CHECK (media_type IN ('image', 'video')),
        storage_url         text NOT NULL,
        file_size_bytes     bigint,
        duration_seconds    integer,
        user_query          text,
        grok_analysis       text,
        openai_insight      text,
        status              text NOT NULL DEFAULT 'processing'
                              CHECK (status IN ('processing', 'completed', 'failed')),
        processing_time_ms  integer,
        created_at          bigint NOT NULL,
        expires_at          bigint NOT NULL,
        deleted_at          bigint
      );

      -- The cleanup job scans for live rows already past their expiry.
      CREATE INDEX IF NOT EXISTS idx_media_uploads_expiry
        ON media_uploads(expires_at) WHERE deleted_at IS NULL;
      CREATE INDEX IF NOT EXISTS idx_media_uploads_user
        ON media_uploads(user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS media_usage (
        user_id      text NOT NULL,
        month        text NOT NULL,          -- 'YYYY-MM' (IST) — one row per user per month
        videos_used  integer NOT NULL DEFAULT 0,
        images_used  integer NOT NULL DEFAULT 0,
        updated_at   bigint NOT NULL,
        PRIMARY KEY (user_id, month)
      );
    `);
  },
};
