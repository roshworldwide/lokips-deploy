import type { HeroCardInput, RecentEntry } from "@/types";

const TOKEN_KEY = "lokips.admin.token";
const RECENT_KEY = "lokips.admin.recent";
const RECENT_LIMIT = 20;

export interface StoredToken {
  token: string;
  remember: boolean;
}

function area(kind: "local" | "session"): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    const store = kind === "local" ? window.localStorage : window.sessionStorage;
    const probe = "lokips.admin.probe";
    store.setItem(probe, "1");
    store.removeItem(probe);
    return store;
  } catch {
    return null;
  }
}

function readKey(kind: "local" | "session", key: string): string | null {
  try {
    return area(kind)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeKey(kind: "local" | "session", key: string, value: string): void {
  try {
    area(kind)?.setItem(key, value);
  } catch {
    /* quota or private mode — the panel still works for this visit */
  }
}

function removeKey(kind: "local" | "session", key: string): void {
  try {
    area(kind)?.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function readToken(): StoredToken | null {
  const remembered = readKey("local", TOKEN_KEY);
  if (remembered && remembered.trim()) return { token: remembered, remember: true };
  const session = readKey("session", TOKEN_KEY);
  if (session && session.trim()) return { token: session, remember: false };
  return null;
}

export function writeToken(token: string, remember: boolean): void {
  const value = token.trim();
  if (remember) {
    writeKey("local", TOKEN_KEY, value);
    removeKey("session", TOKEN_KEY);
  } else {
    writeKey("session", TOKEN_KEY, value);
    removeKey("local", TOKEN_KEY);
  }
}

export function clearToken(): void {
  removeKey("local", TOKEN_KEY);
  removeKey("session", TOKEN_KEY);
}

export function readRecent(): RecentEntry[] {
  const raw = readKey("local", RECENT_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isRecentEntry).slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

export function pushRecent(input: HeroCardInput): RecentEntry[] {
  const next: RecentEntry[] = [{ savedAt: new Date().toISOString(), input }, ...readRecent()].slice(0, RECENT_LIMIT);
  try {
    writeKey("local", RECENT_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

function isRecentEntry(value: unknown): value is RecentEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<RecentEntry>;
  return typeof entry.savedAt === "string" && !!entry.input && typeof entry.input === "object";
}
