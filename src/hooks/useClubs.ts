import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/apiClient';
import {
  fetchClubs,
  joinClub as apiJoinClub,
  leaveClub as apiLeaveClub,
  type ApiClub,
  type ClubListQuery,
} from '@/lib/api/clubs';

export interface UseClubsResult {
  clubs: ApiClub[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: ApiError | null;
  refresh: () => Promise<void>;
  /** Optimistically update a single club in the list. */
  patchClub: (id: string, updates: Partial<ApiClub>) => void;
  /** Prepend a newly created club to the list. */
  prependClub: (club: ApiClub) => void;
  /** Toggle join/leave with optimistic update and server sync. */
  toggleJoin: (id: string) => Promise<void>;
}

export function useClubs(query: ClubListQuery = {}): UseClubsResult {
  const [clubs, setClubs] = useState<ApiClub[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const inFlightRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (refreshing = false) => {
      inFlightRef.current?.abort();
      inFlightRef.current = new AbortController();
      if (refreshing) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);
      try {
        const data = await fetchClubs(query);
        setClubs(data);
      } catch (err) {
        const apiErr = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load clubs');
        setError(apiErr);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query.category, query.q, query.limit],
  );

  useEffect(() => {
    void load();
    return () => {
      inFlightRef.current?.abort();
    };
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  const patchClub = useCallback((id: string, updates: Partial<ApiClub>) => {
    setClubs((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));
  }, []);

  const prependClub = useCallback((club: ApiClub) => {
    setClubs((prev) => (prev.some((c) => c.id === club.id) ? prev : [club, ...prev]));
  }, []);

  const toggleJoin = useCallback(
    async (id: string) => {
      const club = clubs.find((c) => c.id === id);
      if (!club) return;

      if (club.isJoined) {
        // Optimistic: leave
        patchClub(id, { isJoined: false, memberCount: Math.max(0, club.memberCount - 1), memberStatus: null });
        try {
          await apiLeaveClub(id);
        } catch {
          // Rollback
          patchClub(id, { isJoined: true, memberCount: club.memberCount, memberStatus: club.memberStatus });
        }
      } else {
        // Optimistic: join (pending if requiresApproval, else active)
        const optimisticStatus = club.requiresApproval ? 'pending' : 'active';
        const optimisticJoined = !club.requiresApproval;
        patchClub(id, {
          isJoined: optimisticJoined,
          memberStatus: optimisticStatus,
          memberCount: optimisticJoined ? club.memberCount + 1 : club.memberCount,
        });
        try {
          const result = await apiJoinClub(id);
          patchClub(id, {
            isJoined: result.status === 'active',
            memberStatus: result.status,
            memberCount: result.status === 'active' ? club.memberCount + 1 : club.memberCount,
          });
        } catch {
          // Rollback
          patchClub(id, { isJoined: false, memberStatus: null, memberCount: club.memberCount });
        }
      }
    },
    [clubs, patchClub],
  );

  return { clubs, isLoading, isRefreshing, error, refresh, patchClub, prependClub, toggleJoin };
}
