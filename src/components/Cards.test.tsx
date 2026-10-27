import React from 'react';
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { render, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
// Everything around the card that isn't about impressions.
vi.mock('@/contexts/UserInteractionsContext', () => {
  const no = () => false;
  const noop = () => {};
  return {
    useUserInteractions: () => ({
      isPostLiked: no, isPostSaved: no, isPostReposted: no,
      likePost: noop, unlikePost: noop, savePost: noop, unsavePost: noop, repostPost: noop, unrepostPost: noop,
    }),
  };
});
vi.mock('@/contexts/ReplyContext', () => ({ useReplies: () => ({ getReplyCount: () => 0 }) }));
vi.mock('@/contexts/ToolInteractionsContext', () => ({ useToolInteractions: () => ({}) }));
vi.mock('@/components/UniversalPostActions', () => ({ UniversalPostActions: (): null => null }));
vi.mock('@/components/MeatballMenu', () => ({ MeatballMenu: (): null => null }));
vi.mock('@/components/UniversalShareModal', () => ({ UniversalShareModal: (): null => null }));
vi.mock('@/components/ReportPostModal', () => ({ ReportPostModal: (): null => null }));
vi.mock('@/components/CommentModal', () => ({ CommentModal: (): null => null }));
vi.mock('@/components/PostDetailModal', () => ({ PostDetailModal: (): null => null }));
vi.mock('@/components/CommentThread', () => ({ CommentThread: (): null => null }));
vi.mock('@/components/PostReplyThread', () => ({ PostReplyThread: (): null => null }));
vi.mock('@/components/ThreadCreator', () => ({ ThreadCreator: (): null => null }));
vi.mock('@/components/UserAvatar', () => ({ UserAvatar: (): null => null }));
vi.mock('@/components/VideoPlayer', () => ({ VideoPlayer: (): null => null }));
vi.mock('@/components/feed/FeedVideo', () => ({ FeedVideo: (): null => null }));
vi.mock('@/components/CodeSnippet', () => ({ CodeSnippetBlock: (): null => null }));
vi.mock('@/components/VerifiedBadge', () => ({
  VerifiedBadge: (): null => null,
  SubscriptionBadge: (): null => null,
  isUserVerified: () => false,
  getUserSubscriptionTier: (): null => null,
  normalizeTier: (): null => null,
}));

import { fetchFeed, logImpression, type PostPage } from '@/lib/api/posts';
import { feedImpressions } from '@/lib/impressions';
import { PostDistributionProvider, usePostDistribution } from '@/contexts/PostDistributionContext';
import { useAuth } from '@/hooks/useAuth';
import { PostCard } from '@/components/Cards';
import { installMemoryLocalStorage } from '@/test/memoryLocalStorage';

// jsdom has no layout: the test says when cards come on screen.
type Watch = { callback: IntersectionObserverCallback; targets: Set<Element> };
const watches = new Set<Watch>();
class FakeIntersectionObserver {
  private watch: Watch;
  constructor(callback: IntersectionObserverCallback) {
    this.watch = { callback, targets: new Set() };
    watches.add(this.watch);
  }
  observe(el: Element) {
    this.watch.targets.add(el);
  }
  unobserve(el: Element) {
    this.watch.targets.delete(el);
  }
  disconnect() {
    watches.delete(this.watch);
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

/** These cards (default: every card laid out) are now fully on screen. */
function comeOnScreen(ids?: string[]) {
  act(() => {
    for (const w of [...watches]) {
      const entries = [...w.targets]
        .filter((el) => !ids || ids.includes(el.getAttribute('data-post-id') ?? ''))
        .map((target) => ({ target, isIntersecting: true, intersectionRatio: 1 }) as unknown as IntersectionObserverEntry);
      if (entries.length > 0) w.callback(entries, w as unknown as IntersectionObserver);
    }
  });
}

const realIntersectionObserver = globalThis.IntersectionObserver;
beforeAll(() => {
  installMemoryLocalStorage();
  globalThis.IntersectionObserver = FakeIntersectionObserver as unknown as typeof IntersectionObserver;
});
afterAll(() => {
  globalThis.IntersectionObserver = realIntersectionObserver;
});

function post(id: string, userId = `author-${id}`): Post {
  return {
    id,
    userId,
    authorName: userId,
    authorHandle: userId,
    content: id,
    likes: 0,
    comments: 0,
    shares: 0,
    reposts: 0,
    impressions: 0,
    timestamp: new Date().toISOString(),
    isLiked: false,
    isReposted: false,
    likedBy: [],
    repostedBy: [],
    hashtags: [],
    isThreadHead: true,
  } as Post;
}

/**
 * The app, cut down: the login page while signed out, the social feed once
 * signed in. `alsoShown` are cards outside the feed (a profile, say).
 */
function App({ alsoShown = [] }: { alsoShown?: Post[] }) {
  const { user } = useAuth();
  const { posts } = usePostDistribution();
  return (
    <>
      {user && posts.map((p) => <PostCard key={p.id} post={p} />)}
      {alsoShown.map((p) => <PostCard key={p.id} post={p} />)}
    </>
  );
}
const tree = (alsoShown?: Post[]) => (
  <PostDistributionProvider>
    <MemoryRouter>
      <App alsoShown={alsoShown} />
    </MemoryRouter>
  </PostDistributionProvider>
);

const cardIds = () => Array.from(document.querySelectorAll('[data-post-id]')).map((el) => el.getAttribute('data-post-id'));
const reported = () => vi.mocked(logImpression).mock.calls.map((c) => c[0]);

describe('PostCard impressions across a sign-in', () => {
  beforeEach(() => {
    auth.user = null;
    vi.mocked(fetchFeed).mockReset();
    vi.mocked(logImpression).mockReset();
    vi.mocked(logImpression).mockResolvedValue('ok');
    // Module-level: start with no viewer switch left pending by another test.
    feedImpressions.viewerReady();
  });

  it("the signed-out feed fetched on /login never counts as the new user's view, not even their own post", async () => {
    let resolveSignedIn: (page: PostPage) => void = () => {};
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: [post('mine', 'me'), post('o1')], nextCursor: null })
      .mockReturnValueOnce(new Promise((r) => { resolveSignedIn = r; }));
    const { rerender } = render(tree());
    await waitFor(() => expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(1));
    await act(async () => {}); // the signed-out feed is in, behind the login page

    auth.user = asUser('me');
    rerender(tree()); // signed in: on to the feed
    comeOnScreen();
    expect(cardIds()).toEqual([]);
    expect(reported()).toEqual([]);

    await act(async () => {
      resolveSignedIn({ posts: [post('n1'), post('n2')], nextCursor: null });
    });
    expect(cardIds()).toEqual(['n1', 'n2']);
    comeOnScreen();
    await waitFor(() => expect(reported()).toEqual(['n1', 'n2']));
  });

  it("a card still on screen from before the switch (as the old feed's are, animating out) never reports as the new viewer's", async () => {
    auth.user = asUser('a');
    let resolveB: (page: PostPage) => void = () => {};
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: [post('a1')], nextCursor: null })
      .mockReturnValueOnce(new Promise((r) => { resolveB = r; }));
    const lingering = [post('lingering')];
    const { rerender } = render(tree(lingering));
    await waitFor(() => expect(cardIds()).toEqual(['a1', 'lingering']));

    auth.user = asUser('b');
    rerender(tree(lingering));
    expect(cardIds()).toEqual(['lingering']);
    comeOnScreen(['lingering']); // on screen while b's feed loads: held
    expect(reported()).toEqual([]);
    // b's feed is in: cards on screen are told to report, but this one was a's.
    await act(async () => {
      resolveB({ posts: [post('b1')], nextCursor: null });
    });
    comeOnScreen();
    await waitFor(() => expect(reported()).toEqual(['b1']));
    await act(async () => {});
    expect(reported()).toEqual(['b1']);
  });

  it("a card that comes on screen while the new viewer's feed loads reports once it's in", async () => {
    let resolveSignedIn: (page: PostPage) => void = () => {};
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: [post('o1')], nextCursor: null })
      .mockReturnValueOnce(new Promise((r) => { resolveSignedIn = r; }));
    const { rerender } = render(tree());
    await waitFor(() => expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(1));
    await act(async () => {});
    auth.user = asUser('me');
    rerender(tree());
    // Laid out for the new viewer (e.g. a profile opened straight away), on screen: held for now.
    rerender(tree([post('p1')]));
    comeOnScreen(['p1']);
    expect(reported()).toEqual([]);
    await act(async () => {
      resolveSignedIn({ posts: [post('n1')], nextCursor: null });
    });
    await waitFor(() => expect(reported()).toEqual(['p1']));
    comeOnScreen(['n1']);
    await waitFor(() => expect(reported()).toEqual(['p1', 'n1']));
  });
});
