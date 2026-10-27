import React from 'react';
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { Post } from '@/lib/index';

const feed = vi.hoisted(() => ({
  posts: [] as Post[],
  refreshPosts: vi.fn(() => Promise.resolve()),
  refreshSocialFeed: vi.fn(() => Promise.resolve()),
  notOnboarded: false,
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/contexts/PostDistributionContext', () => {
  const noop = () => {};
  const value: Record<string, unknown> = {
    get posts() {
      return feed.posts;
    },
    getPostsForUser: noop,
    getPersonalizedFeed: noop,
    addPost: noop,
    updatePost: noop,
    trendingHashtags: [],
    trendingKeywords: [],
    userProfile: null,
    needsOnboarding: () => feed.notOnboarded,
    resetOnboarding: noop,
    isLoading: false,
    isRefreshing: false,
    error: null,
    isOffline: false,
    refreshPosts: feed.refreshPosts,
  };
  return { usePostDistribution: () => value };
});
vi.mock('@/contexts/RefreshContext', () => ({
  useRefresh: () => ({ refreshSocialFeed: feed.refreshSocialFeed, isSocialRefreshing: false, postsVersion: 0 }),
}));
vi.mock('@/components/Cards', () => ({
  PostCard: ({ post }: { post: Post }) => <div data-testid="post">{post.id}</div>,
}));
vi.mock('@/components/RefreshableContent', () => ({
  RefreshableContent: ({ children, onRefresh }: { children: React.ReactNode; onRefresh: () => Promise<void> }) => (
    <div>
      <button onClick={() => void onRefresh()}>pull-to-refresh</button>
      {children}
    </div>
  ),
}));
vi.mock('@/components/InlinePostCreator', () => ({ InlinePostCreator: (): null => null }));
vi.mock('@/components/InlinePostDetail', () => ({
  InlinePostDetail: ({ post, onBack }: { post: Post; onBack: () => void }) => (
    <div data-testid="detail">
      {post.id}
      <button onClick={onBack}>detail-back</button>
    </div>
  ),
}));
vi.mock('@/lib/api/posts', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/posts')>();
  return { ...actual, fetchPost: vi.fn(), logImpression: vi.fn() };
});
vi.mock('@/components/TrendingTopics', () => ({ TrendingTopics: (): null => null }));
vi.mock('@/components/SEO', () => ({ SEO: (): null => null }));
vi.mock('@/components/PostSuccessNotification', () => ({ PostSuccessNotification: (): null => null }));

import Social from '@/pages/Social';
import { fetchPost, logImpression } from '@/lib/api/posts';
import { feedImpressions } from '@/lib/impressions';
import { installMemoryLocalStorage } from '@/test/memoryLocalStorage';

beforeAll(() => {
  installMemoryLocalStorage();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo; // jsdom has no scrolling
});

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
    isThreadHead: true,
  } as Post;
}

function renderSocial() {
  return render(
    <MemoryRouter>
      <Social />
    </MemoryRouter>,
  );
}

const shownIds = () => screen.queryAllByTestId('post').map((el) => el.textContent);

describe('Social feed page', () => {
  beforeEach(() => {
    feed.refreshPosts.mockClear();
    feed.refreshSocialFeed.mockClear();
    // Server phase order — a followed post from 2h ago ahead of newer ones.
    feed.posts = [post('followed-unseen', 120), post('trend-a1', 5), post('trend-a2', 300), post('other', 1)];
  });

  it("shows the server's feed in the server's order (no client re-sort)", () => {
    renderSocial();
    expect(shownIds()).toEqual(['followed-unseen', 'trend-a1', 'trend-a2', 'other']);
  });

  it('has no load-more: ends with "all caught up" and a Refresh action that loads a new feed', async () => {
    renderSocial();
    expect(screen.queryByText(/Loading more posts/)).toBeNull();
    expect(screen.getByText("You're all caught up")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refresh Feed' }));
    });
    expect(feed.refreshPosts).toHaveBeenCalledTimes(1);
  });

  it('pull-to-refresh loads a brand-new feed from the server', async () => {
    renderSocial();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'pull-to-refresh' }));
    });
    expect(feed.refreshPosts).toHaveBeenCalledTimes(1);
    expect(feed.refreshSocialFeed).not.toHaveBeenCalled();
  });

  it("coming back to the page keeps the feed the reader is in (no automatic refresh)", async () => {
    renderSocial();
    await act(async () => {});
    expect(feed.refreshPosts).not.toHaveBeenCalled();
  });

  it('loads a feed on open when there is none yet', async () => {
    feed.posts = [];
    renderSocial();
    await act(async () => {});
    expect(feed.refreshPosts).toHaveBeenCalledTimes(1);
  });
});

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function linkedTree(path: string) {
  return (
    <MemoryRouter initialEntries={['/elsewhere', path]} initialIndex={1}>
      <Social />
      <LocationProbe />
    </MemoryRouter>
  );
}

function renderAt(path: string) {
  return render(linkedTree(path));
}

