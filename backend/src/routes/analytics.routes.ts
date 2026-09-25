import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { parseBody, parseQuery } from '../lib/validate.js';
import { humanSql } from '../lib/botFilter.js';

/**
 * `days` bounds every time-bucketed series below. The dashboards offer 7 / 30 /
 * 90-day ranges; 365 is the ceiling so one query can never scan a whole table.
 */
const RangeQuery = z.object({ days: z.coerce.number().int().min(1).max(365).default(7) }).strict();

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Product-event ingest (migration 035 `analytics_events`).
 *
 * Unauthenticated on purpose: signup_started, login_failed and otp_failed all
 * happen before a token exists, and dropping them would leave the signup
 * funnel permanently broken at step one.
 *
 * The client already stamps `user_id`, but a client-supplied id is a claim,
 * not a fact. When a valid token is present the server's own id overwrites it;
 * otherwise the row keeps the client's value and is read as the weaker signal
 * it is. Campaign targeting (lib/campaigns.ts) only ever matches on the
 * server-stamped `user_id` column, so an unauthenticated caller cannot spend
 * another account's campaign cooldowns by forging events for them.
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

/** Property names that must never be persisted, enforced server-side as well
 *  as on the client — an analytics table is the last place a password or an
 *  OTP should turn up. */
const FORBIDDEN = new Set([
  'password', 'passwd', 'otp', 'otp_code', 'code', 'token', 'access_token',
  'refresh_token', 'auth', 'authorization', 'secret', 'body', 'message_body',
  'message', 'text', 'query_text', 'content',
]);

