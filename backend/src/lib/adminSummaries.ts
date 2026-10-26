import type { Db } from '../db.js';
import { getDb } from '../db.js';

/**
 * Keeping `user_activity_summary` and the Drop-event counters current.
 *
 * Both tables are read by the admin portal and written by nobody else, so
 * without this they stay empty and every segment reaches zero people while
 * every Drops number reads zero. That failure is quiet, which is the problem:
 * an empty campaign audience looks like a product fact rather than a missing
 * job.
 *
 * **Computed from the product's own tables, not from `analytics_events`**, and
 * that is deliberate on two counts:
 *
 *  - section 7.5 requires it — raw events are kept 13 months, and "never
 *    dropped" has to stay true for an account that signed up two years ago;
 *  - Drops emits no tracked events at all yet (`drops.routes.ts` makes no
 *    `trackServer()` call), so anything derived from events would be zero
 *    regardless. Reading `drops` and `drop_views` directly means the Drops
 *    page and the Drops segments work today.
 *
 * `last_session_at` and `last_platform` are the exception: there is no session
 * log with a platform on it, so they come from `session_started` events where
 * those exist. A user with no such event keeps a NULL, which the
 * "Inactive for 7+ days" segment treats as inactive rather than skipping.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Rebuild the summary for everyone touched since `since`.
 *
 * A full rebuild each night and an incremental pass in between, rather than
 * triggers on every write path: the admin reads this at most every few
 * minutes, and spreading the cost over a dozen write paths is a dozen places
 * to forget.
 */
export async function refreshUserActivitySummary(
  since = 0,
  db: Db = getDb(),
): Promise<number> {
  const res = await db
    .prepare(
      `INSERT INTO user_activity_summary
         (user_id, signed_up_at, last_session_at, last_platform,
          first_drop_at, last_drop_at, last_event_drop_at, drop_events_created)
       SELECT u.id,
              u.created_at,
              (SELECT MAX(e.occurred_at) FROM analytics_events e
                WHERE e.user_id = u.id AND e.event_name = 'session_started'),
              (SELECT e.platform FROM analytics_events e
                WHERE e.user_id = u.id AND e.event_name = 'session_started'
                ORDER BY e.occurred_at DESC LIMIT 1),
              (SELECT MIN(d.created_at) FROM drops d WHERE d.user_id = u.id),
              (SELECT MAX(d.created_at) FROM drops d WHERE d.user_id = u.id),
              (SELECT MAX(d.created_at) FROM drops d
                WHERE d.user_id = u.id AND d.event_id IS NOT NULL),
              (SELECT COUNT(*) FROM drop_events ev WHERE ev.user_id = u.id)
         FROM users u
        WHERE u.deleted_at IS NULL
          AND (
            u.created_at >= ?
            OR EXISTS (SELECT 1 FROM drops d WHERE d.user_id = u.id AND d.created_at >= ?)
            OR EXISTS (SELECT 1 FROM analytics_events e
                        WHERE e.user_id = u.id AND e.occurred_at >= ?)
          )
       ON CONFLICT (user_id) DO UPDATE SET
         signed_up_at        = EXCLUDED.signed_up_at,
         last_session_at     = EXCLUDED.last_session_at,
         last_platform       = EXCLUDED.last_platform,
         first_drop_at       = EXCLUDED.first_drop_at,
         last_drop_at        = EXCLUDED.last_drop_at,
         last_event_drop_at  = EXCLUDED.last_event_drop_at,
         drop_events_created = EXCLUDED.drop_events_created`,
    )
    .run(since, since, since);
  return res.changes ?? 0;
}

/**
 * Per-Drop-event counters for one IST day (section 5).
 *
 * Platform is `all` only: `drops` records no client, so splitting by platform
 * would be a guess. Section 4.2 says to count under `all` alone in exactly
 * that case, so the named platforms simply have no rows rather than zeros
 * that look measured.
 */
export async function refreshDropEventStats(date: string, db: Db = getDb()): Promise<void> {
  await db
    .prepare(
      `INSERT INTO admin_drop_event_stats (drop_event_id, ist_date, platform, drops, people, views)
       SELECT ev.id,
              ?::date,
              'all',
              COUNT(DISTINCT d.id),
              COUNT(DISTINCT d.user_id),
              COALESCE((
                SELECT COUNT(*) FROM drop_views v
                  JOIN drops dv ON dv.id = v.drop_id
                 WHERE dv.event_id = ev.id
                   AND (to_timestamp(v.created_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date = ?::date
              ), 0)
         FROM drop_events ev
         JOIN drops d ON d.event_id = ev.id
          AND (to_timestamp(d.created_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date = ?::date
         JOIN users u ON u.id = d.user_id
        WHERE COALESCE(u.is_bot, 0) = 0 AND COALESCE(u.is_internal, 0) = 0
        GROUP BY ev.id
       ON CONFLICT (drop_event_id, ist_date, platform) DO UPDATE SET
         drops  = EXCLUDED.drops,
         people = EXCLUDED.people,
         views  = EXCLUDED.views`,
    )
    .run(date, date, date);

  /**
   * Distinct people for the WHOLE event, which is the part that cannot be
   * derived from the daily rows: someone who dropped on three days is three
   * daily rows and one person. Section 5 calls this out specifically.
   */
  await db
    .prepare(
      `INSERT INTO admin_drop_event_totals (drop_event_id, people, updated_at)
       SELECT ev.id, COUNT(DISTINCT d.user_id), ?
         FROM drop_events ev
         JOIN drops d ON d.event_id = ev.id
         JOIN users u ON u.id = d.user_id
        WHERE COALESCE(u.is_bot, 0) = 0 AND COALESCE(u.is_internal, 0) = 0
          AND EXISTS (
            SELECT 1 FROM drops d2
             WHERE d2.event_id = ev.id
               AND (to_timestamp(d2.created_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date = ?::date
          )
        GROUP BY ev.id
       ON CONFLICT (drop_event_id) DO UPDATE SET
         people = EXCLUDED.people,
         updated_at = EXCLUDED.updated_at`,
    )
    .run(Date.now(), date);
}

/** Both summaries for a recent window, called from the refresh jobs. */
export async function refreshSummaries(now = Date.now(), days = 2, db: Db = getDb()): Promise<void> {
  const IST = 5.5 * 60 * 60 * 1000;
  const istDate = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10);
  await refreshUserActivitySummary(now - days * DAY_MS, db);
  for (let i = 0; i < days; i++) await refreshDropEventStats(istDate(now - i * DAY_MS), db);
}
