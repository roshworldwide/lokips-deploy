import { useEffect, type RefObject } from 'react';

export function useKeyboardInset(ref: RefObject<HTMLElement>): void {
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const el = ref.current;
    if (!vv || !el) return;

    const update = () => {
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
