import React from 'react';
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Post } from '@/lib/index';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
// Stable like the real context's state — a fresh [] each render would loop.
const ctx = vi.hoisted(() => ({ posts: [] as unknown[], isLoading: false }));
vi.mock('@/contexts/PostDistributionContext', () => ({ usePostDistribution: () => ctx }));
vi.mock('@/lib/api/posts', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/posts')>();
  return { ...actual, fetchFeed: vi.fn(), fetchPost: vi.fn(), logImpression: vi.fn() };
});

import { fetchFeed, fetchPost, logImpression } from '@/lib/api/posts';
import Videos from '@/pages/Videos';
import { reelImpressions } from '@/lib/impressions';
import { installMemoryLocalStorage } from '@/test/memoryLocalStorage';

const REEL_HEIGHT = 800;
// An impression needs 500 ms as the current reel; leave room on a busy machine.
const DWELL_WAIT = { timeout: 3000 };
const clientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');

beforeAll(() => {
  installMemoryLocalStorage();
  // jsdom has no media playback or layout.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => REEL_HEIGHT });
});
afterAll(() => {
  if (clientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', clientHeight);
  vi.restoreAllMocks();
});

function video(id: string, author: string): Post {
  return {
    id,
    userId: author,
    authorName: author,
    content: id,
    media: `https://cdn.example/${id}.mp4`,
    mediaType: 'video',
    videos: [`https://cdn.example/${id}.mp4`],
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
  } as Post;
}

// Server order, authors already scattered (u1/u2/u3 never back-to-back).
const PAGE_1 = [video('v1', 'u1'), video('v2', 'u2'), video('v3', 'u1'), video('v4', 'u3'), video('v5', 'u2')];
const PAGE_2 = [video('v6', 'u3'), video('v7', 'u1'), video('v8', 'u2')];

function slotIds(): string[] {
  return Array.from(document.querySelectorAll('[data-reel-id]')).map((el) => el.getAttribute('data-reel-id') ?? '');
}

function scrollToReel(index: number) {
  const container = document.querySelector('.reels-container') as HTMLElement;
  container.scrollTop = index * REEL_HEIGHT;
  fireEvent.scroll(container);
}

function renderVideos(path = '/videos') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Videos />
    </MemoryRouter>,
  );
}

