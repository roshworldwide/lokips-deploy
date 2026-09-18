import { apiGet } from '@/lib/apiClient';

export interface ApiTrendingTopic {
  tag: string;
  count: number;
}

export async function fetchTrendingTopics(): Promise<ApiTrendingTopic[]> {
  const r = await apiGet<{ topics: ApiTrendingTopic[] }>('/trending/topics');
  return r.topics ?? [];
}
