import { apiDelete, apiGet, apiPost } from '@/lib/apiClient';

/** A public, permanent `L.<slug>` topic; its creator's handle is shown. */
export interface ApiLTopic {
  id: string;
  slug: string;
  /** `L.<slug>` */
  name: string;
  description: string;
  /** A small data: URL, or null for the gradient letter mark. */
  logo: string | null;
  createdAt: number;
  opinionCount: number;
  views: number;
  creatorHandle: string;
  isSaved: boolean;
  /** The viewer created it, so may delete it. Missing on older servers — treat as false. */
  isMine?: boolean;
}

/** Anonymous: the author is only ever their `authorOpinionId` pseudonym. */
export interface ApiOpinion {
  id: string;
  topicId: string;
  authorOpinionId: string;
  text: string;
  avatarSeed: string;
  upvotes: number;
  downvotes: number;
  views: number;
  createdAt: number;
  myVote: 'up' | 'down' | null;
  isSaved: boolean;
  isMine: boolean;
  /** Present on "My Opinions" rows only. */
  topic?: { id: string; slug: string; name: string; description: string };
}

const qs = (params: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const fetchLTopics = (opts: { userId?: string; cursor?: string } = {}) =>
  apiGet<{ topics: ApiLTopic[]; nextCursor: string | null }>(`/opinions/topics${qs(opts)}`);

export const fetchSlugAvailable = (slug: string) =>
  apiGet<{ available: boolean; valid: boolean }>(`/opinions/slug-available${qs({ slug })}`);

export const createLTopic = async (payload: { slug: string; description: string; logo?: string | null }) =>
  (await apiPost<{ topic: ApiLTopic }>('/opinions/topics', payload)).topic;

export const fetchLTopic = (idOrSlug: string, opts: { cursor?: string; focus?: string } = {}) =>
  apiGet<{ topic: ApiLTopic; opinions: ApiOpinion[]; nextCursor: string | null; focus: ApiOpinion | null }>(
    `/opinions/topics/${encodeURIComponent(idOrSlug)}${qs(opts)}`,
  );

/** Creator only (403 otherwise). Removes the topic and every opinion in it. */
export const deleteLTopic = (idOrSlug: string) => apiDelete(`/opinions/topics/${encodeURIComponent(idOrSlug)}`);

export const saveLTopic = (id: string, saved: boolean) =>
  apiPost<{ saved: boolean }>(`/opinions/topics/${encodeURIComponent(id)}/save`, { saved });

export const postOpinion = async (topicId: string, text: string, avatarSeed: string) =>
  (
    await apiPost<{ opinion: ApiOpinion }>(`/opinions/topics/${encodeURIComponent(topicId)}/opinions`, {
      text,
      avatarSeed,
    })
  ).opinion;

export const fetchMyOpinions = (cursor?: string) =>
  apiGet<{ opinionId: string; handle: string; opinions: ApiOpinion[]; nextCursor: string | null }>(
    `/opinions/me${qs({ cursor })}`,
  );

/** The Saved page's Opinions tab; opinions carry `topic`. */
export const fetchSavedOpinions = () =>
  apiGet<{ topics: ApiLTopic[]; opinions: ApiOpinion[] }>('/opinions/saved');

export const voteOpinion = async (id: string, dir: 'up' | 'down' | null) =>
  (await apiPost<{ opinion: ApiOpinion }>(`/opinions/${encodeURIComponent(id)}/vote`, { dir })).opinion;

export const saveOpinion = (id: string, saved: boolean) =>
  apiPost<{ saved: boolean }>(`/opinions/${encodeURIComponent(id)}/save`, { saved });

export const recordOpinionViews = (body: { topicIds: string[]; opinionIds: string[] }) =>
  apiPost<{ topics: Record<string, number>; opinions: Record<string, number> }>('/opinions/views', body);

export const deleteOpinion = (id: string) => apiDelete(`/opinions/${encodeURIComponent(id)}`);

export const reportOpinion = (id: string, reason: string) =>
  apiPost(`/opinions/${encodeURIComponent(id)}/report`, { reason });
