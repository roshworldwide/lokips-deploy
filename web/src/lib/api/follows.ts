import { apiDelete, apiGet, apiPost } from '@/lib/apiClient';

/**
 * Follow request flow. Following a private account creates a pending request
 * (held in the backend `follow_requests` table) until the owner approves it.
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

export interface FollowResult {
  /** 'pending' = a request to a private account, awaiting its approval. */
  status: 'pending' | 'accepted';
  isFollowing: boolean;
  pending: boolean;
  /**
   * The target's follower count after the call (additive, 2026-10-05). Show
   * this rather than adding one locally: a repeated follow (double tap, a
   * stale "Follow" button) must not count twice.
   */
  followers?: number;
}

/**
 * Every successful follow / unfollow is announced, whichever screen made it, so
 * the signed-in user's cached `followingList` can follow suit (`useAuth`
 * listens). It used to stay stale until the next /auth/me (debounced 30 s):
 * a refreshed profile then read "Follow" for someone just followed, and a tap
 * on it counted the follower twice (B7).
 */
export const FOLLOW_CHANGED_EVENT = 'lokips-follow-changed';

function announce(userId: string, following: boolean) {
  try {
    window.dispatchEvent(new CustomEvent(FOLLOW_CHANGED_EVENT, { detail: { userId, following } }));
  } catch {
    /* no window (tests / SSR) */
  }
}

/** POST /follows/:userId — idempotent on the server. */
export async function followUserApi(userId: string): Promise<FollowResult> {
  const res = await apiPost<{ ok: true; isFollowing: boolean; pending: boolean; followers?: number }>(
    `/follows/${encodeURIComponent(userId)}`,
  );
  const pending = !!res.pending;
  const isFollowing = !pending && res.isFollowing !== false;
  // A pending request isn't a follow yet — the list only gains real follows.
  if (isFollowing) announce(userId, true);
  return {
    status: pending ? 'pending' : 'accepted',
    isFollowing,
    pending,
    followers: typeof res.followers === 'number' ? res.followers : undefined,
  };
}

/** DELETE /follows/:userId — unfollows, and withdraws a pending request. */
export async function unfollowUserApi(userId: string): Promise<{ followers?: number }> {
  const res = await apiDelete<{ ok: true; followers?: number } | undefined>(`/follows/${encodeURIComponent(userId)}`);
  announce(userId, false);
  return { followers: typeof res?.followers === 'number' ? res.followers : undefined };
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

/**
 * Remove a FOLLOWER (the mirror of unfollow): drops `userId`'s follow of the
 * signed-in account. Works for public and private, individual and company.
 */
export async function removeFollowerApi(userId: string): Promise<void> {
  await apiDelete(`/follows/followers/${encodeURIComponent(userId)}`);
}
