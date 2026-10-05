import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FeedVideo } from './FeedVideo';
import { holdPlayback } from '@/lib/playbackHold';

// jsdom has no IntersectionObserver: this one lets a test say when the clip is
// in view.
let observers: { cb: IntersectionObserverCallback; el: Element }[] = [];
class FakeIntersectionObserver {
  constructor(private cb: IntersectionObserverCallback) {}
  observe(el: Element) { observers.push({ cb: this.cb, el }); }
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
const inView = (ratio: number) => act(() => {
  for (const { cb, el } of observers) {
    cb([{ intersectionRatio: ratio, target: el } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
  }
});

const play = vi.fn(() => Promise.resolve());
beforeEach(() => {
  observers = [];
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  play.mockReset().mockImplementation(() => Promise.resolve());
  Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: play });
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', { configurable: true, value: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

const renderClip = () => render(<MemoryRouter><FeedVideo src="https://cdn.example/a.mp4" postId="p1" /></MemoryRouter>);

describe('feed autoplay and the Send screen (P-e)', () => {
  it('plays a clip that comes into view', () => {
    renderClip();
    inView(1);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('a clip that comes into view while Send is open waits, and starts when it closes', () => {
    renderClip();
    const release = holdPlayback();
    inView(1);
    expect(play).not.toHaveBeenCalled();
    act(() => release());
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('…unless it has left the view by then', () => {
    renderClip();
    const release = holdPlayback();
    inView(1);
    inView(0);
    act(() => release());
    expect(play).not.toHaveBeenCalled();
  });

  // Last: before the fix this flipped the module-wide "sound unlocked" flag.
  it('a pause that interrupts the start (AbortError) is not "autoplay blocked" — no muted retry', async () => {
    play.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('interrupted by pause()'), { name: 'AbortError' })));
    const { container } = renderClip();
    inView(1);
    await act(async () => {});
    expect(play).toHaveBeenCalledTimes(1);
    expect(container.querySelector('video')!.muted).toBe(false);
  });
});
