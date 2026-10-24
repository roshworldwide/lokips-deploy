import { istWallToUtc } from "@/lib/time";

const IST = "Asia/Kolkata";

export function formatDateKey(key: string): string {
  const [y, m, d] = key.split("-").map((part) => Number(part));
  if (!y || !m || !d) return key;
  return formatDayShort(istWallToUtc(y, m, d, 12).toISOString());
}

export function formatNumber(value: number, digits = 0): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

export function formatAxis(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_00_00_000) return `${sign}${trim(abs / 1_00_00_000)} Cr`;
  if (abs >= 1_00_000) return `${sign}${trim(abs / 1_00_000)} L`;
  return `${sign}${formatNumber(abs)}`;
}

export function formatPercent(fraction: number, digits = 1): string {
  return new Intl.NumberFormat("en-IN", {
    style: "percent",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(fraction);
}

export function formatInr(paise: number): string {
  const rupees = Math.round(paise / 100);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(rupees);
}

export function formatInrShort(paise: number): string {
  const rupees = paise / 100;
  const abs = Math.abs(rupees);
  const sign = rupees < 0 ? "-" : "";
  if (abs >= 1_00_00_000) return `${sign}₹${trim(abs / 1_00_00_000)} Cr`;
  if (abs >= 1_00_000) return `${sign}₹${trim(abs / 1_00_000)} L`;
  return formatInr(paise);
}

export function formatDateTimeIST(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const period = get("dayPeriod").toLowerCase();
  return `${get("day")} ${get("month")} ${get("year")}, ${get("hour")}:${get("minute")} ${period}`;
}

export function formatDateIST(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatDayShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST,
    day: "numeric",
    month: "short",
  }).format(date);
}

export interface DeltaInfo {
  text: string;
  direction: "up" | "down" | "flat";
}

export function formatDelta(value: number, previous: number): DeltaInfo {
  const diff = value - previous;
  if (diff === 0 || previous === 0) {
    if (diff === 0) return { text: "0%", direction: "flat" };
    return { text: diff > 0 ? "New" : "0%", direction: diff > 0 ? "up" : "flat" };
  }
  const direction = diff > 0 ? "up" : "down";
  const pct = Math.abs(diff / previous);
  const formatted = new Intl.NumberFormat("en-IN", {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(pct);
  return { text: `${diff > 0 ? "+" : "−"}${formatted}`, direction };
}

function trim(value: number): string {
  const digits = value >= 10 ? 1 : 2;
  return value.toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d)0$/, "$1");
}
