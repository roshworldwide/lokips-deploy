import { logImpression } from '@/lib/api/posts';

/**
 * Which posts this tab has told the server were on screen
 * (POST /posts/:id/impression).
 *
 * The server builds the social feed and the Videos tab from posts the viewer
 * hasn't been shown, so an impression that never lands brings the post back
 * as unseen. An id therefore only counts as reported once the server has
 * accepted it. A report that fails for a passing reason (offline, a 429 from
 * the limiter, a 5xx) is retried with backoff; one the server turns down for
 * good (any other 4xx: a deleted post, a malformed id) isn't sent again.
 *
 * Reports are kept to one per key: the post id, unless the caller names the
 * showing (the Videos tab keys a reel's place in its list, so a video that
 * comes round again reports again).
 */
export interface ImpressionTracker {
  /** Reported (or turned down for good), or a report for it is still in flight or waiting to retry. */
  has(key: string): boolean;
  /**
   * Report post `id` unless `has(key)`. Returns true when this call started a report.
   * `key` is the showing it counts for (default: the post itself, so once per post).
   */
  report(id: string, key?: string): boolean;
  /** Forget these posts, so they report again when shown (they're in a newly loaded feed). */
  forget(keys: Iterable<string>): void;
  /** Forget every post, so each one shown again reports again (a new Videos session). */
  reset(): void;
  /**
   * Someone else is viewing now (signed in, out, or as another account).
   * Forgets every post, drops the reports still waiting to retry (a retry
   * would now go out as the new viewer), and pauses cards until
   * `viewerReady()`, so nothing left over from before counts as their view.
   */
  switchViewer(): void;
  /** The new viewer's feed has loaded (or failed to): cards report again, and ones on screen do now. */
  viewerReady(): void;
  /**
   * Who is viewing: a number that changes with each `switchViewer()`. A card
   * keeps the one it was laid out for and never reports once it has changed,
   * so a card left over from before (one still animating out of the previous
   * viewer's feed, say) doesn't count as the new viewer's view.
   */
  viewer(): number;
  /** Paused while the feed is covered (a post opened over it) or a new viewer's feed loads. Cards check this before reporting. */
  isPaused(): boolean;
  /** `notify: false` resumes without telling cards (the feed is going away, not coming back into view). */
  setPaused(paused: boolean, opts?: { notify?: boolean }): void;
  /** Called when reporting resumes, so cards already on screen can report. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

/** Waits before each retry of a failed report (jittered ±50%); after the last it's dropped until the post is seen again. */
const RETRY_DELAYS_MS = [5_000, 15_000, 45_000, 120_000];

export function createImpressionTracker(): ImpressionTracker {
  const reported = new Set<string>();
  const outstanding = new Set<string>();
  // Outstanding reports for posts forgotten since they were sent: they belong
  // to the earlier showing, so when they land they don't count for the new one.
  const stale = new Set<string>();
  const listeners = new Set<() => void>();
  let paused = false;
  // From a viewer switch until that viewer's feed is in.
  let switching = false;
  // Bumped by switchViewer(): reports made for an earlier viewer stop there.
  let viewer = 0;

  const notify = () => listeners.forEach((fn) => fn());

  const attempt = (id: string, key: string, failures: number, sentFor: number) => {
    // A retry after a viewer switch would be sent as the new viewer.
    if (sentFor !== viewer) return;
    void Promise.resolve()
      .then(() => logImpression(id))
      .catch(() => 'retry' as const)
      .then((result) => {
        // Nothing of the earlier viewer's is tracked any more.
        if (sentFor !== viewer) return;
        if (result === 'ok' || result === 'drop') {
          // Taken, or turned down for good: either way it isn't sent again.
          outstanding.delete(key);
          if (!stale.delete(key)) reported.add(key);
          return;
        }
        if (failures >= RETRY_DELAYS_MS.length) {
          outstanding.delete(key);
          stale.delete(key);
          return;
        }
        // Jitter, so a burst of rate-limited reports doesn't come back in lockstep.
        const base = RETRY_DELAYS_MS[failures];
        setTimeout(() => attempt(id, key, failures + 1, sentFor), base / 2 + Math.random() * base);
      });
  };

  return {
    has: (key) => reported.has(key) || outstanding.has(key),
    report(id, key = id) {
      if (reported.has(key) || outstanding.has(key)) return false;
      outstanding.add(key);
      attempt(id, key, 0, viewer);
      return true;
    },
    forget(keys) {
      for (const key of keys) {
        reported.delete(key);
        if (outstanding.has(key)) stale.add(key);
      }
    },
    reset() {
      reported.clear();
      outstanding.forEach((key) => stale.add(key));
    },
    switchViewer() {
      viewer += 1;
      reported.clear();
      outstanding.clear();
      stale.clear();
      switching = true;
    },
    viewerReady() {
      if (!switching) return;
      switching = false;
      if (!paused) notify();
    },
    viewer: () => viewer,
    isPaused: () => paused || switching,
    setPaused(next, opts) {
      if (next === paused) return;
      paused = next;
      if (!paused && !switching && opts?.notify !== false) notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Post cards (social feed, profiles, search…), the post opened over the feed, and the single-post page. */
export const feedImpressions = createImpressionTracker();

/** The Videos tab. Keyed by a reel's slot (its place in the list), so each time a video comes round counts. */
export const reelImpressions = createImpressionTracker();
