import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'me' }, isAuthenticated: true }),
}));
vi.mock('@/lib/api/posts', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/posts')>();
  return { ...actual, fetchFeed: vi.fn(), fetchNewPostsSummary: vi.fn() };
});

import { fetchFeed, fetchNewPostsSummary, type PostPage } from '@/lib/api/posts';
import type { Post } from '@/lib/index';
import { PostDistributionProvider, usePostDistribution } from './PostDistributionContext';

const post = (id: string): Post =>
  ({ id, userId: 'u', content: id, likes: 0, comments: 0, shares: 0, reposts: 0, timestamp: '2026-10-03T00:00:00Z', isThreadHead: true }) as Post;
const page = (ids: string[], servedAt?: number): PostPage => ({
  posts: ids.map(post),
  nextCursor: null,
  ...(servedAt !== undefined ? { servedAt } : {}),
});

const wrapper = ({ children }: { children: ReactNode }) => <PostDistributionProvider>{children}</PostDistributionProvider>;

async function mountWith(first: PostPage) {
  vi.mocked(fetchFeed).mockResolvedValueOnce(first);
  const hook = renderHook(() => usePostDistribution(), { wrapper });
  await waitFor(() => expect(hook.result.current.posts.length).toBe(first.posts.length));
  return hook;
}

beforeEach(() => {
  vi.mocked(fetchFeed).mockReset();
  vi.mocked(fetchNewPostsSummary).mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('feed batch + "N new posts"', () => {
  it('keeps the server order of the batch', async () => {
    const { result } = await mountWith(page(['followed', 'trending', 'random1', 'random2'], 1000));
    expect(result.current.posts.map((p) => p.id)).toEqual(['followed', 'trending', 'random1', 'random2']);
  });

  it('asks /feed/new with the batch servedAt and exposes the count and authors', async () => {
    const { result } = await mountWith(page(['a'], 1234));
    const authors = [{ id: 'u1', name: 'One', username: 'one', avatar: null }];
    vi.mocked(fetchNewPostsSummary).mockResolvedValueOnce({ count: 4, authors });
    await act(() => result.current.checkNewPosts());
    expect(fetchNewPostsSummary).toHaveBeenCalledWith(1234);
    expect(result.current.newPosts).toEqual({ count: 4, authors });
  });

  it('the pill refresh asks /feed?since=<servedAt>, shows the new batch and clears the count', async () => {
    const { result } = await mountWith(page(['old1', 'old2'], 1000));
    vi.mocked(fetchNewPostsSummary).mockResolvedValueOnce({ count: 2, authors: [] });
    await act(() => result.current.checkNewPosts());
    expect(result.current.newPosts.count).toBe(2);

    vi.mocked(fetchFeed).mockResolvedValueOnce(page(['new2', 'new1', 'other'], 2000));
    let ok = false;
    await act(async () => {
      ok = await result.current.showNewPosts();
    });
    expect(ok).toBe(true);
    expect(fetchFeed).toHaveBeenLastCalledWith({ limit: 20, since: 1000 });
    expect(result.current.posts.map((p) => p.id)).toEqual(['new2', 'new1', 'other']);
    expect(result.current.newPosts.count).toBe(0);

    // The next check is about the NEW batch.
    vi.mocked(fetchNewPostsSummary).mockResolvedValueOnce({ count: 0, authors: [] });
    await act(() => result.current.checkNewPosts());
    expect(fetchNewPostsSummary).toHaveBeenLastCalledWith(2000);
  });

  it('a failed pill refresh keeps the old feed and the count', async () => {
    const { result } = await mountWith(page(['old'], 1000));
    vi.mocked(fetchNewPostsSummary).mockResolvedValueOnce({ count: 3, authors: [] });
    await act(() => result.current.checkNewPosts());
    vi.mocked(fetchFeed).mockRejectedValueOnce(new Error('offline'));
    let ok = true;
    await act(async () => {
      ok = await result.current.showNewPosts();
    });
    expect(ok).toBe(false);
    expect(result.current.posts.map((p) => p.id)).toEqual(['old']);
    expect(result.current.newPosts.count).toBe(3);
  });

  it('minDurationMs keeps the old feed on screen until the indicator has been seen', async () => {
    const { result } = await mountWith(page(['old'], 1000));
    vi.useFakeTimers();
    vi.mocked(fetchFeed).mockResolvedValueOnce(page(['new'], 2000));
    let done = false;
    act(() => {
      void result.current.refreshPosts({ minDurationMs: 800 }).then(() => (done = true));
    });
    await act(() => vi.advanceTimersByTimeAsync(700));
    expect(result.current.posts.map((p) => p.id)).toEqual(['old']);
    expect(done).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(done).toBe(true);
    expect(result.current.posts.map((p) => p.id)).toEqual(['new']);
  });

  it('ignores a count that arrives after a newer batch was served', async () => {
    const { result } = await mountWith(page(['old'], 1000));
    let answer!: (v: { count: number; authors: [] }) => void;
    vi.mocked(fetchNewPostsSummary).mockReturnValueOnce(new Promise((r) => (answer = r)));
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.checkNewPosts();
    });
    vi.mocked(fetchFeed).mockResolvedValueOnce(page(['new'], 2000));
    await act(() => result.current.refreshPosts().then(() => undefined));
    await act(async () => {
      answer({ count: 9, authors: [] });
      await pending;
    });
    expect(result.current.newPosts.count).toBe(0);
  });

  it('never asks when the server sent no servedAt (a server without the pill)', async () => {
    const { result } = await mountWith(page(['a']));
    await act(() => result.current.checkNewPosts());
    expect(fetchNewPostsSummary).not.toHaveBeenCalled();
  });
});
