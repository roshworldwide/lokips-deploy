import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

vi.mock('@/lib/api/posts', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/posts')>();
  return { ...actual, fetchFeed: vi.fn(), fetchNewsPosts: vi.fn(() => Promise.resolve({ posts: [], nextCursor: null })) };
});
vi.mock('@/lib/api/trending', () => ({
  fetchSearchTrending: vi.fn(() => Promise.resolve({ hero: null, list: [] })),
  fetchSearchNews: vi.fn(() => Promise.resolve({ heroes: [], features: [] })),
}));
vi.mock('@/lib/api/search', () => ({ searchAll: vi.fn() }));
vi.mock('@/components/TrendingTopics', () => ({ TrendingTopics: () => null }));
vi.mock('@/components/Cards', () => ({
  PostCard: ({ post }: { post: { content: string } }) => <div>{post.content}</div>,
  AIToolCard: () => null,
}));
vi.mock('@/hooks/useVoiceSearch', () => ({
  useVoiceSearch: () => ({ isListening: false, transcript: '', startListening: vi.fn(), stopListening: vi.fn(), isSupported: false }),
}));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'me' }, isAuthenticated: true }),
  adaptApiUser: (u: unknown) => u,
}));

import { fetchFeed, type PostPage } from '@/lib/api/posts';
import { searchAll } from '@/lib/api/search';
import { fetchSearchNews, fetchSearchTrending, type HeroCard } from '@/lib/api/trending';
import type { Post } from '@/lib/index';
import { sparkPoints } from '@/components/SearchHeroCards';
import SearchPage from './SearchPage';
import SearchResultsPage from './SearchResultsPage';

const clip = (id: string): Post =>
  ({
    id, userId: 'u', content: `clip ${id}`, media: `https://cdn.example/${id}.mp4`, mediaType: 'video',
    likes: 0, comments: 0, shares: 0, reposts: 0, impressions: 1200, timestamp: '2026-10-03T00:00:00Z',
  }) as Post;
const clipPage = (prefix: string, n = 21): PostPage => ({
  posts: Array.from({ length: n }, (_, i) => clip(`${prefix}${i}`)),
  nextCursor: 'next',
});

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/search" element={<SearchPage />} />
        <Route path="/search/results" element={<SearchResultsPage />} />
        <Route path="/videos" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const tiles = () => screen.queryAllByRole('button', { name: /^Play clip/ });

beforeEach(() => {
  vi.mocked(fetchFeed).mockReset();
  vi.mocked(searchAll).mockReset();
});

describe('Search, before a query', () => {
  it('has Trending | News | Clips and no People tab', async () => {
    renderAt('/search');
    for (const name of ['Trending', 'News', 'Clips']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'People' })).toBeNull();
    expect(await screen.findByText('No trending topics currently')).toBeInTheDocument();
  });

  it('loads a NEW set of clips every time the Clips tab is opened, and on every visit', async () => {
    vi.mocked(fetchFeed).mockResolvedValueOnce(clipPage('a')).mockResolvedValueOnce(clipPage('b')).mockResolvedValueOnce(clipPage('c'));
    const first = renderAt('/search');
    fireEvent.click(screen.getByRole('button', { name: 'Clips' }));
    await waitFor(() => expect(tiles()).toHaveLength(21));
    // No cursor: a new random session each time (unplayed clips first, server-side).
    expect(fetchFeed).toHaveBeenLastCalledWith({ contentType: 'video', limit: 21 });
    expect(tiles()[0]).toHaveAccessibleName('Play clip: clip a0');

    fireEvent.click(screen.getByRole('button', { name: 'Trending' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clips' }));
    await waitFor(() => expect(tiles()[0]).toHaveAccessibleName('Play clip: clip b0'));
    expect(fetchFeed).toHaveBeenCalledTimes(2);

    first.unmount();
    renderAt('/search?tab=clips'); // back to the page later
    await waitFor(() => expect(tiles()[0]).toHaveAccessibleName('Play clip: clip c0'));
    expect(fetchFeed).toHaveBeenCalledTimes(3);
  });

  it('a tile opens the Clips player on that clip', async () => {
    vi.mocked(fetchFeed).mockResolvedValueOnce(clipPage('a'));
    renderAt('/search?tab=clips');
    await waitFor(() => expect(tiles()).toHaveLength(21));
    fireEvent.click(tiles()[4]);
    expect(screen.getByTestId('where')).toHaveTextContent('/videos?post=a4');
  });

  it('tiles show the view count over the first frame, three to a row', async () => {
    vi.mocked(fetchFeed).mockResolvedValueOnce(clipPage('a', 3));
    renderAt('/search?tab=clips');
    await waitFor(() => expect(tiles()).toHaveLength(3));
    const grid = screen.getByTestId('clip-grid');
    expect(grid.style.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))');
    expect(tiles()[0].style.aspectRatio).toBe('9 / 16');
    expect(tiles()[0]).toHaveTextContent('1.2K');
    expect(tiles()[0].querySelector('video')?.getAttribute('src')).toBe('https://cdn.example/a0.mp4#t=0.1');
  });
});

