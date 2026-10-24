import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 061 - reporting views, section 9 of "Lokips - Event Tracking v3".
 *
 * Two rules run through every view here:
 *
 *   1. **Staff and house accounts are excluded, always.** `is_internal` and
 *      `is_bot` are stamped by the server at flush time precisely so this
 *      filter can be trusted. A dashboard that forgets it reports Lokips'
 *      own bots back to Lokips as growth.
 *   2. **The day is the IST calendar day.** `occurred_at` is epoch ms, so each
 *      view converts through `Asia/Kolkata` rather than UTC. Getting this
 *      wrong shifts every daily number by 5.5 hours, which is invisible in
 *      aggregate and wrong in detail.
 *
 * Plain views, not materialised: the dataset is small today and a stale
 * materialised view is a worse failure than a slow query. Swap to
 * materialised with an hourly refresh when `analytics_events` makes these slow.
 *
 * **61, not 56, and the number is load-bearing.** Every view below selects
 * `is_internal`, `is_bot`, `occurred_at` and `event_name` - columns that exist
 * only on the v3 `analytics_events` built by migration **060**. At version 56
 * this ran *before* 060, against the flat v1 table from 035, where
 * `CREATE OR REPLACE VIEW` fails outright with "column e.is_internal does not
 * exist" - and a migration that throws aborts the whole run, so the backend
 * would not boot at all. It sat at 56 only because `055` was already taken on
 * main and the table swap was the file that moved; the dependency moved with
 * it and nobody followed. Renumbering this one file was safe because it had
 * never been applied anywhere. Keep it above 060.
 */
