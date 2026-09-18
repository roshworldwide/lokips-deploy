import type { AnalyticsEventName } from './events';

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

const FORBIDDEN_KEYS = new Set([
  'password', 'passwd', 'otp', 'otp_code', 'code', 'token', 'access_token',
  'refresh_token', 'auth', 'authorization', 'secret', 'body', 'message_body',
  'message', 'text', 'query_text', 'content',
]);

const QUEUE_KEY = 'lokips_analytics_queue';
const SESSION_KEY = 'lokips_analytics_session';
const MAX_BATCH = 40;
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
  }
}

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

export function startSession(source: SessionSource): void {
  if (sessionActive) return;
  sessionActive = true;
  sessionId = crypto.randomUUID();
  sessionStartedAt = Date.now();
  firedOnce = new Set();
  try {
    sessionStorage.setItem(SESSION_KEY, sessionId);
  } catch { }
  track('session_started', { source });
}

export function endSession(): void {
  if (!sessionActive) return;
  sessionActive = false;
  track('session_ended', { duration_sec: Math.round((Date.now() - sessionStartedAt) / 1000) });
  flush(true);
}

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
  }
}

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
    if (!res.ok) return;
    queue = queue.slice(count);
    persist();
  } catch {
  }
}

export function initAnalytics(): void {
  queue = readQueue();
  startSession('cold');

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') endSession();
    else startSession('cold');
  });
  window.addEventListener('pagehide', () => endSession());
}

export function __analyticsInternals() {
  return {
    getQueue: () => queue,
    reset: () => {
      queue = [];
      globals = {};
      firedOnce = new Set();
      sessionActive = false;
      sessionId = '';
      try { localStorage.removeItem(QUEUE_KEY); } catch { }
    },
  };
}
