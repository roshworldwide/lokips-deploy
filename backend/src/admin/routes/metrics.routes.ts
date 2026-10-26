/**
 * Analytics endpoints — sections 4, 5 and 6.
 *
 * Two rules hold across every response here and are worth stating once:
 *
 *  - **Aggregates only.** No user id, handle, name, email or anything a person
 *    wrote. The single exception the spec allows is a Drop event's name, which
 *    is public. Section 12.6 is a snapshot test on exactly this.
 *  - **House and staff accounts are excluded**, by the refresh job at write
 *    time, so nothing here has to remember to filter.
 *
 * The KPIs and timeseries read `admin_daily_metrics`, which a job in the main
 * backend fills — section 4.2 forbids touching `analytics_events` per request.
 * Retention, the funnel, the platform split and the top categories read the
 * `rpt_*` views instead: they are small, bounded queries that do not fit a
 * daily table, and section 11 explicitly grants the admin role those views.
 */
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../../db.js';
import { bucketOf } from '../services.js';
import { AdminError, requireAdmin, SESSION_RATE_LIMIT } from '../app.js';
import { query } from '../validate.js';
import { AnalyticsQuery, resolveRange, istWeekStart, addIstDays, type Range } from '../range.js';
import {
  dailySeries,
  lastOf,
  liveMetrics,
  metricsOf,
  sumOf,
  valueOf,
  type KpiKind,
} from '../metricsRead.js';

/** Section 4.3: all 12, in this order. */
const KPIS: Array<{ key: string; label: string; format: 'number' | 'percent' | 'inr'; of: KpiKind }> = [
  { key: 'dau', label: 'Daily active users', format: 'number', of: { kind: 'avg', metric: 'dau' } },
  { key: 'wau', label: 'Weekly active users', format: 'number', of: { kind: 'last', metric: 'wau' } },
  { key: 'mau', label: 'Monthly active users', format: 'number', of: { kind: 'last', metric: 'mau' } },
  { key: 'signups', label: 'New signups', format: 'number', of: { kind: 'sum', metric: 'signups' } },
  {
    key: 'weekly_engaged',
    label: 'Weekly engaged users',
    format: 'number',
    of: { kind: 'last', metric: 'weekly_engaged' },
  },
  {
    key: 'd7_retention',
    label: 'Day-7 retention',
    format: 'percent',
    // Sum the numerator and denominator, then divide — see rateOf.
    of: { kind: 'rate', numerator: 'd7_returned', denominator: 'd7_cohort' },
  },
  {
    key: 'posts_per_day',
    label: 'Posts per day',
    format: 'number',
    of: { kind: 'perDay', metric: 'posts' },
  },
  {
    key: 'drops_posted',
    label: 'Drops posted',
    format: 'number',
    of: { kind: 'sum', metric: 'drops_posted' },
  },
  {
    key: 'wn_searches',
    label: 'Web Network searches',
    format: 'number',
    of: { kind: 'sum', metric: 'wn_searches' },
  },
  {
    key: 'wn_click_rate',
    label: 'Search to tool click rate',
    format: 'percent',
    of: { kind: 'rate', numerator: 'wn_searches_clicked', denominator: 'wn_searches' },
  },
  {
    key: 'bookings',
    label: 'Service bookings',
    format: 'number',
    of: { kind: 'sum', metric: 'bookings' },
  },
  {
    key: 'service_revenue',
    label: 'Service revenue',
    format: 'inr',
    // Paise. Both halves of service revenue; must equal the Revenue page.
    of: { kind: 'sum', metric: 'revenue_service_total' },
  },
];

/** At most 90 spark points (section 4.3), so a long range thins rather than bloats. */
const SPARK_MAX = 90;

function thin(values: number[], max = SPARK_MAX): number[] {
  if (values.length <= max) return values;
  const step = values.length / max;
  return Array.from({ length: max }, (_, i) => values[Math.floor(i * step)]);
}

/**
 * `service_revenue` is the sum of two stored metrics. Rather than teach every
 * aggregate about composite metrics, read both and add.
 */
async function serviceRevenue(r: Range, w: { from: string; to: string }): Promise<number> {
  const [dev, instant] = await Promise.all([
    sumOf('revenue_dev_help', r.platform, w.from, w.to),
    sumOf('revenue_instant_help', r.platform, w.from, w.to),
  ]);
  return dev + instant;
}

