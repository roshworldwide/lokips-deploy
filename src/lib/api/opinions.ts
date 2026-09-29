import { apiDelete, apiGet, apiPost } from '@/lib/apiClient';

/**
 * L.Topics and pseudonymous Opinions — `backend/src/routes/opinions.routes.ts`.
 *
 * Two shapes with deliberately opposite privacy models:
 *
 *   ApiTopic    has a `creator`. Topics are attributed and are listed on the
 *               creator's profile.
 *   ApiOpinion  has an `opinionId` — the author's stable pseudonym — and no
 *               account. The server's `publicOpinion()` serializer drops
 *               `author_id` and is the only serializer for an opinion.
 *
 * **Do not add an account field to `ApiOpinion`**, and never render an
 * `opinionId` beside a username. The pseudonym is only worth something while
 * the mapping back to an account stays server-side: the backend exposes it on
 * your own record (`selfUser`) and nowhere else, has no "opinions by user X"
 * route, and puts no opinion count on any profile response. Pair the two in the
 * UI and every opinion that account has ever written becomes attributable by
 * name — retroactively, for opinions already published.
 *
 * `isMine` is computed per-viewer against the caller's own id, so it tells
 * *you* whether you wrote something and reveals nothing to anyone else.
 *
 * The consequence for the UI: opinions never render on a profile. The only
 * surface that lists your own is "My Opinions" (`fetchMyOpinions`).
 */

export interface ApiTopicCreator {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  isVerified: boolean;
}

export interface ApiTopic {
  id: string;
  title: string;
  description: string;
  category: string | null;
  opinionsCount: number;
  createdAt: number;
  /** Null only if the creator's account was removed mid-flight. */
  creator: ApiTopicCreator | null;
}

export interface ApiOpinion {
  id: string;
  topicId: string;
  body: string;
  agreeCount: number;
  disagreeCount: number;
  createdAt: number;
  /**
   * The author's Opinion ID — `opinion` + 6 alphanumerics. Stable per account
   * and public, so two opinions sharing a value came from the same person.
   * It is a pseudonym, not an identity: nothing here resolves it to a profile,
   * and nothing in the UI may render it next to one.
   */
  opinionId: string | null;
  /** Viewer-relative: did *this* caller write it. Never an author identity. */
  isMine: boolean;
  /** The viewer's own vote, if any. */
  myVote: -1 | 1 | null;
}

/** An opinion on the "My Opinions" page, which also carries its topic's title. */
export interface ApiMyOpinion extends ApiOpinion {
  topicTitle: string;
}

export interface CreateTopicPayload {
  title: string;
  description?: string;
  category?: string;
}

export interface TopicListQuery {
  /** A *username*, not an id — the profile passes the handle from the URL. */
  creator?: string;
  q?: string;
  limit?: number;
}

export async function fetchTopics(query: TopicListQuery = {}): Promise<ApiTopic[]> {
  const params = new URLSearchParams();
  if (query.creator) params.set('creator', query.creator);
  if (query.q) params.set('q', query.q);
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const r = await apiGet<{ topics: ApiTopic[] }>(`/topics${qs ? `?${qs}` : ''}`);
  return r.topics;
}

export async function fetchTopic(id: string): Promise<ApiTopic> {
  const r = await apiGet<{ topic: ApiTopic }>(`/topics/${encodeURIComponent(id)}`);
  return r.topic;
}

export async function createTopic(payload: CreateTopicPayload): Promise<ApiTopic> {
  const r = await apiPost<{ topic: ApiTopic }>('/topics', payload);
  return r.topic;
}

/** Creator-only on the server; a non-creator gets a 403. */
export async function deleteTopic(id: string): Promise<void> {
  await apiDelete<{ deleted: true }>(`/topics/${encodeURIComponent(id)}`);
}

export async function fetchTopicOpinions(topicId: string, limit = 50): Promise<ApiOpinion[]> {
  const r = await apiGet<{ opinions: ApiOpinion[] }>(
    `/topics/${encodeURIComponent(topicId)}/opinions?limit=${limit}`,
  );
  return r.opinions;
}

export async function createOpinion(topicId: string, body: string): Promise<ApiOpinion> {
  const r = await apiPost<{ opinion: ApiOpinion }>(`/topics/${encodeURIComponent(topicId)}/opinions`, { body });
  return r.opinion;
}

/**
 * The caller's own opinions. The only way to reach them — gated to the caller
 * by `requireUser` on the server. Backs the "My Opinions" tab.
 */
export async function fetchMyOpinions(limit = 50): Promise<ApiMyOpinion[]> {
  const r = await apiGet<{ opinions: ApiMyOpinion[] }>(`/opinions/mine?limit=${limit}`);
  return r.opinions;
}

/**
 * Agree (`1`) or disagree (`-1`). Sending the value already recorded withdraws
 * the vote, so the server's returned `myVote` can be `null` — trust the
 * response rather than assuming the value you sent stuck.
 */
export async function voteOpinion(id: string, value: 1 | -1): Promise<ApiOpinion> {
  const r = await apiPost<{ opinion: ApiOpinion }>(`/opinions/${encodeURIComponent(id)}/vote`, { value });
  return r.opinion;
}

/** Author-only on the server; a non-author gets a flat 403 with no author hint. */
export async function deleteOpinion(id: string): Promise<void> {
  await apiDelete<{ deleted: true }>(`/opinions/${encodeURIComponent(id)}`);
}
