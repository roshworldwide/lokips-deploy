import { useEffect, useRef } from 'react';
import { trackOnce } from './analytics';
import type { AnalyticsEventName, } from './events';
import type { AnalyticsProps } from './analytics';

/**
 * Fire an impression once the element has been visible for a dwell period,
 * and at most once per id per session.
 *
 * The spec defines `post_viewed` as "Post enters viewport >= 1s". Neither half
 * is satisfied by firing on mount: a React list mounts rows the user never
 * scrolls to, and re-mounts them on every re-render. IntersectionObserver
 * gives real visibility; the timer, cleared the moment the element leaves,
 * enforces the ">= 1s" so a fast scroll past counts for nothing.
 */
export function useImpression(
  event: AnalyticsEventName,
  id: string | null | undefined,
  properties: AnalyticsProps = {},
  dwellMs = 1000,
) {
  const ref = useRef<HTMLDivElement | null>(null);
  // Keep the latest props without making them a dependency — a fresh object
  // literal on every render would otherwise tear down the observer each time.
  const propsRef = useRef(properties);
  propsRef.current = properties;

  useEffect(() => {
    const el = ref.current;
    if (!el || !id) return;
    if (typeof IntersectionObserver === 'undefined') return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            timer ??= setTimeout(() => {
              trackOnce(event, id, propsRef.current);
            }, dwellMs);
          } else if (timer) {
            clearTimeout(timer);
            timer = null;
          }
        }
      },
      // Half the card visible is "in the viewport" for a feed; requiring 100%
      // would never fire for a post taller than the window.
      { threshold: 0.5 },
    );
    observer.observe(el);
    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [event, id, dwellMs]);

  return ref;
}