const TimeseriesQuery = AnalyticsQuery.extend({
  metric: z.string().min(1).max(40),
  interval: z.enum(['day', 'week']).default('day'),
});

const TopQuery = AnalyticsQuery.extend({
  limit: z.coerce.number().int().min(1).max(50).default(5),
});

/** `drops_viewed` is the frontend's name for the stored `drop_views`. */
const METRIC_ALIASES: Record<string, string> = { drops_viewed: 'drop_views' };

/** Weekly points are sums, except these (section 4.4). */
const WEEKLY_AVERAGE = new Set(['dau']);
const WEEKLY_LAST = new Set(['wau', 'mau', 'weekly_engaged']);

export const adminMetricsRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', requireAdmin);

  app.get('/admin/metrics/overview', { config: SESSION_RATE_LIMIT }, async (req) => {
    const r = resolveRange(query(req, AnalyticsQuery));
    const live = await liveMetrics();

    const kpis = [];
    for (const def of KPIS) {
      const composite = def.key === 'service_revenue';
      const needed = composite ? ['revenue_dev_help', 'revenue_instant_help'] : metricsOf(def.of);
      // Section 4.1: live once ANY source metric has ever had data. A rate
      // whose denominator is live but numerator never fired is still a live
      // rate of 0, not "not live yet".
      const isLive = needed.some((m) => live.has(m));

      if (!isLive) {
        kpis.push({ key: def.key, label: def.label, format: def.format, value: null, previous: null, spark: [] });
        continue;
      }

      const value = composite
        ? await serviceRevenue(r, r)
        : await valueOf(def.of, r.platform, r);

      // Section 4.1: `previous` is null when compare is off, and the FIELD
      // must still be present — the frontend checks for null, and a missing
      // key breaks the comparison label.
      const previous = !r.compare
        ? null
        : composite
          ? await serviceRevenue(r, r.previous)
          : await valueOf(def.of, r.platform, r, {
              from: r.previous.from,
              to: r.previous.to,
              days: r.days,
            });

      const sparkMetric = composite ? 'revenue_dev_help' : metricsOf(def.of)[0];
      const series = await dailySeries(sparkMetric, r.platform, r.from, r.to);

      kpis.push({
        key: def.key,
        label: def.label,
        format: def.format,
        value,
        previous,
        spark: thin(series.map((d) => d.value)),
      });
    }

    return { kpis };
  });

  app.get('/admin/metrics/timeseries', { config: SESSION_RATE_LIMIT }, async (req) => {
    const q = query(req, TimeseriesQuery);
    const r = resolveRange(q);
    const metric = METRIC_ALIASES[q.metric] ?? q.metric;

    const build = async (from: string, to: string): Promise<Array<{ t: string; v: number }>> => {
      const rows = await dailySeries(metric, r.platform, from, to);
      if (q.interval === 'day') return rows.map((d) => ({ t: d.ist_date, v: d.value }));

      // Weekly buckets are IST weeks starting Monday; `t` is the bucket's
      // first day (section 4.1).
      const buckets = new Map<string, number[]>();
      for (const d of rows) {
        const week = istWeekStart(d.ist_date);
        buckets.set(week, [...(buckets.get(week) ?? []), d.value]);
      }
      return [...buckets.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([t, vs]) => {
          if (WEEKLY_LAST.has(metric)) return { t, v: vs[vs.length - 1] ?? 0 };
          if (WEEKLY_AVERAGE.has(metric)) return { t, v: vs.reduce((a, b) => a + b, 0) / vs.length };
          return { t, v: vs.reduce((a, b) => a + b, 0) };
        });
    };

    const points = await build(r.from, r.to);
    if (!r.compare) return { points };

    /**
     * The previous series is matched to `points` **by index**, not by date
     * (section 4.1) — the chart draws them on the same x-axis. So it has to be
     * the same length: a previous period with fewer rows is padded, a longer
     * one is cut.
     */
    const prev = await build(r.previous.from, r.previous.to);
    const previous = Array.from({ length: points.length }, (_, i) => prev[i]?.v ?? 0);
    return { points, previous };
  });

  /**
   * Retention by signup week — section 4.4.
   *
   * Reads `rpt_events` rather than a daily table because the shape is a
   * triangle (cohort × weeks-since), which does not fit one row per day.
   * `pct` is a **percentage 0-100 with one decimal**, not a fraction: the one
   * documented exception to section 4.1's "rates as fractions", because the
   * table prints the number as it arrives.
   */
  app.get('/admin/metrics/retention', { config: SESSION_RATE_LIMIT }, async (req) => {
    const r = resolveRange(query(req, AnalyticsQuery));

    const rows = await getDb()
      .prepare(
        `WITH signups AS (
           SELECT user_id, MIN(ist_date) AS signup_date
             FROM rpt_events
            WHERE event_name = 'signup_completed' AND user_id IS NOT NULL
            GROUP BY user_id
         ),
         cohorts AS (
           SELECT user_id,
                  signup_date,
                  (date_trunc('week', signup_date::timestamp))::date AS signup_week
             FROM signups
            WHERE signup_date >= ?::date - 63 AND signup_date <= ?::date
         ),
         sess AS (
           SELECT DISTINCT user_id, ist_date FROM rpt_events
            WHERE event_name = 'session_started' AND user_id IS NOT NULL
         )
         SELECT to_char(c.signup_week, 'YYYY-MM-DD') AS week,
                COUNT(DISTINCT c.user_id) AS size,
                w.n AS weeks_after,
                COUNT(DISTINCT s.user_id) AS returned
           FROM cohorts c
           CROSS JOIN generate_series(0, 8) AS w(n)
           LEFT JOIN sess s
             ON s.user_id = c.user_id
            AND s.ist_date >= c.signup_week + (w.n * 7)
            AND s.ist_date <  c.signup_week + (w.n * 7) + 7
          GROUP BY c.signup_week, w.n
          ORDER BY c.signup_week DESC, w.n`,
      )
      .all<{ week: string; size: string | number; weeks_after: number; returned: string | number }>(
        r.from,
        r.to,
      );

    // Fold the long form into one row per cohort.
    const byWeek = new Map<string, { week: string; size: number; pct: number[] }>();
    const today = new Date().toISOString().slice(0, 10);
    for (const row of rows) {
      const size = Number(row.size);
      let c = byWeek.get(row.week);
      if (!c) {
        c = { week: row.week, size, pct: [] };
        byWeek.set(row.week, c);
      }
      // Section 4.4: "List only weeks that have started."
      const weekStarts = addIstDays(row.week, Number(row.weeks_after) * 7);
      if (weekStarts > today) continue;
      const pct = size === 0 ? 0 : (Number(row.returned) / size) * 100;
      c.pct[Number(row.weeks_after)] = Math.round(pct * 10) / 10;
    }

    const cohorts = [...byWeek.values()]
      .filter((c) => c.size > 0)
      .slice(0, 12)
      .map((c) => ({
        ...c,
        // pct[0] is 100 by definition: everyone was active in their signup
        // week, because signing up IS activity. Computing it can round to 99.9
        // when a signup and its first session land either side of midnight.
        pct: c.pct.map((v, i) => (i === 0 ? 100 : (v ?? 0))),
      }));

    return { cohorts };
  });

  /** The signup funnel — section 4.4, for people who signed up in the range. */
  app.get('/admin/metrics/funnel', { config: SESSION_RATE_LIMIT }, async (req) => {
    const r = resolveRange(query(req, AnalyticsQuery));

    const row = await getDb()
      .prepare(
        `WITH cohort AS (
           SELECT user_id, MIN(ist_date) AS signup_date
             FROM rpt_events
            WHERE event_name = 'signup_completed' AND user_id IS NOT NULL
            GROUP BY user_id
           HAVING MIN(ist_date) >= ?::date AND MIN(ist_date) <= ?::date
         )
         SELECT
           (SELECT COUNT(*) FROM cohort) AS signed_up,
           (SELECT COUNT(*) FROM cohort c WHERE EXISTS (
              SELECT 1 FROM rpt_events e
               WHERE e.user_id = c.user_id AND e.event_name = 'profile_completed'
                 AND e.ist_date <= c.signup_date + 7)) AS completed_profile,
           (SELECT COUNT(*) FROM cohort c WHERE EXISTS (
              SELECT 1 FROM rpt_events e
               WHERE e.user_id = c.user_id AND e.event_name = 'post_created'
                 AND e.ist_date <= c.signup_date + 7)) AS first_post,
           (SELECT COUNT(*) FROM cohort c WHERE EXISTS (
              SELECT 1 FROM rpt_events e
               WHERE e.user_id = c.user_id AND e.event_name = 'session_started'
                 AND e.ist_date >= c.signup_date + 1
                 AND e.ist_date <= c.signup_date + 7)) AS returned_7d`,
      )
      .get<Record<string, string | number>>(r.from, r.to);

    return {
      steps: [
        { key: 'signed_up', label: 'Signed up', count: Number(row?.signed_up ?? 0) },
        { key: 'completed_profile', label: 'Completed profile', count: Number(row?.completed_profile ?? 0) },
        { key: 'first_post', label: 'First post', count: Number(row?.first_post ?? 0) },
        { key: 'returned_7d', label: 'Came back within 7 days', count: Number(row?.returned_7d ?? 0) },
      ],
    };
  });

  /**
   * Platform split — section 4.4: distinct active users in the range, each
   * counted **once**, under the platform of their latest session.
   *
   * So the three numbers add up to the total, which is the whole point: a
   * person who used the phone and the web is one user, not two.
   */
  app.get('/admin/metrics/platform-split', { config: SESSION_RATE_LIMIT }, async (req) => {
    const r = resolveRange(query(req, AnalyticsQuery));
    const rows = await getDb()
      .prepare(
        `WITH latest AS (
           SELECT DISTINCT ON (user_id) user_id, platform
             FROM rpt_events
            WHERE event_name = 'session_started'
              AND user_id IS NOT NULL
              AND ist_date >= ?::date AND ist_date <= ?::date
            ORDER BY user_id, occurred_at DESC
         )
         SELECT platform, COUNT(*) AS n FROM latest GROUP BY platform`,
      )
      .all<{ platform: string; n: string | number }>(r.from, r.to);

    const split: Record<string, number> = { ios: 0, android: 0, web: 0 };
    for (const row of rows) {
      if (row.platform in split) split[row.platform] = Number(row.n);
    }
    return { ios: split.ios, android: split.android, web: split.web };
  });

  /** Top Web Network categories — section 4.4, top 10 by searches. */
  app.get('/admin/metrics/top-categories', { config: SESSION_RATE_LIMIT }, async (req) => {
    const r = resolveRange(query(req, AnalyticsQuery));
    const rows = await getDb()
      .prepare(
        `SELECT props ->> 'top_category' AS name, COUNT(*) AS searches
           FROM rpt_events
          WHERE event_name = 'wn_search_submitted'
            AND (props ->> 'top_category') IS NOT NULL
            AND ist_date >= ?::date AND ist_date <= ?::date
          GROUP BY 1
          ORDER BY searches DESC, name ASC
          LIMIT 10`,
      )
      .all<{ name: string; searches: string | number }>(r.from, r.to);
    return { items: rows.map((row) => ({ name: row.name, searches: Number(row.searches) })) };
  });

  // ─── Section 5: Drops ──────────────────────────────────────────────────────

  app.get('/admin/drops/summary', { config: SESSION_RATE_LIMIT }, async (req) => {
    const r = resolveRange(query(req, AnalyticsQuery));

    const summarise = async (w: { from: string; to: string; days: number }) => {
      const [
        postedAccount, postedEvent, views, completed, likes, replies, eventsCreated,
      ] = await Promise.all([
        sumOf('drops_posted_account', r.platform, w.from, w.to),
        sumOf('drops_posted_event', r.platform, w.from, w.to),
        sumOf('drop_views', r.platform, w.from, w.to),
        sumOf('drop_views_completed', r.platform, w.from, w.to),
        sumOf('drop_likes', r.platform, w.from, w.to),
        sumOf('drop_replies', r.platform, w.from, w.to),
        sumOf('drop_events_created', r.platform, w.from, w.to),
      ]);

      /**
       * `dropperShareOfDau` is the average over days of droppers÷dau, which is
       * NOT total droppers ÷ total dau. Section 5 asks for the daily average,
       * and the two differ whenever daily volume varies — the per-day average
       * is the honest "on a typical day, this share of active people dropped".
       */
      const [droppers, dau] = await Promise.all([
        dailySeries('droppers', r.platform, w.from, w.to),
        dailySeries('dau', r.platform, w.from, w.to),
      ]);
      const dauByDate = new Map(dau.map((d) => [d.ist_date, d.value]));
      const shares = droppers
        .map((d) => {
          const base = dauByDate.get(d.ist_date) ?? 0;
          return base === 0 ? null : d.value / base;
        })
        .filter((v): v is number => v !== null);
      const dropperShareOfDau = shares.length
        ? shares.reduce((a, b) => a + b, 0) / shares.length
        : 0;

      /**
       * Average distinct people per Drop event.
       *
       * Reads `admin_drop_event_totals`, not the daily table: distinct people
       * cannot be summed across days — someone who dropped on three days is
       * one person, and adding the daily counts would say three.
       */
      const avgRow = await getDb()
        .prepare(
          `WITH active AS (
             SELECT DISTINCT drop_event_id
               FROM admin_drop_event_stats
              WHERE ist_date >= ?::date AND ist_date <= ?::date AND drops > 0
           )
           SELECT COALESCE(AVG(t.people), 0) AS avg_people
             FROM active a
             JOIN admin_drop_event_totals t ON t.drop_event_id = a.drop_event_id`,
        )
        .get<{ avg_people: string | number }>(w.from, w.to);

      return {
        postedAccount,
        postedEvent,
        views,
        completedRate: views === 0 ? 0 : completed / views,
        dropperShareOfDau,
        likes,
        replies,
        eventsCreated,
        // Section 5: the same number as postedEvent, named for the UI.
        eventDrops: postedEvent,
        avgPeoplePerEvent: Math.round(Number(avgRow?.avg_people ?? 0) * 10) / 10,
      };
    };

    const current = await summarise({ from: r.from, to: r.to, days: r.days });
    // Section 4.1: unlike KPIs, the Drops summary LEAVES `previous` OUT when
    // compare is off rather than sending null.
    if (!r.compare) return current;
    return {
      ...current,
      previous: await summarise({ from: r.previous.from, to: r.previous.to, days: r.days }),
    };
  });

  /**
   * Top Drop events — section 5.
   *
   * The event's name is the one piece of non-aggregate text any analytics
   * response may carry, because a Drop event is public. The creator and
   * everyone who dropped into it are deliberately absent: "Never return the
   * creator or anyone who dropped."
   */
  app.get('/admin/drops/events/top', { config: SESSION_RATE_LIMIT }, async (req) => {
    const q = query(req, TopQuery);
    const r = resolveRange(q);
    const byPlatform = r.platform === 'all' ? '' : ' AND s.platform = ?';
    const args: unknown[] = [r.from, r.to];
    if (r.platform !== 'all') args.push(r.platform);

    const rows = await getDb()
      .prepare(
        // `expires_at`, not `ends_at`: that is the column drop_events actually
        // has (migration 058). The table has NO `deleted_at` and NO
        // `is_hidden`, so section 5's "leave out deleted events and events
        // hidden by moderation" has nothing to filter on — a deleted event is
        // a hard delete and disappears from this JOIN on its own. If
        // moderation ever gains a flag, it belongs in this WHERE.
        `SELECT s.drop_event_id AS id,
                e.name,
                e.expires_at,
                SUM(s.drops)  AS drops,
                SUM(s.views)  AS views,
                COALESCE(MAX(t.people), 0) AS people
           FROM admin_drop_event_stats s
           JOIN drop_events e ON e.id = s.drop_event_id
           LEFT JOIN admin_drop_event_totals t ON t.drop_event_id = s.drop_event_id
          WHERE s.ist_date >= ?::date AND s.ist_date <= ?::date
            ${byPlatform}
          GROUP BY s.drop_event_id, e.name, e.expires_at
         HAVING SUM(s.drops) > 0
          ORDER BY drops DESC, e.name ASC
          LIMIT ?`,
      )
      .all<{
        id: string;
        name: string;
        expires_at: string | number | null;
        drops: string | number;
        views: string | number;
        people: string | number;
      }>(...args, q.limit);

    const now = Date.now();
    return {
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        status: row.expires_at !== null && Number(row.expires_at) > now ? 'live' : 'ended',
        drops: Number(row.drops),
        people: Number(row.people),
        views: Number(row.views),
        endsAt: row.expires_at === null ? null : new Date(Number(row.expires_at)).toISOString(),
      })),
    };
  });

  // ─── Section 6: Revenue ────────────────────────────────────────────────────

  /**
   * Revenue, read from the bookings and payments tables and never from
   * tracking (section 6).
   *
   * Same basis as the Overview's `bookings` and `service_revenue` KPIs:
   * bookings **created** in the range whose status is now `paid`. Section 12.5
   * asserts the two pages agree, and they can only agree if the basis matches.
   */
  app.get('/admin/revenue/summary', { config: SESSION_RATE_LIMIT }, async (req) => {
    const r = resolveRange(query(req, AnalyticsQuery));

    const row = await getDb()
      .prepare(
        `SELECT COUNT(*) AS bookings, COALESCE(SUM(b.amount_inr), 0) AS gross_inr
           FROM service_bookings b
           JOIN users u ON u.id = b.user_id
          WHERE (to_timestamp(b.created_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date >= ?::date
            AND (to_timestamp(b.created_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date <= ?::date
            AND b.status = 'paid'
            AND COALESCE(u.is_bot, 0) = 0
            AND COALESCE(u.is_internal, 0) = 0`,
      )
      .get<{ bookings: string | number; gross_inr: string | number }>(r.from, r.to);

    // amount_inr is whole rupees; the contract is integer paise.
    const grossPaise = Number(row?.gross_inr ?? 0) * 100;

    /**
     * `lokipsSharePaise` is the whole gross and `payoutsPendingPaise` is 0,
     * because that is what the data says — see NO_EXPERT_PAYOUTS in
     * `admin/services.ts`. There is no platform fee anywhere in this backend,
     * and `payouts` has no link to a booking (no order_id, and no 'pending'
     * status), so a share could only be produced by inventing a percentage.
     *
     * The earlier version here joined `payouts` on `p.order_id` and
     * `p.status = 'pending'` — neither of which exists on that table.
     */
    return {
      bookings: Number(row?.bookings ?? 0),
      grossPaise,
      lokipsSharePaise: grossPaise,
      payoutsPendingPaise: 0,
    };
  });

  /**
   * The bookings list — section 6. Any status, newest first, 20 a page.
   *
   * **No customer or expert names**, which is why this selects the booking
   * reference and nothing identifying.
   */
  app.get('/admin/revenue/bookings', { config: SESSION_RATE_LIMIT }, async (req) => {
    const q = query(
      req,
      AnalyticsQuery.omit({ compare: true }).extend({ cursor: z.string().max(128).optional() }),
    );
    const r = resolveRange({ ...q, compare: false });

    const args: unknown[] = [r.from, r.to];
    let cursorSql = '';
    if (q.cursor) {
      const [atRaw, id] = q.cursor.split('|');
      const at = Number(atRaw);
      if (!Number.isFinite(at) || !id) throw new AdminError(400, 'Bad cursor.');
      cursorSql = ' AND (b.created_at < ? OR (b.created_at = ? AND b.id < ?))';
      args.push(at, at, id);
    }

    const rows = await getDb()
      .prepare(
        `SELECT b.id, b.created_at, b.service_id, b.amount_inr, b.status
           FROM service_bookings b
           JOIN users u ON u.id = b.user_id
          WHERE (to_timestamp(b.created_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date >= ?::date
            AND (to_timestamp(b.created_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date <= ?::date
            ${cursorSql}
            AND COALESCE(u.is_bot, 0) = 0
            AND COALESCE(u.is_internal, 0) = 0
          ORDER BY b.created_at DESC, b.id DESC
          LIMIT 21`,
      )
      .all<{
        id: string;
        created_at: string | number;
        service_id: string;
        amount_inr: string | number;
        status: string;
      }>(...args);

    const hasMore = rows.length > 20;
    const page = hasMore ? rows.slice(0, 20) : rows;
    const last = page[page.length - 1];

    return {
      items: page.map((row) => ({
        // The reference support quotes, not the raw row id.
        id: `BK-${row.id.slice(-6).toUpperCase()}`,
        at: new Date(Number(row.created_at)).toISOString(),
        type: bucketOf(row.service_id),
        amountPaise: Number(row.amount_inr) * 100,
        status: row.status === 'completed' ? 'paid' : row.status,
      })),
      nextCursor: hasMore && last ? `${Number(last.created_at)}|${last.id}` : null,
    };
  });
};
