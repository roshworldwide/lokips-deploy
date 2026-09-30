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
 * Greedy, the classic no-two-adjacent rearrangement: at each step, from the
 * items whose author isn't the previous one, take the author with the most
 * items left (spending the others early is what forces a pile-up at the end);
 * among equals, prefer an author outside the recent window; then keep the
 * incoming (random) order. A back-to-back repeat happens only when a single
 * author is all that remains.
 *
 * `recent` carries the authors that ended the previous page, so the rule
 * holds across page boundaries too.
 */
export function scatterByAuthor<T extends { user_id: string }>(items: readonly T[], recent: readonly string[] = [], window = 3): T[] {
  const pool = [...items];
  const out: T[] = [];
  const last = [...recent];
  const remaining = new Map<string, number>();
  for (const it of pool) remaining.set(it.user_id, (remaining.get(it.user_id) ?? 0) + 1);

  while (pool.length) {
    const prev = last[last.length - 1];
    const near = new Set(last.slice(-window));
    const othersLeft = pool.some((p) => p.user_id !== prev);
    let pick = -1;
    for (let i = 0; i < pool.length; i++) {
      const a = pool[i].user_id;
      if (a === prev && othersLeft) continue;
      if (pick === -1) {
        pick = i;
        continue;
      }
      const b = pool[pick].user_id;
      const ra = remaining.get(a)!;
      const rb = remaining.get(b)!;
      if (ra > rb || (ra === rb && near.has(b) && !near.has(a))) pick = i;
    }
    const [item] = pool.splice(pick, 1);
    remaining.set(item.user_id, remaining.get(item.user_id)! - 1);
    out.push(item);
    last.push(item.user_id);
  }
  return out;
}
