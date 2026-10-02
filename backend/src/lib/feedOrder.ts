import { createHash } from 'node:crypto';

/**
 * Ordering helpers for the feed. Pure functions over rows that have already
 * been selected — no database, no request context.
 *
 * They live here rather than in `posts.routes.ts` so they can be tested
 * without a Postgres instance. The feed's SQL needs a real database to
 * exercise; its *arrangement* rules are the part most likely to be subtly
 * wrong, and those are decidable from a list of ids and authors alone.
 */

/**
 * Reorder so that no two consecutive rows share an author.
 *
 * The Videos section's rule: "if user A's video is played, the next won't be
 * their account — scatter it more."
 *
 * Greedy longest-queue-first, the standard rearrangement for this problem:
 * always emit from whichever *other* author has the most rows still waiting,
 * because the author with the most left is the one that will be forced to
 * repeat if it is saved for last. Relative order within a single author is
 * preserved, so an upstream keyset ordering still holds per account.
 *
 * `avoidFirst` carries the previous page's last author, so the rule holds
 * across a page boundary instead of resetting every page.
 *
 * A perfect arrangement exists only when no author holds more than
 * `ceil(n / 2)` of the rows. Past that the remainder is emitted as-is: a short
 * run by one account at the tail is better than dropping rows to satisfy the
 * rule.
 */
export function scatterByAuthor<T extends { user_id: string }>(rows: T[], avoidFirst?: string): T[] {
  const queues = new Map<string, T[]>();
  for (const row of rows) {
    const queue = queues.get(row.user_id);
    if (queue) queue.push(row);
    else queues.set(row.user_id, [row]);
  }

  const out: T[] = [];
  let last = avoidFirst;
  while (out.length < rows.length) {
    let pick: string | undefined;
    let most = 0;
    for (const [author, queue] of queues) {
      if (author === last || queue.length === 0) continue;
      if (queue.length > most) {
        most = queue.length;
        pick = author;
      }
    }
    if (pick === undefined) {
      // Only `last`'s rows remain (or only `avoidFirst`'s, on a page whose
      // every row is by the author that ended the previous page). No legal
      // arrangement exists — emit what's left rather than losing it.
      for (const queue of queues.values()) out.push(...queue.splice(0));
      break;
    }
    out.push(queues.get(pick)!.shift()!);
    last = pick;
  }
  return out;
}

/**
 * Deterministic shuffle: the same (seed, ids) always yields the same order,
 * and a different seed yields a different one.
 *
 * Keyed on the row id rather than on position, so a row's place depends only
 * on itself and the seed — which is what lets a caller shuffle two separately
 * fetched sets together and get a stable interleave.
 */
export function seededShuffle<T extends { id: string }>(rows: T[], seed: string): T[] {
  const key = (id: string) => createHash('md5').update(seed + id).digest('hex');
  return [...rows]
    .map((row) => ({ row, k: key(row.id) }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0))
    .map((entry) => entry.row);
}
