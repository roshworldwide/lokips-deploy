import { AxiosError } from 'axios';

export function analyticsReason(err: unknown): string {
  const status = (err as AxiosError)?.response?.status;
  if (typeof status === 'number') {
    if (status === 400) return 'validation';
    if (status === 401) return 'invalid_credentials';
    if (status === 403) return 'forbidden';
    if (status === 404) return 'not_found';
    if (status === 409) return 'conflict';
    if (status === 429) return 'rate_limited';
    if (status >= 500) return 'server';
    return `http_${status}`;
  }
  if ((err as AxiosError)?.code === 'ECONNABORTED') return 'timeout';
  if (err instanceof Error && /network/i.test(err.message)) return 'network';
  return 'unknown';
}