describe('Videos page', () => {
  beforeEach(() => {
    vi.mocked(fetchFeed).mockReset();
    vi.mocked(fetchPost).mockReset();
    vi.mocked(logImpression).mockReset();
    vi.mocked(logImpression).mockResolvedValue('ok');
    vi.mocked(fetchPost).mockRejectedValue(new Error('not needed'));
    ctx.posts = [];
    // Reported reels are remembered per session (module-level); start each test fresh.
    reelImpressions.reset();
  });

  it('keeps scrolling: pages the video feed with its cursor near the end, in the server order', async () => {
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: PAGE_1, nextCursor: 'c1' })
      .mockResolvedValueOnce({ posts: PAGE_2, nextCursor: null });
    renderVideos();
    await waitFor(() => expect(slotIds()).toEqual(['v1', 'v2', 'v3', 'v4', 'v5']));
    expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetchFeed)).toHaveBeenCalledWith({ contentType: 'video', limit: 20 });

    // Fewer than 3 reels left below the current one → next page.
    scrollToReel(2);
    await waitFor(() => expect(slotIds()).toEqual(['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8']));
    expect(vi.mocked(fetchFeed)).toHaveBeenLastCalledWith({ contentType: 'video', cursor: 'c1', limit: 20 });

    // Server says that's all → no further requests.
    scrollToReel(7);
    await act(async () => {});
    expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(2);
  });

  it('only mounts videos near the current reel', async () => {
    vi.mocked(fetchFeed).mockResolvedValueOnce({ posts: [...PAGE_1, ...PAGE_2], nextCursor: null });
    renderVideos();
    await waitFor(() => expect(slotIds()).toHaveLength(8));
    expect(document.querySelectorAll('video')).toHaveLength(3); // reels 0..2
    scrollToReel(5);
    await waitFor(() => expect(document.querySelectorAll('video')).toHaveLength(5)); // reels 3..7
    expect(slotIds()).toHaveLength(8);
  });

  it('gives a video the server sends again (seen-videos fallback) its own slot', async () => {
    const consoleError = vi.spyOn(console, 'error');
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: PAGE_1.slice(0, 3), nextCursor: 'c1' })
      .mockResolvedValueOnce({ posts: [video('v2', 'u2'), video('v1', 'u1')], nextCursor: null });
    renderVideos();
    await waitFor(() => expect(slotIds()).toEqual(['v1', 'v2', 'v3', 'v2', 'v1']));
    expect(consoleError.mock.calls.some((c) => String(c[0]).includes('same key'))).toBe(false);
    consoleError.mockRestore();
  });

  it('reports an impression for each video that becomes the current one, once', async () => {
    vi.mocked(fetchFeed).mockResolvedValueOnce({ posts: PAGE_1, nextCursor: null });
    renderVideos();
    await waitFor(() => expect(vi.mocked(logImpression)).toHaveBeenCalledWith('v1'), DWELL_WAIT);
    scrollToReel(2);
    await waitFor(() => expect(vi.mocked(logImpression)).toHaveBeenCalledWith('v3'), DWELL_WAIT);
    scrollToReel(0);
    await act(() => new Promise((r) => setTimeout(r, 700)));
    // v2 was scrolled straight past; v1 is not reported twice.
    expect(vi.mocked(logImpression).mock.calls.map((c) => c[0])).toEqual(['v1', 'v3']);
  });

  it("a deep link opens on the requested video (pinned first) without marking another reel as seen", async () => {
    vi.mocked(fetchFeed).mockResolvedValueOnce({ posts: [video('d1', 'u1'), video('d2', 'u2'), video('d3', 'u3')], nextCursor: null });
    renderVideos('/videos?post=d3');
    await waitFor(() => expect(vi.mocked(logImpression)).toHaveBeenCalledWith('d3'), DWELL_WAIT);
    await act(() => new Promise((r) => setTimeout(r, 700)));
    expect(vi.mocked(logImpression).mock.calls.map((c) => c[0])).toEqual(['d3']);
    // The requested video plays first and the feed continues below it.
    expect(slotIds()).toEqual(['d3', 'd1', 'd2']);
    expect((document.querySelector('.reels-container') as HTMLElement).scrollTop).toBe(0);
  });

  it('a deep-linked video fetched on its own is not shown twice', async () => {
    vi.mocked(fetchPost).mockResolvedValue(video('e2', 'u2'));
    let resolveFeed: (v: { posts: Post[]; nextCursor: string | null }) => void = () => {};
    vi.mocked(fetchFeed).mockReturnValueOnce(new Promise((r) => { resolveFeed = r; }));
    renderVideos('/videos?post=e2');
    await waitFor(() => expect(vi.mocked(fetchPost)).toHaveBeenCalledWith('e2'));
    await act(async () => {});
    resolveFeed({ posts: [video('e1', 'u1'), video('e2', 'u2'), video('e3', 'u3')], nextCursor: null });
    await waitFor(() => expect(slotIds()).toEqual(['e2', 'e1', 'e3']));
    expect(screen.getAllByText('View Post →').length).toBeGreaterThan(0);
  });
});

type Page = { posts: Post[]; nextCursor: string | null };
const container = () => document.querySelector('.reels-container') as HTMLElement;
const reported = () => vi.mocked(logImpression).mock.calls.map((c) => c[0]);
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

