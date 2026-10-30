import React from 'react';
import { AlertTriangle, Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { OFFLINE_MESSAGE } from '@/lib/apiClient';
import { useLanguage } from '@/contexts/LanguageContext';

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
export const FeedLoadingMore: React.FC = () => {
  const { t } = useLanguage();
  return (
    <div className="flex items-center justify-center py-6 text-sm text-muted-foreground gap-2">
      <Loader2 className="w-4 h-4 animate-spin" />
      <span>{t('feed.loading_more', 'Loading more posts…')}</span>
    </div>
  );
};

/**
 * Empty state when the feed loaded successfully but has zero posts.
 *
 * The default copy moved out of the parameter list: a default argument is
 * evaluated before the body, so it cannot call `t()` and would have pinned
 * this one string to English in every language.
 */
export const FeedEmpty: React.FC<{ message?: string }> = ({ message }) => {
  const { t } = useLanguage();
  return (
    <div className="border border-dashed border-border rounded-2xl py-12 text-center text-muted-foreground">
      {message ?? t('feed.no_posts_be_first', 'No posts yet. Be the first to share something.')}
    </div>
  );
};

/**
 * Friendly "can't reach the server" card. Deliberately neutral (not red/alarming)
 * because being offline is not an application error — the user just needs to
 * reconnect. Any content already loaded stays on screen behind/above this.
 */
export const FeedOfflineState: React.FC<{
  message?: string;
  onRetry: () => void;
  isRetrying?: boolean;
}> = ({ message, onRetry, isRetrying = false }) => {
  const { t } = useLanguage();
  return (
    <div
      className="border border-border bg-muted/40 rounded-2xl p-6 flex flex-col items-center text-center gap-3"
      role="status"
      data-testid="offline-state"
    >
      <WifiOff className="w-6 h-6 text-muted-foreground" />
      <div className="text-sm font-semibold text-foreground">{t('feed.offline', "You're offline")}</div>
      {/* `OFFLINE_MESSAGE` lives in apiClient, where there is no hook to call,
          so it is the English source for this key rather than the text shown. */}
      <div className="text-sm text-muted-foreground max-w-sm">
        {message ?? t('feed.offline_message', OFFLINE_MESSAGE)}
      </div>
      <button
        onClick={onRetry}
        disabled={isRetrying}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-foreground text-background text-sm font-medium hover:opacity-90 disabled:opacity-60"
      >
        {isRetrying ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
        {t('common.try_again', 'Try again')}
      </button>
    </div>
  );
};

/**
 * Retry card shown when a call failed. When the failure was a transport-level
 * one (`isOffline`) we render the friendly offline card instead of a raw host
 * error string.
 */
export const FeedErrorState: React.FC<{
  message?: string;
  onRetry: () => void;
  isRetrying?: boolean;
  isOffline?: boolean;
}> = ({ message, onRetry, isRetrying = false, isOffline = false }) => {
  const { t } = useLanguage();
  if (isOffline) return <FeedOfflineState onRetry={onRetry} isRetrying={isRetrying} />;
  return (
    <div
      className="border border-red-300 bg-red-50 dark:bg-red-950/30 rounded-2xl p-6 flex flex-col items-center text-center gap-3"
      role="alert"
    >
      <AlertTriangle className="w-6 h-6 text-red-600" />
      <div className="text-sm text-red-700 dark:text-red-200">
        {message ?? t('feed.load_failed', 'Failed to load feed.')}
      </div>
      <button
        onClick={onRetry}
        disabled={isRetrying}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-60"
      >
        {isRetrying ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
        {t('reply.tap_retry', 'Tap to retry')}
      </button>
    </div>
  );
};

/**
 * Slim banner for when the app is offline but we DO have cached content to show.
 * Renders inline above the cached list rather than replacing it.
 */
export const OfflineBanner: React.FC<{ onRetry?: () => void; isRetrying?: boolean }> = ({
  onRetry,
  isRetrying = false,
}) => {
  const { t } = useLanguage();
  return (
    <div
      className="flex items-center gap-2 px-4 py-2 text-sm bg-muted/60 border-b border-border text-muted-foreground"
      role="status"
      data-testid="offline-banner"
    >
      <WifiOff className="w-4 h-4 flex-shrink-0" />
      <span className="flex-1">
        {t('feed.offline_cached', "You're offline — showing saved content.")}
      </span>
      {onRetry && (
        <button
          onClick={onRetry}
          disabled={isRetrying}
          className="font-medium text-foreground hover:underline disabled:opacity-60"
        >
          {isRetrying ? t('common.retrying', 'Retrying…') : t('common.retry', 'Retry')}
        </button>
      )}
    </div>
  );
};
