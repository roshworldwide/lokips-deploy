import type { Db } from '../db.js';
import { getDb } from '../db.js';
import { idsInBucket } from '../admin/services.js';
import {
  refreshDropEventStats,
  refreshSummaries,
  refreshUserActivitySummary,
} from './adminSummaries.js';

/**
 * `admin_metrics_refresh` — section 4.2 of the admin spec.
 *
 * Recomputes `admin_daily_metrics` from `analytics_events` and the bookings
 * tables. **This runs in the main backend**, as the service role (section 8.3):
 * the admin API's own role cannot read raw events at all, which is the point —
 * the portal serves aggregates and has no way to reach a single person's
 * behaviour even if one of its endpoints were wrong.
 *
 * Two rules run through every query here, and both come from Tracking v3
 * section 9:
 *
 *  1. **House and staff accounts are excluded, always** (`is_bot`,
 *     `is_internal`, stamped by the server at write time so the filter can be
 *     trusted). A dashboard that forgets it reports Lokips' own bots back to
 *     Lokips as growth.
 *  2. **The day is the IST calendar day.** `occurred_at` is epoch ms, so every
 *     bucket converts through `Asia/Kolkata`. UTC days would shift every
 *     number by five and a half hours.
 *
 * Why recompute rather than increment: client events arrive late (a phone that
 * was offline flushes on next launch), and bookings can be refunded days
 * later. An incremental counter cannot take anything back. Recomputing a
 * bounded window is cheap and self-healing, which is why 4.2 asks for a
 * 15-minute pass over today and yesterday and a nightly pass over a week.
 */

/** Only these four. 'server' events (scheduled jobs) count under 'all' alone. */
const PLATFORMS = ['ios', 'android', 'web'] as const;

/**
 * Not-a-bot, not-staff. Written once so no query can quietly disagree, and
 * applied to the events table rather than joined to `users` — the flags live on
 * the event precisely so this stays a single-table scan.
 */
const HUMAN = `e.is_internal = false AND e.is_bot = false`;

/** The IST calendar day of an event, as a `date`. */
const IST_DAY = `(to_timestamp(e.occurred_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date`;

/**
 * `platform = ?` for one platform, or no restriction for 'all'.
 *
 * Section 4.1: "Server events from scheduled jobs (`platform = server`) count
 * only under `all`." Restricting to a named platform therefore excludes them
 * naturally, with no special case.
 */
function platformFilter(platform: string): { sql: string; args: unknown[] } {
  return platform === 'all'
    ? { sql: '', args: [] }
    : { sql: ` AND e.platform = ?`, args: [platform] };
}

/**
 * Simple per-day counts: one row per metric, counted straight from events.
 *
 * `distinct` counts people; otherwise it counts events. The difference matters
 * — `drops_posted` is one per upload while `droppers` is one per person, and
 * conflating them makes a single prolific user look like adoption.
 */
const COUNTS: Array<{
  metric: string;
  event: string;
  distinct?: boolean;
  /** Extra condition on `props`, as SQL. */
  where?: string;
}> = [
  { metric: 'dau', event: 'session_started', distinct: true },
  { metric: 'signups', event: 'signup_completed' },
  { metric: 'posts', event: 'post_created' },
  { metric: 'replies', event: 'reply_created' },
  { metric: 'likes', event: 'post_liked' },
  { metric: 'reposts', event: 'post_reposted' },
  { metric: 'drops_posted', event: 'drop_posted' },
  // Account drops have no drop_event_id; event drops do. `?` would be the
  // jsonb existence operator, which the db facade would read as a parameter —
  // so these use IS NULL on the extracted value instead.
  {
    metric: 'drops_posted_account',
    event: 'drop_posted',
    where: `(e.props ->> 'drop_event_id') IS NULL`,
  },
  {
    metric: 'drops_posted_event',
    event: 'drop_posted',
    where: `(e.props ->> 'drop_event_id') IS NOT NULL`,
  },
  { metric: 'droppers', event: 'drop_posted', distinct: true },
  { metric: 'drop_views', event: 'drop_viewed' },
  {
    metric: 'drop_views_completed',
    event: 'drop_viewed',
    where: `(e.props ->> 'completed') = 'true'`,
  },
  { metric: 'drop_likes', event: 'drop_liked' },
  { metric: 'drop_replies', event: 'drop_reply_sent' },
  { metric: 'drop_events_created', event: 'drop_event_created' },
  { metric: 'wn_searches', event: 'wn_search_submitted' },
  { metric: 'wn_tool_clicks', event: 'wn_tool_clicked' },
];

/** The actions that make a user "engaged" that week (section 4.2). */
const ENGAGED_EVENTS = [
  'post_created', 'reply_created', 'post_liked', 'post_reposted',
  'drop_posted', 'drop_liked', 'drop_reply_sent', 'message_sent',
  'wn_search_submitted',
];

