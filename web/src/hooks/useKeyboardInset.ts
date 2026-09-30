import { useEffect, type RefObject } from 'react';

/**
 * Keeps a bottom-anchored composer clear of the on-screen keyboard on mobile.
 *
 * When the soft keyboard opens, `window.visualViewport` shrinks but the layout
 * viewport (and our scroll container) does not — so a reply box pinned to the
 * bottom ends up hidden behind the keyboard. This hook watches visualViewport
 * `resize` + `scroll` and pads the bottom of the given scroll container by the
 * exact keyboard overlap (plus the iOS safe-area inset), so the composer stays
 * visible and scrollable.
 *
 * Pass the ref of the element that actually scrolls (the one with
 * `overflow-y: auto`). The padding is cleaned up on unmount / when the keyboard
 * closes.
 */
export function useKeyboardInset(ref: RefObject<HTMLElement>): void {
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const el = ref.current;
    if (!vv || !el) return;

    const update = () => {
      // How much of the layout viewport the keyboard is covering at the bottom.
      const overlap = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      el.style.paddingBottom =
        overlap > 0 ? `calc(${overlap}px + env(safe-area-inset-bottom))` : '';
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      el.style.paddingBottom = '';
    };
  }, [ref]);
}
