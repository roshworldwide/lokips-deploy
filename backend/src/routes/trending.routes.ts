import type { FastifyPluginAsync } from 'fastify';
import { getDb } from '../db.js';
import { optionalUser } from '../auth/middleware.js';
import { publishedSql, authorActiveSql } from './posts.routes.js';

const TOPIC_LIMIT = 20;

/**
 * `GET /trending/topics` — ranked hashtags over recent live posts.
 *
 * A tag's count is the number of DISTINCT published, non-deleted, non-club,
 * non-scheduled posts (same `publishedSql()` liveness filter as the feed) that
 * used it inside the window. Primary window is 72 hours; if that yields fewer
 * than 20 tags — likely on a young platform with little recent posting — we
 * widen to 7 days so the list isn't empty/thin.
 */
const routes: FastifyPluginAsync = async (app) => {
  app.get('/topics', { preHandler: optionalUser }, async () => {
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
        .all(since, TOPIC_LIMIT)) as { tag: string; count: number }[];

    const now = Date.now();
    let topics = await topicsSince(now - 72 * 60 * 60 * 1000);
    // Fallback: fewer than 20 tags in 72h → widen the window to 7 days.
    if (topics.length < TOPIC_LIMIT) topics = await topicsSince(now - 7 * 24 * 60 * 60 * 1000);
    return { topics };
  });
};

export default routes;