async function upsert(
  db: Db,
  date: string,
  platform: string,
  metric: string,
  value: number,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO admin_daily_metrics (ist_date, platform, metric, value)
       VALUES (?::date, ?, ?, ?)
       ON CONFLICT (ist_date, platform, metric) DO UPDATE SET value = EXCLUDED.value`,
    )
    .run(date, platform, metric, value);
}

/** One day, one platform: the straightforward counts. */
async function refreshCounts(db: Db, date: string, platform: string): Promise<void> {
  const p = platformFilter(platform);
  for (const c of COUNTS) {
    const what = c.distinct ? 'COUNT(DISTINCT e.user_id)' : 'COUNT(*)';
    const row = await db
      .prepare(
        `SELECT ${what} AS n
           FROM analytics_events e
          WHERE e.event_name = ?
            AND ${IST_DAY} = ?::date
            AND ${HUMAN}
            ${c.where ? `AND ${c.where}` : ''}
            ${p.sql}`,
      )
      .get<{ n: string | number }>(c.event, date, ...p.args);
    await upsert(db, date, platform, c.metric, Number(row?.n ?? 0));
  }
}

/**
 * Rolling 7 and 30-day distinct actives, as of that day.
 *
 * Deliberately not a sum of daily `dau`: a person active on five days is one
 * weekly active user, not five. This is why `all` has its own row rather than
 * being derived by adding the platforms.
 */
async function refreshRolling(db: Db, date: string, platform: string): Promise<void> {
  const p = platformFilter(platform);
  for (const [metric, days] of [
    ['wau', 7],
    ['mau', 30],
  ] as const) {
    const row = await db
      .prepare(
        `SELECT COUNT(DISTINCT e.user_id) AS n
           FROM analytics_events e
          WHERE e.event_name = 'session_started'
            AND ${IST_DAY} > ?::date - ?::int
            AND ${IST_DAY} <= ?::date
            AND ${HUMAN}
            ${p.sql}`,
      )
      .get<{ n: string | number }>(date, days, date, ...p.args);
    await upsert(db, date, platform, metric, Number(row?.n ?? 0));
  }
}

/**
 * `weekly_engaged`: section 4.2's two-part definition — a session on at least
 * two different days in the week, AND at least one real action.
 *
 * The two-days-of-sessions part is what keeps it from being "opened the app
 * once"; the action part is what keeps it from being "left it running".
 */
async function refreshWeeklyEngaged(db: Db, date: string, platform: string): Promise<void> {
  const p = platformFilter(platform);
  const list = ENGAGED_EVENTS.map(() => '?').join(',');
  const row = await db
    .prepare(
      `WITH window_events AS (
         SELECT e.user_id, e.event_name, ${IST_DAY} AS d
           FROM analytics_events e
          WHERE ${IST_DAY} > ?::date - 7
            AND ${IST_DAY} <= ?::date
            AND ${HUMAN}
            AND e.user_id IS NOT NULL
            ${p.sql}
       ),
       sessions AS (
         SELECT user_id
           FROM window_events
          WHERE event_name = 'session_started'
          GROUP BY user_id
         HAVING COUNT(DISTINCT d) >= 2
       ),
       acted AS (
         SELECT DISTINCT user_id FROM window_events WHERE event_name IN (${list})
       )
       SELECT COUNT(*) AS n
         FROM sessions s
         JOIN acted a ON a.user_id = s.user_id`,
    )
    .get<{ n: string | number }>(date, date, ...p.args, ...ENGAGED_EVENTS);
  await upsert(db, date, platform, 'weekly_engaged', Number(row?.n ?? 0));
}

/**
 * The day-7 retention cohort: how many signed up that day, and how many came
 * back on the 7th IST day after.
 *
 * Stored as two metrics rather than a ratio so a range can sum the numerator
 * and denominator separately. Averaging seven daily percentages is not the
 * same number as the overall rate, and the difference grows with uneven
 * cohort sizes.
 */
async function refreshD7(db: Db, date: string, platform: string): Promise<void> {
  const p = platformFilter(platform);
  const cohort = await db
    .prepare(
      `SELECT COUNT(DISTINCT e.user_id) AS n
         FROM analytics_events e
        WHERE e.event_name = 'signup_completed'
          AND ${IST_DAY} = ?::date
          AND ${HUMAN}
          AND e.user_id IS NOT NULL
          ${p.sql}`,
    )
    .get<{ n: string | number }>(date, ...p.args);

  const returned = await db
    .prepare(
      `WITH cohort AS (
         SELECT DISTINCT e.user_id
           FROM analytics_events e
          WHERE e.event_name = 'signup_completed'
            AND ${IST_DAY} = ?::date
            AND ${HUMAN}
            AND e.user_id IS NOT NULL
            ${p.sql}
       )
       SELECT COUNT(DISTINCT e.user_id) AS n
         FROM analytics_events e
         JOIN cohort c ON c.user_id = e.user_id
        WHERE e.event_name = 'session_started'
          AND ${IST_DAY} = ?::date + 7
          AND ${HUMAN}`,
    )
    .get<{ n: string | number }>(date, ...p.args, date);

  await upsert(db, date, platform, 'd7_cohort', Number(cohort?.n ?? 0));
  await upsert(db, date, platform, 'd7_returned', Number(returned?.n ?? 0));
}

/**
 * `wn_searches_clicked`: searches that led to at least one tool click.
 *
 * Joined on `query_id`, not on "a click happened the same day". A click
 * belongs to the search that produced it, and someone who searches at 11pm and
 * taps a result at 12:05am would otherwise be counted as a search with no
 * click AND a click with no search.
 */
async function refreshSearchClicks(db: Db, date: string, platform: string): Promise<void> {
  const p = platformFilter(platform);
  const row = await db
    .prepare(
      `WITH searches AS (
         SELECT DISTINCT e.props ->> 'query_id' AS qid
           FROM analytics_events e
          WHERE e.event_name = 'wn_search_submitted'
            AND ${IST_DAY} = ?::date
            AND ${HUMAN}
            AND (e.props ->> 'query_id') IS NOT NULL
            ${p.sql}
       )
       SELECT COUNT(DISTINCT s.qid) AS n
         FROM searches s
        WHERE EXISTS (
          SELECT 1 FROM analytics_events e
           WHERE e.event_name = 'wn_tool_clicked'
             AND (e.props ->> 'query_id') = s.qid
             AND e.is_internal = false AND e.is_bot = false
        )`,
    )
    .get<{ n: string | number }>(date, ...p.args);
  await upsert(db, date, platform, 'wn_searches_clicked', Number(row?.n ?? 0));
}

/**
 * Bookings and revenue — from the bookings and payments tables, never from
 * tracking (sections 4.2 and 6).
 *
 * Basis: bookings **created** that IST day whose status is now `paid`. So a
 * refund issued later removes it from the day it was created, which is why the
 * nightly pass reaches back 35 days.
 *
 * `service_bookings.amount_inr` is whole **rupees**; the contract is integer
 * **paise**, so it is multiplied here at the boundary rather than changing a
 * column four clients read.
 *
 * Platform: the bookings table does not record which client a booking was made
 * on, so per-platform revenue would be a guess. Section 4.2 says to count it
 * under `all` only in that case — so the named platforms get 0 rather than a
 * number that looks real.
 */
async function refreshRevenue(db: Db, date: string, platform: string): Promise<void> {
  if (platform !== 'all') {
    for (const m of ['bookings', 'revenue_dev_help', 'revenue_instant_help']) {
      await upsert(db, date, platform, m, 0);
    }
    return;
  }

  // Buckets by explicit service id (admin/services.ts). The first version of
  // this matched `service_id LIKE '%instant%'`, which matches NONE of the real
  // ids (`srv-1`..`srv-10`) and filed every rupee under one heading.
  const instantIds = idsInBucket('instant_help');
  const placeholders = instantIds.map(() => '?').join(',');
  const row = await db
    .prepare(
      `SELECT
         COUNT(*) AS bookings,
         COALESCE(SUM(CASE WHEN b.service_id IN (${placeholders}) THEN b.amount_inr ELSE 0 END), 0) AS instant,
         COALESCE(SUM(CASE WHEN b.service_id IN (${placeholders}) THEN 0 ELSE b.amount_inr END), 0) AS dev
       FROM service_bookings b
       JOIN users u ON u.id = b.user_id
      WHERE (to_timestamp(b.created_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date = ?::date
        AND b.status = 'paid'
        AND COALESCE(u.is_bot, 0) = 0
        AND COALESCE(u.is_internal, 0) = 0`,
    )
    .get<{ bookings: string | number; instant: string | number; dev: string | number }>(
      ...instantIds, ...instantIds, date,
    );

  await upsert(db, date, 'all', 'bookings', Number(row?.bookings ?? 0));
  // Rupees -> paise at the boundary.
  await upsert(db, date, 'all', 'revenue_dev_help', Number(row?.dev ?? 0) * 100);
  await upsert(db, date, 'all', 'revenue_instant_help', Number(row?.instant ?? 0) * 100);
}

/** Every metric for one IST day, across 'all' and the three platforms. */
export async function refreshDay(date: string, db: Db = getDb()): Promise<void> {
  for (const platform of ['all', ...PLATFORMS]) {
    await refreshCounts(db, date, platform);
    await refreshRolling(db, date, platform);
    await refreshWeeklyEngaged(db, date, platform);
    await refreshD7(db, date, platform);
    await refreshSearchClicks(db, date, platform);
    await refreshRevenue(db, date, platform);
  }
}

/**
 * Which metrics have ever been seen, for section 4.1's `value: null`
 * ("not live yet").
 *
 * A metric is live once at least one of its source events has ever been
 * stored. This is the difference between "nobody posted a drop this week" (0)
 * and "drop tracking is not wired up yet" (null) — and showing 0 for the
 * second is how a portal quietly lies about a feature nobody is measuring.
 */
export async function refreshLiveMetrics(db: Db = getDb()): Promise<string[]> {
  const live = new Set<string>();

  const rows = await db
    .prepare(`SELECT DISTINCT event_name FROM analytics_events`)
    .all<{ event_name: string }>();
  const seen = new Set(rows.map((r) => r.event_name));

  for (const c of COUNTS) if (seen.has(c.event)) live.add(c.metric);
  if (seen.has('session_started')) {
    live.add('wau');
    live.add('mau');
    live.add('weekly_engaged');
  }
  if (seen.has('signup_completed')) {
    live.add('d7_cohort');
    live.add('d7_returned');
  }
  if (seen.has('wn_search_submitted')) live.add('wn_searches_clicked');

  // Revenue does not come from tracking, so it is live as soon as a paid
  // booking exists — it does not wait on the event pipeline at all.
  const paid = await db
    .prepare(`SELECT 1 AS ok FROM service_bookings WHERE status = 'paid' LIMIT 1`)
    .get<{ ok: number }>();
  if (paid) {
    live.add('bookings');
    live.add('revenue_dev_help');
    live.add('revenue_instant_help');
  }

  const list = [...live].sort();
  await db
    .prepare(
      `INSERT INTO admin_meta (key, value, updated_at) VALUES ('live_metrics', ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
    )
    .run(JSON.stringify(list), Date.now());
  return list;
}

/** Stamp the time the portal header shows. Last, so it means "all of it". */
async function stampRefreshed(db: Db, at: number): Promise<void> {
  await db
    .prepare(
      `INSERT INTO admin_meta (key, value, updated_at) VALUES ('metrics_refreshed_at', ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
    )
    .run(String(at), at);
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const istDateOf = (ms: number) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);

/**
 * The 15-minute pass: today and yesterday (section 4.2).
 *
 * Yesterday as well as today because an IST day is only final once late client
 * events have flushed, and a phone that was in a tunnel at 11pm reports after
 * midnight.
 */
export async function runMetricsRefresh(now = Date.now(), db: Db = getDb()): Promise<void> {
  await refreshDay(istDateOf(now - DAY_MS), db);
  await refreshDay(istDateOf(now), db);
  // The segment and Drop-event tables the portal reads. Nothing else writes
  // them, so skipping this leaves every campaign audience at zero.
  await refreshSummaries(now, 2, db);
  await refreshLiveMetrics(db);
  await stampRefreshed(db, now);
}

/**
 * The nightly pass at 03:10 IST: the last 7 days, and 35 days of revenue.
 *
 * Seven for late client events; thirty-five for refunds, which can arrive long
 * after the booking and must remove it from the day it was created.
 */
export async function runNightlyMetricsRefresh(now = Date.now(), db: Db = getDb()): Promise<void> {
  for (let i = 0; i <= 7; i++) await refreshDay(istDateOf(now - i * DAY_MS), db);
  for (let i = 8; i <= 35; i++) await refreshRevenue(db, istDateOf(now - i * DAY_MS), 'all');
  await refreshSummaries(now, 8, db);
  // A full rebuild overnight, so an account the incremental pass missed —
  // one whose only change was a column this does not watch — is still right
  // by morning.
  await refreshUserActivitySummary(0, db);
  await refreshLiveMetrics(db);
  await stampRefreshed(db, now);
}

/**
 * First deploy: fill from the oldest event forward (section 4.2).
 *
 * Bounded at 400 days rather than "all history" so a backfill cannot become an
 * unbounded job on a table with 13 months of retention.
 */
export async function backfillMetrics(now = Date.now(), db: Db = getDb()): Promise<number> {
  const row = await db
    .prepare(`SELECT MIN(occurred_at) AS first FROM analytics_events`)
    .get<{ first: string | number | null }>();
  if (!row?.first) return 0;

  const oldest = Math.max(Number(row.first), now - 400 * DAY_MS);
  let days = 0;
  for (let t = oldest; t <= now; t += DAY_MS) {
    await refreshDay(istDateOf(t), db);
    await refreshDropEventStats(istDateOf(t), db);
    days++;
  }
  await refreshUserActivitySummary(0, db);
  await refreshLiveMetrics(db);
  await stampRefreshed(db, now);
  return days;
}
