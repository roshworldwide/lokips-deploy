import { apiGet } from '@/lib/apiClient';

/**
 * GET /analytics/dashboard — the creator's own totals. Likes and replies here
 * exclude bot accounts (spec R3), unlike the visible counters on each post
 * (§15), so analytics totals, engagement rate and "top posts" must come from
 * this endpoint and never from summing Post.likes / Post.comments.
 *
 * Fields newer than the first release (totalReplies, toolImpressions,
 * topPosts[].replies / .reposts) are optional so older servers still decode.
 */
export interface AnalyticsOverview {
  totalPosts: number;
  totalLikes: number;
  totalReplies?: number;
  totalReposts: number;
  totalImpressions: number;
  totalFollowers: number;
  totalTools: number;
  profileViews: number;
  toolImpressions?: number;
}

export interface AnalyticsTopPost {
  id: string;
  content: string;
  likes: number;
  impressions: number;
  replies?: number;
  reposts?: number;
}

export interface AnalyticsTopTool {
  id: string;
  name: string;
  views: number;
  likes: number;
}

export interface AnalyticsDashboard {
  overview: AnalyticsOverview;
  topPosts: AnalyticsTopPost[];
  topTools: AnalyticsTopTool[];
}

// Postgres COUNT(*) can arrive as a numeric string; anything else is absent.
function optNum(v: unknown): number | undefined {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}

const num = (v: unknown): number => optNum(v) ?? 0;

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : []);

export function decodeAnalyticsDashboard(raw: unknown): AnalyticsDashboard {
  const r = obj(raw);
  const o = obj(r.overview);
  return {
    overview: {
      totalPosts: num(o.totalPosts),
      totalLikes: num(o.totalLikes),
      totalReplies: optNum(o.totalReplies),
      totalReposts: num(o.totalReposts),
      totalImpressions: num(o.totalImpressions),
      totalFollowers: num(o.totalFollowers),
      totalTools: num(o.totalTools),
      profileViews: num(o.profileViews),
      toolImpressions: optNum(o.toolImpressions),
    },
    topPosts: list(r.topPosts).map((p) => ({
      id: String(p.id ?? ''),
      content: typeof p.content === 'string' ? p.content : '',
      likes: num(p.likes),
      impressions: num(p.impressions),
      replies: optNum(p.replies),
      reposts: optNum(p.reposts),
    })),
    topTools: list(r.topTools).map((t) => ({
      id: String(t.id ?? ''),
      name: typeof t.name === 'string' ? t.name : '',
      views: num(t.views),
      likes: num(t.likes),
    })),
  };
}

export async function fetchAnalyticsDashboard(): Promise<AnalyticsDashboard> {
  return decodeAnalyticsDashboard(await apiGet<unknown>('/analytics/dashboard'));
}

/** Likes + replies + reposts. A server without totalReplies contributes 0 replies. */
export function totalEngagement(o: AnalyticsOverview): number {
  return o.totalLikes + (o.totalReplies ?? 0) + o.totalReposts;
}

/** (likes + replies + reposts) / impressions, as a fraction; 0 with no impressions. */
export function engagementRate(o: AnalyticsOverview): number {
  return o.totalImpressions > 0 ? totalEngagement(o) / o.totalImpressions : 0;
}

/** "—" stands in for any figure the dashboard could not supply. */
export const NO_METRIC = '—';

export function formatEngagementRate(o: AnalyticsOverview | null | undefined): string {
  return o ? `${(engagementRate(o) * 100).toFixed(1)}%` : NO_METRIC;
}
