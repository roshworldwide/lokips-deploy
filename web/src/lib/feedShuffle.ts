/**
 * Client-side stand-in for feed personalization. The backend has no
 * per-user ranking yet, so `GET /feed` returns the exact same post order to
 * every device — two people loading "For You" at the same time see a
 * byte-identical feed. Reordering each fetched page in small fixed windows
 * gives every device a different local ordering of the same posts (so it
 * doesn't feel like one global timeline) without destroying the server's
 * overall recency order — a post from window N never jumps into window N+2.
 *
 * Mirrors `FeedShuffle.kt` (Android) — same algorithm, same call sites
 * (initial load / refresh / load-more / applied "new posts").
 */
const DEFAULT_WINDOW = 4;

/** Fisher–Yates — unbiased, unlike `sort(() => Math.random() - 0.5)`. */
function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/**
 * Shuffles `items` within consecutive windows of `windowSize` — e.g. with
 * the default window of 4, positions 0-3 are shuffled among themselves,
 * then 4-7, then 8-11, and so on. The last (possibly shorter) window is
 * shuffled too. A window of 1 or an empty/singleton list is a no-op.
 */
export function shuffleFeedWindows<T>(items: T[], windowSize: number = DEFAULT_WINDOW): T[] {
  if (items.length <= 1 || windowSize <= 1) return items;
  const out: T[] = [];
  for (let i = 0; i < items.length; i += windowSize) {
    out.push(...shuffleInPlace(items.slice(i, i + windowSize)));
  }
  return out;
}
