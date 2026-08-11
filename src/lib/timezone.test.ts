import { describe, expect, it } from 'vitest';
import {
  formatScheduleLabel,
  listTimeZones,
  timeZoneOffsetMs,
  wallTimeToUtcMs,
} from './timezone';

describe('wallTimeToUtcMs', () => {
  it('converts IST wall time (UTC+5:30, no DST) to UTC', () => {
    // 24 Jul 2026 21:30 IST → 24 Jul 2026 16:00 UTC
    const got = wallTimeToUtcMs({ year: 2026, month: 7, day: 24, hour: 21, minute: 30 }, 'Asia/Kolkata');
    expect(got).toBe(Date.UTC(2026, 6, 24, 16, 0, 0));
  });

  it('converts US Eastern in summer (EDT, UTC-4)', () => {
    // 24 Jul 2026 09:30 EDT → 13:30 UTC
    const got = wallTimeToUtcMs({ year: 2026, month: 7, day: 24, hour: 9, minute: 30 }, 'America/New_York');
    expect(got).toBe(Date.UTC(2026, 6, 24, 13, 30, 0));
  });

  it('converts US Eastern in winter (EST, UTC-5)', () => {
    // 15 Jan 2026 09:30 EST → 14:30 UTC
    const got = wallTimeToUtcMs({ year: 2026, month: 1, day: 15, hour: 9, minute: 30 }, 'America/New_York');
    expect(got).toBe(Date.UTC(2026, 0, 15, 14, 30, 0));
  });

  it('is the identity for UTC', () => {
    const got = wallTimeToUtcMs({ year: 2026, month: 3, day: 1, hour: 0, minute: 0 }, 'UTC');
    expect(got).toBe(Date.UTC(2026, 2, 1, 0, 0, 0));
  });

  it('handles midnight wall times in a positive-offset zone', () => {
    // 1 Jan 2027 00:00 IST → 31 Dec 2026 18:30 UTC (crosses a date boundary)
    const got = wallTimeToUtcMs({ year: 2027, month: 1, day: 1, hour: 0, minute: 0 }, 'Asia/Kolkata');
    expect(got).toBe(Date.UTC(2026, 11, 31, 18, 30, 0));
  });

  it('converges near a DST spring-forward boundary', () => {
    // US DST 2026 starts Sun 8 Mar 02:00 local. 03:30 EDT is well-defined.
    const got = wallTimeToUtcMs({ year: 2026, month: 3, day: 8, hour: 3, minute: 30 }, 'America/New_York');
    expect(got).toBe(Date.UTC(2026, 2, 8, 7, 30, 0)); // 03:30 EDT = 07:30 UTC
  });
});

describe('timeZoneOffsetMs', () => {
  it('reports +5:30 for Asia/Kolkata year-round', () => {
    const summer = timeZoneOffsetMs('Asia/Kolkata', Date.UTC(2026, 6, 1));
    const winter = timeZoneOffsetMs('Asia/Kolkata', Date.UTC(2026, 0, 1));
    expect(summer).toBe(5.5 * 3600_000);
    expect(winter).toBe(5.5 * 3600_000);
  });

  it('reports -4h in summer and -5h in winter for America/New_York', () => {
    expect(timeZoneOffsetMs('America/New_York', Date.UTC(2026, 6, 1))).toBe(-4 * 3600_000);
    expect(timeZoneOffsetMs('America/New_York', Date.UTC(2026, 0, 1))).toBe(-5 * 3600_000);
  });
});

describe('listTimeZones', () => {
  it('puts the user zone first and includes it exactly once', () => {
    const userZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const zones = listTimeZones();
    expect(zones[0]).toBe(userZone);
    expect(zones.filter((z) => z === userZone)).toHaveLength(1);
    expect(zones.length).toBeGreaterThan(10);
  });
});

describe('formatScheduleLabel', () => {
  it('renders the wall time in the given zone', () => {
    // 16:00 UTC on 24 Jul 2026 is 9:30 PM in Kolkata.
    const label = formatScheduleLabel(Date.UTC(2026, 6, 24, 16, 0), 'Asia/Kolkata');
    expect(label).toContain('24 Jul');
    expect(label).toContain('9:30');
    expect(label).toContain('PM');
  });
});
