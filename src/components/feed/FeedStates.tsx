import React from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';

/** A small placeholder card that mimics a single post's height. */
export const PostSkeleton: React.FC = () => (
  <div className="border border-border rounded-2xl p-4 bg-card animate-pulse" data-testid="post-skeleton">
    <div className="flex items-start gap-3">
      <div className="w-10 h-10 rounded-full bg-muted/70" />
      <div className="flex-1 min-w-0 space-y-2">
        <div className="flex items-center gap-2">
          <div className="h-4 w-32 bg-muted/70 rounded" />
          <div className="h-3 w-20 bg-muted/50 rounded" />
        </div>
        <div className="h-3 w-full bg-muted/60 rounded" />
        <div className="h-3 w-3/4 bg-muted/60 rounded" />
        <div className="h-3 w-5/6 bg-muted/60 rounded" />
        <div className="flex gap-6 pt-3">
          <div className="h-4 w-12 bg-muted/50 rounded" />
          <div className="h-4 w-12 bg-muted/50 rounded" />
          <div className="h-4 w-12 bg-muted/50 rounded" />
          <div className="h-4 w-12 bg-muted/50 rounded" />
        </div>
      </div>
    </div>
  </div>
);

/** Renders N stacked PostSkeletons. */
export const FeedSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-4">
    {Array.from({ length: count }).map((_, i) => (
      <PostSkeleton key={i} />
    ))}
  </div>
);

/** Inline loader used at the bottom of the feed during pagination. */
export const FeedLoadingMore: React.FC = () => (
  <div className="flex items-center justify-center py-6 text-sm text-muted-foreground gap-2">
    <Loader2 className="w-4 h-4 animate-spin" />
    <span>Loading more posts…</span>
  </div>
);

/** Empty state when the feed loaded successfully but has zero posts. */
export const FeedEmpty: React.FC<{ message?: string }> = ({ message = 'No posts yet. Be the first to share something.' }) => (
  <div className="border border-dashed border-border rounded-2xl py-12 text-center text-muted-foreground">
    {message}
  </div>
);

/** Retry card shown when a feed call failed (network / 5xx). */
export const FeedErrorState: React.FC<{
  message?: string;
  onRetry: () => void;
  isRetrying?: boolean;
}> = ({ message = 'Failed to load feed.', onRetry, isRetrying = false }) => (
  <div
    className="border border-red-300 bg-red-50 dark:bg-red-950/30 rounded-2xl p-6 flex flex-col items-center text-center gap-3"
    role="alert"
  >
    <AlertTriangle className="w-6 h-6 text-red-600" />
    <div className="text-sm text-red-700 dark:text-red-200">{message}</div>
    <button
      onClick={onRetry}
      disabled={isRetrying}
      className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-60"
    >
      {isRetrying ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
      Tap to retry
    </button>
  </div>
);
