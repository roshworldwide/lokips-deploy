import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 055 - analytics_events v3.
 *
 * Product spec: "Lokips - Event Tracking v3". Migration 035 gave us a flat
 * table (`bigint` identity, `event`, `properties_json`, `created_at` epoch ms)
 * written only by the apps through `POST /analytics/events`. v3 needs four
 * things that shape could not express:
 *
 *   1. de-duplication by an emitter-chosen `event_id`, so a retried batch
 *      stores one row rather than five;
 *   2. `source`, to tell a server-emitted write apart from an app's view event
 *      (v3's central rule: anything that changes data is emitted server side);
 *   3. `is_internal` / `is_bot` stamped BY THE SERVER, because every report
 *      excludes staff and house accounts and the app must not be trusted to
 *      say which it is;
 *   4. monthly partitions, because raw rows are kept for 13 months and the old
 *      table would have had to be deleted from row by row.
 *
 * Two deliberate departures from the spec's DDL:
 *
 * - **Text ids, not uuid.** The spec writes `uuid` for `user_id`; every id in
 *   this codebase is text (`makeId()` -> `prefix_base36_hex`). A uuid column
 *   could not be joined to `users.id` at all. The spec's own instruction is to
 *   match the existing stack, so text wins.
 * - **`occurred_at` / `received_at` are `bigint` epoch ms**, matching every
 *   other timestamp in this schema (`created_at bigint`), not `timestamptz`.
 *   Mixing the two conventions in one database is how you get an off-by-5.5
 *   hours bug in an IST report.
 *
 * The old table is kept as `analytics_events_v1` rather than dropped: it holds
 * real history that the existing dashboards still read, and a migration that
 * destroys data because a new design arrived is not reversible. Its rows are
 * copied forward on a best-effort basis so v3 reports have history to stand on.
 */
export const m060: Migration = {
  /**
   * 60, not 55. `055` was taken by `055_seo_search_visibility` on main, and two
   * migrations with the same version is a silent data-loss hazard: whichever
   * fails between the two leaves a `schema_version` row claiming 55 is done, so
   * the other is skipped forever.
   *
   * Only this one moved. 056 and 057 are still free and still apply, because
   * `IN_ORDER_THROUGH = 54` means anything above 54 runs whenever it has no
   * `schema_version` row rather than being skipped for sitting below the
   * high-water mark. Shifting the whole 055-057 range upward is what the
   * reverted "Renumber event-tracking migrations 055-057 to 056-058" tried,
   * and it collided with `058_drops`.
   */
  version: 60,
  name: 'analytics_events_v3',
  async up(db: Db): Promise<void> {
    // Nothing here is destructive, and every step is IF (NOT) EXISTS, so a
    // half-applied run can be repeated.
    await db.exec(`
      -- 1. Step the old table aside, keeping its data and its indexes.
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.tables
                   WHERE table_schema = 'public' AND table_name = 'analytics_events')
           AND NOT EXISTS (SELECT 1 FROM information_schema.tables
                           WHERE table_schema = 'public' AND table_name = 'analytics_events_v1')
        THEN
          ALTER TABLE analytics_events RENAME TO analytics_events_v1;
        END IF;
      END $$;

      -- 2. The v3 table, partitioned by month on occurred_at.
      CREATE TABLE IF NOT EXISTS analytics_events (
        event_id      text   NOT NULL,
        event_name    text   NOT NULL,
        occurred_at   bigint NOT NULL,
        received_at   bigint NOT NULL,
        user_id       text,
        anonymous_id  text,
        session_id    text,
        platform      text   NOT NULL,
        app_version   text,
        source        text   NOT NULL CHECK (source IN ('server','client')),
        is_internal   boolean NOT NULL DEFAULT false,
        is_bot        boolean NOT NULL DEFAULT false,
        props         jsonb  NOT NULL DEFAULT '{}'::jsonb,
        PRIMARY KEY (event_id, occurred_at)
      ) PARTITION BY RANGE (occurred_at);

      CREATE INDEX IF NOT EXISTS idx_ae_name_time ON analytics_events (event_name, occurred_at);
      CREATE INDEX IF NOT EXISTS idx_ae_user_time ON analytics_events (user_id, occurred_at);
      CREATE INDEX IF NOT EXISTS idx_ae_session   ON analytics_events (session_id, occurred_at);
    `);

    // 3. Partition maintenance. A range partition on epoch-ms needs the month
    //    boundaries as numbers, which is fiddly enough in plain SQL that it
    //    gets its own function: the monthly job (and this migration) call it
    //    rather than each re-deriving the arithmetic.
    await db.exec(`
      CREATE OR REPLACE FUNCTION analytics_ensure_partition(p_month date)
      RETURNS void LANGUAGE plpgsql AS $$
      DECLARE
        start_ms bigint;
        end_ms   bigint;
        part     text;
      BEGIN
        start_ms := (EXTRACT(EPOCH FROM date_trunc('month', p_month)) * 1000)::bigint;
        end_ms   := (EXTRACT(EPOCH FROM date_trunc('month', p_month) + interval '1 month') * 1000)::bigint;
        part     := 'analytics_events_' || to_char(date_trunc('month', p_month), 'YYYY_MM');
        IF NOT EXISTS (SELECT 1 FROM information_schema.tables
                       WHERE table_schema = 'public' AND table_name = part) THEN
          EXECUTE format(
            'CREATE TABLE %I PARTITION OF analytics_events FOR VALUES FROM (%s) TO (%s)',
            part, start_ms, end_ms);
        END IF;
      END $$;
    `);

    // A row whose month has no partition is rejected outright, so the default
    // partition is a safety net: a late event, or a job that failed to run,
    // lands here instead of erroring the write path. The monthly job moves
    // nothing out of it; it exists so nothing is ever lost.
    await db.exec(`
      CREATE TABLE IF NOT EXISTS analytics_events_default PARTITION OF analytics_events DEFAULT;
    `);

    // This month, next month, and the one after - matching the spec's "create
    // the current and next month now" plus one of headroom, so a job that
    // misses a single run still has somewhere to write.
    await db.exec(`
      SELECT analytics_ensure_partition(CURRENT_DATE);
      SELECT analytics_ensure_partition((CURRENT_DATE + interval '1 month')::date);
      SELECT analytics_ensure_partition((CURRENT_DATE + interval '2 months')::date);
    `);

    // 4. Carry the old rows forward. Best effort by design: history is useful
    //    but not worth failing the migration over, and the v1 table is still
    //    there either way. `source` is 'client' because every v1 row came from
    //    POST /analytics/events; the flags default false and the backfill job
    //    can correct them later if anyone cares about pre-v3 bot filtering.
    await db.exec(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.tables
                   WHERE table_schema = 'public' AND table_name = 'analytics_events_v1') THEN
          INSERT INTO analytics_events
            (event_id, event_name, occurred_at, received_at, user_id,
             session_id, platform, app_version, source, props)
          SELECT
            'v1_' || v.id::text,
            v.event,
            v.created_at,
            v.created_at,
            v.user_id,
            v.session_id,
            COALESCE(v.platform, 'unknown'),
            v.app_version,
            'client',
            COALESCE(v.properties_json::jsonb, '{}'::jsonb)
          FROM analytics_events_v1 v
          ON CONFLICT DO NOTHING;
        END IF;
      EXCEPTION WHEN others THEN
        RAISE NOTICE 'analytics_events_v1 backfill skipped: %', SQLERRM;
      END $$;
    `);
  },
};
