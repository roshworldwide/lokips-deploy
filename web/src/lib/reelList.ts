/**
 * One slot in the Clips list (`pages/Videos.tsx`). The stream laps — once every
 * clip has played it comes round again — so the same post can fill several
 * slots: `key` is unique per occurrence (React key, scroll tracking) while
 * `reel.id` stays the real post id (likes, impressions, "View Post"). Keying
 * slots by post id used to drop every clip of the second lap as a duplicate,
 * so the list ended after one lap.
 */
export interface ReelSlot<R extends { id: string }> {
  key: string;
  reel: R;
}

let slotSeq = 0;

/** A new slot for `reel` — a new key every call, even for the same post. */
export function toReelSlot<R extends { id: string }>(reel: R): ReelSlot<R> {
  slotSeq += 1;
  return { key: `${reel.id}~${slotSeq}`, reel };
}

/**
 * The list the Clips page shows: the deep-linked clip (a tap in the feed or on
 * a Search grid tile) first, then the stream. The stream's own copy of that
 * clip on its first lap is left out so it doesn't play twice in a row; later
 * laps keep theirs.
 */
export function buildReelList<R extends { id: string }>(
  deepLink: ReelSlot<R> | null,
  stream: ReelSlot<R>[],
): ReelSlot<R>[] {
  if (!deepLink) return stream;
  const firstCopy = stream.findIndex((s) => s.reel.id === deepLink.reel.id);
  return [deepLink, ...stream.filter((_, i) => i !== firstCopy)];
}
