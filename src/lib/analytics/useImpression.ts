import { useEffect, useRef } from 'react';
import { trackOnce } from './analytics';
import type { AnalyticsEventName, } from './events';
import type { AnalyticsProps } from './analytics';

export function useImpression(
  event: AnalyticsEventName,
  id: string | null | undefined,
  properties: AnalyticsProps = {},
  dwellMs = 1000,
) {
  const ref = useRef<HTMLDivElement | null>(null);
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
