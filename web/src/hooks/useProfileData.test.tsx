import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('@/lib/api/users', () => ({ fetchUserProfile: vi.fn() }));
vi.mock('@/lib/api/posts', () => ({ fetchPostsByUser: vi.fn(() => Promise.resolve({ posts: [], nextCursor: null })) }));
vi.mock('@/lib/api/follows', () => ({ followUserApi: vi.fn(), unfollowUserApi: vi.fn() }));

import { fetchUserProfile, type ProfileResponse } from '@/lib/api/users';
import { followUserApi, unfollowUserApi } from '@/lib/api/follows';
import type { User } from '@/lib/index';
import { useProfileData } from './useProfileData';

const BOB_ID = 'u_bob';
function profile(over: Partial<ProfileResponse> = {}, user: Record<string, unknown> = {}): ProfileResponse {
  return {
    user: { id: BOB_ID, name: 'Bob', username: 'bob', followers: 7, following: 2, isPrivate: false, ...user } as never,
    hasBlockedYou: false,
    isLocked: false,
    ...over,
  };
}
const me = (followingList: string[]): User => ({ id: 'me', name: 'Me', username: 'me', followingList } as unknown as User);

beforeEach(() => {
  vi.mocked(fetchUserProfile).mockReset();
  vi.mocked(followUserApi).mockReset();
  vi.mocked(unfollowUserApi).mockReset();
});

async function load(res: ProfileResponse, viewer = me([])) {
  vi.mocked(fetchUserProfile).mockResolvedValue(res);
  const hook = renderHook(({ u }) => useProfileData('bob', u), { initialProps: { u: viewer } });
  await waitFor(() => expect(hook.result.current.profileUser).not.toBeNull());
  return hook;
}

describe('profile follow state (B7, P-k)', () => {
  it('takes "Following" from the server even when the cached followingList is stale', async () => {
    const { result, rerender } = await load(profile({ isFollowing: true }), me([]));
    expect(result.current.isFollowing).toBe(true);
    expect(result.current.followersCount).toBe(7);
    // A fresh /auth/me with the same (stale) membership must not flip it back.
    rerender({ u: me([]) });
    expect(result.current.isFollowing).toBe(true);
  });

  it('falls back to the followingList on a server without the field, and follows its changes', async () => {
    const { result, rerender } = await load(profile(), me([]));
    expect(result.current.isFollowing).toBe(false);
    rerender({ u: me([BOB_ID]) });
    expect(result.current.isFollowing).toBe(true);
    rerender({ u: me([]) });
    expect(result.current.isFollowing).toBe(false);
  });

  it('follow: the count is the server’s, never +1 on top of it', async () => {
    vi.mocked(followUserApi).mockResolvedValue({ status: 'accepted', isFollowing: true, pending: false, followers: 8 });
    const { result } = await load(profile({ isFollowing: false }));
    act(() => result.current.handleFollow());
    expect(result.current.isFollowing).toBe(true);
    await waitFor(() => expect(result.current.followPending).toBe(false));
    expect(result.current.followersCount).toBe(8);
  });

  it('a private account: "Requested", no +1 — and the request survives a refresh', async () => {
    vi.mocked(followUserApi).mockResolvedValue({ status: 'pending', isFollowing: false, pending: true, followers: 7 });
    const { result, unmount } = await load(profile({ isLocked: true, isFollowing: false }, { isPrivate: true }));
    act(() => result.current.handleFollow());
    expect(result.current.isRequested).toBe(true);
    await waitFor(() => expect(result.current.followPending).toBe(false));
    expect(result.current.isRequested).toBe(true);
    expect(result.current.isFollowing).toBe(false);
    expect(result.current.followersCount).toBe(7);
    unmount();

    const again = await load(profile({ isLocked: true, isFollowing: false, isFollowRequested: true }, { isPrivate: true }));
    expect(again.result.current.isRequested).toBe(true);
  });

  it('tapping "Requested" withdraws the request', async () => {
    vi.mocked(unfollowUserApi).mockResolvedValue({ followers: 7 });
    const { result } = await load(profile({ isLocked: true, isFollowRequested: true }, { isPrivate: true }));
    act(() => result.current.handleFollow());
    expect(result.current.isRequested).toBe(false);
    await waitFor(() => expect(result.current.followPending).toBe(false));
    expect(unfollowUserApi).toHaveBeenCalledWith(BOB_ID);
    expect(followUserApi).not.toHaveBeenCalled();
    expect(result.current.followersCount).toBe(7);
  });

  it('unfollow takes the server’s count; an older server gets a single -1', async () => {
    vi.mocked(unfollowUserApi).mockResolvedValueOnce({ followers: 6 }).mockResolvedValueOnce({});
    const { result } = await load(profile({ isFollowing: true }));
    act(() => result.current.handleFollow());
    await waitFor(() => expect(result.current.followPending).toBe(false));
    expect(result.current.isFollowing).toBe(false);
    expect(result.current.followersCount).toBe(6);

    vi.mocked(followUserApi).mockResolvedValue({ status: 'accepted', isFollowing: true, pending: false });
    act(() => result.current.handleFollow());
    await waitFor(() => expect(result.current.followPending).toBe(false));
    expect(result.current.followersCount).toBe(7);
    act(() => result.current.handleFollow());
    await waitFor(() => expect(result.current.followPending).toBe(false));
    expect(result.current.followersCount).toBe(6);
  });

  it('a failed follow puts the button back', async () => {
    vi.mocked(followUserApi).mockRejectedValue(new Error('offline'));
    const { result } = await load(profile({ isFollowing: false }));
    act(() => result.current.handleFollow());
    await waitFor(() => expect(result.current.followPending).toBe(false));
    expect(result.current.isFollowing).toBe(false);
    expect(result.current.followersCount).toBe(7);
  });
});
