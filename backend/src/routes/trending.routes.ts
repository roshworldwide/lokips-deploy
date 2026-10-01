import type { FastifyPluginAsync } from 'fastify';
import { optionalUser } from '../auth/middleware.js';
import { trendingTopics } from '../lib/trendingTopics.js';

/**
 * `GET /trending/topics` — ranked hashtags over recent live posts. The ranking
 * lives in `lib/trendingTopics.ts` because the social feed's trending phase
 * (`GET /feed`) uses the same list.
 */
const routes: FastifyPluginAsync = async (app) => {
  app.get('/topics', { preHandler: optionalUser }, async () => ({ topics: await trendingTopics() }));
};

export default routes;
