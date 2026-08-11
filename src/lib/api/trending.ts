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
