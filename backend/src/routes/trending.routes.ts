import type { FastifyPluginAsync } from 'fastify';
import { getDb } from '../db.js';
import { optionalUser } from '../auth/middleware.js';
import { publishedSql } from './posts.routes.js';

const TOPIC_LIMIT = 20;

const routes: FastifyPluginAsync = async (app) => {
  app.get('/topics', { preHandler: optionalUser }, async () => {
    const topicsSince = async (since: number) =>
      (await getDb()
        .prepare(
          `SELECT h.tag, COUNT(DISTINCT h.post_id) AS count
             FROM post_hashtags h
             JOIN posts p ON p.id = h.post_id
            WHERE p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')}
              AND p.created_at >= ?
            GROUP BY h.tag
            ORDER BY count DESC, h.tag ASC
            LIMIT ?`,
        )
        .all(since, TOPIC_LIMIT)) as { tag: string; count: number }[];

    const now = Date.now();
    let topics = await topicsSince(now - 72 * 60 * 60 * 1000);
    if (topics.length < TOPIC_LIMIT) topics = await topicsSince(now - 7 * 24 * 60 * 60 * 1000);
    return { topics };
  });
};

export default routes;
