import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/apiClient';
import {
  createTopic as apiCreateTopic,
  deleteTopic as apiDeleteTopic,
  fetchTopics,
  type ApiTopic,
  type CreateTopicPayload,
  type TopicListQuery,
} from '@/lib/api/opinions';

export interface UseTopicsResult {
  topics: ApiTopic[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: ApiError | null;
  refresh: () => Promise<void>;
  /** Create a topic and prepend it to the list. Rethrows so callers can toast. */
  create: (payload: CreateTopicPayload) => Promise<ApiTopic>;
  /** Delete a topic, removing it optimistically and restoring it on failure. */
  remove: (id: string) => Promise<void>;
}

/**
 * Loads L.Topics. Pass `creator` (a username) for the profile tab, or omit it
 * for the Opinions section feed.
 */
export function useTopics(query: TopicListQuery = {}): UseTopicsResult {
  const [topics, setTopics] = useState<ApiTopic[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const inFlightRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (refreshing = false) => {
      inFlightRef.current?.abort();
      const controller = new AbortController();
      inFlightRef.current = controller;
      if (refreshing) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);
      try {
        const data = await fetchTopics(query);
        // A newer load (or unmount) superseded this one — drop the result
        // rather than overwriting fresher state.
        if (controller.signal.aborted) return;
        setTopics(data);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load topics'));
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    // Depend on the fields, not on `query` — callers pass an object literal, so
    // depending on the object would refetch every render. Safe only because
    // these three are exactly what `fetchTopics` reads: **add a field to
    // `TopicListQuery` and you must add it here**, or the new field will
    // silently never trigger a refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query.creator, query.q, query.limit],
  );

  useEffect(() => {
    void load();
    return () => {
      inFlightRef.current?.abort();
    };
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  const create = useCallback(async (payload: CreateTopicPayload) => {
    const topic = await apiCreateTopic(payload);
    setTopics((prev) => (prev.some((t) => t.id === topic.id) ? prev : [topic, ...prev]));
    return topic;
  }, []);

  const remove = useCallback(async (id: string) => {
    let removed: ApiTopic | undefined;
    let index = -1;
    setTopics((prev) => {
      index = prev.findIndex((t) => t.id === id);
      if (index === -1) return prev;
      removed = prev[index];
      return prev.filter((t) => t.id !== id);
    });
    try {
      await apiDeleteTopic(id);
    } catch (err) {
      // Put it back where it was, so a failed delete doesn't reorder the list.
      if (removed) {
        const restored = removed;
        const at = index;
        setTopics((prev) => {
          if (prev.some((t) => t.id === restored.id)) return prev;
          const next = [...prev];
          next.splice(at < 0 ? 0 : at, 0, restored);
          return next;
        });
      }
      throw err;
    }
  }, []);

  return { topics, isLoading, isRefreshing, error, refresh, create, remove };
}
