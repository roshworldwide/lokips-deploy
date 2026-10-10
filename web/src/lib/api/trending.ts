import { apiGet } from '@/lib/apiClient';

export interface ApiTrendingTopic {
  /** Hashtag without the leading '#'. */
  tag: string;
  /** Number of recent posts using the tag. */
  count: number;
}

/** GET /trending/topics — server-ranked trending hashtags (limit 20). */
export async function fetchTrendingTopics(): Promise<ApiTrendingTopic[]> {
  const r = await apiGet<{ topics: ApiTrendingTopic[] }>('/trending/topics');
  return r.topics ?? [];
}

/**
 * An admin-published Search card (admin.lokips.com → backend
 * heroCards.routes.ts). snake_case on purpose: it is the admin panel's
 * contract, shared by all three clients.
 */
export interface HeroCard {
  id: number;
  slot: string;
  kind: 'topic_broadcast' | 'external_article';
  badge_label: string;
  badge_color: 'blue' | 'dark' | 'red';
  headline: string;
  /** With the leading '#'; set on topic_broadcast only. */
  hashtag: string | null;
  /** http(s) only, enforced server-side; set on external_article only. */
  article_url: string | null;
  article_source: string | null;
  chips: string[];
  post_count: number;
  cta_label: string;
  created_at: string;
}

export interface TrendingRow {
  rank: number;
  /** With the leading '#'. */
  hashtag: string;
  post_count: number;
  category: string;
  /** Posts per day for the last 7 days, oldest first; absent on an older server. */
  spark?: number[];
}

/**
 * GET /trending — the Trending tab: the curated hero (or null) + the ranked
 * list with categories. Falls back to /trending/topics so the list still shows
 * against a backend that predates /trending.
 */
export async function fetchSearchTrending(): Promise<{ hero: HeroCard | null; list: TrendingRow[] }> {
  try {
    const r = await apiGet<{ hero: HeroCard | null; list: TrendingRow[] }>('/trending');
    return { hero: r.hero ?? null, list: r.list ?? [] };
  } catch {
    const topics = await fetchTrendingTopics();
    return { hero: null, list: topics.map((t, i) => ({ rank: i + 1, hashtag: `#${t.tag}`, post_count: t.count, category: 'Trending' })) };
  }
}

/** GET /news — the News tab's curated heroes (0–2) and feature rows (0–3), in slot order. */
export async function fetchSearchNews(): Promise<{ heroes: HeroCard[]; features: HeroCard[] }> {
  const r = await apiGet<{ heroes: HeroCard[]; features: HeroCard[] }>('/news');
  return { heroes: r.heroes ?? [], features: r.features ?? [] };
}
