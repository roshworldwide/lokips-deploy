/**
 * IST date ranges — section 4.1.
 *
 * Every analytics number in the portal is bucketed by **IST calendar day**, and
 * getting that wrong is the bug that hides best: a UTC day boundary shifts
 * every daily figure by five and a half hours, which looks completely
 * plausible in aggregate and is wrong in every detail. A spike at 11pm IST
 * lands on the wrong day; "today so far" starts at 5:30am.
 *
 * So dates here are handled as **`YYYY-MM-DD` strings in IST**, never as
 * `Date` objects in the server's timezone. A string cannot accidentally be
 * reinterpreted; a `Date` can, and will, the first time someone calls
 * `.getDate()` on it.
 */
import { z } from 'zod';
import { AdminError } from './app.js';

export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The IST calendar date of an instant, as `YYYY-MM-DD`. */
export function istDate(atMs: number): string {
  // Shift into IST, then read the date parts in UTC — which is the only way to
  // read "the date in IST" without depending on the host's timezone at all.
  return new Date(atMs + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Midnight IST at the start of an IST date, as an epoch instant. */
export function istDateStartMs(date: string): number {
  return Date.parse(`${date}T00:00:00.000Z`) - IST_OFFSET_MS;
}

/** `YYYY-MM-DD` + n days, staying in IST. */
export function addIstDays(date: string, days: number): string {
  // istDateStartMs gives IST midnight as an instant; adding whole days keeps
  // it at IST midnight, and istDate reads the IST date back out.
  return istDate(istDateStartMs(date) + days * DAY_MS);
}

/**
 * Whole IST days between two IST dates, inclusive of both.
 * `daysBetween('2026-10-01','2026-10-01')` is 1, not 0 — the range is a set of
 * days and a one-day range contains one day. Every "per day" average divides
 * by this, so an off-by-one here is an off-by-one in `posts_per_day`.
 */
export function daysInRange(from: string, to: string): number {
  return Math.round((istDateStartMs(to) - istDateStartMs(from)) / DAY_MS) + 1;
}

/** Every IST date in an inclusive range. */
export function eachIstDate(from: string, to: string): string[] {
  const out: string[] = [];
  const end = istDateStartMs(to);
  for (let t = istDateStartMs(from); t <= end; t += DAY_MS) out.push(istDate(t));
  return out;
}

/**
 * The Monday that starts an IST week, as `YYYY-MM-DD` (section 4.1).
 *
 * ISO weeks start on Monday. `getUTCDay()` returns 0 for Sunday, so Sunday has
 * to map to 6 rather than 0 — the classic way this goes wrong is a Sunday
 * being filed under the week that is about to start rather than the one
 * ending.
 */
export function istWeekStart(date: string): string {
  const at = new Date(istDateStartMs(date) + IST_OFFSET_MS);
  const dow = at.getUTCDay();
  const back = dow === 0 ? 6 : dow - 1;
  return istDate(istDateStartMs(date) - back * DAY_MS);
}

export type Platform = 'all' | 'ios' | 'android' | 'web';

export const PLATFORMS: readonly Platform[] = ['all', 'ios', 'android', 'web'];

/**
 * The query every analytics endpoint takes (section 4.1).
 *
 * `compare` arrives as the string "true"/"false" because `http.ts` builds it
 * with `String(query.compare)`. `z.coerce.boolean()` would be wrong here:
 * `Boolean('false')` is **true**, so `compare=false` would turn comparison on.
 * The same trap `SEO_INDEX_OPINIONS` hit in `env.ts`.
 */
export const AnalyticsQuery = z
  .object({
    from: z.string().min(4).max(40),
    to: z.string().min(4).max(40),
    platform: z.enum(['all', 'ios', 'android', 'web']).default('all'),
    compare: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
  })
  .strict();

export interface Range {
  from: string;
  to: string;
  days: number;
  platform: Platform;
  compare: boolean;
  /** The previous period: the same number of days, ending the day before. */
  previous: { from: string; to: string };
}

/**
 * Turn the request's ISO instants into an inclusive IST date range.
 *
 * Section 4.1: "Convert them to an inclusive range of IST dates: the IST date
 * of `from` to the IST date of `to`." So a preset range sending `to = now`
 * includes today with the data so far, which is what the UI promises.
 */
export function resolveRange(q: z.infer<typeof AnalyticsQuery>): Range {
  const fromMs = Date.parse(q.from);
  const toMs = Date.parse(q.to);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) {
    throw new AdminError(400, 'Give a valid date range.');
  }
  if (toMs < fromMs) throw new AdminError(400, 'The range ends before it starts.');

  const from = istDate(fromMs);
  const to = istDate(toMs);
  const days = daysInRange(from, to);
  // Two years is well past anything the UI offers and keeps one query from
  // scanning the whole table if a hand-built URL asks for a decade.
  if (days > 730) throw new AdminError(400, 'That range is too long.');

  return {
    from,
    to,
    days,
    platform: q.platform,
    compare: q.compare,
    previous: {
      from: istDate(istDateStartMs(from) - days * DAY_MS),
      to: istDate(istDateStartMs(from) - DAY_MS),
    },
  };
}
