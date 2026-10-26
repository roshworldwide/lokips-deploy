import { describe, it, expect } from 'vitest';
import {
  addIstDays,
  AnalyticsQuery,
  daysInRange,
  eachIstDate,
  istDate,
  istDateStartMs,
  istWeekStart,
  resolveRange,
} from '../src/admin/range.js';

/**
 * IST bucketing — spec section 4.1.
 *
 * This is the layer where a mistake is invisible. A UTC day boundary instead
 * of an IST one shifts every daily number by five and a half hours: totals
 * still look plausible, "today so far" starts at 5:30am, and an 11pm spike
 * lands on the wrong day. None of that fails a test unless the test is about
 * the boundary itself, which is what this file is.
 *
 * The cases below are chosen to be the ones that break: the two sides of IST
 * midnight, a Sunday (where `getUTCDay()` returns 0 and a naive week-start
 * calculation files it under the wrong week), a leap day, and a DST-free
 * timezone's month end.
 */

describe('IST dates', () => {
  it('puts both sides of IST midnight on the right day', () => {
    // IST is UTC+5:30, so IST midnight on 2026-10-20 is 18:30 UTC on the 19th.
    expect(istDate(Date.parse('2026-10-19T18:29:59.999Z'))).toBe('2026-10-19');
    expect(istDate(Date.parse('2026-10-19T18:30:00.000Z'))).toBe('2026-10-20');
    // And the other end of the IST day.
    expect(istDate(Date.parse('2026-10-20T18:29:59.999Z'))).toBe('2026-10-20');
    expect(istDate(Date.parse('2026-10-20T18:30:00.000Z'))).toBe('2026-10-21');
  });

  it('does not fall back to UTC days', () => {
    // 20:00 UTC is already the next day in IST (01:30). A UTC-based
    // implementation would answer 2026-10-20 here, and be wrong by a day for
    // every evening event in India — which is most of them.
    expect(istDate(Date.parse('2026-10-20T20:00:00Z'))).toBe('2026-10-21');
  });

  it('round-trips a date through its IST midnight', () => {
    for (const d of ['2026-01-01', '2026-02-28', '2028-02-29', '2026-10-20', '2026-12-31']) {
      expect(istDate(istDateStartMs(d)), d).toBe(d);
    }
  });

  it('adds days across month, year and leap boundaries', () => {
    expect(addIstDays('2026-10-20', 1)).toBe('2026-10-21');
    expect(addIstDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addIstDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addIstDays('2026-01-01', -1)).toBe('2025-12-31');
    // 2028 is a leap year; 2026 is not.
    expect(addIstDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addIstDays('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('counts an inclusive range, so one day is one', () => {
    // Every "per day" average divides by this. One-off here is one-off in
    // posts_per_day, which nobody would notice.
    expect(daysInRange('2026-10-20', '2026-10-20')).toBe(1);
    expect(daysInRange('2026-10-20', '2026-10-21')).toBe(2);
    expect(daysInRange('2026-10-01', '2026-10-31')).toBe(31);
    expect(daysInRange('2026-01-01', '2026-12-31')).toBe(365);
  });

  it('lists every day in a range, inclusive at both ends', () => {
    expect(eachIstDate('2026-10-20', '2026-10-22')).toEqual([
      '2026-10-20',
      '2026-10-21',
      '2026-10-22',
    ]);
    expect(eachIstDate('2026-10-20', '2026-10-20')).toEqual(['2026-10-20']);
    expect(eachIstDate('2026-10-01', '2026-10-31')).toHaveLength(31);
  });
});

describe('IST weeks', () => {
  it('starts weeks on Monday', () => {
    // 2026-10-19 is a Monday.
    expect(istWeekStart('2026-10-19')).toBe('2026-10-19');
    expect(istWeekStart('2026-10-20')).toBe('2026-10-19'); // Tue
    expect(istWeekStart('2026-10-24')).toBe('2026-10-19'); // Sat
  });

  it('files Sunday under the week that is ending, not the one starting', () => {
    /**
     * `getUTCDay()` is 0 on Sunday, so `dow - 1` would be -1 and a naive
     * implementation moves Sunday FORWARD a day into the next week. Sunday
     * belongs to the Monday six days behind it.
     */
    expect(istWeekStart('2026-10-25')).toBe('2026-10-19'); // Sun
    expect(istWeekStart('2026-10-26')).toBe('2026-10-26'); // the next Monday
  });

  it('crosses a year boundary', () => {
    // 2027-01-01 is a Friday; its week began Monday 2026-12-28.
    expect(istWeekStart('2027-01-01')).toBe('2026-12-28');
  });
});

describe('the analytics query', () => {
  // Real instants: the schema requires a plausible length, so a placeholder
  // like 'a' fails for the wrong reason and tests nothing about compare.
  const ISO = { from: '2026-10-20T00:00:00Z', to: '2026-10-24T00:00:00Z' };
  const parse = (q: Record<string, string>) => AnalyticsQuery.parse({ ...ISO, ...q });

  it('reads compare as a string, not with Boolean()', () => {
    /**
     * `http.ts` sends `compare=false` as that literal string. `Boolean('false')`
     * is **true**, so `z.coerce.boolean()` here would turn comparison ON
     * whenever the UI switched it off — the same trap `SEO_INDEX_OPINIONS`
     * hit in env.ts.
     */
    expect(parse({ compare: 'false' }).compare).toBe(false);
    expect(parse({ compare: 'true' }).compare).toBe(true);
    expect(parse({}).compare).toBe(false);
  });

  it('defaults platform to all and rejects anything else', () => {
    expect(parse({}).platform).toBe('all');
    expect(parse({ platform: 'ios' }).platform).toBe('ios');
    expect(() => parse({ platform: 'windows' })).toThrow();
  });
});

describe('resolveRange', () => {
  const q = (from: string, to: string, extra: Record<string, unknown> = {}) =>
    resolveRange({ from, to, platform: 'all', compare: false, ...extra } as never);

  it('converts ISO instants to an inclusive IST date range', () => {
    const r = q('2026-10-20T00:00:00Z', '2026-10-24T12:00:00Z');
    // 00:00 UTC on the 20th is 05:30 IST the same day.
    expect(r.from).toBe('2026-10-20');
    expect(r.to).toBe('2026-10-24');
    expect(r.days).toBe(5);
  });

  it('includes today when `to` is now', () => {
    // Preset ranges send to = now, and the UI promises today's data so far.
    const now = Date.now();
    const r = q(new Date(now - 6 * 86_400_000).toISOString(), new Date(now).toISOString());
    expect(r.to).toBe(istDate(now));
    expect(r.days).toBe(7);
  });

  it('puts the previous period immediately before, with the same length', () => {
    const r = q('2026-10-20T00:00:00Z', '2026-10-24T00:00:00Z');
    expect(r.days).toBe(5);
    // Ends the day before the range starts...
    expect(r.previous.to).toBe('2026-10-19');
    // ...and is the same number of days.
    expect(r.previous.from).toBe('2026-10-15');
    expect(daysInRange(r.previous.from, r.previous.to)).toBe(r.days);
  });

  it('never overlaps the range with its previous period', () => {
    // An overlap would double-count the boundary day and make every delta wrong
    // in the same direction, which reads as a trend.
    for (const [from, to] of [
      ['2026-10-20T00:00:00Z', '2026-10-20T23:00:00Z'],
      ['2026-01-01T00:00:00Z', '2026-03-31T00:00:00Z'],
      ['2026-03-01T00:00:00Z', '2026-03-01T00:00:00Z'],
    ]) {
      const r = q(from, to);
      expect(r.previous.to < r.from, `${from}..${to}`).toBe(true);
    }
  });

  it('refuses a malformed or backwards range', () => {
    expect(() => q('nonsense', '2026-10-20T00:00:00Z')).toThrow(/valid date range/);
    expect(() => q('2026-10-24T00:00:00Z', '2026-10-20T00:00:00Z')).toThrow(/ends before/);
  });

  it('refuses a range long enough to scan the whole table', () => {
    expect(() => q('2020-01-01T00:00:00Z', '2026-10-20T00:00:00Z')).toThrow(/too long/);
  });
});
