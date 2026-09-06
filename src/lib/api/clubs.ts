import { track } from '@/lib/analytics/analytics';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/apiClient';
import { adaptApiPost, type ApiPost } from './posts';
import type { Post } from '@/lib/index';

export interface ApiClub {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string | null;
  isPrivate: boolean;
  requiresApproval: boolean;
  avatar: string | null;
  banner: string | null;
  activityLevel: 'high' | 'medium' | 'low';
  isVerified: boolean;
  ownerId: string;
  adminIds: string[];
  tags: string[];
  memberCount: number;
  isJoined: boolean;
  /**
   * The viewer's relationship to this club:
   * - 'pending'  — requested to join, awaiting owner/admin approval
   * - 'active'   — member
   * - 'declined' — request was denied (joining again re-requests)
   * - null       — no relationship
   */
  memberStatus: 'pending' | 'active' | 'declined' | null;
  createdAt: number;
}

export interface ApiClubMember {
  user: { id: string; name: string; username: string; avatar: string | null };
  role: string;
  status: string;
  joinedAt: number;
}

export interface CreateClubPayload {
  name: string;
  description?: string;
  category?: string;
  isPrivate?: boolean;
  requiresApproval?: boolean;
  avatar?: string | null;
  banner?: string | null;
  tags?: string[];
}

export type UpdateClubPayload = Partial<CreateClubPayload>;

export interface ClubListQuery {
  category?: string;
  q?: string;
  limit?: number;
}

export async function fetchClubs(query: ClubListQuery = {}): Promise<ApiClub[]> {
  const params = new URLSearchParams();
  if (query.category) params.set('category', query.category);
  if (query.q) params.set('q', query.q);
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const r = await apiGet<{ clubs: ApiClub[] }>(`/clubs${qs ? `?${qs}` : ''}`);
  return r.clubs;
}

export async function fetchClub(id: string): Promise<ApiClub> {
  const r = await apiGet<{ club: ApiClub }>(`/clubs/${encodeURIComponent(id)}`);
  return r.club;
}

export async function createClub(payload: CreateClubPayload): Promise<ApiClub> {
  const r = await apiPost<{ club: ApiClub }>('/clubs', payload);
  return r.club;
}

export async function updateClub(id: string, payload: UpdateClubPayload): Promise<ApiClub> {
  const r = await apiPatch<{ club: ApiClub }>(`/clubs/${encodeURIComponent(id)}`, payload);
  return r.club;
}

export async function joinClub(id: string): Promise<{ status: 'pending' | 'active' }> {
  const res = await apiPost<{ status: 'pending' | 'active' }>(`/clubs/${encodeURIComponent(id)}/join`);
  // After the server confirms — a rejected join is not a join.
  track('club_joined', { club_id: id });
  return res;
}

export async function leaveClub(id: string): Promise<void> {
  await apiPost<{ ok: true }>(`/clubs/${encodeURIComponent(id)}/leave`);
}

export interface ClubMembersResponse {
  /** Active members only (server-filtered). */
  members: ApiClubMember[];
  /** Pending join requests — present only when the viewer is owner/admin. */
  pending: ApiClubMember[];
}

export async function fetchClubMembers(id: string): Promise<ClubMembersResponse> {
  const r = await apiGet<{ members: ApiClubMember[]; pending?: ApiClubMember[] }>(
    `/clubs/${encodeURIComponent(id)}/members`,
  );
  return { members: r.members ?? [], pending: r.pending ?? [] };
}

export async function fetchClubPosts(id: string): Promise<Post[]> {
  const r = await apiGet<{ posts: ApiPost[] }>(`/clubs/${encodeURIComponent(id)}/posts`);
  return r.posts.map(adaptApiPost);
}

export async function approveMember(clubId: string, userId: string): Promise<void> {
  await apiPost<{ ok: true }>(`/clubs/${encodeURIComponent(clubId)}/members/${encodeURIComponent(userId)}/approve`);
}

/** Deny a pending join request — sets the requester's status to 'declined'. */
export async function denyMember(clubId: string, userId: string): Promise<void> {
  await apiPost<{ ok: true }>(`/clubs/${encodeURIComponent(clubId)}/members/${encodeURIComponent(userId)}/deny`);
}

export async function promoteToAdmin(clubId: string, userId: string): Promise<void> {
  await apiPost<{ ok: true }>(`/clubs/${encodeURIComponent(clubId)}/members/${encodeURIComponent(userId)}/admin`);
}

export async function reportClubPost(clubId: string, postId: string, reason?: string): Promise<void> {
  await apiPost<{ ok: true }>(`/clubs/${encodeURIComponent(clubId)}/posts/${encodeURIComponent(postId)}/report`, { reason });
  track('report_submitted', { target_type: 'club_post', reason: reason ?? 'unspecified' });
}

// Helper not used after the revert (was needed for Supabase circular import workaround)
export const acceptClubMember = approveMember;
