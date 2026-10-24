const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

export interface IstParts {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
}

export function todayKey(now = new Date()): string {
  const parts = istParts(now);
  return `${parts.y}-${String(parts.m).padStart(2, "0")}-${String(parts.d).padStart(2, "0")}`;
}

export function istParts(date = new Date()): IstParts {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth() + 1,
    d: shifted.getUTCDate(),
    hh: shifted.getUTCHours(),
    mm: shifted.getUTCMinutes(),
  };
}

export function istWallToUtc(
  y: number,
  m: number,
  d: number,
  hh = 0,
  mm = 0,
  ss = 0,
  ms = 0,
): Date {
  return new Date(Date.UTC(y, m - 1, d, hh, mm, ss, ms) - IST_OFFSET_MS);
}

export function addIstDays(parts: Pick<IstParts, "y" | "m" | "d">, delta: number) {
  const utc = new Date(Date.UTC(parts.y, parts.m - 1, parts.d));
  utc.setUTCDate(utc.getUTCDate() + delta);
  return { y: utc.getUTCFullYear(), m: utc.getUTCMonth() + 1, d: utc.getUTCDate() };
}

export function eachIstDay(from: Date, to: Date): { key: string; iso: string }[] {
  const days: { key: string; iso: string }[] = [];
  let cursor = istParts(from);
  const end = istParts(to);
  for (let i = 0; i < 400; i += 1) {
    const key = `${cursor.y}-${pad(cursor.m)}-${pad(cursor.d)}`;
    days.push({ key, iso: istWallToUtc(cursor.y, cursor.m, cursor.d).toISOString() });
    if (cursor.y === end.y && cursor.m === end.m && cursor.d === end.d) break;
    const next = addIstDays(cursor, 1);
    cursor = { ...cursor, ...next };
  }
  return days;
}

export function isQuietHour(date: Date, start = "00:00", end = "08:00"): boolean {
  const parts = istParts(date);
  const minutes = parts.hh * 60 + parts.mm;
  const startMin = clockToMinutes(start);
  const endMin = clockToMinutes(end);
  if (startMin === endMin) return false;
  if (startMin < endMin) return minutes >= startMin && minutes < endMin;
  return minutes >= startMin || minutes < endMin;
}

export function nextQuietEnd(date: Date, end = "08:00"): Date {
  const parts = istParts(date);
  const [hh, mm] = end.split(":").map((part) => Number(part));
  let target = istWallToUtc(parts.y, parts.m, parts.d, hh || 0, mm || 0);
  if (target.getTime() <= date.getTime()) {
    const next = addIstDays(parts, 1);
    target = istWallToUtc(next.y, next.m, next.d, hh || 0, mm || 0);
  }
  return target;
}

function clockToMinutes(value: string): number {
  const [hh, mm] = value.split(":").map((part) => Number(part));
  return (hh || 0) * 60 + (mm || 0);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
