import { getDb } from '../db.js';
import { authorActiveSql, publishedSql } from '../routes/posts.routes.js';

const TOPIC_LIMIT = 20;
/** The ranking is the same for every viewer: computed at most once a minute. */
const MEMO_MS = 60_000;

type Topic = { tag: string; count: number };

let memo: { at: number; topics: Promise<Topic[]> } | null = null;

/**
 * Ranked hashtags over recent live posts — the list `GET /trending/topics`
 * serves, and the topics phase 2 of the social feed (`GET /feed`) draws from.
 *
 * A tag's count is the number of DISTINCT published, non-deleted, non-club,
 * non-scheduled posts (same `publishedSql()` liveness filter as the feed) that
 * used it inside the window. Primary window is 72 hours; if that yields fewer
 * than 20 tags — likely on a young platform with little recent posting — we
 * widen to 7 days so the list isn't empty/thin.
 *
 * Memoised for MEMO_MS per process (every social feed request asks for it),
 * so a new post can take up to a minute to move the ranking. Concurrent
 * callers share one computation; a failed one is not kept.
 */
export async function trendingTopics(): Promise<Topic[]> {
  const now = Date.now();
  if (!memo || now - memo.at >= MEMO_MS) {
    const topics = computeTrendingTopics(now);
    memo = { at: now, topics };
    topics.catch(() => {
      if (memo?.topics === topics) memo = null;
    });
  }
  return (await memo.topics).map((t) => ({ ...t }));
}

/** Tests: forget the memoised ranking, so the next call computes it afresh. */
export function resetTrendingTopicsMemo(): void {
  memo = null;
}

async function computeTrendingTopics(now: number): Promise<Topic[]> {
  const topicsSince = async (since: number) =>
    (await getDb()
      .prepare(
        `SELECT h.tag, COUNT(DISTINCT h.post_id) AS count
           FROM post_hashtags h
           JOIN posts p ON p.id = h.post_id
          WHERE p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')}
            AND p.created_at >= ?
          GROUP BY h.tag
          ORDER BY count DESC, h.tag ASC
          LIMIT ?`,
      )
      .all(since, TOPIC_LIMIT)) as Topic[];

  const topics = await topicsSince(now - 72 * 60 * 60 * 1000);
  // Fallback: fewer than 20 tags in 72h → widen the window to 7 days.
  if (topics.length < TOPIC_LIMIT) return topicsSince(now - 7 * 24 * 60 * 60 * 1000);
  return topics;
}
