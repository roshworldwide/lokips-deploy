import { useEffect, useRef } from 'react';

/** How often the Social page asks `GET /feed/new` while its feed is on screen (client spec 2026-10-03). */
export const NEW_POSTS_POLL_MS = 2 * 60_000;

/** "App reopen": the visible refresh starts this soon after the tab is back (spec: within ~1 s). */
export const REOPEN_REFRESH_DELAY_MS = 500;

/** A visible refresh keeps its indicator up at least this long, so it is seen rather than flickering. */
export const REFRESH_INDICATOR_MIN_MS = 800;

interface FeedFreshnessOptions {
  /** The feed is on screen: the Social page is open and nothing (a post) covers it. */
  active: boolean;
  /** Ask the server how many new posts there are (`GET /feed/new`); must not move the feed. */
  check: () => void;
  /** The tab came back after being hidden — "app reopen" on the web. */
  onReopen: () => void;
}

/**
 * When the Social feed asks about new posts, and when it reloads by itself:
 *
 * - The feed comes into view (the page opens, a post that covered it closes):
 *   `check` at once.
 * - It stays in view with the tab visible: `check` every 2 minutes.
 * - The tab is hidden: nothing — no polling in a background tab.
 * - The tab comes back after the feed had been on screen ("app reopen"): the
 *   old feed stays up and `onReopen` runs within ~1 s. No `check` then — the
 *   reopen refresh replaces the batch that count would have been about.
 *   A page that was opened in a background tab has shown nothing yet, so its
 *   first time visible is a plain first view, not a reopen.
 */
export function useFeedFreshness({ active, check, onReopen }: FeedFreshnessOptions) {
  const checkRef = useRef(check);
  checkRef.current = check;
  const reopenRef = useRef(onReopen);
  reopenRef.current = onReopen;

  useEffect(() => {
    if (!active) return;
    let poll: ReturnType<typeof setInterval> | null = null;
    let reopenTimer: ReturnType<typeof setTimeout> | null = null;
    let hidden = document.visibilityState === 'hidden';
    /** The tab went to the background while the feed was on screen. */
    let leftWhileShown = false;

    const startPolling = () => {
      if (poll === null) poll = setInterval(() => checkRef.current(), NEW_POSTS_POLL_MS);
    };
    const stopPolling = () => {
      if (poll !== null) clearInterval(poll);
      poll = null;
    };
    const cancelReopen = () => {
      if (reopenTimer !== null) clearTimeout(reopenTimer);
      reopenTimer = null;
    };

    if (!hidden) {
      checkRef.current();
      startPolling();
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (!hidden) leftWhileShown = true;
        hidden = true;
        stopPolling();
        cancelReopen();
        return;
      }
      if (!hidden) return;
      hidden = false;
      if (leftWhileShown) {
        leftWhileShown = false;
        reopenTimer = setTimeout(() => {
          reopenTimer = null;
          reopenRef.current();
        }, REOPEN_REFRESH_DELAY_MS);
      } else {
        checkRef.current();
      }
      startPolling();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopPolling();
      cancelReopen();
    };
  }, [active]);
}
