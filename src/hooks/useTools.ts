import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/apiClient';
import {
  fetchTools,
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
  error: ApiError | null;
  query: ToolListQuery;
  setQuery: (q: Partial<ToolListQuery>) => void;
  refresh: () => Promise<void>;
  prependTool: (tool: ApiTool) => void;
  patchTool: (id: string, updates: Partial<ApiTool>) => void;
  removeTool: (id: string) => void;
  /** Optimistic like toggle — mirrors the save-post pattern. */
  toggleLike: (id: string) => Promise<void>;
  /** Optimistic save toggle. */
  toggleSave: (id: string) => Promise<void>;
}

const DEFAULT_LIMIT = 50;

export function useTools(initialQuery: ToolListQuery = {}): UseToolsResult {
  const [tools, setTools] = useState<ApiTool[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [query, setQueryState] = useState<ToolListQuery>({ limit: DEFAULT_LIMIT, ...initialQuery });
  const inFlightRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (refreshing = false) => {
      inFlightRef.current?.abort();
      inFlightRef.current = new AbortController();
      if (refreshing) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);
      try {
        const data = await fetchTools(query);
        setTools(data);
      } catch (err) {
        const apiErr = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load tools');
        setError(apiErr);
      } finally {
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
      // Optimistic update
      patchTool(id, {
        isLiked: !wasLiked,
        likesCount: wasLiked ? tool.likesCount - 1 : tool.likesCount + 1,
      });
      try {
        if (wasLiked) await unlikeTool(id);
        else await likeTool(id);
      } catch {
        // Rollback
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
      // Optimistic update
      patchTool(id, {
        isSaved: !wasSaved,
        savesCount: wasSaved ? tool.savesCount - 1 : tool.savesCount + 1,
      });
      try {
        if (wasSaved) await unsaveTool(id);
        else await saveTool(id);
      } catch {
        // Rollback
        patchTool(id, { isSaved: wasSaved, savesCount: tool.savesCount });
      }
    },
    [tools, patchTool],
  );

  return {
    tools,
    isLoading,
    isRefreshing,
    error,
    query,
    setQuery,
    refresh,
    prependTool,
    patchTool,
    removeTool,
    toggleLike,
    toggleSave,
  };
}
