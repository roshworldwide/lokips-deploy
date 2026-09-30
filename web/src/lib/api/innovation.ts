import { apiGet, apiPost } from '@/lib/apiClient';

export interface ApiIdea {
  id: string;
  title: string;
  body: string;
  tags: string[];
  createdAt: number;
  author: { id: string; name: string; username: string; avatar: string | null } | null;
  savesCount: number;
  isSaved: boolean;
}

export async function fetchIdeas(q?: string): Promise<ApiIdea[]> {
  const qs = q ? `?q=${encodeURIComponent(q)}` : '';
  const r = await apiGet<{ ideas: ApiIdea[] }>(`/innovation/ideas${qs}`);
  return r.ideas;
}

export async function createIdea(payload: { title: string; body?: string; tags?: string[] }): Promise<ApiIdea> {
  const r = await apiPost<{ idea: ApiIdea }>('/innovation/ideas', {
    title: payload.title,
    body: payload.body ?? '',
    tags: payload.tags ?? [],
  });
  return r.idea;
}

/** Toggle save; returns the new saved state. */
export async function toggleSaveIdea(id: string): Promise<{ isSaved: boolean }> {
  return apiPost<{ isSaved: boolean }>(`/innovation/ideas/${encodeURIComponent(id)}/save`);
}
