import { useCallback, useEffect, useRef, useState } from 'react';
import type { Post } from '@/lib/index';
import { fetchFeed, fetchFollowingFeed, type PostPage } from '@/lib/api/posts';
import { ApiError } from '@/lib/apiClient';

export type FeedKind = 'forYou' | 'following';

export interface UseFeedResult {
  posts: Post[];
  isLoading: boolean;       // initial fetch in flight
  isLoadingMore: boolean;   // a "load more" call in flight
  isRefreshing: boolean;    // a refresh-from-top is in flight
  error: ApiError | null;   // populated only when the *last* call failed
  hasMore: boolean;         // false once the API returns nextCursor: null
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  /** Optimistically prepend a post (e.g. after a successful create). */
  prependPost: (post: Post) => void;
  /** Mutate a single post in-place (used after PATCH). */
  patchPost: (postId: string, updates: Partial<Post>) => void;
  /** Drop a post (used after DELETE). */
  removePost: (postId: string) => void;
  /** Replace the whole list (rarely needed). */
  setPosts: (posts: Post[]) => void;
}

const PAGE_SIZE = 20;

/**
 * Fetches the feed once on mount, supports infinite scroll via `loadMore()`,
 * a pull-to-refresh via `refresh()`, and exposes loading + error state for
 * skeleton / retry UI.
 */
export function useFeed(kind: FeedKind = 'forYou', enabled: boolean = true): UseFeedResult {
  const [posts, setPosts] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(enabled);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<ApiError | null>(null);

  const inFlightRef = useRef<AbortController | null>(null);

  const fetcher = kind === 'following' ? fetchFollowingFeed : fetchFeed;

  /** First-page load: replaces everything. */
  const loadInitial = useCallback(async () => {
    if (!enabled) return;
    inFlightRef.current?.abort();
    inFlightRef.current = new AbortController();
    setIsLoading(true);
    setError(null);
    try {
      const page: PostPage = await fetcher({ limit: PAGE_SIZE });
      setPosts(page.posts);
      setCursor(page.nextCursor);
      setHasMore(!!page.nextCursor);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load feed');
      setError(apiErr);
    } finally {
      setIsLoading(false);
    }
  }, [enabled, fetcher]);

  useEffect(() => {
    void loadInitial();
    return () => {
      inFlightRef.current?.abort();
    };
  }, [loadInitial]);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setIsRefreshing(true);
    setError(null);
    try {
      const page = await fetcher({ limit: PAGE_SIZE });
      setPosts(page.posts);
      setCursor(page.nextCursor);
      setHasMore(!!page.nextCursor);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to refresh feed');
      setError(apiErr);
    } finally {
      setIsRefreshing(false);
    }
  }, [enabled, fetcher]);

  const loadMore = useCallback(async () => {
    if (!enabled || isLoadingMore || !hasMore || !cursor) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const page = await fetcher({ cursor, limit: PAGE_SIZE });
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...page.posts.filter((p) => !seen.has(p.id))];
      });
      setCursor(page.nextCursor);
      setHasMore(!!page.nextCursor);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load more');
      setError(apiErr);
    } finally {
      setIsLoadingMore(false);
    }
  }, [enabled, isLoadingMore, hasMore, cursor, fetcher]);

  const prependPost = useCallback((post: Post) => {
    setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
  }, []);

  const patchPost = useCallback((postId: string, updates: Partial<Post>) => {
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...updates } : p)));
  }, []);

  const removePost = useCallback((postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  }, []);

  return {
    posts,
    isLoading,
    isLoadingMore,
    isRefreshing,
    error,
    hasMore,
    refresh,
    loadMore,
    prependPost,
    patchPost,
    removePost,
    setPosts,
  };
}
