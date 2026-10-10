import type { FastifyPluginAsync } from 'fastify';
import { optionalUser } from '../auth/middleware.js';
import { getDb } from '../db.js';
import { trendingTags } from './posts.routes.js';
import { activeCards } from './heroCards.routes.js';

/**
 * `GET /trending/topics` — ranked hashtags over recent live posts.
 *
 * A tag's count is the number of DISTINCT published, non-deleted, non-club,
 * non-scheduled posts (same `publishedSql()` liveness filter as the feed) that
 * used it inside the window. Primary window is 72 hours; if that yields fewer
 * than 20 tags — likely on a young platform with little recent posting — we
 * widen to 7 days so the list isn't empty/thin. The social feed's phase 2
 * draws from the top 4 of this same list (`trendingTags` in posts.routes.ts).
 *
 * `GET /trending` — Search's Trending tab (admin handoff §9/§10, 2026-10-09):
 * `{ hero, list }`. `hero` is the admin-curated `trending_hero` card or null
 * (heroCards.routes.ts); `list` is the SAME ranking as `/trending/topics` with
 * each tag's category from `topic_categories` (lib/topicCategories.ts),
 * 'General' until categorised. snake_case like the rest of the handoff's
 * contract. `/trending/topics` stays as it was for shipped builds.
 */
const routes: FastifyPluginAsync = async (app) => {
  app.get('/topics', { preHandler: optionalUser }, async () => ({ topics: await trendingTags() }));

  app.get('/', async (_req, reply) => {
    const [hero] = await activeCards(['trending_hero']);
    const topics = await trendingTags();
    const categories = new Map(
      (
        (await getDb()
          .prepare('SELECT hashtag, category FROM topic_categories WHERE hashtag = ANY (?::text[])')
          .all(topics.map((t) => t.tag))) as { hashtag: string; category: string }[]
      ).map((r) => [r.hashtag, r.category]),
    );
    reply.header('Cache-Control', 'public, max-age=60');
    return {
      hero: hero ?? null,
      list: topics.map((t, i) => ({
        rank: i + 1,
        hashtag: `#${t.tag}`,
        post_count: t.count,
        category: categories.get(t.tag) ?? 'General',
      })),
    };
  });
};

export default routes;
