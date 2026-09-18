import React from 'react';
import { useImpression } from './useImpression';
import type { AnalyticsEventName } from './events';
import type { AnalyticsProps } from './analytics';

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
