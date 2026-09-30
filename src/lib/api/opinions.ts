import { apiDelete, apiGet, apiPost } from '@/lib/apiClient';

/** A public prompt; its creator is shown and it lists on their profile. */
export interface ApiLTopic {
  id: string;
  title: string;
  body: string | null;
  createdAt: number;
  opinionsCount: number;
  creator: { id: string; name: string; username: string; avatar: string | null; isVerified: boolean };
}

/** Anonymous: the author is only ever their `opinionId` pseudonym. */
export interface ApiOpinion {
  id: string;
  topicId: string;
  body: string;
  createdAt: number;
  opinionId: string;
  isMine: boolean;
  /** Present on "My opinions" rows only. */
  topic?: { id: string; title: string };
}

const qs = (params: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

export async function fetchLTopics(opts: { userId?: string; cursor?: string } = {}) {
  return apiGet<{ topics: ApiLTopic[]; nextCursor: string | null }>(`/opinions/topics${qs(opts)}`);
}

export async function createLTopic(payload: { title: string; body?: string }): Promise<ApiLTopic> {
  return (await apiPost<{ topic: ApiLTopic }>('/opinions/topics', payload)).topic;
}

export async function fetchLTopic(id: string, cursor?: string) {
  return apiGet<{ topic: ApiLTopic; opinions: ApiOpinion[]; nextCursor: string | null }>(
    `/opinions/topics/${encodeURIComponent(id)}${qs({ cursor })}`,
  );
}

export async function deleteLTopic(id: string): Promise<void> {
  await apiDelete(`/opinions/topics/${encodeURIComponent(id)}`);
}

export async function postOpinion(topicId: string, body: string): Promise<ApiOpinion> {
  return (await apiPost<{ opinion: ApiOpinion }>(`/opinions/topics/${encodeURIComponent(topicId)}/opinions`, { body }))
    .opinion;
}

export async function fetchMyOpinions(cursor?: string) {
  return apiGet<{ opinionId: string; opinions: ApiOpinion[]; nextCursor: string | null }>(`/opinions/me${qs({ cursor })}`);
}

export async function deleteOpinion(id: string): Promise<void> {
  await apiDelete(`/opinions/${encodeURIComponent(id)}`);
}

export async function reportOpinion(id: string, reason: string): Promise<void> {
  await apiPost(`/opinions/${encodeURIComponent(id)}/report`, { reason });
}
