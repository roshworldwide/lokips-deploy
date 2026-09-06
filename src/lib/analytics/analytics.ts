import type { AnalyticsEventName } from './events';

/**
 * Base URL and token are read here rather than imported from `apiClient`.
 *
 * apiClient reports api_error through this module, so importing it back would
 * make the two circular — which ES modules tolerate only as long as nothing
 * touches a binding during module initialisation. Duplicating two constants
 * is cheaper than depending on that staying true.
 */
const TOKEN_KEY = 'lokips_token';
const API_BASE_URL: string =
  (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000/api/v1';

function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export type AnalyticsValue = string | number | boolean | string[] | null;
export type AnalyticsProps = Record<string, AnalyticsValue>;

export interface AnalyticsEnvelope {
  event: string;
  properties: AnalyticsProps;
}

/**
 * Property names the spec forbids sending, enforced here rather than trusted
 * to call sites: "Do not send passwords, OTP codes, raw tokens, or full
 * message bodies." Mirrors the iOS list and the server-side one.
 */
const FORBIDDEN_KEYS = new Set([
  'password', 'passwd', 'otp', 'otp_code', 'code', 'token', 'access_token',
  'refresh_token', 'auth', 'authorization', 'secret', 'body', 'message_body',
  'message', 'text', 'query_text', 'content',
]);

const QUEUE_KEY = 'lokips_analytics_queue';
const SESSION_KEY = 'lokips_analytics_session';
const MAX_BATCH = 40;
/**
 * Ceiling on undelivered events. Failures are retained for retry, which is
 * right for a flaky network and wrong for a missing endpoint — a backend
 * without the ingest route rejects every flush, and the queue would otherwise
 * grow until localStorage throws.
 */
const MAX_QUEUED = 500;
const FLUSH_DELAY_MS = 5000;

let globals: AnalyticsProps = {};
let queue: AnalyticsEnvelope[] = [];
let firedOnce = new Set<string>();
let sessionId = '';
let sessionStartedAt = 0;
let sessionActive = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function appVersion(): string {
  return (import.meta as { env?: Record<string, string> }).env?.VITE_APP_VERSION ?? 'web';
}

function readQueue(): AnalyticsEnvelope[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as AnalyticsEnvelope[]) : [];
  } catch {
    return [];
  }
}

function persist(): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Quota or private mode. Losing persistence is acceptable; throwing here
    // would take down whatever the user was doing.
  }
}

/** Identity for the global property bag. Call on sign-in, sign-out and plan change. */
export function identify(opts: {
  userId: string | null;
  accountType: string | null;
  plan: string | null;
  isInternal: boolean;
}): void {
  globals = {
    user_id: opts.userId,
    account_type: opts.accountType,
    plan: opts.plan,
    is_internal: opts.isInternal,
  };
}

/**
 * Decides the spec's `is_internal` flag — "true for staff and seeded
 * accounts" — which weekly reports filter out. Same rule as iOS.
 */
export function isInternalAccount(email?: string | null, username?: string | null): boolean {
  const u = (username ?? '').toLowerCase();
  if (['qa_reviewer', 'lokips', 'lokipsofficial', 'admin', 'test', 'demo'].includes(u)) return true;
  if (u.startsWith('qa_') || u.startsWith('qacheck') || u.startsWith('test_')) return true;
  const e = (email ?? '').toLowerCase();
  const at = e.lastIndexOf('@');
  if (at >= 0 && ['lokips.com', 'lenn.co.in'].includes(e.slice(at + 1))) return true;
  return false;
}

export type SessionSource = 'cold' | 'notif' | 'deep_link';

/**
 * Idempotent. A tab can fire visibilitychange repeatedly for one visit, and
 * each of those is the same session.
 */
