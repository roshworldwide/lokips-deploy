import React from 'react';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { PullToRefreshIndicator } from './PullToRefreshIndicator';
import { cn } from '@/lib/utils';

interface RefreshableContentProps {
  children: React.ReactNode;
  onRefresh: () => Promise<void>;
  className?: string;
  threshold?: number;
  maxPullDistance?: number;
}

export function RefreshableContent({
  children,
  onRefresh,
  className,
  threshold = 80,
  maxPullDistance = 120
}: RefreshableContentProps) {
  const {
    containerRef,
    isRefreshing,
    pullDistance,
    canRefresh
  } = usePullToRefresh({
    onRefresh,
    threshold,
    maxPullDistance
  });

  return (
    <div 
      ref={containerRef}
      className={cn(
        "relative",
        className
      )}
      style={{
        WebkitOverflowScrolling: 'touch', // Smooth scrolling on iOS
        overscrollBehavior: 'contain' // Prevent browser pull-to-refresh
      }}
    >
      <PullToRefreshIndicator
        isRefreshing={isRefreshing}
        pullDistance={pullDistance}
        canRefresh={canRefresh}
        threshold={threshold}
      />
      {children}
    </div>
  );
}