import { track } from '@/lib/analytics/analytics';
import axios, { type AxiosError, type AxiosInstance, type AxiosRequestConfig } from 'axios';

/**
 * REST client for the local Lokips Fastify backend.
 *
 * - Reads JWT from localStorage and attaches `Authorization: Bearer <token>` via
 *   an axios request interceptor.
 * - Normalises backend errors ({ error, message, details, requestId } envelopes)
 *   into ApiError instances.
 * - On 401 it clears the saved token and fires a `lokips-unauthorized` window
 *   event so the auth hook can drop the cached user and route guards can
 *   redirect to /auth.
 * - Network errors surface as ApiError(status=0).
 */

const TOKEN_KEY = 'lokips_token';
const USER_KEY = 'lokips_current_user';

const RAW_API_URL = import.meta.env.VITE_API_URL as string | undefined;

// In a production build, a missing VITE_API_URL means every request silently
// falls back to localhost and fails. Fail loudly instead: log + a visible
// red banner so the misconfiguration is obvious rather than a blank screen.
if (import.meta.env.PROD && !RAW_API_URL) {
  console.error(
    '[Lokips] VITE_API_URL is not set in this production build. API calls will ' +
      'fall back to http://localhost:4000/api/v1 and fail. Set VITE_API_URL (e.g. ' +
      'https://api.lokips.com/api/v1) and redeploy.',
  );
  try {
    if (typeof document !== 'undefined') {
      const showBanner = () => {
        if (document.getElementById('lokips-api-url-banner')) return;
        const bar = document.createElement('div');
        bar.id = 'lokips-api-url-banner';
        bar.textContent =
          'Configuration error: the API endpoint (VITE_API_URL) is not set for this build — the app cannot reach the server.';
        bar.style.cssText =
          'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#B91C1C;color:#fff;' +
          'font:600 13px/1.45 system-ui,-apple-system,sans-serif;padding:10px 14px;text-align:center;';
        document.body.appendChild(bar);
      };
      if (document.body) showBanner();
      else document.addEventListener('DOMContentLoaded', showBanner, { once: true });
    }
  } catch {
    /* non-browser / SSR — the console.error above still fires */
  }
}

export const API_BASE_URL: string = RAW_API_URL ?? 'http://localhost:4000/api/v1';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

/** Copy shown whenever we can't reach the API. */
export const OFFLINE_MESSAGE =
  "You're offline. Check your connection and try again — we'll show anything already loaded in the meantime.";

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode / quota */
  }
}

/** Clears the JWT and the cached user profile. Used on logout / 401.
 *
 * Also wipes legacy per-user localStorage caches (conversations stub, open
 * conversation pointer, notifications) so that switching to another account on
 * the same device cannot show data from the previous session. The API itself
 * is scoped by JWT, but these caches were created by older flows that wrote
 * to global keys instead of user-scoped ones.
 */
export function clearAuthState(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    // Legacy per-user caches that should not survive a logout.
    localStorage.removeItem('lokips_conversations');
    localStorage.removeItem('lokips_open_conversation');
    localStorage.removeItem('lokips_notifications');
  } catch {
    /* ignore */
  }
}

const client: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

// Attach JWT to every outgoing request.
client.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    // In axios 1.x the interceptor's `config.headers` is always an
    // AxiosHeaders instance, so `.set()` is safe (no `?? {}` reassignment).
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});

interface ServerErrorBody {
  error?: string;
  message?: string;
  details?: unknown;
  requestId?: string;
}

/**
 * A 401 from an /auth/* endpoint means "these credentials are wrong", not
 * "your session expired" — it must NOT wipe the current session. Wrong
 * password while adding a second account was logging the first account out.
 */
function isCredentialEndpoint(url: string | undefined): boolean {
  return typeof url === 'string' && /\/auth\/(login|signup|email-verify|forgot|reset)/.test(url);
}

/**
 * The spec's P2 `api_error`, recorded once at the transport rather than at
 * every call site.
 *
 * `screen` is the request path with ids stripped: a raw path would make every
 * request to /posts/<id> its own bucket and the property useless for
 * grouping. The analytics ingest route is excluded so a failing ingest cannot
 * generate events describing its own failure — an unbounded loop.
 */
