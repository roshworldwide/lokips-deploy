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

export const API_BASE_URL: string =
  (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000/api/v1';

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
    config.headers = config.headers ?? {};
    (config.headers as Record<string, string>).Authorization = `Bearer ${token}`;
  }
  return config;
});

interface ServerErrorBody {
  error?: string;
  message?: string;
  details?: unknown;
  requestId?: string;
}

function toApiError(err: AxiosError<ServerErrorBody>): ApiError {
  if (err.response) {
    const status = err.response.status;
    const body = (err.response.data ?? {}) as ServerErrorBody;
    if (status === 401) {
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
  // Network error, CORS preflight failure, server down, etc.
  return new ApiError(0, 'NetworkError', err.message || 'network error — is the backend running?');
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

export async function apiDelete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  try {
    const r = await client.delete<T>(url, config);
    return r.data;
  } catch (err) {
    throw toApiError(err as AxiosError<ServerErrorBody>);
  }
}

/** Best-effort error → string converter that accepts any error shape. */
export function apiErrorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === 'string') return m;
  }
  return 'Unknown error';
}
