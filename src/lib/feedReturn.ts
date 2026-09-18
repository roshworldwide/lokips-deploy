const KEY = 'lokips_feed_return';

export interface FeedReturnState {
  scrollTop: number;
  postId: string;
  savedAt: number;
  returnTo?: string;
}

const MAX_AGE_MS = 10 * 60 * 1000;

export function getFeedScrollTop(): number {
  if (typeof document === 'undefined') return 0;
  const container = document.getElementById('main-scroll-container');
  if (container) return container.scrollTop;
  return window.scrollY || document.documentElement.scrollTop || 0;
}

export function setFeedScrollTop(top: number): void {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('main-scroll-container');
  if (container) container.scrollTop = top;
  else window.scrollTo(0, top);
}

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
  }
}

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

export function restoreFeedPosition(state: FeedReturnState): void {
  const byId = document.querySelector<HTMLElement>(`[data-post-id="${CSS.escape(state.postId)}"]`);
  if (byId) {
    byId.scrollIntoView({ block: 'center' });
    return;
  }
  setFeedScrollTop(state.scrollTop);
}
