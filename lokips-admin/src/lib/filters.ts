import type { Platform } from "@/api/types";
import { formatDateKey } from "@/lib/format";
import { addIstDays, istParts, istWallToUtc, todayKey } from "@/lib/time";

export const RANGES = ["today", "7d", "30d", "90d", "custom"] as const;
export type RangeKey = (typeof RANGES)[number];

export const PLATFORMS = ["all", "ios", "android", "web"] as const;

export type NotifTab = "templates" | "automations" | "campaigns" | "ab" | "rules";

export interface AppSearch {
  range: RangeKey;
  platform: Platform;
  compare: boolean;
  from?: string;
  to?: string;
  tab: NotifTab;
  actor?: string;
  type?: string;
}

export function parseAppSearch(search: Record<string, unknown>): AppSearch {
  const range = RANGES.includes(search.range as RangeKey) ? (search.range as RangeKey) : "30d";
  const platform = PLATFORMS.includes(search.platform as Platform)
    ? (search.platform as Platform)
    : "all";
  const compare = search.compare === false || search.compare === "false" || search.compare === "0" ? false : true;
  const tabs: NotifTab[] = ["templates", "automations", "campaigns", "ab", "rules"];
  const tab = tabs.includes(search.tab as NotifTab) ? (search.tab as NotifTab) : "templates";
  const from = typeof search.from === "string" && search.from ? search.from : undefined;
  const to = typeof search.to === "string" && search.to ? search.to : undefined;
  const actor = typeof search.actor === "string" && search.actor ? search.actor : undefined;
  const type = typeof search.type === "string" && search.type ? search.type : undefined;
  return { range, platform, compare, from, to, tab, actor, type };
}

export function resolveRange(search: AppSearch, now = new Date()): { from: Date; to: Date } {
  const today = todayKey(now);
  if (search.range === "custom" && search.from && search.to && search.from <= search.to && search.to <= today && search.from <= today) {
    const fromParts = search.from.split("-").map((part) => Number(part));
    const toParts = search.to.split("-").map((part) => Number(part));
    if (fromParts.length === 3 && toParts.length === 3 && fromParts.every(Boolean) && toParts.every(Boolean)) {
      return {
        from: istWallToUtc(fromParts[0], fromParts[1], fromParts[2], 0, 0, 0, 0),
        to: istWallToUtc(toParts[0], toParts[1], toParts[2], 23, 59, 59, 999),
      };
    }
  }
  const parts = istParts(now);
  const days = search.range === "today" ? 1 : search.range === "7d" ? 7 : search.range === "90d" ? 90 : 30;
  const start = addIstDays(parts, -(days - 1));
  return {
    from: istWallToUtc(start.y, start.m, start.d, 0, 0, 0, 0),
    to: now,
  };
}

export function toAnalyticsQuery(search: AppSearch, now = new Date()) {
  const stable = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  const range = resolveRange(search, stable);
  return {
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    platform: search.platform,
    compare: search.compare,
  };
}

export function rangeButtonLabel(search: AppSearch): string {
  if (search.range === "custom" && search.from && search.to && search.from <= search.to) {
    // Kept short so it fits the phone filter button: "10–20 Oct", "28 Sept – 5 Oct".
    if (search.from === search.to) return formatDateKey(search.from);
    if (search.from.slice(0, 7) === search.to.slice(0, 7)) {
      return `${Number(search.from.slice(8, 10))}–${formatDateKey(search.to)}`;
    }
    return `${formatDateKey(search.from)} – ${formatDateKey(search.to)}`;
  }
  return rangeLabel(search.range);
}

export function rangeLabel(range: RangeKey): string {
  if (range === "today") return "Today";
  if (range === "7d") return "7 days";
  if (range === "30d") return "30 days";
  if (range === "90d") return "90 days";
  return "Custom";
}

export function platformLabel(platform: Platform): string {
  if (platform === "all") return "All";
  if (platform === "ios") return "iOS";
  if (platform === "android") return "Android";
  return "Web";
}
