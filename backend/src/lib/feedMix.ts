/**
 * Pure helpers behind `GET /feed` (routes/posts.routes.ts) — no DB, so they
 * are unit-tested on their own (test/feedMix.test.ts).
 */

/** Social feed batch shape (client spec 2026-09-30). */
export const FEED_BATCH = 20;
export const PHASE1_MAX = 5; // unseen posts from accounts the viewer follows (+ their own)
export const PHASE2_TARGET = 10; // unseen posts from the top trending hashtags
export const TRENDING_TAGS = 4;
/** Phase 3 (random non-followed posts) may be at most this share videos. */
export const PHASE3_VIDEO_SHARE = 0.4;

/** Fisher–Yates, returning a new array. */
export function shuffle<T>(items: readonly T[], rand: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Phase 2 asks each of the top trending tags for "2 or 3" posts: the target
 * (10) is split over the tags as evenly as possible, each tag getting 2 or 3,
 * in a random order so it isn't always the #1 tag that gets the extra post.
 */
export function trendingQuotas(tagCount: number, target = PHASE2_TARGET, rand: () => number = Math.random): number[] {
  if (tagCount <= 0) return [];
  const base = Math.floor(target / tagCount);
  const extra = target % tagCount;
  return shuffle(
    Array.from({ length: tagCount }, (_, i) => base + (i < extra ? 1 : 0)),
    rand,
  );
}

/** Max videos allowed among `slots` phase-3 posts — never more than 40%, can be zero. */
export function videoCap(slots: number): number {
  return Math.floor(slots * PHASE3_VIDEO_SHARE);
}

/**
 * Reorder so the same author is never next to themselves ("even twice is not
 * played"), and where the mix allows, not within the last `window` items
 * either ("scatter it more").
 *
 * Keeps the incoming (random) order wherever it can: at each step it takes
 * the first item whose author isn't among the last `window`, else the first
 * that isn't the previous one, as long as what's left can still go out with
 * no repeat. Only once no order can avoid one (an author holding more than
 * every other slot) does it fall back to spending the author with the most
 * items left, so the repeats come at the end, when that author is all that
 * remains.
 *
 * `recent` carries the authors that ended the previous page, so the rule
 * holds across page boundaries too. `tier` ranks the items, which must come
 * in tier order: a lower tier goes first wherever that makes no repeat.
 *
 * O(items × authors): each step looks at every author's next item only.
 */
export function scatterByAuthor<T extends { user_id: string }>(
  items: readonly T[],
  recent: readonly string[] = [],
  window = 3,
  tier: (item: T) => number = () => 0,
): T[] {
  // Each author's items, in order, and how many of them are out.
  const queues = new Map<string, { at: number[]; taken: number }>();
  items.forEach((it, i) => {
    const q = queues.get(it.user_id);
    if (q) q.at.push(i);
    else queues.set(it.user_id, { at: [i], taken: 0 });
  });
  let authors = [...queues.keys()];
  const left = (a: string) => queues.get(a)!.at.length - queues.get(a)!.taken;
  const head = (a: string) => queues.get(a)!.at[queues.get(a)!.taken];
  const out: T[] = [];
  const last = [...recent];

  for (let total = items.length; total > 0; total--) {
    const prev = last[last.length - 1];
    const near = new Set(last.slice(-window));
    let top: string | undefined;
    let topLeft = 0;
    let secondLeft = 0;
    for (const a of authors) {
      const n = left(a);
      if (n > topLeft) [secondLeft, topLeft, top] = [topLeft, n, a];
      else if (n > secondLeft) secondLeft = n;
    }
    // After one of `a`'s, can the n left still go out with no repeat? Only if
    // no author needs more than every other slot, and `a` (which can't go
    // next) no more than the even ones.
    const n = total - 1;
    const finishable = (a: string) => left(a) - 1 <= Math.floor(n / 2) && (a === top ? secondLeft : topLeft) <= Math.ceil(n / 2);
    // Lower tier, then not among the last `window`, then earlier.
    const before = (a: string, b: string) => {
      const ta = tier(items[head(a)]);
      const tb = tier(items[head(b)]);
      if (ta !== tb) return ta < tb;
      const na = near.has(a);
      if (na !== near.has(b)) return !na;
      return head(a) < head(b);
    };

    let pick: string | undefined;
    for (const a of authors) {
      if (a !== prev && finishable(a) && (pick === undefined || before(a, pick))) pick = a;
    }
    if (pick === undefined) {
      // A repeat is coming whatever the order: spend the author with the most left.
      const othersLeft = authors.some((a) => a !== prev);
      for (const a of authors) {
        if (a === prev && othersLeft) continue;
        if (pick === undefined || left(a) > left(pick) || (left(a) === left(pick) && before(a, pick))) pick = a;
      }
    }
    out.push(items[head(pick!)]);
    queues.get(pick!)!.taken++;
    if (!left(pick!)) authors = authors.filter((a) => a !== pick);
    last.push(pick!);
  }
  return out;
}
