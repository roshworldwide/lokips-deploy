import { track } from '@/lib/analytics/analytics';
import axios, { type AxiosError, type AxiosInstance, type AxiosRequestConfig } from 'axios';

const TOKEN_KEY = 'lokips_token';
const USER_KEY = 'lokips_current_user';

const RAW_API_URL = import.meta.env.VITE_API_URL as string | undefined;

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
  }
}

export function clearAuthState(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem('lokips_conversations');
    localStorage.removeItem('lokips_open_conversation');
    localStorage.removeItem('lokips_notifications');
  } catch {
  }
}

const client: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

client.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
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

function isCredentialEndpoint(url: string | undefined): boolean {
  return typeof url === 'string' && /\/auth\/(login|signup|email-verify|forgot|reset)/.test(url);
}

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

export function isOfflineError(err: unknown): boolean {
  if (err instanceof ApiError) {
    if (err.status === 0) return true;
    if (err.status === 502 || err.status === 503 || err.status === 504) return true;
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return false;
}

export function friendlyErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (isOfflineError(err)) return OFFLINE_MESSAGE;
  const raw = apiErrorMessage(err);
  if (!raw || raw === 'Unknown error') return fallback;
  return raw;
}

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
