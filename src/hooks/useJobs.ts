import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/apiClient';
import { fetchJobs, type ApiJob, type JobListQuery } from '@/lib/api/jobs';

export interface UseJobsResult {
  jobs: ApiJob[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: ApiError | null;
  query: JobListQuery;
  setQuery: (q: Partial<JobListQuery>) => void;
  refresh: () => Promise<void>;
  prependJob: (job: ApiJob) => void;
  patchJob: (id: string, updates: Partial<ApiJob>) => void;
  removeJob: (id: string) => void;
}

const DEFAULT_LIMIT = 50;

export function useJobs(initialQuery: JobListQuery = {}): UseJobsResult {
  const [jobs, setJobs] = useState<ApiJob[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [query, setQueryState] = useState<JobListQuery>({ limit: DEFAULT_LIMIT, ...initialQuery });
  const inFlightRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (refreshing = false) => {
      inFlightRef.current?.abort();
      inFlightRef.current = new AbortController();
      if (refreshing) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);
      try {
        const data = await fetchJobs(query);
        setJobs(data);
      } catch (err) {
        const apiErr = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load jobs');
        setError(apiErr);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query.q, query.mode, query.type, query.publisherId, query.limit],
  );

  useEffect(() => {
    void load();
    return () => {
      inFlightRef.current?.abort();
    };
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  const setQuery = useCallback((updates: Partial<JobListQuery>) => {
    setQueryState((prev) => ({ ...prev, ...updates }));
  }, []);

  const prependJob = useCallback((job: ApiJob) => {
    setJobs((prev) => {
      // Hot jobs float to top within their group
      if (job.isHot) return [job, ...prev];
      const hotJobs = prev.filter((j) => j.isHot);
      const normalJobs = prev.filter((j) => !j.isHot);
      return [...hotJobs, job, ...normalJobs];
    });
  }, []);

  const patchJob = useCallback((id: string, updates: Partial<ApiJob>) => {
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...updates } : j)));
  }, []);

  const removeJob = useCallback((id: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== id));
  }, []);

  return { jobs, isLoading, isRefreshing, error, query, setQuery, refresh, prependJob, patchJob, removeJob };
}
