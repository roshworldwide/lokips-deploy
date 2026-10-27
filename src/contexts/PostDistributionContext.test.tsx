import React, { useLayoutEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import type { Post } from '@/lib/index';

type TestUser = { id: string; interests: string[]; followingList: string[] };
const asUser = (id: string): TestUser => ({ id, interests: [], followingList: [] });
// Who's signed in (null: signed out). Tests switch it and re-render.
const auth = vi.hoisted(() => ({ user: null as TestUser | null }));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: auth.user, isAuthenticated: !!auth.user }),
}));
vi.mock('@/lib/api/posts', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/posts')>();
  return { ...actual, fetchFeed: vi.fn(), logImpression: vi.fn() };
});

import { fetchFeed, logImpression, type PostPage } from '@/lib/api/posts';
import { feedImpressions, reelImpressions } from '@/lib/impressions';
import { PostDistributionProvider, usePostDistribution } from '@/contexts/PostDistributionContext';
import { useAuth } from '@/hooks/useAuth';

function post(id: string, minutesAgo: number): Post {
  return {
    id,
    userId: `author-${id}`,
    content: id,
    likes: 0,
    comments: 0,
    shares: 0,
    reposts: 0,
    impressions: 0,
    timestamp: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    isLiked: false,
    isReposted: false,
    likedBy: [],
    repostedBy: [],
    hashtags: [],
  } as Post;
}

/** 20 posts in the server's phase order — deliberately NOT newest-first. */
const FEED_A = Array.from({ length: 20 }, (_, i) => post(`a${i}`, (i * 7) % 13));
const FEED_B = [post('b0', 1), post('b1', 90), post('b2', 5)];

let ctx: ReturnType<typeof usePostDistribution>;
function Probe() {
  ctx = usePostDistribution();
  return <ol>{ctx.posts.map((p) => <li key={p.id}>{p.id}</li>)}</ol>;
}

function renderedIds(): string[] {
  return screen.queryAllByRole('listitem').map((el) => el.textContent ?? '');
}

describe('PostDistributionContext social feed', () => {
  beforeEach(() => {
    auth.user = asUser('me');
    vi.mocked(fetchFeed).mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads ONE feed of at most 20 posts, kept in the server order', async () => {
    vi.mocked(fetchFeed).mockResolvedValue({ posts: FEED_A, nextCursor: null });
    render(<PostDistributionProvider><Probe /></PostDistributionProvider>);
    await waitFor(() => expect(renderedIds()).toHaveLength(20));
    expect(renderedIds()).toEqual(FEED_A.map((p) => p.id));
    expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetchFeed)).toHaveBeenCalledWith({ limit: 20 });
    // No paging surface left on the context.
    expect('loadMore' in ctx).toBe(false);
    expect('hasMore' in ctx).toBe(false);
  });

  it('never asks for more on its own: no load-more, no polling, even if a cursor comes back', async () => {
    vi.mocked(fetchFeed).mockResolvedValue({ posts: FEED_A, nextCursor: 'older-server-cursor' });
    render(<PostDistributionProvider><Probe /></PostDistributionProvider>);
    await waitFor(() => expect(renderedIds()).toHaveLength(20));
    vi.useFakeTimers();
    act(() => {
      vi.advanceTimersByTime(5 * 60_000);
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('online'));
    });
    expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(1);
    expect(renderedIds()).toHaveLength(20);
  });

  it('refresh replaces the whole feed with a brand-new one', async () => {
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: FEED_A, nextCursor: null })
      .mockResolvedValueOnce({ posts: FEED_B, nextCursor: null });
    render(<PostDistributionProvider><Probe /></PostDistributionProvider>);
    await waitFor(() => expect(renderedIds()).toHaveLength(20));
    await act(async () => {
      await ctx.refreshPosts();
    });
    expect(renderedIds()).toEqual(['b0', 'b1', 'b2']);
    expect(vi.mocked(fetchFeed)).toHaveBeenLastCalledWith({ limit: 20 });
  });

  it("a new feed forgets that its own posts were reported as seen, so they report again when shown", async () => {
    vi.mocked(fetchFeed).mockResolvedValue({ posts: FEED_B, nextCursor: null });
    const forget = vi.spyOn(feedImpressions, 'forget');
    const reset = vi.spyOn(feedImpressions, 'reset');
    render(<PostDistributionProvider><Probe /></PostDistributionProvider>);
    await waitFor(() => expect(renderedIds()).toHaveLength(3));
    expect(forget).toHaveBeenCalledTimes(1);
    expect(forget).toHaveBeenLastCalledWith(['b0', 'b1', 'b2']);
    vi.mocked(fetchFeed).mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      await ctx.refreshPosts();
    });
    // A failed refresh keeps the feed on screen, and what was reported with it.
    expect(forget).toHaveBeenCalledTimes(1);
    await act(async () => {
      await ctx.refreshPosts();
    });
    expect(forget).toHaveBeenCalledTimes(2);
    // Never everything: posts on profiles, search… stay reported once.
    expect(reset).not.toHaveBeenCalled();
    forget.mockRestore();
    reset.mockRestore();
  });

  it("a new feed leaves posts outside it reported (a profile's cards don't count again)", async () => {
    vi.mocked(logImpression).mockResolvedValue('ok');
    feedImpressions.report('profile-post');
    feedImpressions.report('b1');
    await act(async () => {});
    vi.mocked(fetchFeed).mockResolvedValue({ posts: FEED_B, nextCursor: null });
    render(<PostDistributionProvider><Probe /></PostDistributionProvider>);
    await waitFor(() => expect(renderedIds()).toHaveLength(3));
    expect(feedImpressions.has('profile-post')).toBe(true);
    expect(feedImpressions.has('b1')).toBe(false);
  });
});