export const m061: Migration = {
  version: 61,
  name: 'analytics_reporting_views',
  async up(db: Db): Promise<void> {
    // One place for the IST-day conversion and the internal/bot filter, so no
    // view can quietly disagree with the others about what "a day" means.
    await db.exec(`
      CREATE OR REPLACE VIEW rpt_events AS
      SELECT
        e.*,
        (to_timestamp(e.occurred_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date AS ist_date
      FROM analytics_events e
      WHERE e.is_internal = false
        AND e.is_bot = false;
    `);

    await db.exec(`
      CREATE OR REPLACE VIEW rpt_daily_active AS
      SELECT
        ist_date,
        COUNT(DISTINCT user_id) FILTER (WHERE event_name = 'session_started')   AS dau,
        COUNT(*)                FILTER (WHERE event_name = 'signup_completed')  AS signups
      FROM rpt_events
      GROUP BY ist_date;
    `);

    // D1/D7/D30 by signup week. "Returned" means a session on that later day,
    // not merely any activity, which is what the weekly report quotes.
    await db.exec(`
      CREATE OR REPLACE VIEW rpt_retention AS
      WITH signups AS (
        SELECT user_id, MIN(ist_date) AS signup_date
        FROM rpt_events
        WHERE event_name = 'signup_completed' AND user_id IS NOT NULL
        GROUP BY user_id
      ),
      sessions AS (
        SELECT DISTINCT user_id, ist_date
        FROM rpt_events
        WHERE event_name = 'session_started' AND user_id IS NOT NULL
      )
      SELECT
        date_trunc('week', s.signup_date)::date AS signup_week,
        COUNT(*)                                                           AS cohort_size,
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM sessions x WHERE x.user_id = s.user_id
           AND x.ist_date = s.signup_date + 1))                            AS d1,
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM sessions x WHERE x.user_id = s.user_id
           AND x.ist_date = s.signup_date + 7))                            AS d7,
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM sessions x WHERE x.user_id = s.user_id
           AND x.ist_date = s.signup_date + 30))                           AS d30
      FROM signups s
      GROUP BY 1;
    `);

    // Drops is not built yet, so this reports zeros. It exists now so the view
    // ships with the tracking rather than being bolted on later and quietly
    // disagreeing with the spec's definitions.
    await db.exec(`
      CREATE OR REPLACE VIEW rpt_drops_daily AS
      SELECT
        ist_date,
        COUNT(*) FILTER (WHERE event_name = 'drop_posted')                           AS drops_posted,
        COUNT(DISTINCT user_id) FILTER (WHERE event_name = 'drop_posted')            AS droppers,
        COUNT(*) FILTER (WHERE event_name = 'drop_viewed')                           AS drop_views,
        COUNT(*) FILTER (WHERE event_name = 'drop_viewed'
                           AND props->>'completed' = 'true')                         AS drop_views_completed,
        COUNT(*) FILTER (WHERE event_name = 'drop_liked')                            AS drop_likes,
        COUNT(*) FILTER (WHERE event_name = 'drop_reply_sent')                       AS drop_replies,
        COUNT(*) FILTER (WHERE event_name = 'drop_event_created')                    AS drop_events_created,
        COUNT(*) FILTER (WHERE event_name = 'drop_posted'
                           AND props->>'drop_event_id' IS NOT NULL)                  AS drops_into_events
      FROM rpt_events
      GROUP BY ist_date;
    `);

    // Counts only. Section 5.3 forbids listing opinions beside user ids, so
    // this view exposes no user column at all - not even a distinct count,
    // which on a small topic is close to naming someone.
    await db.exec(`
      CREATE OR REPLACE VIEW rpt_opinions_daily AS
      SELECT
        ist_date,
        COUNT(*) FILTER (WHERE event_name = 'opinion_topic_created') AS topics_created,
        COUNT(*) FILTER (WHERE event_name = 'opinion_posted')        AS opinions_posted,
        COUNT(*) FILTER (WHERE event_name = 'opinion_voted')         AS votes,
        COUNT(*) FILTER (WHERE event_name = 'opinion_posted'
                           AND props->>'is_first_opinion' = 'true')  AS first_opinions
      FROM rpt_events
      GROUP BY ist_date;
    `);

    await db.exec(`
      CREATE OR REPLACE VIEW rpt_notifications_daily AS
      SELECT
        ist_date,
        props->>'type'    AS type,
        props->>'variant' AS variant,
        COUNT(*) FILTER (WHERE event_name = 'notification_created')     AS created,
        COUNT(*) FILTER (WHERE event_name = 'notification_sent')        AS sent,
        COUNT(*) FILTER (WHERE event_name = 'notification_suppressed')  AS suppressed,
        COUNT(*) FILTER (WHERE event_name = 'notification_opened')      AS opened,
        ROUND(
          COUNT(*) FILTER (WHERE event_name = 'notification_opened')::numeric
          / NULLIF(COUNT(*) FILTER (WHERE event_name = 'notification_sent'), 0), 4
        ) AS open_rate
      FROM rpt_events
      WHERE event_name IN ('notification_created','notification_sent',
                           'notification_suppressed','notification_opened')
      GROUP BY ist_date, props->>'type', props->>'variant';
    `);

    // Separate because suppression is grouped by reason, not by variant.
    await db.exec(`
      CREATE OR REPLACE VIEW rpt_notification_suppressions AS
      SELECT ist_date, props->>'type' AS type, props->>'reason' AS reason, COUNT(*) AS n
      FROM rpt_events
      WHERE event_name = 'notification_suppressed'
      GROUP BY ist_date, props->>'type', props->>'reason';
    `);

    await db.exec(`
      CREATE OR REPLACE VIEW rpt_web_network AS
      SELECT
        ist_date,
        COUNT(*) FILTER (WHERE event_name = 'wn_search_submitted') AS searches,
        COUNT(*) FILTER (WHERE event_name = 'wn_tool_clicked')     AS tool_clicks,
        ROUND(
          COUNT(*) FILTER (WHERE event_name = 'wn_tool_clicked')::numeric
          / NULLIF(COUNT(*) FILTER (WHERE event_name = 'wn_search_submitted'), 0), 4
        ) AS search_to_click,
        COUNT(*) FILTER (WHERE event_name = 'wn_tool_uploaded')    AS uploads
      FROM rpt_events
      GROUP BY ist_date;
    `);

    await db.exec(`
      CREATE OR REPLACE VIEW rpt_devhelp AS
      SELECT
        ist_date,
        COUNT(*) FILTER (WHERE event_name = 'devhelp_booking_started')   AS started,
        COUNT(*) FILTER (WHERE event_name = 'devhelp_booking_submitted') AS submitted,
        COUNT(*) FILTER (WHERE event_name = 'devhelp_call_connected')    AS connected,
        COUNT(*) FILTER (WHERE event_name = 'devhelp_call_completed')    AS completed,
        COALESCE(SUM((props->>'amount')::numeric)
                 FILTER (WHERE event_name = 'devhelp_call_completed'), 0) AS revenue
      FROM rpt_events
      GROUP BY ist_date;
    `);
  },
};