const routes: FastifyPluginAsync = async (app) => {
  // `optionalUser` is what makes tryCurrentUserId below able to see anyone:
  // req.user is populated by a preHandler, never by the bare presence of an
  // Authorization header, so without this every event — including one from a
  // signed-in client — lands with the client's own claimed user_id.
  app.post('/events', { preHandler: optionalUser }, async (req) => {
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
        // Strip rather than reject: one bad key must not discard a whole batch
        // of otherwise-good funnel events.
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

  // Likes and replies here come from real accounts only (spec R3): bot
  // activity must not inflate a creator's analytics, even though the visible
  // counters on the posts themselves still include it (§15). Clients build
  // totals and engagement rate from these fields, not from the post counters.
  app.get('/dashboard', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const db = getDb();
    const totalPosts = ((await db.prepare('SELECT COUNT(*) AS c FROM posts WHERE user_id = ? AND deleted_at IS NULL').get(userId)) as { c: number }).c;
    const totalLikes = (
      (await db
        .prepare(
          `SELECT COUNT(*) AS c FROM post_likes l JOIN posts p ON p.id = l.post_id JOIN users lu ON lu.id = l.user_id
            WHERE p.user_id = ? AND ${humanSql('lu')}`,
        )
        .get(userId)) as { c: number }
    ).c;
    // Same set of posts as totalLikes/totalReposts/totalImpressions (clients
    // add them into one engagement rate), replies the author has not hidden,
    // minus the bots.
    const totalReplies = (
      (await db
        .prepare(
          `SELECT COUNT(*) AS c FROM replies r JOIN posts p ON p.id = r.post_id JOIN users ru ON ru.id = r.user_id
            WHERE p.user_id = ? AND r.is_hidden = 0 AND ${humanSql('ru')}`,
        )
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
    // Tool views were recorded by migration 024 and surfaced per-tool, but the
    // creator's own totals were never aggregated — so both clients hardcoded
    // `toolImpressions = 0` ("tool impressions not exposed by backend",
    // RevenueAnalyticsScreen.kt) and under-reported every creator's reach.
    const toolImpressions = (
      (await db
        .prepare('SELECT COUNT(*) AS c FROM tool_views v JOIN tools t ON t.id = v.tool_id WHERE t.owner_id = ?')
        .get(userId)) as { c: number }
    ).c;

    const topPostsRows = (await db
      .prepare(
        `SELECT p.id, p.content,
                (SELECT COUNT(*) FROM post_likes l JOIN users lu ON lu.id = l.user_id
                  WHERE l.post_id = p.id AND ${humanSql('lu')}) AS likes,
                (SELECT COUNT(*) FROM replies r JOIN users ru ON ru.id = r.user_id
                  WHERE r.post_id = p.id AND r.is_hidden = 0 AND ${humanSql('ru')}) AS replies,
                (SELECT COUNT(*) FROM post_reposts WHERE post_id = p.id) AS reposts,
                (SELECT COUNT(*) FROM post_impressions WHERE post_id = p.id) AS impressions
         FROM posts p WHERE p.user_id = ? AND p.deleted_at IS NULL
         ORDER BY likes DESC LIMIT 5`,
      )
      .all(userId)) as { id: string; content: string; likes: number; replies: number; reposts: number; impressions: number }[];

    const topToolsRows = (await db
      .prepare(
        `SELECT t.id, t.name, t.views_count AS views,
                (SELECT COUNT(*) FROM tool_likes l WHERE l.tool_id = t.id) AS likes
           FROM tools t WHERE t.owner_id = ?
          ORDER BY t.views_count DESC LIMIT 5`,
      )
      .all(userId)) as { id: string; name: string; views: number; likes: number }[];

    return {
      overview: {
        totalPosts,
        totalLikes,
        totalReplies,
        totalReposts,
        totalImpressions,
        totalFollowers,
        totalTools,
        profileViews,
        toolImpressions,
      },
      topPosts: topPostsRows,
      topTools: topToolsRows,
    };
  });

  /**
   * "Impressions Over Time" — the chart at the top of Analytics Pro, which
   * rendered "No impression data yet" on every account because nothing served
   * a per-day series (AnalyticsProScreen.kt: "Sections whose source metrics the
   * mobile backend does not yet expose (impression time-series, …)").
   *
   * Every day in the window is present, zero-filled, so clients can plot the
   * array directly instead of reconstructing gaps.
   */
  app.get('/impressions', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { days } = parseQuery(req, RangeQuery);
    const db = getDb();
    // Truncate to UTC midnight so buckets line up with the labels clients draw.
    const todayStart = Math.floor(Date.now() / DAY_MS) * DAY_MS;
    const since = todayStart - (days - 1) * DAY_MS;

    const bucket = async (sql: string) =>
      new Map(
        ((await db.prepare(sql).all(userId, since)) as { day: string; c: number }[]).map((r) => [
          Number(r.day),
          Number(r.c),
        ]),
      );

    const postsByDay = await bucket(
      `SELECT (i.ts / ${DAY_MS}) * ${DAY_MS} AS day, COUNT(*) AS c
         FROM post_impressions i JOIN posts p ON p.id = i.post_id
        WHERE p.user_id = ? AND i.ts >= ?
        GROUP BY day`,
    );
    const toolsByDay = await bucket(
      `SELECT (v.ts / ${DAY_MS}) * ${DAY_MS} AS day, COUNT(*) AS c
         FROM tool_views v JOIN tools t ON t.id = v.tool_id
        WHERE t.owner_id = ? AND v.ts >= ?
        GROUP BY day`,
    );
    const profileByDay = await bucket(
      `SELECT (ts / ${DAY_MS}) * ${DAY_MS} AS day, COUNT(*) AS c
         FROM profile_views WHERE viewed_id = ? AND ts >= ?
        GROUP BY day`,
    );

    const series = [];
    for (let d = since; d <= todayStart; d += DAY_MS) {
      const posts = postsByDay.get(d) ?? 0;
      const tools = toolsByDay.get(d) ?? 0;
      series.push({
        date: new Date(d).toISOString().slice(0, 10),
        ts: d,
        posts,
        tools,
        profileViews: profileByDay.get(d) ?? 0,
        total: posts + tools,
      });
    }
    return { days, series };
  });

  /**
   * "Best Time to Post" — when this creator's audience actually engages,
   * bucketed by weekday × hour in UTC. Derived from impressions on the
   * creator's own posts (the largest, least-biased signal available), with
   * likes counted as a stronger vote. Bot likes are left out: bots act only in
   * the evening, which would drag the recommendation there.
   *
   * `sampleSize` lets the client keep its honest "Not enough data yet" state
   * rather than presenting noise as a recommendation.
   */
  app.get('/best-time', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { days } = parseQuery(req, RangeQuery);
    const db = getDb();
    const since = Date.now() - days * DAY_MS;

    const rows = (await db
      .prepare(
        `SELECT EXTRACT(DOW  FROM to_timestamp(e.ts / 1000.0))::int AS dow,
                EXTRACT(HOUR FROM to_timestamp(e.ts / 1000.0))::int AS hour,
                SUM(e.weight)::int AS score,
                COUNT(*)::int AS events
           FROM (
             SELECT i.ts AS ts, 1 AS weight
               FROM post_impressions i JOIN posts p ON p.id = i.post_id
              WHERE p.user_id = ? AND i.ts >= ?
             UNION ALL
             SELECT l.created_at AS ts, 3 AS weight
               FROM post_likes l JOIN posts p ON p.id = l.post_id JOIN users lu ON lu.id = l.user_id
              WHERE p.user_id = ? AND l.created_at >= ? AND ${humanSql('lu')}
           ) e
          GROUP BY dow, hour
          ORDER BY score DESC`,
      )
      .all(userId, since, userId, since)) as { dow: number; hour: number; score: number; events: number }[];

    const sampleSize = rows.reduce((n, r) => n + r.events, 0);
    return {
      days,
      sampleSize,
      /** Descending by score; empty when the account has no engagement yet. */
      slots: rows.slice(0, 24).map((r) => ({ dayOfWeek: r.dow, hour: r.hour, score: r.score, events: r.events })),
      best: rows.length ? { dayOfWeek: rows[0].dow, hour: rows[0].hour, score: rows[0].score } : null,
    };
  });

  /**
   * "Companies Checking Your Tools" — company accounts that have viewed one of
   * this owner's Web Network tools. `tool_views` has recorded the viewer id
   * since migration 024; nothing ever read it back, so the section was a
   * permanent empty state on both clients.
   *
   * Anonymous views (viewer_id NULL) and the owner's own views are excluded.
   */
  app.get('/tool-viewers', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { days } = parseQuery(req, RangeQuery);
    const db = getDb();
    const since = Date.now() - days * DAY_MS;

    const rows = (await db
      .prepare(
        `SELECT u.id, u.name, u.username, u.avatar_url, u.type, u.industry,
                COUNT(*)::int AS views, MAX(v.ts) AS last_viewed,
                COUNT(DISTINCT v.tool_id)::int AS tools
           FROM tool_views v
           JOIN tools t ON t.id = v.tool_id
           JOIN users u ON u.id = v.viewer_id
          WHERE t.owner_id = ? AND v.ts >= ? AND v.viewer_id IS NOT NULL AND v.viewer_id <> ?
            AND u.deleted_at IS NULL AND ${humanSql('u')}
          GROUP BY u.id
          ORDER BY views DESC, last_viewed DESC
          LIMIT 50`,
      )
      .all(userId, since, userId)) as {
      id: string;
      name: string;
      username: string;
      avatar_url: string | null;
      type: string;
      industry: string | null;
      views: number;
      last_viewed: number;
      tools: number;
    }[];

    const shape = (r: (typeof rows)[number]) => ({
      id: r.id,
      name: r.name,
      username: r.username,
      avatar: r.avatar_url,
      type: r.type,
      industry: r.industry,
      views: r.views,
      toolsViewed: r.tools,
      lastViewedAt: Number(r.last_viewed),
    });

    return {
      days,
      /** The section's headline list — company accounts only. */
      companies: rows.filter((r) => r.type === 'company').map(shape),
      /** Everyone else, for clients that show "all viewers" instead. */
      viewers: rows.map(shape),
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
    // Split video from photo/text: the clients price them at wildly different
    // rates (₹24,285–42,500 vs ₹300–500 per 1M) and had to re-derive the split
    // client-side by re-fetching every post.
    const videoImpr = (
      (await db
        .prepare(
          `SELECT COUNT(*) AS c FROM post_impressions i JOIN posts p ON p.id = i.post_id
            WHERE p.user_id = ?
              AND (COALESCE(p.media_type, '') = 'video'
                   OR COALESCE(p.media_json, '') ~* '\\.(mp4|mov|m4v|webm|avi)')`,
        )
        .get(userId)) as { c: number }
    ).c;
    const toolImpr = (
      (await db
        .prepare('SELECT COUNT(*) AS c FROM tool_views v JOIN tools t ON t.id = v.tool_id WHERE t.owner_id = ?')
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
      posts: { impressions: postImpr, videoImpressions: videoImpr, photoTextImpressions: postImpr - videoImpr },
      tools: { impressions: toolImpr },
      ads: { impressions: adImpr },
      total: { estimatedInr: Math.round(estimated) },
    };
  });
};

export default routes;
