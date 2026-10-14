import type { ActiveCard, ApiError, HeroCard, HeroCardInput, Slot } from "@/types";

export interface CreateCardResult {
  id: number;
  slot: Slot;
  created_at: string;
}

function apiError(message: string, status?: number, details?: string[]): ApiError {
  const err = new Error(message) as ApiError;
  err.name = "ApiError";
  if (status !== undefined) err.status = status;
  if (details && details.length > 0) err.details = details;
  return err;
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof Error && err.name === "ApiError";
}

export function explainError(err: unknown): { message: string; details: string[] } {
  if (isApiError(err)) {
    return { message: err.message, details: err.details ?? [] };
  }
  return { message: "Couldn't reach the API.", details: [] };
}

function errorCode(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const code = (body as { error?: unknown }).error;
  return typeof code === "string" ? code : "";
}

function messageForStatus(status: number, code: string): string {
  if (code === "validation_failed" || status === 400) return "Check the form.";
  if (code === "missing_token" || status === 401) return "Token missing.";
  if (code === "invalid_token" || status === 403) return "Token not recognised — check with your developer.";
  if (code === "not_found" || (status === 404 && code !== "NotFound")) return "That card no longer exists.";
  if (code === "rate_limited" || status === 429) return "Too many requests — wait a minute.";
  if (code === "db_error" || status === 500) return "Server error — try again, or use the SQL fallback.";
  return "Couldn't reach the API.";
}

function baseUrl(): string {
  const raw = import.meta.env.VITE_LOKIPS_API_URL;
  if (typeof raw !== "string" || !raw.trim()) {
    // Deployment misconfiguration, not a network problem — say so plainly.
    throw apiError("Admin panel isn't set up: VITE_LOKIPS_API_URL is missing in Netlify's environment variables.");
  }
  // The Lokips API lives under /api/v1. Accept the bare host too: the admin
  // handoff's own example (`https://api.lokips.com`) omits it, and without it
  // every call 404s as "Couldn't reach the API".
  const base = raw.trim().replace(/\/+$/, "");
  return base.endsWith("/api/v1") ? base : `${base}/api/v1`;
}

function readDetails(body: unknown): string[] | undefined {
  if (!body || typeof body !== "object") return undefined;
  const details = (body as { details?: unknown }).details;
  if (!Array.isArray(details)) return undefined;
  const lines = details.filter((item): item is string => typeof item === "string" && item.length > 0);
  return lines.length > 0 ? lines : undefined;
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function request(token: string, path: string, init?: RequestInit): Promise<unknown> {
  if (!token.trim()) throw apiError("Token missing.", 401);

  let res: Response;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token.trim()}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw apiError("Couldn't reach the API.");
  }

  const body = await readBody(res);
  if (!res.ok) {
    throw apiError(messageForStatus(res.status, errorCode(body)), res.status, readDetails(body));
  }
  return body;
}

export async function getMe(token: string): Promise<{ email: string }> {
  const body = await request(token, "/admin/me");
  const email =
    body && typeof body === "object" && typeof (body as { email?: unknown }).email === "string"
      ? (body as { email: string }).email
      : "";
  if (!email) throw apiError("Couldn't reach the API.");
  return { email };
}

export async function createCard(token: string, input: HeroCardInput): Promise<CreateCardResult> {
  const body = await request(token, "/admin/hero-cards", {
    method: "POST",
    body: JSON.stringify(input),
  });
  const record = body && typeof body === "object" ? (body as Partial<CreateCardResult>) : {};
  return {
    id: typeof record.id === "number" ? record.id : 0,
    slot: input.slot,
    created_at: typeof record.created_at === "string" ? record.created_at : new Date().toISOString(),
  };
}

export async function listActive(token: string): Promise<ActiveCard[]> {
  const body = await request(token, "/admin/hero-cards/active");
  if (!body || typeof body !== "object" || !Array.isArray((body as { cards?: unknown }).cards)) return [];
  return (body as { cards: ActiveCard[] }).cards;
}

export async function listRecent(token: string): Promise<HeroCard[]> {
  const body = await request(token, "/admin/hero-cards");
  if (!body || typeof body !== "object" || !Array.isArray((body as { cards?: unknown }).cards)) return [];
  return (body as { cards: HeroCard[] }).cards;
}

export async function takeDown(token: string, id: number): Promise<{ ok: true; id: number }> {
  await request(token, `/admin/hero-cards/${id}`, { method: "DELETE" });
  return { ok: true, id };
}
