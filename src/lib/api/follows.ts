import { track } from '@/lib/analytics/analytics';
import { apiDelete, apiGet, apiPost } from '@/lib/apiClient';

export interface FollowRequester {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  bio: string;
  isVerified: boolean;
  requestedAt: number;
}

export async function followUserApi(userId: string): Promise<{ status: 'pending' | 'accepted' }> {
  const res = await apiPost<{ ok: true; isFollowing: boolean; pending: boolean }>(`/follows/${encodeURIComponent(userId)}`);
  track('user_followed', { target_user_id: userId });
  return { status: res.pending ? 'pending' : 'accepted' };
}

export async function unfollowUserApi(userId: string): Promise<void> {
  await apiDelete<{ ok: true }>(`/follows/${encodeURIComponent(userId)}`);
  track('user_unfollowed', { target_user_id: userId });
}

export async function acceptFollowRequest(followerId: string): Promise<void> {
  await apiPost<{ ok: true }>(`/follows/${encodeURIComponent(followerId)}/accept`);
}

export async function declineFollowRequest(followerId: string): Promise<void> {
  await apiPost<{ ok: true }>(`/follows/${encodeURIComponent(followerId)}/decline`);
}

export async function fetchPendingFollowRequests(): Promise<FollowRequester[]> {
  const res = await apiGet<{ requests: FollowRequester[] }>(`/follows/requests`);
  return res.requests ?? [];
}

export async function isFollowerOf(_viewerId: string, _targetId: string): Promise<boolean> {
  return false;
}

export async function removeFollowerApi(userId: string): Promise<void> {
  await apiDelete(`/follows/followers/${encodeURIComponent(userId)}`);
}
