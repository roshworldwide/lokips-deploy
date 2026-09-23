import axios, { type AxiosError, type AxiosInstance } from "axios";

/**
 * REST client for the shared Lokips backend (../Lokips/backend).
 * Auth uses the same account system as lokips.com — signing in here signs
 * into the user's actual Lokips account.
 *
 * - Reads the JWT from localStorage and attaches `Authorization: Bearer <token>`.
 * - Normalises backend error envelopes ({ error, message }) into ApiError.
 * - On a 401 from a non-auth endpoint, clears the stored session.
 */

const TOKEN_KEY = "dh_token";

const RAW_API_URL = import.meta.env.VITE_API_URL as string | undefined;
export const API_BASE_URL: string = RAW_API_URL ?? "http://localhost:4000/api/v1";

if (import.meta.env.PROD && !RAW_API_URL) {
  console.error(
    "[developer_help] VITE_API_URL is not set — API calls will fall back to " +
      "localhost and fail. Set it in .env (e.g. https://api.lokips.com/api/v1) and rebuild.",
  );
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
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

export function clearAuthState(): void {
  setAuthToken(null);
  try {
    localStorage.removeItem("dh_user");
  } catch {
    /* ignore */
  }
}

const client: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
});

client.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) config.headers.set("Authorization", `Bearer ${token}`);
  return config;
});

interface ServerErrorBody {
  error?: string;
  message?: string;
}

// A 401 on /auth/login|signup|email-verify means "wrong credentials/code", not
// "your session expired" — must not clear an unrelated already-active session.
function isCredentialEndpoint(url: string | undefined): boolean {
  return typeof url === "string" && /\/auth\/(login|signup|email-verify)/.test(url);
}

function toApiError(err: AxiosError<ServerErrorBody>): ApiError {
  if (err.response) {
    const status = err.response.status;
    const body = err.response.data ?? {};
    if (status === 401 && !isCredentialEndpoint(err.config?.url)) clearAuthState();
    return new ApiError(
      status,
      body.error ?? `HTTP_${status}`,
      body.message ?? err.message ?? `Request failed with status ${status}`,
    );
  }
  return new ApiError(0, "NetworkError", "You're offline, or the server can't be reached. Check your connection and try again.");
}

export async function apiGet<T>(url: string): Promise<T> {
  try {
    return (await client.get<T>(url)).data;
  } catch (err) {
    throw toApiError(err as AxiosError<ServerErrorBody>);
  }
}

export async function apiPost<T, B = unknown>(url: string, body?: B): Promise<T> {
  try {
    return (await client.post<T>(url, body)).data;
  } catch (err) {
    throw toApiError(err as AxiosError<ServerErrorBody>);
  }
}

export function apiErrorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (err instanceof ApiError) return err.message || fallback;
  if (err instanceof Error) return err.message || fallback;
  return fallback;
}
