import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/apiClient';
import {
  createOpinion as apiCreateOpinion,
  deleteOpinion as apiDeleteOpinion,
  fetchMyOpinions,
  fetchTopicOpinions,
  voteOpinion,
  type ApiMyOpinion,
  type ApiOpinion,
} from '@/lib/api/opinions';

/**
 * Opinions are pseudonymous. Neither hook here ever holds an account — the only
 * author-ish field on `ApiOpinion` is `opinionId`, the published per-account
 * pseudonym, and the server never sends anything that resolves it to a user.
 * `isMine` and `myVote` are per-viewer, computed against the caller's own id.
 * See `lib/api/opinions.ts` before adding anything to these shapes.
 */

function toApiError(err: unknown, message: string): ApiError {
  return err instanceof ApiError ? err : new ApiError(0, 'NetworkError', message);
}

export interface UseTopicOpinionsResult {
  opinions: ApiOpinion[];
  isLoading: boolean;
  error: ApiError | null;
  refresh: () => Promise<void>;
  /** Post an opinion under this topic and prepend it. Rethrows so callers toast. */
  create: (body: string) => Promise<ApiOpinion>;
  /**
   * Agree (`1`) or disagree (`-1`). Pressing the button already recorded
   * withdraws the vote, so the server decides the outcome — we replace the row
   * with its response rather than predicting it.
   */
  vote: (id: string, value: 1 | -1) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/** The pseudonymous opinions under one topic. */
export function useTopicOpinions(topicId: string | undefined): UseTopicOpinionsResult {
  const [opinions, setOpinions] = useState<ApiOpinion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const inFlightRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    // Clear the flag before bailing, or the caller renders a spinner forever.
    if (!topicId) {
      setIsLoading(false);
      return;
    }
    inFlightRef.current?.abort();
    const controller = new AbortController();
    inFlightRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchTopicOpinions(topicId);
      if (controller.signal.aborted) return;
      setOpinions(data);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(toApiError(err, 'failed to load opinions'));
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  }, [topicId]);

  useEffect(() => {
    void load();
    return () => {
      inFlightRef.current?.abort();
    };
  }, [load]);

  const create = useCallback(
    async (body: string) => {
      if (!topicId) throw new ApiError(0, 'NoTopic', 'no topic to post under');
      const opinion = await apiCreateOpinion(topicId, body);
      setOpinions((prev) => (prev.some((o) => o.id === opinion.id) ? prev : [opinion, ...prev]));
      return opinion;
    },
    [topicId],
  );

  const vote = useCallback(async (id: string, value: 1 | -1) => {
    const updated = await voteOpinion(id, value);
    setOpinions((prev) => prev.map((o) => (o.id === id ? updated : o)));
  }, []);

  const remove = useCallback(async (id: string) => {
    let removed: ApiOpinion | undefined;
    let index = -1;
    setOpinions((prev) => {
      index = prev.findIndex((o) => o.id === id);
      if (index === -1) return prev;
      removed = prev[index];
      return prev.filter((o) => o.id !== id);
    });
    try {
      await apiDeleteOpinion(id);
    } catch (err) {
      // Restore in place so a failed delete doesn't reorder the list.
      if (removed) {
        const restored = removed;
        const at = index;
        setOpinions((prev) => {
          if (prev.some((o) => o.id === restored.id)) return prev;
          const next = [...prev];
          next.splice(at < 0 ? 0 : at, 0, restored);
          return next;
        });
      }
      throw err;
    }
  }, []);

  return { opinions, isLoading, error, refresh: load, create, vote, remove };
}

export interface UseMyOpinionsResult {
  opinions: ApiMyOpinion[];
  isLoading: boolean;
  error: ApiError | null;
  refresh: () => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/**
 * The caller's own opinions — the "My Opinions" tab, and the *only* surface in
 * the app that lists a specific person's opinions. It works because the server
 * gates `/opinions/mine` to the caller; there is no equivalent for anybody
 * else's, deliberately.
 *
 * `enabled` is false while the tab is unselected, so a signed-out or
 * uninterested viewer never fires the request.
 */
export function useMyOpinions(enabled = true): UseMyOpinionsResult {
  const [opinions, setOpinions] = useState<ApiMyOpinion[]>([]);
  // Starts true, not `enabled`. `enabled` flips during the render that first
  // shows the tab, but `load()` only sets the flag inside an effect — so
  // seeding it from `enabled` would paint one frame of the empty state
  // ("you haven't shared an opinion yet") before the spinner. While the tab is
  // closed nothing renders this, so a stuck-true value is invisible.
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const inFlightRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!enabled) return;
    inFlightRef.current?.abort();
    const controller = new AbortController();
    inFlightRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchMyOpinions();
      if (controller.signal.aborted) return;
      setOpinions(data);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(toApiError(err, 'failed to load your opinions'));
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void load();
    return () => {
      inFlightRef.current?.abort();
    };
  }, [load]);

  const remove = useCallback(async (id: string) => {
    let removed: ApiMyOpinion | undefined;
    let index = -1;
    setOpinions((prev) => {
      index = prev.findIndex((o) => o.id === id);
      if (index === -1) return prev;
      removed = prev[index];
      return prev.filter((o) => o.id !== id);
    });
    try {
      await apiDeleteOpinion(id);
    } catch (err) {
      if (removed) {
        const restored = removed;
        const at = index;
        setOpinions((prev) => {
          if (prev.some((o) => o.id === restored.id)) return prev;
          const next = [...prev];
          next.splice(at < 0 ? 0 : at, 0, restored);
          return next;
        });
      }
      throw err;
    }
  }, []);

  return { opinions, isLoading, error, refresh: load, remove };
}
