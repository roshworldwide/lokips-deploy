import React from 'react';
import { Loader2, ArrowDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/contexts/LanguageContext';

interface PullToRefreshIndicatorProps {
  isRefreshing: boolean;
  pullDistance: number;
  canRefresh: boolean;
  threshold?: number;
}

export function PullToRefreshIndicator({
  isRefreshing,
  pullDistance,
  canRefresh,
  threshold = 80
}: PullToRefreshIndicatorProps) {
  const { t } = useLanguage();
  const opacity = Math.min(pullDistance / threshold, 1);
  const rotation = canRefresh ? 180 : 0;

  if (pullDistance === 0 && !isRefreshing) return null;

  return (
    <div 
      className="absolute top-0 left-0 right-0 flex items-center justify-center py-4 z-10"
      style={{ 
        opacity: isRefreshing ? 1 : opacity,
        transform: `translateY(${Math.max(0, pullDistance - 60)}px)`
      }}
    >
      <div className="flex items-center gap-2 text-muted-foreground">
        {isRefreshing ? (
          <>
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
            <span className="text-sm font-medium">{t('feed.refreshing', 'Refreshing…')}</span>
          </>
        ) : (
          <>
            <ArrowDown 
              className={cn(
                "w-5 h-5 transition-transform duration-200",
                canRefresh && "text-primary"
              )}
              style={{ transform: `rotate(${rotation}deg)` }}
            />
            <span className="text-sm font-medium">
              {canRefresh
                ? t('feed.release_to_refresh', 'Release to refresh')
                : t('feed.pull_to_refresh', 'Pull to refresh')}
            </span>
          </>
        )}
      </div>
    </div>
  );
}