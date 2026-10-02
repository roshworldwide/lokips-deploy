import type { FastifyPluginAsync } from 'fastify';
import { optionalUser } from '../auth/middleware.js';
import { topTrendingTags } from './posts.routes.js';

const TOPIC_LIMIT = 20;

/**
 * `GET /trending/topics` — ranked hashtags over recent live posts.
 *
 * A tag's count is the number of DISTINCT published, non-deleted, non-club,
 * non-scheduled posts (same `publishedSql()` liveness filter as the feed) that
 * used it inside the window. Primary window is 72 hours; if that yields fewer
 * than 20 tags — likely on a young platform with little recent posting — we
 * widen to 7 days so the list isn't empty/thin.
 *
 * The ranking itself lives in `posts.routes.ts` as {@link topTrendingTags},
 * because the feed's phase 2 is specified as "the top 4 trending topics from
 * the trending section" — same query, different `limit`. Two copies would
 * eventually disagree and the feed would be trending on something this endpoint
 * never showed.
 */
const routes: FastifyPluginAsync = async (app) => {
  app.get('/topics', { preHandler: optionalUser }, async () => {
    return { topics: await topTrendingTags(TOPIC_LIMIT) };
  });
};

export default routes;
