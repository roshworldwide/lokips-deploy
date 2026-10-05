/**
 * "Nothing else plays while the Send screen is open" (share spec v2, P-e).
 *
 * `SendPostDialog` holds playback while it is open. Pausing whatever was
 * playing when it opened isn't enough on its own: a feed video that comes into
 * view as Share is tapped is started by its IntersectionObserver a moment
 * AFTER the dialog opened — with sound, behind it. So the autoplaying feed
 * (`FeedVideo`) asks `isPlaybackHeld()` before it starts a video, remembers
 * the start it skipped, and makes it when the hold ends (`onPlaybackReleased`).
 *
 * Module-level and dependency-free, like FeedVideo's own coordinators.
 */
let holds = 0;
const releaseListeners = new Set<() => void>();

export function isPlaybackHeld(): boolean {
  return holds > 0;
}

/** Starts a hold; the returned function ends it (calling it twice is harmless). */
export function holdPlayback(): () => void {
  holds++;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    holds = Math.max(0, holds - 1);
    if (holds === 0) for (const fn of [...releaseListeners]) fn();
  };
}

/** Calls `fn` each time the last hold ends. Returns the unsubscribe. */
export function onPlaybackReleased(fn: () => void): () => void {
  releaseListeners.add(fn);
  return () => {
    releaseListeners.delete(fn);
  };
}
