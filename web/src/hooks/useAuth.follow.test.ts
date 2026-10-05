import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { installMemoryLocalStorage } from '@/test/memoryLocalStorage';

vi.mock('@/lib/apiClient', async (orig) => {
  const actual = await orig<typeof import('@/lib/apiClient')>();
  return { ...actual, apiPost: vi.fn(), apiDelete: vi.fn(), getAuthToken: () => null };
});

// The cached signed-in user must exist before useAuth reads it at import
// (module evaluation — before any beforeAll hook would run).
installMemoryLocalStorage();
localStorage.setItem('lokips_current_user', JSON.stringify({ id: 'me', name: 'Me', username: 'me', followingList: ['x'], following: 1 }));

const { apiPost, apiDelete } = await import('@/lib/apiClient');
const { useAuth } = await import('@/hooks/useAuth');
const { followUserApi, unfollowUserApi } = await import('@/lib/api/follows');

const cached = () => JSON.parse(localStorage.getItem('lokips_current_user') ?? 'null');

describe('a follow made anywhere updates the signed-in user’s followingList (B7, P-k)', () => {
  it('follow → the list and the count gain the account, in every useAuth and in the cache', async () => {
    const { result } = renderHook(() => useAuth());
    expect(result.current.user?.followingList).toEqual(['x']);
    vi.mocked(apiPost).mockResolvedValue({ ok: true, isFollowing: true, pending: false, followers: 5 });
    let r: Awaited<ReturnType<typeof followUserApi>> | undefined;
    await act(async () => { r = await followUserApi('y'); });
    expect(r).toEqual({ status: 'accepted', isFollowing: true, pending: false, followers: 5 });
    expect(result.current.user?.followingList).toEqual(['x', 'y']);
    expect(result.current.user?.following).toBe(2);
    expect(cached().followingList).toEqual(['x', 'y']);
  });

  it('a repeated follow (already following) changes nothing — no double count', async () => {
    const { result } = renderHook(() => useAuth());
    vi.mocked(apiPost).mockResolvedValue({ ok: true, isFollowing: true, pending: false, followers: 5 });
    await act(async () => { await followUserApi('y'); });
    expect(result.current.user?.followingList).toEqual(['x', 'y']);
    expect(result.current.user?.following).toBe(2);
  });

  it('a follow REQUEST (private account) is not a follow yet', async () => {
    const { result } = renderHook(() => useAuth());
    vi.mocked(apiPost).mockResolvedValue({ ok: true, isFollowing: false, pending: true, followers: 3 });
    let r: Awaited<ReturnType<typeof followUserApi>> | undefined;
    await act(async () => { r = await followUserApi('z'); });
    expect(r?.status).toBe('pending');
    expect(result.current.user?.followingList).toEqual(['x', 'y']);
  });

  it('unfollow removes it again and hands back the server’s count', async () => {
    const { result } = renderHook(() => useAuth());
    vi.mocked(apiDelete).mockResolvedValue({ ok: true, isFollowing: false, pending: false, followers: 4 });
    let r: { followers?: number } | undefined;
    await act(async () => { r = await unfollowUserApi('y'); });
    expect(r).toEqual({ followers: 4 });
    expect(result.current.user?.followingList).toEqual(['x']);
    expect(result.current.user?.following).toBe(1);
  });

  it('an older server without `followers` still works', async () => {
    vi.mocked(apiPost).mockResolvedValue({ ok: true, isFollowing: true, pending: false });
    const r = await followUserApi('w');
    expect(r.followers).toBeUndefined();
    expect(r.isFollowing).toBe(true);
  });
});
