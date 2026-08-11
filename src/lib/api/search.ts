import { apiGet } from '@/lib/apiClient';
import { ApiUser } from '@/lib/api/auth';
import { ApiPost } from '@/lib/api/posts';
import { ApiTool } from '@/lib/api/tools';

export type SearchType = 'all' | 'users' | 'posts' | 'tools' | 'hashtags' | 'clubs' | 'jobs';

export interface SearchClub {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: string | null;
  avatarUrl: string | null;
}

export interface SearchJob {
  id: string;
  title: string;
  company: string;
  location: string | null;
  mode: string | null;
  type: string | null;
}

export interface SearchResults {
  users?: ApiUser[];
  posts?: ApiPost[];
  hashtagPosts?: ApiPost[];
  hashtag?: string;
  /** FULL decorated tool rows (backend upgraded 2026-07-27) — render real cards. */
  tools?: ApiTool[];
  clubs?: SearchClub[];
  jobs?: SearchJob[];
}

/** GET /search?q=&type=&limit= */
export async function searchAll(q: string, type: SearchType = 'all', limit = 20): Promise<SearchResults> {
  const params = new URLSearchParams({ q, type, limit: String(limit) });
  return apiGet<SearchResults>(`/search?${params}`);
}
