import type { FastifyPluginAsync } from 'fastify';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';

const routes: FastifyPluginAsync = async (app) => {
  app.get('/dashboard', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const db = getDb();
    const totalPosts = ((await db.prepare('SELECT COUNT(*) AS c FROM posts WHERE user_id = ? AND deleted_at IS NULL').get(userId)) as { c: number }).c;
    const totalLikes = (
      (await db
        .prepare('SELECT COUNT(*) AS c FROM post_likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = ?')
        .get(userId)) as { c: number }
    ).c;
    const totalReposts = (
      (await db
        .prepare('SELECT COUNT(*) AS c FROM post_reposts r JOIN posts p ON p.id = r.post_id WHERE p.user_id = ?')
        .get(userId)) as { c: number }
    ).c;
    const totalImpressions = (
      (await db
        .prepare('SELECT COUNT(*) AS c FROM post_impressions i JOIN posts p ON p.id = i.post_id WHERE p.user_id = ?')
        .get(userId)) as { c: number }
    ).c;
    const totalFollowers = ((await db.prepare('SELECT COUNT(*) AS c FROM follows WHERE followed_id = ?').get(userId)) as { c: number }).c;
    const totalTools = ((await db.prepare('SELECT COUNT(*) AS c FROM tools WHERE owner_id = ? AND is_published = 1').get(userId)) as { c: number }).c;
    const profileViews = ((await db.prepare('SELECT COUNT(*) AS c FROM profile_views WHERE viewed_id = ?').get(userId)) as { c: number }).c;

    const topPostsRows = (await db
      .prepare(
        `SELECT p.id, p.content,
                (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS likes,
                (SELECT COUNT(*) FROM post_impressions WHERE post_id = p.id) AS impressions
         FROM posts p WHERE p.user_id = ? AND p.deleted_at IS NULL
         ORDER BY likes DESC LIMIT 5`,
      )
      .all(userId)) as { id: string; content: string; likes: number; impressions: number }[];

    return {
      overview: {
        totalPosts,
        totalLikes,
        totalReposts,
        totalImpressions,
        totalFollowers,
        totalTools,
        profileViews,
      },
      topPosts: topPostsRows,
    };
  });

  app.get('/revenue', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const db = getDb();
    const postImpr = (
      (await db
        .prepare('SELECT COUNT(*) AS c FROM post_impressions i JOIN posts p ON p.id = i.post_id WHERE p.user_id = ?')
        .get(userId)) as { c: number }
    ).c;
    const adImpr = (
      (await db
        .prepare(
          "SELECT COUNT(*) AS c FROM ad_events e JOIN ad_campaigns c ON c.id = e.campaign_id WHERE c.owner_id = ? AND e.kind = 'impression'",
        )
        .get(userId)) as { c: number }
    ).c;
    // Simple model: ₹0.15 per organic impression, ₹0.50 per ad impression. Mirrors the mock rates in RevenueAnalytics.tsx.
    const estimated = postImpr * 0.15 + adImpr * 0.5;
    return {
      posts: { impressions: postImpr },
      ads: { impressions: adImpr },
      total: { estimatedInr: Math.round(estimated) },
    };
  });
};

export default routes;
