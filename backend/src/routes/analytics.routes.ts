import type { FastifyPluginAsync } from 'fastify';
import { getDb } from '../db.js';
import { currentUserId, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { z } from 'zod';
import { parseBody } from '../lib/validate.js';

/**
 * Product event ingest for the Lokips tracking spec.
 *
 * Unauthenticated on purpose: signup_started, login_failed and otp_failed all
 * happen before a token exists, and dropping them would leave the signup
 * funnel — the spec's funnel A — permanently broken at step one.
 *
 * The client already stamps `user_id`, but a client-supplied id is a claim,
 * not a fact. When a valid token is present the server's own id overwrites it;
 * otherwise the row keeps the client's value and is treated accordingly.
 */
const EventBatch = z.object({
  events: z
    .array(
      z.object({
        event: z.string().min(1).max(64),
        properties: z.record(z.unknown()).default({}),
      }),
    )
    .min(1)
    .max(100),
});

/** Names the spec forbids, enforced server-side as well as on the client. */
const FORBIDDEN = new Set([
  'password', 'passwd', 'otp', 'otp_code', 'code', 'token', 'access_token',
  'refresh_token', 'auth', 'authorization', 'secret', 'body', 'message_body',
  'message', 'text', 'query_text', 'content',
]);

const routes: FastifyPluginAsync = async (app) => {
  app.post('/events', async (req) => {
    const { events } = parseBody(req, EventBatch);
    const authed = tryCurrentUserId(req);
    const db = getDb();
    const now = Date.now();

    const ins = db.prepare(
      `INSERT INTO analytics_events (event, user_id, session_id, platform, app_version, properties_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const e of events) {
      const props: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(e.properties ?? {})) {
        // Strip rather than reject: one bad key must not discard a whole
        // batch of otherwise-good funnel events.
        if (!FORBIDDEN.has(k.toLowerCase())) props[k] = v;
      }
      const userId = authed ?? (typeof props.user_id === 'string' ? props.user_id : null);
      if (authed) props.user_id = authed;
      await ins.run(
        e.event,
        userId,
        typeof props.session_id === 'string' ? props.session_id : null,
        typeof props.platform === 'string' ? props.platform : null,
        typeof props.app_version === 'string' ? props.app_version : null,
        JSON.stringify(props),
        now,
      );
    }
    return { ok: true, accepted: events.length };
  });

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
