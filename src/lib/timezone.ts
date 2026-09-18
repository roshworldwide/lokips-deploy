export interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second?: number;
}

export interface ScheduleSelection {
  epochMs: number;
  timeZone: string;
}

export function getUserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function listTimeZones(): string[] {
  const userZone = getUserTimeZone();
  let zones: string[];
  try {
    const supportedValuesOf = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
    zones = supportedValuesOf
      ? supportedValuesOf('timeZone')
      : ['UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo'];
  } catch {
    zones = ['UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo'];
  }
  return [userZone, ...zones.filter((z) => z !== userZone)];
}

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
    parts.hour % 24,
    parts.minute,
    parts.second,
  );
  return asUtc - utcMs;
}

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
