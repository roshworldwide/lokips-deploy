/**
 * `list` reordered so no account appears twice in a row where another
 * account's reel can go between them (owner spec B2: never the same account
 * back-to-back when another account's video is available).
 *
 * The server already spaces the video feed. This repairs the joins the Videos
 * page makes itself: the deep-linked reel put on top, the copy of it dropped
 * from a page, and the fallback reels added at the end. Wherever a reel would
 * follow one by the same account, the next reel by another account is
 * swapped in.
 *
 * `placed` (slot keys, in order) is what's already laid out on screen. Those
 * keep their order, so nothing moves under the viewer when a page lands; only
 * the reels after them are placed.
 */
export function spaceReelAuthors<T extends { slotKey: string; authorId: string }>(
  list: readonly T[],
  placed: readonly string[] = [],
): T[] {
  const byKey = new Map(list.map((r) => [r.slotKey, r] as const));
  const out: T[] = [];
  const done = new Set<string>();
  for (const key of placed) {
    const r = byKey.get(key);
    if (r && !done.has(key)) {
      out.push(r);
      done.add(key);
    }
  }
  const rest = list.filter((r) => !done.has(r.slotKey));
  while (rest.length > 0) {
    const previous = out.length > 0 ? out[out.length - 1].authorId : '';
    // An unknown author (a locally cached post) never counts as a repeat.
    const next = previous ? rest.findIndex((r) => r.authorId !== previous) : 0;
    out.push(rest.splice(next < 0 ? 0 : next, 1)[0]);
  }
  return out;
}
