import { AxiosError } from 'axios';

/**
 * Maps a request failure to a short, bounded label for the spec's `reason`
 * properties on login_failed, otp_failed and resume_parse_failed.
 *
 * Never the server's message. Backend prose is free text that can quote what
 * the user typed, and the spec forbids sending anything of that kind; a fixed
 * vocabulary also keeps the property groupable in a dashboard, which a
 * sentence never is. Mirrors `AnalyticsReason` on iOS.
 */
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
