/**
 * Remembers where the user was in the social feed when they navigate away to a
 * full-screen surface (currently the Videos page), so "back" can put them back
 * on the exact same post at the exact same scroll offset.
 *
 * sessionStorage (not history state) because the Videos page is reached with a
 * plain `navigate()` and the feed component unmounts in between — history state
 * would be attached to the *new* entry, not the one we're returning to.
 */

const KEY = 'lokips_feed_return';

export interface FeedReturnState {
  /** scrollTop of #main-scroll-container (falls back to window scrollY). */
  scrollTop: number;
  /** The post the user clicked through from — used to re-anchor if layout shifted. */
  postId: string;
  /** Epoch ms; entries older than a few minutes are ignored. */
  savedAt: number;
  /**
   * The route the user left from (hash path, e.g. `/profile/ada`). Videos
   * returns HERE — a video opened from a profile must go back to that
   * profile, not to the social feed.
   */
  returnTo?: string;
}

const MAX_AGE_MS = 10 * 60 * 1000;

/** Current scroll offset of the app's scroll container. */
export function getFeedScrollTop(): number {
  if (typeof document === 'undefined') return 0;
  const container = document.getElementById('main-scroll-container');
  if (container) return container.scrollTop;
  return window.scrollY || document.documentElement.scrollTop || 0;
}

/** Scroll the app's scroll container back to `top`. */
export function setFeedScrollTop(top: number): void {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('main-scroll-container');
  if (container) container.scrollTop = top;
  else window.scrollTo(0, top);
}

/** The current in-app route ("/profile/ada", "/social"…), hash-router aware. */
function currentRoute(): string {
  if (typeof window === 'undefined') return '';
  const hash = window.location.hash.replace(/^#/, '');
  return hash || window.location.pathname || '';
}

export function saveFeedReturn(postId: string): void {
  try {
    const state: FeedReturnState = {
      scrollTop: getFeedScrollTop(),
      postId,
      savedAt: Date.now(),
      returnTo: currentRoute(),
    };
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode / quota — scroll restoration is best-effort */
  }
}

/** Reads and clears the saved position. Returns null when there's nothing (fresh) to restore. */
export function consumeFeedReturn(): FeedReturnState | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const parsed = JSON.parse(raw) as FeedReturnState;
    if (!parsed || typeof parsed.scrollTop !== 'number') return null;
    if (Date.now() - (parsed.savedAt ?? 0) > MAX_AGE_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Restores the feed to `state`. Prefers scrolling the actual post element into
 * view (robust to the feed having re-rendered with different heights) and falls
 * back to the raw offset.
 */
export function restoreFeedPosition(state: FeedReturnState): void {
  const byId = document.querySelector<HTMLElement>(`[data-post-id="${CSS.escape(state.postId)}"]`);
  if (byId) {
    byId.scrollIntoView({ block: 'center' });
    return;
  }
  setFeedScrollTop(state.scrollTop);
}
