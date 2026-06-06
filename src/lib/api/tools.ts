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
  isLiked: boolean;
  isSaved: boolean;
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
};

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
    imageUrl: t.imageUrl ?? '/placeholder-tool.png',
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

export async function fetchTools(query: ToolListQuery = {}): Promise<ApiTool[]> {
  const r = await apiGet<{ tools: ApiTool[] }>(`/tools${qs(query)}`);
  return r.tools;
}

export async function fetchTool(id: string): Promise<ApiTool> {
  const r = await apiGet<{ tool: ApiTool }>(`/tools/${encodeURIComponent(id)}`);
  return r.tool;
}

export async function createTool(payload: CreateToolPayload): Promise<ApiTool> {
  const r = await apiPost<{ tool: ApiTool }>('/tools', payload);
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

export async function fetchToolComments(id: string): Promise<ApiToolComment[]> {
  const r = await apiGet<{ comments: ApiToolComment[] }>(`/tools/${encodeURIComponent(id)}/comments`);
  return r.comments;
}

export async function postToolComment(id: string, content: string): Promise<{ id: string }> {
  return apiPost<{ id: string }>(`/tools/${encodeURIComponent(id)}/comments`, { content });
}

export async function requestCollaboration(id: string, message?: string): Promise<{ requestId: string }> {
  return apiPost<{ requestId: string }>(`/tools/${encodeURIComponent(id)}/collaborate`, { message });
}

export async function acceptCollaboration(id: string, requestId: string): Promise<{ ok: true }> {
  return apiPost(`/tools/${encodeURIComponent(id)}/collaborate/${encodeURIComponent(requestId)}/accept`);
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
