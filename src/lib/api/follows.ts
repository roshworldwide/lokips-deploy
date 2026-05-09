import { apiDelete, apiPost } from '@/lib/apiClient';

/**
 * Follow request flow placeholders.
 * The Fastify backend doesn't yet support pending follow requests (Phase 4
 * deferred item). These shapes are kept for compile-compat with the frontend
 * UI; the helpers throw if called. Re-implement the backend route handlers
 * to revive the feature.
 */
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
  await apiPost<{ ok: true }>(`/follows/${encodeURIComponent(userId)}`);
  return { status: 'accepted' };
}

export async function unfollowUserApi(userId: string): Promise<void> {
  await apiDelete<{ ok: true }>(`/follows/${encodeURIComponent(userId)}`);
}

export async function acceptFollowRequest(_followerId: string): Promise<void> {
  throw new Error('Follow requests are not yet supported by the local backend');
}

export async function declineFollowRequest(_followerId: string): Promise<void> {
  throw new Error('Follow requests are not yet supported by the local backend');
}

export async function fetchPendingFollowRequests(): Promise<FollowRequester[]> {
  return [];
}

export async function isFollowerOf(_viewerId: string, _targetId: string): Promise<boolean> {
  return false;
}
