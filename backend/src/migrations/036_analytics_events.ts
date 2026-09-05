import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Raw product-event store for the Lokips tracking spec.
 *
 * Numbered 36 because production's schema_version already reads 34 from a
 * parallel codebase and the runner skips `version <= cur` — see migration 35.
 *
 * `properties_json` keeps the whole property bag rather than a column per
 * property: the spec's events carry different shapes (topics[], duration_sec,
 * placement…) and will grow, and a wide sparse table would need a migration
 * per new property.
 */
export const m036: Migration = {
  version: 36,
  name: 'analytics_events',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS analytics_events (
        id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        event           text NOT NULL,
        user_id         text,
        session_id      text,
        platform        text,
        app_version     text,
        properties_json text NOT NULL DEFAULT '{}',
        created_at      bigint NOT NULL
      );

      -- The weekly report slices by event over a date range, and funnels walk
      -- one session in order.
      CREATE INDEX IF NOT EXISTS idx_analytics_event_time ON analytics_events(event, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_analytics_session    ON analytics_events(session_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_analytics_user_time  ON analytics_events(user_id, created_at DESC);
    `);
  },
};