/** Every committed render: who was signed in, and the feed laid out for them. */
let commits: { viewer: string | null; ids: string[] }[] = [];
function RecordingProbe() {
  ctx = usePostDistribution();
  const viewer = useAuth().user?.id ?? null;
  const ids = ctx.posts.map((p) => p.id);
  useLayoutEffect(() => {
    commits.push({ viewer, ids });
  });
  return <ol>{ids.map((id) => <li key={id}>{id}</li>)}</ol>;
}

const laidOutFor = (viewer: string, ids: string[]) =>
  commits.some((c) => c.viewer === viewer && c.ids.some((id) => ids.includes(id)));

describe('PostDistributionContext: signing in, out, or as someone else', () => {
  const tree = () => (
    <PostDistributionProvider>
      <RecordingProbe />
    </PostDistributionProvider>
  );

  beforeEach(() => {
    auth.user = null;
    commits = [];
    vi.mocked(fetchFeed).mockReset();
    vi.mocked(logImpression).mockReset();
    vi.mocked(logImpression).mockResolvedValue('ok');
    // Module-level: start with no viewer switch left pending by another test.
    feedImpressions.viewerReady();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('signing in drops the signed-out feed in that same render, and cards hold their reports until the new feed is in', async () => {
    let resolveSignedIn: (page: PostPage) => void = () => {};
    vi.mocked(fetchFeed)
      // Fetched on /login, so it can even carry the new user's own post.
      .mockResolvedValueOnce({ posts: [post('mine', 1), post('o1', 2)], nextCursor: null })
      .mockReturnValueOnce(new Promise((r) => { resolveSignedIn = r; }));
    const { rerender } = render(tree());
    await waitFor(() => expect(renderedIds()).toEqual(['mine', 'o1']));
    feedImpressions.report('o1'); // seen while signed out
    await act(async () => {});
    expect(feedImpressions.has('o1')).toBe(true);

    auth.user = asUser('me');
    rerender(tree());
    // Empty from the first render as the new user: nothing to show (or count) meanwhile.
    expect(renderedIds()).toEqual([]);
    expect(ctx.isLoading).toBe(true);
    // What the signed-out viewer saw isn't theirs, and cards wait for their feed.
    expect(feedImpressions.has('o1')).toBe(false);
    expect(feedImpressions.isPaused()).toBe(true);

    await act(async () => {
      resolveSignedIn({ posts: [post('n1', 1), post('n2', 2)], nextCursor: null });
    });
    expect(renderedIds()).toEqual(['n1', 'n2']);
    expect(feedImpressions.isPaused()).toBe(false);
    // Never once was the signed-out feed laid out for the new user.
    expect(laidOutFor('me', ['mine', 'o1'])).toBe(false);
    expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(2);
  });

  it('a feed requested for the previous viewer that lands after the switch is dropped', async () => {
    let resolveSignedOut: (page: PostPage) => void = () => {};
    let resolveSignedIn: (page: PostPage) => void = () => {};
    vi.mocked(fetchFeed)
      .mockReturnValueOnce(new Promise((r) => { resolveSignedOut = r; }))
      .mockReturnValueOnce(new Promise((r) => { resolveSignedIn = r; }));
    const { rerender } = render(tree());
    await waitFor(() => expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(1));
    auth.user = asUser('me');
    rerender(tree());
    // The new viewer's own request, not held up by the one in flight.
    expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(2);
    await act(async () => {
      resolveSignedOut({ posts: [post('mine', 1), post('o1', 2)], nextCursor: null });
    });
    expect(renderedIds()).toEqual([]);
    expect(ctx.isLoading).toBe(true);
    expect(feedImpressions.isPaused()).toBe(true);
    await act(async () => {
      resolveSignedIn({ posts: [post('n1', 1)], nextCursor: null });
    });
    expect(renderedIds()).toEqual(['n1']);
    expect(feedImpressions.isPaused()).toBe(false);
    expect(laidOutFor('me', ['mine', 'o1'])).toBe(false);
  });

  it("cards aren't held for good when the new viewer's feed fails to load", async () => {
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: [post('o1', 2)], nextCursor: null })
      .mockRejectedValueOnce(new Error('offline'));
    const { rerender } = render(tree());
    await waitFor(() => expect(renderedIds()).toEqual(['o1']));
    auth.user = asUser('me');
    rerender(tree());
    await act(async () => {});
    expect(ctx.error).not.toBeNull();
    expect(renderedIds()).toEqual([]);
    expect(feedImpressions.isPaused()).toBe(false);
  });

  it("another account: the previous one's feed goes, and its Videos reports waiting to retry never go out as the new one", async () => {
    auth.user = asUser('a');
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: [post('a1', 1)], nextCursor: null })
      .mockResolvedValueOnce({ posts: [post('b1', 1)], nextCursor: null });
    const { rerender } = render(tree());
    await waitFor(() => expect(renderedIds()).toEqual(['a1']));
    vi.useFakeTimers();
    vi.mocked(logImpression).mockResolvedValue('retry');
    reelImpressions.report('v1', 'v1');
    await act(async () => {}); // turned away: waiting to retry, as 'a'
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(1);
    expect(reelImpressions.has('v1')).toBe(true);

    auth.user = asUser('b');
    rerender(tree());
    expect(reelImpressions.has('v1')).toBe(false);
    expect(reelImpressions.isPaused()).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(1);
    expect(renderedIds()).toEqual(['b1']);
    expect(laidOutFor('b', ['a1'])).toBe(false);
  });
});
