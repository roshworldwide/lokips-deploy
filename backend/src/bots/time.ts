/**
 * India Standard Time helpers. IST is a fixed UTC+05:30 offset with no
 * daylight saving, so the arithmetic is exact — no tz database needed. This
 * replaces the spec's EventBridge `ScheduleExpressionTimezone: Asia/Kolkata`.
 */
export const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** IST calendar date (YYYY-MM-DD) that the instant falls on. */
export function istDate(ms: number): string {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The IST calendar date before `date`. */
export function previousIstDate(date: string): string {
  return istDate(istTimeOnDate(date, '12:00') - DAY);
}

/** Epoch ms of `HH:MM[:SS]` IST on the IST calendar date `date`. */
export function istTimeOnDate(date: string, hhmm: string): number {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi, s] = hhmm.split(':').map(Number);
  return Date.UTC(y, mo - 1, d, h, mi, s || 0) - IST_OFFSET_MS;
}

/**
 * The active window for a persona on an IST date. `end` is inclusive to the
 * last millisecond of that minute, so '23:59' means up to 23:59:59.999.
 */
export function activeWindow(date: string, start: string, end: string): { start: number; end: number } {
  return { start: istTimeOnDate(date, start), end: istTimeOnDate(date, end) + MINUTE - 1 };
}

/** Seconds since IST midnight — used to prove a night never reuses a time. */
export function istSecondOfDay(ms: number): number {
  const local = ms + IST_OFFSET_MS;
  return Math.floor((((local % DAY) + DAY) % DAY) / 1000);
}

/** "Wed 24 Sep 2026, 19:42" — the prompt's current IST date and time. */
export function formatIst(ms: number): string {
  const d = new Date(ms + IST_OFFSET_MS);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${days[d.getUTCDay()]} ${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hh}:${mm}`;
}
