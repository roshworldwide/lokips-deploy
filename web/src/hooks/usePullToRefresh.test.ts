import { describe, it, expect, afterEach } from 'vitest';
import { isScrolledToTop } from './usePullToRefresh';

/**
 * The feed scrolls inside XLayout's `#main-scroll-container`, never the page.
 * Pull-to-refresh used to look only at `window.scrollY` and its own wrapper
 * (always 0), so a downward swipe ANYWHERE in the feed started a pull: it
 * blocked scrolling back up and refreshed the feed instead.
 */
function mount(scrollTop: number) {
  const scroller = document.createElement('div');
  scroller.id = 'main-scroll-container';
  scroller.style.overflowY = 'auto';
  const wrapper = document.createElement('div');
  scroller.appendChild(wrapper);
  document.body.appendChild(scroller);
  scroller.scrollTop = scrollTop;
  return wrapper;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('isScrolledToTop', () => {
  it('is true at the top of the scrolling container', () => {
    expect(isScrolledToTop(mount(0))).toBe(true);
  });

  it('is false mid-feed, even though the page and the wrapper are at 0', () => {
    expect(isScrolledToTop(mount(1500))).toBe(false);
  });

  it('works outside any scrolling container', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    expect(isScrolledToTop(el)).toBe(true);
  });
});
