import type { MetricKey, Platform } from "@/api/types";
import { addIstDays, eachIstDay, istParts, istWallToUtc } from "@/lib/time";

export interface DayRow {
  key: string;
  iso: string;
  dau: number;
  wau: number;
  mau: number;
  signups: number;
  posts: number;
  replies: number;
  likes: number;
  reposts: number;
  drops_posted: number;
  drops_posted_account: number;
  drops_posted_event: number;
  drops_viewed: number;
  drop_views: number;
  drop_likes: number;
  drop_replies: number;
  drop_events_created: number;
  drop_completed: number;
  droppers: number;
  drop_event_people: number;
  wn_searches: number;
  wn_tool_clicks: number;
  bookings: number;
  revenue_dev_help: number;
  revenue_instant_help: number;
  weekly_engaged: number;
  d7_retention: number;
}

const HISTORY_DAYS = 180;

export function platformScale(platform: Platform): number {
  if (platform === "ios") return 0.46;
  if (platform === "android") return 0.41;
  if (platform === "web") return 0.13;
  return 1;
}

export function buildHistory(now = new Date()): DayRow[] {
  const today = istParts(now);
  const start = addIstDays(today, -(HISTORY_DAYS - 1));
  const rows: DayRow[] = [];
  let dauSmooth = 41000;
  for (let index = 0; index < HISTORY_DAYS; index += 1) {
    const day = addIstDays(start, index);
    const rng = mulberry32(hash(`lokips-${day.y}-${day.m}-${day.d}`));
    const weekly = 1 + 0.07 * Math.sin((index / 7) * Math.PI * 2);
    const trend = 1 + 0.0018 * index;
    dauSmooth = Math.round(dauSmooth * 0.82 + 46000 * trend * weekly * (0.94 + rng() * 0.12) * 0.18);
    const recentDip = index > HISTORY_DAYS - 12 ? 0.9 : 1;
    const dau = dauSmooth;
    const signups = Math.round(380 * trend * weekly * (0.85 + rng() * 0.3));
    const posts = Math.round(16800 * trend * weekly * recentDip * (0.9 + rng() * 0.2));
    const searches = Math.round(6200 * trend * weekly * (0.88 + rng() * 0.24));
    const clicks = Math.round(searches * (0.16 + rng() * 0.05));
    const drops = Math.round(980 * trend * weekly * (0.86 + rng() * 0.28));
    const account = Math.min(drops, Math.round(drops * (0.58 + rng() * 0.14)));
    const views = Math.round(28000 * trend * weekly * (0.9 + rng() * 0.2));
    const eventsCreated = Math.max(1, Math.round((2.4 + rng() * 2.2) * trend));
    rows.push({
      key: `${day.y}-${pad(day.m)}-${pad(day.d)}`,
      iso: istWallToUtc(day.y, day.m, day.d).toISOString(),
      dau,
      wau: Math.round(dau * (3.55 + rng() * 0.25)),
      mau: Math.round(dau * (9.4 + rng() * 0.4)),
      signups,
      posts,
      replies: Math.round(posts * (0.42 + rng() * 0.08)),
      likes: Math.round(posts * (2.4 + rng() * 0.4)),
      reposts: Math.round(posts * (0.16 + rng() * 0.04)),
      drops_posted: drops,
      drops_posted_account: account,
      drops_posted_event: drops - account,
      drops_viewed: views,
      drop_views: views,
      drop_likes: Math.round(drops * (1.5 + rng() * 0.9)),
      drop_replies: Math.round(drops * (0.16 + rng() * 0.14)),
      drop_events_created: eventsCreated,
      drop_completed: Math.round(views * (0.32 + rng() * 0.18)),
      droppers: Math.min(drops, Math.max(1, Math.round(dau * (0.03 + rng() * 0.025)))),
      drop_event_people: Math.max(1, Math.round((drops - account) * (0.62 + rng() * 0.2))),
      wn_searches: searches,
      wn_tool_clicks: clicks,
      bookings: Math.round(24 * trend * weekly * (0.75 + rng() * 0.5)),
      revenue_dev_help: Math.round(1400000 * trend * weekly * (0.8 + rng() * 0.4)),
      revenue_instant_help: Math.round(720000 * trend * weekly * (0.75 + rng() * 0.45)),
      weekly_engaged: Math.round(dau * (1.85 + rng() * 0.15)),
      d7_retention: 0.27 + rng() * 0.06 + index * 0.00005,
    });
  }
  return rows;
}

export function sliceHistory(history: DayRow[], from: Date, to: Date, platform: Platform): DayRow[] {
  const days = new Set(eachIstDay(from, to).map((day) => day.key));
  const scale = platformScale(platform);
  return history
    .filter((row) => days.has(row.key))
    .map((row) => scaleRow(row, scale));
}

export function metricValue(row: DayRow, metric: MetricKey): number {
  return row[metric];
}

export function previousWindow(from: Date, to: Date): { from: Date; to: Date } {
  const length = Math.max(to.getTime() - from.getTime(), 60_000);
  const prevTo = new Date(from.getTime() - 1);
  const prevFrom = new Date(prevTo.getTime() - length);
  return { from: prevFrom, to: prevTo };
}

function scaleRow(row: DayRow, scale: number): DayRow {
  if (scale === 1) return row;
  const n = (value: number) => Math.round(value * scale);
  const posted = n(row.drops_posted);
  const account = Math.min(posted, n(row.drops_posted_account));
  const views = n(row.drops_viewed);
  return {
    ...row,
    dau: n(row.dau),
    wau: n(row.wau),
    mau: n(row.mau),
    signups: n(row.signups),
    posts: n(row.posts),
    replies: n(row.replies),
    likes: n(row.likes),
    reposts: n(row.reposts),
    drops_posted: posted,
    drops_posted_account: account,
    drops_posted_event: posted - account,
    drops_viewed: views,
    drop_views: views,
    drop_likes: n(row.drop_likes),
    drop_replies: n(row.drop_replies),
    drop_events_created: n(row.drop_events_created),
    drop_completed: Math.min(views, n(row.drop_completed)),
    droppers: n(row.droppers),
    drop_event_people: n(row.drop_event_people),
    wn_searches: n(row.wn_searches),
    wn_tool_clicks: n(row.wn_tool_clicks),
    bookings: n(row.bookings),
    revenue_dev_help: n(row.revenue_dev_help),
    revenue_instant_help: n(row.revenue_instant_help),
    weekly_engaged: n(row.weekly_engaged),
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
