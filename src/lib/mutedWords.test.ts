import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

vi.mock('@/lib/apiClient', async (orig) => {
  const actual = await orig<typeof import('@/lib/apiClient')>();
  return { ...actual, apiGet: vi.fn() };
});

import { ApiError, apiGet } from '@/lib/apiClient';
import { fetchFeed } from '@/lib/api/posts';
import { MUTED_WORDS_KEY, mutedWordsParam } from '@/lib/mutedWords';
import { installMemoryLocalStorage } from '@/test/memoryLocalStorage';

beforeAll(() => installMemoryLocalStorage());

const setMuted = (words: unknown) => localStorage.setItem(MUTED_WORDS_KEY, JSON.stringify(words));
const mutedOf = (url: string) => new URL(url, 'https://x.test').searchParams.get('muted');

describe('muted words on GET /feed', () => {
  beforeEach(() => {
    localStorage.removeItem(MUTED_WORDS_KEY);
    vi.mocked(apiGet).mockReset();
    vi.mocked(apiGet).mockResolvedValue({ posts: [], nextCursor: null });
  });

  it('none saved → no parameter', async () => {
    expect(mutedWordsParam()).toBeUndefined();
    await fetchFeed({ limit: 20 });
    expect(vi.mocked(apiGet)).toHaveBeenCalledWith('/feed?limit=20');
  });

  it('joins the words with newlines, cleaned up and within the limits (≤ 50, each ≤ 60 chars)', () => {
    const long = 'x'.repeat(75);
    setMuted([' crypto ', 'Crypto', '', 'spoiler   alert', long, 42, ...Array.from({ length: 60 }, (_, i) => `w${i}`)]);
    const words = mutedWordsParam()!.split('\n');
    expect(words).toHaveLength(50);
    expect(words.slice(0, 3)).toEqual(['crypto', 'spoiler alert', 'x'.repeat(60)]);
    expect(words.every((w) => w.length <= 60)).toBe(true);
  });

  it('sends them with every feed request, the social feed and each Videos page', async () => {
    setMuted(['crypto', 'spoiler alert']);
    await fetchFeed({ limit: 20 });
    await fetchFeed({ contentType: 'video', cursor: 'c1', limit: 20 });
    const urls = vi.mocked(apiGet).mock.calls.map((c) => c[0] as string);
    expect(urls.map(mutedOf)).toEqual(['crypto\nspoiler alert', 'crypto\nspoiler alert']);
    expect(urls[1]).toContain('cursor=c1');
  });

  it('a server that rejects the parameter (400) is asked again without it', async () => {
    setMuted(['crypto']);
    vi.mocked(apiGet)
      .mockRejectedValueOnce(new ApiError(400, 'BadRequest', 'validation failed'))
      .mockResolvedValueOnce({ posts: [], nextCursor: null });
    await expect(fetchFeed({ limit: 20 })).resolves.toEqual({ posts: [], nextCursor: null });
    const urls = vi.mocked(apiGet).mock.calls.map((c) => c[0] as string);
    expect(urls.map(mutedOf)).toEqual(['crypto', null]);
  });

  it('other failures are not retried', async () => {
    setMuted(['crypto']);
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiError(503, 'Unavailable', 'down'));
    await expect(fetchFeed({ limit: 20 })).rejects.toBeInstanceOf(ApiError);
    expect(vi.mocked(apiGet)).toHaveBeenCalledTimes(1);
  });
});
