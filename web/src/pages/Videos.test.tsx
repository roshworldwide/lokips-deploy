import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me', followingList: [] } }) }));
vi.mock('@/lib/api/posts', () => ({ fetchPost: vi.fn(), fetchFeed: vi.fn(), logImpression: vi.fn() }));

import { installMemoryLocalStorage } from '@/test/memoryLocalStorage';
import { ApiError } from '@/lib/apiClient';
import { fetchFeed, fetchPost } from '@/lib/api/posts';
import type { Post } from '@/lib/index';
import Videos from './Videos';

const clip = (id: string): Post =>
  ({ id, userId: 'u', authorHandle: 'dev', content: `clip ${id}`, media: `https://x/${id}.mp4`, mediaType: 'video', likes: 0, comments: 0, shares: 0, reposts: 0, timestamp: '' }) as Post;

// The reels read engagement from localStorage.
installMemoryLocalStorage();

beforeEach(() => {
  vi.mocked(fetchFeed).mockReset().mockResolvedValue({ posts: [clip('s1'), clip('s2')], nextCursor: null });
  vi.mocked(fetchPost).mockReset();
  Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: vi.fn(() => Promise.resolve()) });
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', { configurable: true, value: vi.fn() });
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/videos" element={<Videos />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Clips opened at a shared clip (S13, P-j)', () => {
  it('plays that clip first', async () => {
    vi.mocked(fetchPost).mockResolvedValue(clip('shared'));
    const { container } = renderAt('/videos?post=shared');
    await waitFor(() => expect(container.querySelector('[data-post-id="shared"]')).not.toBeNull());
    expect(container.querySelector('.reel-item')?.getAttribute('data-post-id')).toBe('shared');
  });

  it('a clip that is gone says so — it never silently plays other clips', async () => {
    vi.mocked(fetchPost).mockRejectedValue(new ApiError(404, 'Not Found', 'post not found'));
    const { container } = renderAt('/videos?post=gone');
    expect(await screen.findByText('This post is no longer available')).toBeInTheDocument();
    expect(container.querySelector('.reel-item')).toBeNull();
    // Moving on is the viewer's choice.
    fireEvent.click(screen.getByRole('button', { name: 'Watch other clips' }));
    await waitFor(() => expect(container.querySelector('[data-post-id="s1"]')).not.toBeNull());
  });

  it('a post that is not a clip is unavailable here too', async () => {
    vi.mocked(fetchPost).mockResolvedValue({ ...clip('photo'), media: 'https://x/p.jpg', mediaType: 'image' } as Post);
    renderAt('/videos?post=photo');
    expect(await screen.findByText('This post is no longer available')).toBeInTheDocument();
  });

  it('offline offers a retry instead', async () => {
    vi.mocked(fetchPost).mockRejectedValueOnce(new ApiError(0, 'NetworkError', 'offline')).mockResolvedValueOnce(clip('shared'));
    const { container } = renderAt('/videos?post=shared');
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(container.querySelector('.reel-item')?.getAttribute('data-post-id')).toBe('shared'));
  });
});