describe('Search, curated cards (admin.lokips.com)', () => {
  const card = (over: Partial<HeroCard>): HeroCard => ({
    id: 1, slot: 'trending_hero', kind: 'topic_broadcast', badge_label: 'Live · Delhi', badge_color: 'blue',
    headline: 'Paper leak protest turns violent', hashtag: '#PaperLeak', article_url: null, article_source: null,
    chips: ['#PaperLeak', 'Politics'], post_count: 19200, cta_label: 'View →', created_at: '2026-10-09T11:30:00Z',
    ...over,
  });
  const article = (id: number, url: string) =>
    card({ id, slot: `news_feature_${id}`, kind: 'external_article', badge_label: 'Mint · 3h', headline: `Story ${id}`,
      hashtag: null, article_url: url, article_source: 'Mint', chips: [], post_count: 0, cta_label: 'Read Now →' });

  it('Trending shows the hero, then "Rising in India" with categories', async () => {
    vi.mocked(fetchSearchTrending).mockResolvedValueOnce({
      hero: card({}),
      list: [{ rank: 1, hashtag: '#paperleak2026', post_count: 19200, category: 'Politics' }],
    });
    renderAt('/search');
    expect(await screen.findByText('Paper leak protest turns violent')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View →' })).toBeInTheDocument();
    expect(screen.getByText('Rising in India')).toBeInTheDocument();
    expect(screen.getByText('1 · Politics')).toBeInTheDocument();
    expect(screen.getAllByText('19.2K posts on Lokips')).toHaveLength(2); // hero + row
  });

  it('a row sparkline spans its own min..max, rising up the box; a flat week is a mid-line', () => {
    expect(sparkPoints([0, 1, 2])).toBe('2,22 24,12 46,2');
    expect(sparkPoints([3, 3])).toBe('2,12 46,12');
  });

  it('a News feature opens its article in a new tab — never a non-http(s) link', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    vi.mocked(fetchSearchNews).mockResolvedValueOnce({
      heroes: [],
      features: [article(1, 'https://www.livemint.com/x'), article(2, 'javascript:alert(1)')],
    });
    renderAt('/search?tab=news');
    expect(await screen.findByText('More stories')).toBeInTheDocument();
    expect(screen.queryByText('No news right now')).toBeNull();
    fireEvent.click(screen.getByText('Story 1'));
    expect(open).toHaveBeenCalledWith('https://www.livemint.com/x', '_blank', 'noopener,noreferrer');
    fireEvent.click(screen.getByText('Story 2'));
    expect(open).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });
});

describe('Search results', () => {
  it('has Posts | People | Tools | Clips, no "Who to follow", and Clips comes from type=clips', async () => {
    vi.mocked(searchAll).mockImplementation(async (_q, type) =>
      type === 'clips'
        ? { clips: [{ ...clip('k1'), media: ['https://cdn.example/k1.mp4'], mediaType: 'video' } as never] }
        : { posts: [], users: [], tools: [] },
    );
    renderAt('/search/results?q=cooking&tab=clips');
    for (const name of ['Posts', 'People', 'Tools', 'Clips']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.queryByText(/who to follow/i)).toBeNull();
    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(searchAll).toHaveBeenCalledWith('cooking', 'clips', 30);
    fireEvent.click(tiles()[0]);
    expect(screen.getByTestId('where')).toHaveTextContent('/videos?post=k1');
  });
});