describe('Social: opening a linked post (?post=)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem('lokips_current_user');
    feed.notOnboarded = false;
    vi.mocked(fetchPost).mockReset();
    vi.mocked(logImpression).mockReset();
    vi.mocked(logImpression).mockResolvedValue('ok');
    feed.posts = [post('f1', 5), post('f2', 10)];
  });

  it("opens a post that isn't in the 20-post feed by fetching it (your own post, a notification, Videos)", async () => {
    let resolvePost: (p: Post) => void = () => {};
    vi.mocked(fetchPost).mockReturnValue(new Promise((r) => { resolvePost = r; }));
    renderAt('/social?post=mine');
    await act(async () => {});
    expect(vi.mocked(fetchPost)).toHaveBeenCalledWith('mine');
    // While it loads the feed is covered and reports nothing.
    expect(screen.queryByTestId('detail')).toBeNull();
    expect(feedImpressions.isPaused()).toBe(true);
    await act(async () => {
      resolvePost(post('mine', 60));
    });
    expect(screen.getByTestId('detail')).toHaveTextContent('mine');
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/social$/);
    // The opened post itself counts as seen.
    expect(vi.mocked(logImpression)).toHaveBeenCalledWith('mine');
  });

  it('opens it with an empty feed too', async () => {
    feed.posts = [];
    vi.mocked(fetchPost).mockResolvedValue(post('lonely', 1));
    renderAt('/social?post=lonely');
    await act(async () => {});
    expect(screen.getByTestId('detail')).toHaveTextContent('lonely');
  });

  it("uses the feed's copy when the post is in the feed, without a request", async () => {
    renderAt('/social?post=f2');
    await act(async () => {});
    expect(screen.getByTestId('detail')).toHaveTextContent('f2');
    expect(vi.mocked(fetchPost)).not.toHaveBeenCalled();
  });

  it('keeps scrollTo=comments: scrolls the detail to its comments', async () => {
    const target = document.createElement('div');
    target.id = 'post-detail-comments';
    target.scrollIntoView = vi.fn();
    document.body.appendChild(target);
    vi.mocked(fetchPost).mockResolvedValue(post('c1', 1));
    renderAt('/social?post=c1&scrollTo=comments');
    await act(async () => {});
    expect(screen.getByTestId('detail')).toHaveTextContent('c1');
    await waitFor(() => expect(target.scrollIntoView).toHaveBeenCalled(), { timeout: 2000 });
    target.remove();
  });

  it("clears the link and stays on the feed when the post can't be loaded", async () => {
    vi.mocked(fetchPost).mockRejectedValue(new Error('gone'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderAt('/social?post=gone');
    await act(async () => {});
    expect(screen.queryByTestId('detail')).toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/social$/);
    await waitFor(() => expect(feedImpressions.isPaused()).toBe(false));
    warn.mockRestore();
  });

  it('Back from a linked post leaves the page instead of reopening it', async () => {
    vi.mocked(fetchPost).mockResolvedValue(post('ext', 1));
    renderAt('/social?post=ext');
    await act(async () => {});
    expect(screen.getByTestId('detail')).toHaveTextContent('ext');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'detail-back' }));
    });
    expect(screen.getByTestId('location')).toHaveTextContent('/elsewhere');
  });

  it('opens it for an account with no topics left (all removed in Settings)', async () => {
    localStorage.setItem('lokips_current_user', JSON.stringify({ id: 'me', isOnboarded: true, interests: [] }));
    renderAt('/social?post=f2');
    await act(async () => {});
    expect(screen.getByTestId('detail')).toHaveTextContent('f2');
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/social$/);
  });

  it('waits while the account is still being onboarded, then opens it', async () => {
    feed.notOnboarded = true;
    const { rerender } = renderAt('/social?post=f2');
    await act(async () => {});
    expect(screen.queryByTestId('detail')).toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent('/social?post=f2');
    feed.notOnboarded = false;
    rerender(linkedTree('/social?post=f2'));
    await act(async () => {});
    expect(screen.getByTestId('detail')).toHaveTextContent('f2');
  });

  it('pauses feed impressions while a post is open over the feed, and resumes on close', async () => {
    // Opened from the feed itself, so Back returns to the feed.
    sessionStorage.setItem('lokips_post_source', 'feed');
    const resumed = vi.fn();
    const unsubscribe = feedImpressions.subscribe(resumed);
    renderAt('/social?post=f1');
    await act(async () => {});
    expect(screen.getByTestId('detail')).toHaveTextContent('f1');
    expect(feedImpressions.isPaused()).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'detail-back' }));
    });
    expect(screen.queryByTestId('detail')).toBeNull();
    expect(screen.getAllByTestId('post').length).toBe(2);
    // Still paused until the feed's scroll position is back…
    expect(feedImpressions.isPaused()).toBe(true);
    // …then cards on screen are told to report.
    await waitFor(() => expect(feedImpressions.isPaused()).toBe(false));
    expect(resumed).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});

