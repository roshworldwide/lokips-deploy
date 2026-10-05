import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { SharedPost } from '@/lib/api/messages';
import { SharedPostCard } from './SharedPostCard';

const author = { id: 'u1', username: 'bob', name: 'Bob', avatar: null };
const post = (over: Partial<SharedPost>): SharedPost => ({
  id: 'p1', media: [], mediaType: null, content: '', author, ...over,
});

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function renderCard(p: SharedPost | null, tapHandledByParent = false) {
  return render(
    <MemoryRouter initialEntries={['/messages']}>
      <Routes>
        <Route path="/messages" element={<SharedPostCard post={p} tapHandledByParent={tapHandledByParent} />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}
const card = () => screen.getByTestId('shared-post-card');
const aspectOf = (el: HTMLElement) => el.style.aspectRatio.split(' ')[0];

describe('inbox share card (S9–S12, P-g, P-j)', () => {
  it('a clip: 240 wide, as tall as its stored aspect, play button, video badge and @handle on it', () => {
    renderCard(post({ media: ['https://x/v.mp4'], mediaType: 'video', mediaMeta: [{ width: 360, height: 640 }] }));
    expect(card()).toHaveAttribute('href', '/videos?post=p1');
    expect(card().style.width).toBe('240px');
    expect(Number(aspectOf(card()))).toBeCloseTo(9 / 16);
    expect(within(card()).getByTestId('media-kind-badge')).toHaveAttribute('data-kind', 'video');
    expect(within(card()).getByTestId('author-handle-tag')).toHaveTextContent('@bob');
    expect(card().querySelector('.lucide-play')).not.toBeNull();
    // The card is the media only — no caption block under it.
    expect(card()).not.toHaveTextContent('Cooking');
  });

  it('a legacy clip (no type, .mp4 file) still reads as a clip and opens the Clips player', () => {
    renderCard(post({ media: ['https://x/old.MP4?sig=1'], mediaType: null }));
    expect(card()).toHaveAttribute('href', '/videos?post=p1');
    expect(within(card()).getByTestId('media-kind-badge')).toHaveAttribute('data-kind', 'video');
    expect(card().querySelector('video')).not.toBeNull();
    expect(card().querySelector('img')).toBeNull();
  });

  it('a photo: photo badge, no play button, opens the post; its height follows the photo once loaded', () => {
    renderCard(post({ id: 'p2', media: ['https://x/p.jpg'], mediaType: 'image', content: 'Sunset' }));
    expect(card()).toHaveAttribute('href', '/post/p2');
    expect(within(card()).getByTestId('media-kind-badge')).toHaveAttribute('data-kind', 'image');
    expect(card().querySelector('.lucide-play')).toBeNull();
    expect(card()).not.toHaveTextContent('Sunset');
    const img = card().querySelector('img')!;
    expect(img).toHaveClass('lk-fill');
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 1200 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 800 });
    fireEvent.load(img);
    expect(Number(aspectOf(card()))).toBeCloseTo(1.5);
  });

  it('clamps an extreme photo to 16:9', () => {
    renderCard(post({ media: ['https://x/pano.jpg'], mediaType: 'image', mediaMeta: [{ width: 4000, height: 500 }] }));
    expect(Number(aspectOf(card()))).toBeCloseTo(16 / 9);
  });

  it('a text-only post is a compact text card, not a black box', () => {
    renderCard(post({ id: 'p3', content: 'What a finish!' }));
    expect(card()).toHaveTextContent('What a finish!');
    expect(card()).toHaveTextContent('@bob');
    expect(card()).toHaveAttribute('href', '/post/p3');
    expect(within(card()).queryByTestId('media-kind-badge')).toBeNull();
    expect(card()).not.toHaveClass('bg-black');
  });

  it('a post that can no longer be opened says so', () => {
    renderCard(null);
    expect(screen.getByTestId('shared-post-unavailable')).toHaveTextContent('This post is no longer available');
    expect(screen.queryByTestId('shared-post-card')).toBeNull();
  });

  it('opens on its own when nothing around it handles the tap', () => {
    renderCard(post({ media: ['https://x/v.mp4'], mediaType: 'video' }));
    fireEvent.click(card());
    expect(screen.getByTestId('where')).toHaveTextContent('/videos?post=p1');
  });

  it('in a chat bubble a pointer tap is left to the bubble; Enter still opens it', () => {
    renderCard(post({ media: ['https://x/v.mp4'], mediaType: 'video' }), true);
    fireEvent.click(card(), { detail: 1 });
    expect(screen.queryByTestId('where')).toBeNull();
    fireEvent.click(card(), { detail: 0 });
    expect(screen.getByTestId('where')).toHaveTextContent('/videos?post=p1');
  });
});
