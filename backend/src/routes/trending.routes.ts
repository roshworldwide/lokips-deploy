import type { FastifyPluginAsync } from 'fastify';
import { optionalUser } from '../auth/middleware.js';
import { trendingTags } from './posts.routes.js';

/**
 * `GET /trending/topics` — ranked hashtags over recent live posts.
 *
 * A tag's count is the number of DISTINCT published, non-deleted, non-club,
 * non-scheduled posts (same `publishedSql()` liveness filter as the feed) that
 * used it inside the window. Primary window is 72 hours; if that yields fewer
 * than 20 tags — likely on a young platform with little recent posting — we
 * widen to 7 days so the list isn't empty/thin. The social feed's phase 2
 * draws from the top 4 of this same list (`trendingTags` in posts.routes.ts).
 */
const routes: FastifyPluginAsync = async (app) => {
  app.get('/topics', { preHandler: optionalUser }, async () => ({ topics: await trendingTags() }));
};

export default routes;