export function startSession(source: SessionSource): void {
  if (sessionActive) return;
  sessionActive = true;
  sessionId = crypto.randomUUID();
  sessionStartedAt = Date.now();
  firedOnce = new Set();
  try {
    sessionStorage.setItem(SESSION_KEY, sessionId);
  } catch { /* private mode */ }
  track('session_started', { source });
}

/** No-op unless a session is open, so a stray blur cannot invent one. */
export function endSession(): void {
  if (!sessionActive) return;
  sessionActive = false;
  track('session_ended', { duration_sec: Math.round((Date.now() - sessionStartedAt) / 1000) });
  flush(true);
}

/**
 * Record an event. Never throws: analytics that can break a page is worse
 * than no analytics.
 */
export function track(event: AnalyticsEventName, properties: AnalyticsProps = {}): void {
  try {
    const props: AnalyticsProps = { ...globals };
    for (const [k, v] of Object.entries(properties)) {
      if (FORBIDDEN_KEYS.has(k.toLowerCase())) {
        if (import.meta.env?.DEV) {
          console.warn(`[analytics] dropped forbidden property '${k}' on ${event}`);
        }
        continue;
      }
      props[k] = v;
    }
    props.platform = 'web';
    props.session_id = sessionId;
    props.app_version = appVersion();
    props.timestamp = Date.now();

    queue.push({ event, properties: props });
    if (queue.length > MAX_QUEUED) queue.splice(0, queue.length - MAX_QUEUED);
    persist();
    scheduleFlush(queue.length >= MAX_BATCH);
  } catch {
    // Swallow: a tracking failure must never surface to the user.
  }
}

/**
 * Fire at most once per key per session.
 *
 * The spec calls double-firing a blocker, and impression events re-fire every
 * time a list re-renders or a card scrolls back into view without this.
 */
export function trackOnce(
  event: AnalyticsEventName,
  key: string,
  properties: AnalyticsProps = {},
): void {
  const dedupe = `${event}:${key}`;
  if (firedOnce.has(dedupe)) return;
  firedOnce.add(dedupe);
  track(event, properties);
}

function scheduleFlush(immediate: boolean): void {
  if (flushTimer) clearTimeout(flushTimer);
  if (immediate) {
    void flush();
    return;
  }
  flushTimer = setTimeout(() => void flush(), FLUSH_DELAY_MS);
}

/**
 * Deliver a batch.
 *
 * `beacon` uses navigator.sendBeacon, the only transport that survives the
 * page being closed — a normal fetch is cancelled on unload, which is exactly
 * when session_ended fires.
 */
export async function flush(beacon = false): Promise<void> {
  if (queue.length === 0) return;
  const count = Math.min(queue.length, MAX_BATCH);
  const batch = queue.slice(0, count);
  const url = `${API_BASE_URL}/analytics/events`;
  const payload = JSON.stringify({ events: batch });

  if (beacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
    const ok = navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
    if (ok) {
      queue = queue.slice(count);
      persist();
    }
    return;
  }

  try {
    const token = getAuthToken();
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: payload,
      keepalive: true,
    });
    if (!res.ok) return; // keep for retry
    // Remove by COUNT, not by value: events tracked while the request was in
    // flight must survive.
    queue = queue.slice(count);
    persist();
  } catch {
    // Keep the batch for the next attempt.
  }
}

/** Reload anything a previous page load could not deliver, and wire lifecycle. */
export function initAnalytics(): void {
  queue = readQueue();
  startSession('cold');

  // visibilitychange is the only event that reliably fires on mobile Safari;
  // 'unload' does not. pagehide covers bfcache navigation.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') endSession();
    else startSession('cold');
  });
  window.addEventListener('pagehide', () => endSession());
}

/** Test seam. */
export function __analyticsInternals() {
  return {
    getQueue: () => queue,
    reset: () => {
      queue = [];
      globals = {};
      firedOnce = new Set();
      sessionActive = false;
      sessionId = '';
      try { localStorage.removeItem(QUEUE_KEY); } catch { /* ignore */ }
    },
  };
}
