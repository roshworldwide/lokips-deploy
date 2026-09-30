/**
 * Timezone helpers for scheduled posts.
 *
 * The tricky part: converting a wall-clock time in an arbitrary IANA zone to a
 * UTC epoch without a date library. `Date` alone can't do it — it only knows
 * the runtime's local zone. The standard trick is implemented in
 * `wallTimeToUtcMs`: guess the epoch as if the wall time were UTC, then use
 * `Intl.DateTimeFormat` (which CAN render any instant in any zone) to measure
 * the zone's UTC offset at that instant and correct the guess. One or two
 * iterations converge, including across DST transitions.
 */

export interface WallTime {
  year: number;
  /** 1-12 (human month, not Date's 0-based month). */
  month: number;
  day: number;
  hour: number;
  minute: number;
  second?: number;
}

export interface ScheduleSelection {
  /** UTC epoch millis the post should go live. */
  epochMs: number;
  /** IANA zone the user picked the wall time in (for display only). */
  timeZone: string;
}

/** The user's own IANA timezone. */
export function getUserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * All supported IANA zones with the user's own zone first.
 * Falls back to a tiny list on very old engines without supportedValuesOf.
 */
export function listTimeZones(): string[] {
  const userZone = getUserTimeZone();
  let zones: string[];
  try {
    // supportedValuesOf is ES2022; the project targets ES2020 lib typings.
    const supportedValuesOf = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
    zones = supportedValuesOf
      ? supportedValuesOf('timeZone')
      : ['UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo'];
  } catch {
    zones = ['UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo'];
  }
  return [userZone, ...zones.filter((z) => z !== userZone)];
}

/**
 * The zone's UTC offset (ms) at the given instant.
 * Positive for zones ahead of UTC (e.g. Asia/Kolkata → +19800000).
 */
export function timeZoneOffsetMs(timeZone: string, utcMs: number): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts: Record<string, number> = {};
  for (const p of dtf.formatToParts(new Date(utcMs))) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    // Some engines report midnight as 24 with h23+2-digit; normalize.
    parts.hour % 24,
    parts.minute,
    parts.second,
  );
  return asUtc - utcMs;
}

/**
 * Convert a wall-clock time in an IANA zone to UTC epoch millis.
 *
 * guess = Date.UTC(fields); real = guess - offset(zone, real). Since the
 * offset can itself change at the corrected instant (DST edges), iterate
 * twice — that is always enough to converge for real-world zones.
 */
export function wallTimeToUtcMs(wall: WallTime, timeZone: string): number {
  const { year, month, day, hour, minute, second = 0 } = wall;
  const asIfUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  let guess = asIfUtc;
  for (let i = 0; i < 2; i++) {
    const next = asIfUtc - timeZoneOffsetMs(timeZone, guess);
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

/**
 * Short zone name at an instant, e.g. "IST", "EDT" or "GMT+5:30" depending on
 * the runtime's locale data. Display-only.
 */
export function timeZoneAbbreviation(timeZone: string, epochMs: number): string {
  try {
    const parts = new Intl.DateTimeFormat(undefined, {
      timeZone,
      timeZoneName: 'short',
    }).formatToParts(new Date(epochMs));
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? timeZone;
  } catch {
    return timeZone;
  }
}

/** "24 Jul, 9:30 PM IST" — the chip / toast label for a scheduled post. */
export function formatScheduleLabel(epochMs: number, timeZone: string): string {
  const d = new Date(epochMs);
  const day = new Intl.DateTimeFormat('en-US', { timeZone, day: 'numeric' }).format(d);
  const month = new Intl.DateTimeFormat('en-US', { timeZone, month: 'short' }).format(d);
  const time = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return `${day} ${month}, ${time} ${timeZoneAbbreviation(timeZone, epochMs)}`;
}