function reportApiError(err: AxiosError<ServerErrorBody>): void {
  try {
    const path = err.config?.url ?? '';
    if (path.startsWith('/analytics/events')) return;
    const screen = path
      .split('/')
      .map((seg) =>
        seg.length > 12 || seg.includes('_') || /\d/.test(seg) ? ':id' : seg,
      )
      .join('/');
    track('api_error', {
      screen,
      code: err.response ? `http_${err.response.status}` : (err.code ?? 'network'),
    });
  } catch {
    /* never let reporting break error handling */
  }
}

function toApiError(err: AxiosError<ServerErrorBody>): ApiError {
  reportApiError(err);
  if (err.response) {
    const status = err.response.status;
    const body = (err.response.data ?? {}) as ServerErrorBody;
    if (status === 401 && !isCredentialEndpoint(err.config?.url)) {
      clearAuthState();
      try {
        window.dispatchEvent(new Event('lokips-unauthorized'));
      } catch {
        /* SSR / no window */
      }
    }
    return new ApiError(
      status,
      body.error ?? `HTTP_${status}`,
      body.message ?? err.message ?? `Request failed with status ${status}`,
      body.details,
      body.requestId,
    );
  }
  // Network error, CORS preflight failure, server down, etc. The message is
  // rendered directly by many call sites, so it must already be user-safe —
  // never "Network Error" / "ERR_CONNECTION_REFUSED" / a hostname.
  return new ApiError(0, 'NetworkError', OFFLINE_MESSAGE);
}

export async function apiGet<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  try {
    const r = await client.get<T>(url, config);
    return r.data;
  } catch (err) {
    throw toApiError(err as AxiosError<ServerErrorBody>);
  }
}

export async function apiPost<T, B = unknown>(url: string, body?: B, config?: AxiosRequestConfig): Promise<T> {
  try {
    const r = await client.post<T>(url, body, config);
    return r.data;
  } catch (err) {
    throw toApiError(err as AxiosError<ServerErrorBody>);
  }
}

export async function apiPatch<T, B = unknown>(url: string, body?: B, config?: AxiosRequestConfig): Promise<T> {
  try {
    const r = await client.patch<T>(url, body, config);
    return r.data;
  } catch (err) {
    throw toApiError(err as AxiosError<ServerErrorBody>);
  }
}

export async function apiPut<T, B = unknown>(url: string, body?: B, config?: AxiosRequestConfig): Promise<T> {
  try {
    const r = await client.put<T>(url, body, config);
    return r.data;
  } catch (err) {
    throw toApiError(err as AxiosError<ServerErrorBody>);
  }
}

export async function apiDelete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  try {
    const r = await client.delete<T>(url, config);
    return r.data;
  } catch (err) {
    throw toApiError(err as AxiosError<ServerErrorBody>);
  }
}

/**
 * True when the failure was "we couldn't reach the API at all" — the device is
 * offline, DNS/CORS failed, or the server is down. These must never surface the
 * raw axios/host string ("Network Error", "ERR_CONNECTION_REFUSED", …) to users.
 */
export function isOfflineError(err: unknown): boolean {
  if (err instanceof ApiError) {
    // status 0 is what `toApiError` produces for a transport-level failure.
    if (err.status === 0) return true;
    // 502/503/504 from a proxy also read as "can't reach the server" to a user.
    if (err.status === 502 || err.status === 503 || err.status === 504) return true;
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return false;
}

/**
 * User-facing error text. Network/transport failures are mapped to the friendly
 * offline copy; everything else falls back to the server's message.
 */
export function friendlyErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (isOfflineError(err)) return OFFLINE_MESSAGE;
  const raw = apiErrorMessage(err);
  if (!raw || raw === 'Unknown error') return fallback;
  return raw;
}

/**
 * Best-effort error → string converter that accepts any error shape.
 * Transport-level failures always come back as the friendly offline copy so no
 * call site can accidentally render a raw host/network string.
 */
export function apiErrorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.status === 0 ? OFFLINE_MESSAGE : err.message;
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === 'string') return m;
  }
  return 'Unknown error';
}
