import { getDb } from '../db.js';
import type { Platform, Range } from './range.js';

/**
 * Reading `admin_daily_metrics` — the aggregation half of section 4.
 *
 * Every KPI and timeseries point is a sum, an average or a last-value over one
 * metric's daily rows. These three are separate functions rather than one
 * `aggregate(kind)` because which one a metric takes is a property of the
 * metric, not a parameter: `dau` averaged and `dau` summed are both numbers and
 * only one of them means anything.
 */

export interface DayValue {
  ist_date: string;
  value: number;
}

/** Raw daily rows for one metric over a range, oldest first. */
export async function dailySeries(
  metric: string,
  platform: Platform,
  from: string,
  to: string,
): Promise<DayValue[]> {
  const rows = await getDb()
    .prepare(
      `SELECT to_char(ist_date, 'YYYY-MM-DD') AS ist_date, value
         FROM admin_daily_metrics
        WHERE metric = ? AND platform = ?
          AND ist_date >= ?::date AND ist_date <= ?::date
        ORDER BY ist_date`,
    )
    .all<{ ist_date: string; value: string | number }>(metric, platform, from, to);
  // `numeric` comes back from pg as a string. Number() or every sum below
  // becomes string concatenation and the KPI reads "01230".
  return rows.map((r) => ({ ist_date: r.ist_date, value: Number(r.value) }));
}

export async function sumOf(
  metric: string,
  platform: Platform,
  from: string,
  to: string,
): Promise<number> {
  const row = await getDb()
    .prepare(
      `SELECT COALESCE(SUM(value), 0) AS n
         FROM admin_daily_metrics
        WHERE metric = ? AND platform = ?
          AND ist_date >= ?::date AND ist_date <= ?::date`,
    )
    .get<{ n: string | number }>(metric, platform, from, to);
  return Number(row?.n ?? 0);
}

/**
 * Mean over the **days in the range**, not over the rows present.
 *
 * A day with no row means zero happened, not "no data" — so dividing by the
 * row count would quietly inflate every average whenever the refresh job has
 * not written a row for a quiet day.
 */
export async function avgOf(
  metric: string,
  platform: Platform,
  from: string,
  to: string,
  days: number,
): Promise<number> {
  if (days <= 0) return 0;
  return (await sumOf(metric, platform, from, to)) / days;
}

/**
 * The value on the last day of the range.
 *
 * For `wau`, `mau` and `weekly_engaged`, which are already rolling windows as
 * of each day. Summing them would count the same people once per day.
 */
export async function lastOf(
  metric: string,
  platform: Platform,
  from: string,
  to: string,
): Promise<number> {
  const row = await getDb()
    .prepare(
      `SELECT value
         FROM admin_daily_metrics
        WHERE metric = ? AND platform = ?
          AND ist_date >= ?::date AND ist_date <= ?::date
        ORDER BY ist_date DESC
        LIMIT 1`,
    )
    .get<{ value: string | number }>(metric, platform, from, to);
  return Number(row?.value ?? 0);
}

/**
 * A ratio of two summed metrics, as a fraction (section 4.1).
 *
 * Sum-then-divide, never average-of-daily-ratios: with uneven daily volumes
 * those are different numbers, and the second one lets a single quiet day with
 * a 100% rate drag the headline up.
 *
 * An empty denominator is 0, not null — section 4.1 is explicit that a live
 * metric with nothing in the range is zero.
 */
export async function rateOf(
  numerator: string,
  denominator: string,
  platform: Platform,
  from: string,
  to: string,
): Promise<number> {
  const [n, d] = await Promise.all([
    sumOf(numerator, platform, from, to),
    sumOf(denominator, platform, from, to),
  ]);
  return d === 0 ? 0 : n / d;
}

/**
 * Which metrics have ever had data, written by the refresh job.
 *
 * Section 4.1: a KPI whose metric is not live reports `value: null`, which the
 * UI renders as "Not live yet". The distinction between that and `0` is the
 * difference between "nothing happened" and "nobody is measuring this", and
 * showing 0 for the second is how a dashboard quietly lies.
 */
export async function liveMetrics(): Promise<Set<string>> {
  const row = await getDb()
    .prepare(`SELECT value FROM admin_meta WHERE key = 'live_metrics'`)
    .get<{ value: string }>();
  if (!row?.value) return new Set();
  try {
    const parsed: unknown = JSON.parse(row.value);
    return new Set(Array.isArray(parsed) ? (parsed as string[]) : []);
  } catch {
    // A corrupt row must not take the whole Overview page down.
    return new Set();
  }
}

/** How a KPI's value is computed over a range. */
export type KpiKind =
  | { kind: 'avg'; metric: string }
  | { kind: 'sum'; metric: string }
  | { kind: 'last'; metric: string }
  | { kind: 'rate'; numerator: string; denominator: string }
  | { kind: 'perDay'; metric: string };

/** Every metric a KPI depends on, for the live check. */
export function metricsOf(k: KpiKind): string[] {
  return k.kind === 'rate' ? [k.numerator, k.denominator] : [k.metric];
}

export async function valueOf(k: KpiKind, platform: Platform, r: Range): Promise<number>;
export async function valueOf(
  k: KpiKind,
  platform: Platform,
  r: Range,
  window: { from: string; to: string; days: number },
): Promise<number>;
export async function valueOf(
  k: KpiKind,
  platform: Platform,
  r: Range,
  window?: { from: string; to: string; days: number },
): Promise<number> {
  const w = window ?? { from: r.from, to: r.to, days: r.days };
  switch (k.kind) {
    case 'avg':
      return avgOf(k.metric, platform, w.from, w.to, w.days);
    case 'perDay':
      return avgOf(k.metric, platform, w.from, w.to, w.days);
    case 'sum':
      return sumOf(k.metric, platform, w.from, w.to);
    case 'last':
      return lastOf(k.metric, platform, w.from, w.to);
    case 'rate':
      return rateOf(k.numerator, k.denominator, platform, w.from, w.to);
  }
}
