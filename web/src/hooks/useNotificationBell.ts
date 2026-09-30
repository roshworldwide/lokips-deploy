import { useEffect, useState } from 'react';
import {
  ApiNotification,
  fetchNotifications,
  fetchUnreadCount,
} from '@/lib/api/notifications';
import { getAuthToken } from '@/lib/apiClient';

const POLL_MS = 30_000;

/**
 * Tab-aware bell-badge state. One module-level controller drives polling
 * regardless of how many components subscribe via {@link useNotificationBell}.
 *
 * When polling discovers fresh unread notifications, the controller bridges
 * them to the legacy `lokips-new-notification` CustomEvent so existing toast
 * UIs keep working unchanged.
 */
type Listener = (count: number) => void;

const listeners = new Set<Listener>();
let currentCount = 0;
let timer: ReturnType<typeof setInterval> | null = null;
let inFlight: Promise<void> | null = null;
let highWaterCreatedAt = 0;
let highWaterId: string | null = null;
let started = false;

function broadcast() {
  for (const l of listeners) l(currentCount);
  try {
    window.dispatchEvent(new CustomEvent('lokips-unread-count', { detail: currentCount }));
  } catch {
    /* ignore */
  }
}

function setCount(next: number) {
  const clamped = Math.max(0, next);
  if (clamped === currentCount) return;
  currentCount = clamped;
  broadcast();
}

function dispatchLegacyEvents(fresh: ApiNotification[]) {
  for (const n of fresh) {
    try {
      window.dispatchEvent(new CustomEvent('lokips-new-notification', { detail: n }));
    } catch {
      /* ignore */
    }
  }
}

async function refresh(): Promise<void> {
  if (!getAuthToken()) return;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const next = await fetchUnreadCount();
      const wentUp = next > currentCount;
      setCount(next);
      if (wentUp) {
        const page = await fetchNotifications({ limit: 20 });
        const fresh = page.notifications.filter(
          (n) =>
            n.createdAt > highWaterCreatedAt ||
            (n.createdAt === highWaterCreatedAt && n.id !== highWaterId),
        );
        if (fresh.length > 0) {
          fresh.sort((a, b) => a.createdAt - b.createdAt);
          dispatchLegacyEvents(fresh);
          const newest = fresh[fresh.length - 1];
          highWaterCreatedAt = newest.createdAt;
          highWaterId = newest.id;
        } else if (page.notifications.length > 0) {
          const newest = page.notifications[0];
          highWaterCreatedAt = newest.createdAt;
          highWaterId = newest.id;
        }
      }
    } catch {
      /* polling failures are non-fatal */
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

function startPolling() {
  if (timer || typeof document === 'undefined' || document.hidden) return;
  timer = setInterval(refresh, POLL_MS);
}

function stopPolling() {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}

function onVisibilityChange() {
  if (document.hidden) {
    stopPolling();
  } else {
    void refresh();
    startPolling();
  }
}

function ensureStarted() {
  if (started || typeof window === 'undefined') return;
  started = true;
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('focus', onVisibilityChange);
  void refresh();
  if (!document.hidden) startPolling();
}

/** Imperatively reduce the badge count (e.g. after an optimistic mark-as-read). */
export function decrementUnreadCount(by = 1) {
  setCount(currentCount - by);
}

export function clearUnreadCount() {
  setCount(0);
}

/** Force a refresh on demand. */
export function refreshUnreadCount() {
  return refresh();
}

/** Subscribe to the unread badge count. */
export function useNotificationBell(): number {
  const [count, setLocal] = useState(currentCount);

  useEffect(() => {
    ensureStarted();
    listeners.add(setLocal);
    setLocal(currentCount);
    return () => {
      listeners.delete(setLocal);
    };
  }, []);

  return count;
}

// For components that explicitly want the latest page (e.g. toast surfaces).
export { fetchNotifications };
