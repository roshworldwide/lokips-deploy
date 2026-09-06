import { track } from '@/lib/analytics/analytics';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/apiClient';
import type { AITool } from '@/lib/index';

export interface ApiTool {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  category: string | null;
  imageUrl: string | null;
  websiteUrl: string | null;
  priceInr: number;
  isPublished: boolean;
  tags: string[];
  sellerId: string;
  publisherName: string | null;
  publisherHandle: string | null;
  publisherAvatar: string | null;
  likesCount: number;
  savesCount: number;
  commentsCount: number;
  /** Accepted collaborators (migration 024 batch). */
  collaboratorsCount?: number;
  /** Tool views — recorded via POST /tools/:id/view. */
  viewsCount?: number;
  isLiked: boolean;
  isSaved: boolean;
  /** Viewer's own collaboration request state: none | pending | accepted | rejected. */
  myCollaborationStatus?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ApiToolComment {
  id: string;
  content: string;
  createdAt: number;
  author: { id: string; name: string; username: string; avatar: string | null };
}

export interface CreateToolPayload {
  name: string;
  tagline?: string;
  description?: string;
  category?: string;
  image?: string | null;
  websiteUrl?: string | null;
  priceInr?: number;
  isPublished?: boolean;
  tags?: string[];
}

export type UpdateToolPayload = Partial<CreateToolPayload>;

// Object-literal type (not interface) so it carries an implicit string index
// signature and is assignable to the `qs()` Record<string, …> param below.
export type ToolListQuery = {
  q?: string;
  category?: string;
  ownerId?: string;
  limit?: number;
  /** Opaque base64url cursor from a previous page's `nextCursor`. */
  cursor?: string;
};

/** Server-generated (OpenAI) search answer; null when the LLM layer is off. */
export interface SearchAnswer {
  title: string;
  content: string;
}

export interface GuidanceStep {
  title: string;
  body: string;
}

/**
 * Category-aware structured insight: the query was classified (single tool
 * category vs a multi-category workflow), real tools were fetched per
 * category, and the model wrote an AI Insight + step-by-step Guidance.
 */
export interface AiInsightMeta {
  insight: string;
  guidance: GuidanceStep[];
  /** Standout tool names, drawn only from the tools in this response. */
  recommendedTools: string[];
  /** Category groups; toolIds reference entries in the response's tools. */
  sections: { category: string; toolIds: string[] }[];
}

/** A single page of the cursor-paginated `GET /tools` response. */
export interface ToolsPage {
  tools: ApiTool[];
  /** Pass back as `?cursor=` to fetch the next page; null when exhausted. */
  nextCursor: string | null;
  /** Set when the backend spell-corrected the query ("showing results for…"). */
  correctedQuery?: string | null;
  /** LLM-written answer for the query, when the backend has it enabled. */
  answer?: SearchAnswer | null;
  /** Structured category-aware insight (supersedes `answer` when present). */
  aiInsight?: AiInsightMeta | null;
}

export function adaptApiTool(t: ApiTool): AITool {
  return {
    id: t.id,
    name: t.name,
    tagline: t.tagline,
    description: t.description,
    category: (t.category as AITool['category']) ?? 'Other',
    price: t.priceInr === 0 ? 'free' : t.priceInr,
    sellerId: t.sellerId,
    publisherId: t.sellerId,
    publisherName: t.publisherName ?? undefined,
    publisherHandle: t.publisherHandle ?? undefined,
    publisherAvatar: t.publisherAvatar,
    rating: 0,
    commentsCount: t.commentsCount,
    likesCount: t.likesCount,
    sharesCount: 0,
    tags: t.tags,
    hashtags: t.tags.map((tag) => `#${tag}`),
    type: 'Tools',
    imageUrl: t.imageUrl ?? '/placeholder.svg',
    allowMessages: true,
    publishedAt: new Date(t.createdAt).toISOString(),
    version: '1.0',
    websiteUrl: t.websiteUrl ?? undefined,
    ...(t as unknown as AITool),
  };
}

function qs(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/**
 * Fetch a single cursor-paginated page of tools. Returns both the tools and the
 * `nextCursor` (null when there are no more pages). Prefer this over
 * {@link fetchTools} anywhere infinite pagination is wired.
 */
export async function fetchToolsPage(query: ToolListQuery = {}): Promise<ToolsPage> {
  const r = await apiGet<{
    tools: ApiTool[];
    nextCursor?: string | null;
    searchMeta?: { correctedQuery: string | null; answer?: SearchAnswer | null; aiInsight?: AiInsightMeta | null };
  }>(`/tools${qs(query)}`);
  return {
    tools: r.tools ?? [],
    nextCursor: r.nextCursor ?? null,
    correctedQuery: r.searchMeta?.correctedQuery ?? null,
    answer: r.searchMeta?.answer ?? null,
    aiInsight: r.searchMeta?.aiInsight ?? null,
  };
}

/**
 * Fetch just the first page's tools array. Kept for callers that only want a
 * bounded, single-page list (e.g. an owner's tools). For the full paginated
 * list use {@link fetchToolsPage} + its `nextCursor`.
 */
export async function fetchTools(query: ToolListQuery = {}): Promise<ApiTool[]> {
  const { tools } = await fetchToolsPage(query);
  return tools;
}

/** GET /tools/saved — tools the viewer has bookmarked, newest save first. */
export async function fetchSavedTools(): Promise<ApiTool[]> {
  const r = await apiGet<{ tools: ApiTool[] }>('/tools/saved');
  return r.tools ?? [];
}

export async function fetchTool(id: string): Promise<ApiTool> {
  const r = await apiGet<{ tool: ApiTool }>(`/tools/${encodeURIComponent(id)}`);
  return r.tool;
}

export async function createTool(payload: CreateToolPayload): Promise<ApiTool> {
  const r = await apiPost<{ tool: ApiTool }>('/tools', payload);
  track('wn_tool_uploaded', {
    visibility: payload.isPublished ? 'network' : 'private',
    size_mb: 0,
  });
  return r.tool;
}

export async function updateTool(id: string, payload: UpdateToolPayload): Promise<ApiTool> {
  const r = await apiPatch<{ tool: ApiTool }>(`/tools/${encodeURIComponent(id)}`, payload);
  return r.tool;
}

export async function deleteTool(id: string): Promise<void> {
  await apiDelete<{ ok: true }>(`/tools/${encodeURIComponent(id)}`);
}

export async function likeTool(id: string): Promise<void> {
  await apiPost<{ isLiked: boolean }>(`/tools/${encodeURIComponent(id)}/like`);
}

export async function unlikeTool(id: string): Promise<void> {
  await apiDelete<{ isLiked: boolean }>(`/tools/${encodeURIComponent(id)}/like`);
}

export async function saveTool(id: string): Promise<void> {
  await apiPost<{ isSaved: boolean }>(`/tools/${encodeURIComponent(id)}/save`);
}

export async function unsaveTool(id: string): Promise<void> {
  await apiDelete<{ isSaved: boolean }>(`/tools/${encodeURIComponent(id)}/save`);
}

/** Record a view; returns the fresh count. Server dedups per viewer per hour. */
export async function recordToolView(id: string): Promise<number | undefined> {
  const r = await apiPost<{ ok: true; viewsCount: number }>(`/tools/${encodeURIComponent(id)}/view`);
  track('wn_tool_opened', { tool_id: id });
  return r?.viewsCount;
}

export interface ToolCollaborator {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  acceptedAt: number;
}

/** Accepted collaborators on a tool — powers the detail page's Collaborators tab. */
export async function fetchToolCollaborators(id: string): Promise<ToolCollaborator[]> {
  const r = await apiGet<{ collaborators: ToolCollaborator[] }>(`/tools/${encodeURIComponent(id)}/collaborators`);
  return r.collaborators ?? [];
}

export async function fetchToolComments(id: string): Promise<ApiToolComment[]> {
  const r = await apiGet<{ comments: ApiToolComment[] }>(`/tools/${encodeURIComponent(id)}/comments`);
  return r.comments;
}

export async function postToolComment(id: string, content: string): Promise<{ id: string }> {
  return apiPost<{ id: string }>(`/tools/${encodeURIComponent(id)}/comments`, { content });
}

export async function requestCollaboration(id: string, message?: string): Promise<{ requestId: string }> {
  const res = await apiPost<{ requestId: string }>(
    `/tools/${encodeURIComponent(id)}/collaborate`, { message },
  );
  // target_user_id is the tool owner, which this call does not carry; the
  // server knows it from tool_id, so it is left off rather than sent empty.
  track('wn_collaboration_requested', { tool_id: id });
  return res;
}

export async function acceptCollaboration(id: string, requestId: string): Promise<{ ok: true }> {
  const res = await apiPost<{ ok: true }>(
    `/tools/${encodeURIComponent(id)}/collaborate/${encodeURIComponent(requestId)}/accept`,
  );
  track('wn_collaboration_accepted', { tool_id: id });
  return res;
}

export async function rejectCollaboration(id: string, requestId: string): Promise<{ ok: true }> {
  return apiPost(`/tools/${encodeURIComponent(id)}/collaborate/${encodeURIComponent(requestId)}/reject`);
}

export interface ApiToolVersion {
  id: string;
  toolId: string;
  uploaderId: string;
  version: string;
  notes: string | null;
  fileUrl: string | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  respondedAt: number | null;
  uploaderName: string | null;
  uploaderHandle: string | null;
  uploaderAvatar: string | null;
}

export async function fetchToolVersions(id: string): Promise<ApiToolVersion[]> {
  const r = await apiGet<{ versions: ApiToolVersion[] }>(`/tools/${encodeURIComponent(id)}/versions`);
  track('wn_library_opened', { tool_id: id });
  return r.versions;
}

export async function createToolVersion(
  id: string,
  payload: { version: string; notes?: string; fileUrl?: string },
): Promise<ApiToolVersion> {
  const r = await apiPost<{ version: ApiToolVersion }>(`/tools/${encodeURIComponent(id)}/versions`, payload);
  return r.version;
}

export async function approveToolVersion(id: string, versionId: string): Promise<ApiToolVersion> {
  const r = await apiPost<{ version: ApiToolVersion }>(
    `/tools/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/approve`,
  );
  return r.version;
}

export async function rejectToolVersion(id: string, versionId: string): Promise<ApiToolVersion> {
  const r = await apiPost<{ version: ApiToolVersion }>(
    `/tools/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/reject`,
  );
  return r.version;
}

export interface ApiCollaborationRequest {
  requestId: string;
  toolId: string;
  toolName: string;
  message: string | null;
  createdAt: number;
  requester: { id: string; name: string; username: string; avatar: string | null };
}

export interface ApiToolCollaborator {
  requestId: string;
  userId: string;
  userName: string;
  userHandle: string;
  userAvatar: string | null;
}

export interface MyCollaborations {
  /** Pending collaboration requests for tools the viewer owns. */
  incoming: ApiCollaborationRequest[];
  /** Tools the viewer is an accepted collaborator on. */
  collaborating: ApiTool[];
  /** Accepted collaborators on each tool the viewer owns, keyed by toolId. */
  collaboratorsByTool: Record<string, ApiToolCollaborator[]>;
}

export async function fetchMyCollaborations(): Promise<MyCollaborations> {
  return apiGet<MyCollaborations>('/tools/collaborations/me');
}