describe('Videos page: deep links, author spacing, paging', () => {
  beforeEach(() => {
    vi.mocked(fetchFeed).mockReset();
    vi.mocked(fetchPost).mockReset();
    vi.mocked(logImpression).mockReset();
    vi.mocked(logImpression).mockResolvedValue('ok');
    vi.mocked(fetchPost).mockRejectedValue(new Error('not needed'));
    ctx.posts = [];
    // Reported reels are remembered per session (module-level); start each test fresh.
    reelImpressions.reset();
  });

  it('a video tapped in the social feed stays first while the video feed pages, and nothing else plays or counts as seen', async () => {
    ctx.posts = [video('x1', 'u9')];
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: [video('a1', 'u1'), video('a2', 'u2'), video('a3', 'u3')], nextCursor: 'c1' })
      .mockResolvedValue({ posts: [video('a4', 'u4')], nextCursor: 'c2' });
    vi.mocked(fetchPost).mockImplementation(() => new Promise((r) => setTimeout(() => r(video('x1', 'u9')), 900)));
    renderVideos('/videos?post=x1');
    await waitFor(() => expect(slotIds()[0]).toBe('x1'));
    await wait(1200);
    expect(slotIds()[0]).toBe('x1');
    expect(slotIds()).toContain('a1');
    expect(reported()).toEqual(['x1']);
    // It was on hand already: no fetch by id.
    expect(vi.mocked(fetchPost)).not.toHaveBeenCalled();
  });

  it('while a deep-linked video is fetched by id, no reel plays or counts as seen; then it plays first', async () => {
    vi.mocked(fetchFeed).mockResolvedValueOnce({ posts: [video('b1', 'u1'), video('b2', 'u2'), video('b3', 'u3')], nextCursor: null });
    let resolvePost: (p: Post) => void = () => {};
    vi.mocked(fetchPost).mockReturnValue(new Promise((r) => { resolvePost = r; }));
    renderVideos('/videos?post=bx');
    await waitFor(() => expect(vi.mocked(fetchPost)).toHaveBeenCalledWith('bx'));
    await wait(700); // the video feed is in, the requested post isn't yet
    expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('video')).toHaveLength(0);
    expect(reported()).toEqual([]);
    await act(async () => {
      resolvePost(video('bx', 'u4'));
    });
    await waitFor(() => expect(slotIds()).toEqual(['bx', 'b1', 'b2', 'b3']));
    await wait(700);
    expect(reported()).toEqual(['bx']);
  });

  it('a page landing mid-swipe leaves the scroll position alone', async () => {
    let resolvePage2: (v: Page) => void = () => {};
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: [video('c1', 'u1'), video('c2', 'u2'), video('c3', 'u3'), video('c4', 'u4')], nextCursor: 'k1' })
      .mockReturnValueOnce(new Promise((r) => { resolvePage2 = r; }));
    renderVideos();
    await waitFor(() => expect(slotIds()).toHaveLength(4));
    container().scrollTop = 1 * REEL_HEIGHT;
    fireEvent.scroll(container());
    await waitFor(() => expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(2));
    // Mid-swipe towards reel 2 (still rounds to reel 1).
    container().scrollTop = 1.4 * REEL_HEIGHT;
    fireEvent.scroll(container());
    await act(async () => {
      resolvePage2({ posts: [video('c5', 'u5'), video('c6', 'u6')], nextCursor: 'k2' });
    });
    await waitFor(() => expect(slotIds()).toHaveLength(6));
    expect(container().scrollTop).toBe(1.4 * REEL_HEIGHT);
  });

  it('the pinned reel is never followed by the same account when another is available', async () => {
    vi.mocked(fetchPost).mockResolvedValue(video('px', 'u1'));
    vi.mocked(fetchFeed).mockResolvedValueOnce({
      posts: [video('py', 'u1'), video('pz', 'u2'), video('pw', 'u3')],
      nextCursor: null,
    });
    renderVideos('/videos?post=px');
    await waitFor(() => expect(slotIds()).toEqual(['px', 'pz', 'py', 'pw']));
  });

  it("dropping the pinned reel's copy from a page doesn't glue that account's reels together", async () => {
    vi.mocked(fetchPost).mockResolvedValue(video('e2', 'u2'));
    vi.mocked(fetchFeed).mockResolvedValueOnce({
      // The server spaced u1's two videos with e2 (u2) between them.
      posts: [video('e1', 'u1'), video('e2', 'u2'), video('e3', 'u1'), video('e4', 'u3')],
      nextCursor: null,
    });
    renderVideos('/videos?post=e2');
    await waitFor(() => expect(slotIds()).toEqual(['e2', 'e1', 'e4', 'e3']));
  });

  it('reels already on screen keep their order when a later page could space them', async () => {
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: [video('s1', 'u1'), video('s2', 'u1')], nextCursor: 'k1' })
      .mockResolvedValueOnce({ posts: [video('s3', 'u2')], nextCursor: null });
    renderVideos();
    await waitFor(() => expect(slotIds()).toEqual(['s1', 's2', 's3']));
  });

  it('keeps a mixed photo + video post the server counts as a video (any media item, not just the first)', async () => {
    const mixed = {
      ...video('m1', 'u2'),
      mediaType: 'image',
      media: ['https://cdn.example/photo.jpg', 'https://cdn.example/m1.M4V?sig=1'],
      videos: undefined,
      images: ['https://cdn.example/photo.jpg', 'https://cdn.example/m1.M4V?sig=1'],
    } as Post;
    vi.mocked(fetchFeed).mockResolvedValueOnce({ posts: [video('m0', 'u1'), mixed, video('m2', 'u1')], nextCursor: null });
    renderVideos();
    await waitFor(() => expect(slotIds()).toEqual(['m0', 'm1', 'm2']));
    const src = document.querySelector('[data-reel-id="m1"] video')?.getAttribute('src');
    expect(src).toBe('https://cdn.example/m1.M4V?sig=1');
  });

  it("a post tagged 'video' that lists its cover photo first plays the video file, not the photo", async () => {
    const coverFirst = {
      ...video('c1', 'u1'),
      media: ['https://cdn.example/cover.jpg', 'https://cdn.example/c1.mp4'],
      videos: ['https://cdn.example/cover.jpg', 'https://cdn.example/c1.mp4'],
    } as Post;
    // No file extension anywhere: the first item is still the one to play.
    const unnamed = {
      ...video('c2', 'u2'),
      media: ['https://cdn.example/stream/c2'],
      videos: ['https://cdn.example/stream/c2'],
    } as Post;
    vi.mocked(fetchFeed).mockResolvedValueOnce({ posts: [coverFirst, unnamed], nextCursor: null });
    renderVideos();
    await waitFor(() => expect(slotIds()).toEqual(['c1', 'c2']));
    const srcOf = (id: string) => document.querySelector(`[data-reel-id="${id}"] video`)?.getAttribute('src');
    expect(srcOf('c1')).toBe('https://cdn.example/c1.mp4');
    expect(srcOf('c2')).toBe('https://cdn.example/stream/c2');
  });

  it('a new Videos session reports a video seen in an earlier session again (so rewatches move it back)', async () => {
    vi.mocked(fetchFeed).mockResolvedValue({ posts: PAGE_1, nextCursor: null });
    const first = renderVideos();
    await waitFor(() => expect(reported()).toEqual(['v1']), DWELL_WAIT);
    first.unmount();
    renderVideos();
    await waitFor(() => expect(reported()).toEqual(['v1', 'v1']), DWELL_WAIT);
  });

  it('retries a failed next page on its own, so the viewer on the last reel can keep scrolling', async () => {
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: [video('r1', 'u1'), video('r2', 'u2'), video('r3', 'u3')], nextCursor: 'k1' })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ posts: [video('r4', 'u4')], nextCursor: null });
    renderVideos();
    await waitFor(() => expect(slotIds()).toHaveLength(3));
    container().scrollTop = 2 * REEL_HEIGHT;
    fireEvent.scroll(container());
    // No further scrolling: the backoff retry fetches the page with the same cursor.
    await waitFor(() => expect(slotIds()).toEqual(['r1', 'r2', 'r3', 'r4']), { timeout: 3000 });
    expect(vi.mocked(fetchFeed).mock.calls.map((c) => c[0]?.cursor)).toEqual([undefined, 'k1', 'k1']);
  });

  it('retries a failed first page', async () => {
    vi.mocked(fetchFeed)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ posts: [video('f1', 'u1'), video('f2', 'u2'), video('f3', 'u3'), video('f4', 'u4')], nextCursor: null });
    renderVideos();
    await waitFor(() => expect(slotIds()).toEqual(['f1', 'f2', 'f3', 'f4']), { timeout: 3000 });
    expect(vi.mocked(fetchFeed)).toHaveBeenCalledTimes(2);
  });

  it('reports a video again each time it comes round in a new slot, once per slot, so a rewatch lap moves it back', async () => {
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: [video('w1', 'u1'), video('w2', 'u2')], nextCursor: 'k1' })
      // Nothing unseen left: the server carries on with the least recently shown.
      .mockResolvedValueOnce({ posts: [video('w1', 'u1'), video('w2', 'u2')], nextCursor: null });
    renderVideos();
    await waitFor(() => expect(slotIds()).toEqual(['w1', 'w2', 'w1', 'w2']));
    await waitFor(() => expect(reported()).toEqual(['w1']), DWELL_WAIT);
    scrollToReel(1);
    await waitFor(() => expect(reported()).toEqual(['w1', 'w2']), DWELL_WAIT);
    // The repeat slots: the same videos, shown again.
    scrollToReel(2);
    await waitFor(() => expect(reported()).toEqual(['w1', 'w2', 'w1']), DWELL_WAIT);
    scrollToReel(3);
    await waitFor(() => expect(reported()).toEqual(['w1', 'w2', 'w1', 'w2']), DWELL_WAIT);
    // Back to slots already reported (the first one remounted from a placeholder): not again.
    scrollToReel(2);
    await wait(700);
    scrollToReel(0);
    await wait(700);
    expect(reported()).toEqual(['w1', 'w2', 'w1', 'w2']);
  });

  it("a deep-linked video's own repeat slot further down reports again", async () => {
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce({ posts: [video('d2', 'u2'), video('d1', 'u1'), video('d3', 'u3')], nextCursor: 'k1' })
      .mockResolvedValueOnce({ posts: [video('d1', 'u1')], nextCursor: null });
    renderVideos('/videos?post=d1');
    // Its first copy in the feed is dropped (it's pinned on top); the later one stays.
    await waitFor(() => expect(slotIds()).toEqual(['d1', 'd2', 'd3', 'd1']));
    await waitFor(() => expect(reported()).toEqual(['d1']), DWELL_WAIT);
    scrollToReel(3);
    await waitFor(() => expect(reported()).toEqual(['d1', 'd1']), DWELL_WAIT);
    // d2 and d3 were scrolled straight past.
    await wait(700);
    expect(reported()).toEqual(['d1', 'd1']);
  });

  it('only counts a reel as reported once the server took it', async () => {
    vi.mocked(logImpression).mockResolvedValue('retry');
    vi.mocked(fetchFeed).mockResolvedValueOnce({ posts: [video('i1', 'u1'), video('i2', 'u2')], nextCursor: null });
    renderVideos();
    await waitFor(() => expect(reported()).toEqual(['i1']), DWELL_WAIT);
    // Swipe away and back: the failed report is still pending its retry, not re-sent at once…
    scrollToReel(1);
    await wait(50);
    scrollToReel(0);
    await wait(700);
    expect(reported().filter((id) => id === 'i1')).toHaveLength(1);
  });
});
