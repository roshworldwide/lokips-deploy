import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/apiClient';
import {
  fetchToolsPage,
  likeTool,
  unlikeTool,
  saveTool,
  unsaveTool,
  type ApiTool,
  type ToolListQuery,
} from '@/lib/api/tools';

export interface UseToolsResult {
  tools: ApiTool[];
  isLoading: boolean;
  isRefreshing: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  error: ApiError | null;
  query: ToolListQuery;
  setQuery: (q: Partial<ToolListQuery>) => void;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  prependTool: (tool: ApiTool) => void;
  patchTool: (id: string, updates: Partial<ApiTool>) => void;
  removeTool: (id: string) => void;
  toggleLike: (id: string) => Promise<void>;
  toggleSave: (id: string) => Promise<void>;
}

const DEFAULT_LIMIT = 50;

function appendDeduped(prev: ApiTool[], next: ApiTool[]): ApiTool[] {
  if (next.length === 0) return prev;
  const seen = new Set(prev.map((t) => t.id));
  const fresh = next.filter((t) => !seen.has(t.id));
  return fresh.length === 0 ? prev : [...prev, ...fresh];
}

export function useTools(initialQuery: ToolListQuery = {}): UseToolsResult {
  const [tools, setTools] = useState<ApiTool[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [query, setQueryState] = useState<ToolListQuery>({ limit: DEFAULT_LIMIT, ...initialQuery });
  const inFlightRef = useRef<AbortController | null>(null);
  const nextCursorRef = useRef<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const loadingRef = useRef(false);

  const load = useCallback(
    async (refreshing = false) => {
      inFlightRef.current?.abort();
      inFlightRef.current = new AbortController();
      loadingRef.current = true;
      nextCursorRef.current = null;
      setHasMore(false);
      if (refreshing) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);
      try {
        const { tools: page, nextCursor } = await fetchToolsPage({ ...query, cursor: undefined });
        setTools(page);
        nextCursorRef.current = nextCursor;
        setHasMore(nextCursor != null);
      } catch (err) {
        const apiErr = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load tools');
        setError(apiErr);
      } finally {
        loadingRef.current = false;
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query.q, query.category, query.ownerId, query.limit],
  );

  useEffect(() => {
    void load();
    return () => {
      inFlightRef.current?.abort();
    };
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  const loadMore = useCallback(async () => {
    if (loadingRef.current) return;
    const cursor = nextCursorRef.current;
    if (cursor == null) return;
    loadingRef.current = true;
    setIsLoadingMore(true);
    try {
      const { tools: page, nextCursor } = await fetchToolsPage({ ...query, cursor });
      setTools((prev) => appendDeduped(prev, page));
      nextCursorRef.current = nextCursor;
      setHasMore(nextCursor != null);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load more tools');
      setError(apiErr);
    } finally {
      loadingRef.current = false;
      setIsLoadingMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.q, query.category, query.ownerId, query.limit]);

  const setQuery = useCallback((updates: Partial<ToolListQuery>) => {
    setQueryState((prev) => ({ ...prev, ...updates }));
  }, []);

  const patchTool = useCallback((id: string, updates: Partial<ApiTool>) => {
    setTools((prev) => prev.map((t) => (t.id === id ? { ...t, ...updates } : t)));
  }, []);

  const prependTool = useCallback((tool: ApiTool) => {
    setTools((prev) => (prev.some((t) => t.id === tool.id) ? prev : [tool, ...prev]));
  }, []);

  const removeTool = useCallback((id: string) => {
    setTools((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toggleLike = useCallback(
    async (id: string) => {
      const tool = tools.find((t) => t.id === id);
      if (!tool) return;
      const wasLiked = tool.isLiked;
      patchTool(id, {
        isLiked: !wasLiked,
        likesCount: wasLiked ? tool.likesCount - 1 : tool.likesCount + 1,
      });
      try {
        if (wasLiked) await unlikeTool(id);
        else await likeTool(id);
      } catch {
        patchTool(id, { isLiked: wasLiked, likesCount: tool.likesCount });
      }
    },
    [tools, patchTool],
  );

  const toggleSave = useCallback(
    async (id: string) => {
      const tool = tools.find((t) => t.id === id);
      if (!tool) return;
      const wasSaved = tool.isSaved;
      patchTool(id, {
        isSaved: !wasSaved,
        savesCount: wasSaved ? tool.savesCount - 1 : tool.savesCount + 1,
      });
      try {
        if (wasSaved) await unsaveTool(id);
        else await saveTool(id);
      } catch {
        patchTool(id, { isSaved: wasSaved, savesCount: tool.savesCount });
      }
    },
    [tools, patchTool],
  );

  return {
    tools,
    isLoading,
    isRefreshing,
    isLoadingMore,
    hasMore,
    error,
    query,
    setQuery,
    refresh,
    loadMore,
    prependTool,
    patchTool,
    removeTool,
    toggleLike,
    toggleSave,
  };
}
