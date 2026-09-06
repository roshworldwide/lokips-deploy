import React from 'react';
import { useImpression } from './useImpression';
import type { AnalyticsEventName } from './events';
import type { AnalyticsProps } from './analytics';

/**
 * Wraps children in an element whose visibility drives an impression event.
 *
 * A component rather than a bare hook because impressions are fired from
 * inside `.map()` over a list, where hooks cannot be called.
 *
 * The wrapper is a real block, deliberately NOT `display: contents`: an
 * element with `display: contents` generates no box at all, so
 * IntersectionObserver never reports it and the impression would silently
 * never fire. `className` is passed through so a caller can restore whatever
 * layout the extra element displaced.
 */
export function Impression({
  event,
  id,
  properties,
  dwellMs,
  className,
  children,
}: {
  event: AnalyticsEventName;
  id: string | null | undefined;
  properties?: AnalyticsProps;
  dwellMs?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useImpression(event, id, properties ?? {}, dwellMs);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
