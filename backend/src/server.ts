import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import staticPlugin from '@fastify/static';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { env, corsOrigins, adminOrigins } from './env.js';
import { initDb, closeDb, getDb } from './db.js';
import { AppError } from './lib/errors.js';
import { runAccountLifecycleJobs } from './lib/accountPurge.js';
import { sweepExpiredExports } from './lib/dataExport.js';
import { runCampaignJobs } from './lib/campaigns.js';
import { flushPushBatches } from './lib/engagementPush.js';
import { runPostLowReachCheck, runCollabPendingCheck, runVideoFollowNudge } from './lib/notifCrons.js';
import { installNotifications } from './lib/notifications/install.js';
import { installAutomations, runAutomationWorker, runCampaignSender } from './lib/automationEngine.js';
import { runMetricsRefresh, runNightlyMetricsRefresh } from './lib/adminMetrics.js';
import {
  runNudgeJobs,
  runReengagementJobs,
  runProfileViewsDigest,
  runMilestoneJobs,
  runNotificationCleanup,
} from './lib/notifications/jobs.js';
import { runTopicCategorizer } from './lib/topicCategories.js';
import { runMediaCleanup, WEB_NETWORK_MEDIA_PREFIX, WEB_NETWORK_MEDIA_TTL_DAYS } from './lib/webNetworkMedia.js';
import { ensureMediaLifecycleRule, ensurePublicReadPolicy, PUBLIC_MEDIA_PREFIX, s3Configured, s3DirectBase, storageConfigured } from './lib/storage.js';
import { paymentProvider } from './providers/payments.js';
import { dbDown, isDbUnavailable, rememberResponse, STALE_HEADER, staleResponse, tripDb, watchDatabase } from './lib/staleCache.js';

import authRoutes from './routes/auth.routes.js';
import accountRoutes from './routes/account.routes.js';
import usersRoutes from './routes/users.routes.js';
import followsRoutes from './routes/follows.routes.js';
import blocksRoutes from './routes/blocks.routes.js';
import postsRoutes from './routes/posts.routes.js';
import repliesRoutes from './routes/replies.routes.js';
import interactionsRoutes from './routes/interactions.routes.js';
import messagesRoutes from './routes/messages.routes.js';
import messageExtrasRoutes from './routes/messageExtras.routes.js';
import meRoutes from './routes/me.routes.js';
import settingsRootRoutes from './routes/settingsRoot.routes.js';
import notificationsRoutes from './routes/notifications.routes.js';
import clubsRoutes from './routes/clubs.routes.js';
import opinionsRoutes from './routes/opinions.routes.js';
import seoRoutes from './routes/seo.routes.js';
import toolsRoutes from './routes/tools.routes.js';
import jobsRoutes from './routes/jobs.routes.js';
import companiesRoutes from './routes/companies.routes.js';
import adsRoutes from './routes/ads.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import eventsRoutes from './routes/events.routes.js';
import premiumRoutes from './routes/premium.routes.js';
import supportRoutes from './routes/support.routes.js';
import innovationRoutes from './routes/innovation.routes.js';
import uploadsRoutes from './routes/uploads.routes.js';
import mediaRoutes from './routes/media.routes.js';
import professionalRoutes from './routes/professional.routes.js';
import searchRoutes from './routes/search.routes.js';
import payoutsRoutes from './routes/payouts.routes.js';
import devicesRoutes from './routes/devices.routes.js';
import paymentsRoutes from './routes/payments.routes.js';
import fundingRoutes from './routes/funding.routes.js';
import servicesRoutes from './routes/services.routes.js';
import trendingRoutes from './routes/trending.routes.js';
import webNetworkRoutes from './routes/webNetwork.routes.js';
import heroCardsRoutes from './routes/heroCards.routes.js';
import dropsRoutes from './routes/drops.routes.js';
import referRoutes from './routes/refer.routes.js';
import { expireGiftPlans } from './lib/refer.js';
import gifsRoutes from './routes/gifs.routes.js';
import { startBotSchedulers } from './bots/scheduler.js';
import { refreshBotBadge } from './bots/badge.js';
import { sweepDropLifecycle } from './lib/dropLifecycle.js';
import {
  ANDROID_UPDATE_MESSAGE,
  androidBuild,
  isAndroidUpdateRequired,
  isUpdateRequired,
  iosClient,
  liveIosVersion,
  UPDATE_REQUIRED_MESSAGE,
} from './lib/appUpdate.js';

/** The caller's session id once auth has verified the token; null for anonymous / no-auth routes. */
const sessionOf = (req: FastifyRequest): string | null => (req.user as { sid?: string } | null | undefined)?.sid ?? null;

/**
 * Cache mode's answer (lib/staleCache.ts): the last good response for this
 * caller and URL, else a fast 503 — the database is not consulted. The 503 is
 * not `MaintenanceMode`, so no client shows its maintenance screen; web reads
 * it as "can't reach the server".
 */
function answerFromCache(req: FastifyRequest, reply: FastifyReply, sid: string | null): FastifyReply {
  const stale = req.method === 'GET' ? staleResponse(sid, req.url) : undefined;
  if (stale !== undefined) {
    return reply.code(200).header(STALE_HEADER, '1').header('cache-control', 'no-store').type('application/json; charset=utf-8').send(stale);
  }
  return reply.code(503).header('retry-after', '30').send({
    statusCode: 503,
    code: 'DatabaseUnavailable',
    error: 'Service Unavailable',
    message: 'Lokips is having trouble right now. Please try again in a moment.',
    requestId: req.id,
  });
}

/**
 * iOS builds 51+ build the Drops mention search as
 * `baseURL.appending(path: "/drops/mention-suggestions?q=…")`, which encodes
 * the `?` into the path: `/api/v1/drops/mention-suggestions%3Fq=riya%2520s`.
 * Turned back into a query here (the term arrives encoded twice, so it is
 * decoded once on top of the query parser's own pass).
 */
export function fixMentionSearchUrl(url: string): string {
  const m = /^(\/api\/v1\/drops\/mention-suggestions)%3F(.*)$/i.exec(url);
  if (!m) return url;
  try {
    return `${m[1]}?${decodeURIComponent(m[2])}`;
  } catch {
    return `${m[1]}?${m[2]}`;
  }
}

/**
 * The address a client's per-IP rate-limit bucket is keyed on.
 *
 * On Fly, `Fly-Client-IP` is stamped by Fly's edge, which overwrites any copy
 * the caller sent, so it is the sounder key. Anywhere else — the EC2 stack
 * behind Caddy — nothing overwrites it: it is just a header the client chose,
 * and trusting it let one host rotate it to get a fresh bucket per request.
 * There `req.ip` is used, which `trustProxy` reads from the X-Forwarded-For
 * entry the proxy itself added. Fly sets FLY_APP_NAME in every machine.
 */
export function rateLimitKey(
  req: { headers: Record<string, string | string[] | undefined>; ip: string },
  onFly = !!process.env.FLY_APP_NAME,
): string {
  const flyIp = req.headers['fly-client-ip'];
  if (onFly && typeof flyIp === 'string' && flyIp) return flyIp;
  return req.ip;
}

export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === 'production' ? 'info' : 'debug',
      // Checklist 6.1 - never let a credential reach the log sink. Fastify's
      // default serializers don't print bodies, but a `req.log.error({ err })`
      // on a request object, or any future structured log, easily could.
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers["x-api-key"]',
          'res.headers["set-cookie"]',
          'req.body.password',
          'req.body.newPassword',
          'req.body.currentPassword',
          'req.body.token',
          'req.body.code',
          'req.body.totp',
          'req.body.backupCode',
          'req.body.idToken',
          'password',
          'newPassword',
          'currentPassword',
          'token',
          'otp',
          'code',
        ],
        censor: '[redacted]',
      },
    },
    // Trust exactly ONE proxy hop (Fly's edge), not "any X-Forwarded-For I am
    // handed". With `true`, a client could put an arbitrary address at the head
    // of the chain and become that IP for rate-limiting purposes - the audit
    // confirmed 30 failed logins with zero 429s by rotating the header.
    trustProxy: env.NODE_ENV === 'production' ? 1 : true,
    bodyLimit: 12 * 1024 * 1024, // 12 MB
    genReqId: () => `req_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 8)}`,
    rewriteUrl: (req) => fixMentionSearchUrl(req.url ?? '/'),
  });

  // Apply the Postgres schema + migrations eagerly so a bad DB fails fast at boot.
  await initDb();
  mkdirSync(resolve(process.cwd(), env.UPLOAD_DIR), { recursive: true });

  // Resolve the payment provider at BOOT rather than on the first purchase, so
  // "this deploy has no payment gateway" lands in the startup logs where
  // someone will see it — not in a request trace after the first order has
  // already been settled for free.
  app.log.info({ provider: paymentProvider().name }, 'payment provider selected');

  // Web Network media: make S3 itself expire uploads after 24h (no-op unless
  // S3_BUCKET is configured — runMediaCleanup, scheduled further down, is the
  // deletion path either way). Fire-and-forget: this must never block boot on
  // an AWS call, and a failure here already logs + falls back on its own.
  void ensureMediaLifecycleRule(WEB_NETWORK_MEDIA_PREFIX, WEB_NETWORK_MEDIA_TTL_DAYS);
  // ... and readable, along with feed/profile media, or every download of
  // those URLs 403s (see storage.ts). The two prefixes are kept apart on
  // purpose: only the analysis one expires.
  void ensurePublicReadPolicy([PUBLIC_MEDIA_PREFIX, WEB_NETWORK_MEDIA_PREFIX]);
  // Feed/profile media goes to S3, falling back to Supabase Storage
  // (lib/storage.ts header). Without either, every post image/video lands on
  // local disk — ephemeral on Fly.
  if (env.NODE_ENV === 'production' && !s3Configured() && !storageConfigured()) {
    app.log.error('S3_BUCKET and SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY both unset — feed media will be written to local disk and lost on redeploy');
  }

  // CSP is intentionally OFF here: this process is a JSON API, not an HTML
  // origin, so a Content-Security-Policy on its responses protects nothing. The
  // web app's CSP is delivered by the static host (see web/netlify.toml).
  // Helmet's other headers (HSTS, nosniff, frameguard, etc.) still apply.
  await app.register(helmet, {
    contentSecurityPolicy: false,
    // Checklist 6.3 (HTTPS Enforcement). Explicit rather than relying on
    // helmet's default so the window and the subdomain/preload posture are
    // visible here: two years, every subdomain, eligible for the browser
    // preload list. Only meaningful on an HTTPS response, which is why the
    // hook below refuses plaintext requests outright.
    hsts: { maxAge: 63072000, includeSubDomains: true, preload: true },
    // Helmet defaults this to same-origin, which blocks every <img>/<video> the
    // web app (www.lokips.com) loads from this API (api.lokips.com) — this
    // process serves public media to other origins by design.
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  /**
   * Reject any request that reached us over plain HTTP in production
   * (checklist 6.3). Fly terminates TLS at its edge and forwards the original
   * scheme in `X-Forwarded-Proto`.
   *
   * DENY on explicit evidence of plaintext, rather than requiring positive
   * evidence of TLS. The difference decides whether a bug here is a 403 on a
   * request that deserved one, or a total outage: the "require https" form
   * fails closed on EVERY request the moment the forwarded header is missing
   * or `trustProxy` is misread — which is also how internal callers (Fly's own
   * health probe, a private-network request) legitimately arrive. This is a
   * defence-in-depth layer behind `force_https` at the Fly edge; it must not
   * be able to take the API down on its own. Same reasoning as the fail-open
   * in `lib/authThrottle.ts`.
   *
   * A 403 rather than a redirect: this is an API, and every caller is a client
   * we ship. Redirecting a POST silently drops its body and, more importantly,
   * the credentials in that first plaintext request have already crossed the
   * wire in the clear — quietly succeeding on the retry teaches nobody.
   */
  if (env.NODE_ENV === 'production') {
    app.addHook('onRequest', async (req, reply) => {
      const forwarded = req.headers['x-forwarded-proto'];
      // A proxy chain appends, so the ORIGINAL client scheme is the first entry.
      const clientProto = typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim().toLowerCase() : null;
      if (clientProto !== 'http' || req.url === '/health') return;
      return reply.code(403).send({
        error: 'HttpsRequired',
        message: 'this API is available over HTTPS only',
        requestId: req.id,
      });
    });
  }
  // Global maintenance kill switch (MAINTENANCE_MODE=true). /health stays up
  // so Fly's health checks don't kill the box while it's intentionally down.
  if (env.MAINTENANCE_MODE) {
    app.addHook('onRequest', async (req, reply) => {
      if (req.url === '/health') return;
      return reply.code(503).header('Retry-After', '300').send({
        error: 'MaintenanceMode',
        message: 'Lokips is temporarily down for maintenance. Please try again shortly.',
        requestId: req.id,
      });
    });
  }

  // Production CORS allowlist comes from CORS_ORIGIN and MUST include the web
  // origins, e.g. https://lokips.com,https://www.lokips.com. Native iOS uses
  // URLSession (no Origin header → allowed by the `!origin` branch below).
  // ADMIN_ALLOWED_ORIGINS (the Search admin panel) is allowed too, so its
  // preflights pass; requireAdmin then refuses /admin/* from any other origin.
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true); // server-to-server / curl / native apps
      cb(null, corsOrigins.includes(origin) || adminOrigins.includes(origin));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });
  await app.register(rateLimit, {
    max: 200,
    timeWindow: '1 minute',
    // See rateLimitKey: Fly-Client-IP only where Fly's edge stamps it. The
    // per-account throttles in lib/authThrottle.ts are the real brute-force
    // defence; this layer just bounds a single noisy host.
    keyGenerator: (req) => rateLimitKey(req),
    // Loopback is exempt so the local dev server and the in-process test
    // harness aren't throttled. In production nothing reaches the API from
    // 127.0.0.1 (the proxy forwards with the real client address).
    allowList: ['127.0.0.1'],
  });

  // S3 media URLs → the API's media proxy (see "Media proxy" in lib/storage.ts).
  // Applied on the way OUT so every serializer, and URLs embedded in reply /
  // message text, get it without touching each one — and rows uploaded before
  // this existed keep working without a data migration. Only `media/<id>` and
  // the legacy root-level `<id>` keys are rewritten: the Web Network analysis
  // uploads (`web-network-uploads/`) are left as the exact URL the client must
  // echo back to /analyze-media, and `private/` never appears in a response.
  if (s3Configured()) {
    const direct = s3DirectBase();
    const escaped = direct.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Key must end at the JSON string end (`"`), a JSON escape, `)` (markdown
    // in reply text) or whitespace — so a prefixed key never matches.
    const directUrl = new RegExp(`${escaped}(?=(?:media/)?[A-Za-z0-9_-][A-Za-z0-9._-]*(?:["\\\\)\\s]|$))`, 'g');
    app.addHook('onSend', async (req, reply, payload) => {
      if (typeof payload !== 'string' || !payload.includes(direct)) return payload;
      if (!String(reply.getHeader('content-type') ?? '').includes('json')) return payload;
      return payload.replace(directUrl, `${req.protocol}://${req.hostname}/api/v1/media/`);
    });
  }
  await app.register(jwt, {
    secret: env.JWT_SECRET,
    // Was 7d — every user, on every platform, got hard-logged-out a week after
    // login no matter how active they were (no refresh-token flow exists to
    // renew it silently). That's the "signed out after a few days" report.
    // Safe to lengthen because revocation is already server-side (sessions
    // table + `sid` claim, checked on every request in requireUser): logout,
    // password change, and account deletion all still take effect immediately
    // regardless of how long the JWT itself has left to live.
    sign: { expiresIn: '60d' },
  });
  await app.register(multipart, {
    // The default per-file cap. Routes that take bigger files raise it per
    // request: POST /uploads (post videos, 200 MB) and POST /drops (200 MB).
    limits: { fileSize: 50 * 1024 * 1024, files: 4 },
  });
  // Only these render INLINE. Everything else the upload allowlist accepts -
  // .html, .svg, .js, source files, archives - is forced to download instead.
  //
  // Checklist 4.1: the audit uploaded an .html file and fetched it back with
  // `Content-Type: text/html` from the API origin, i.e. stored XSS on
  // api.lokips.com. `X-Content-Type-Options: nosniff` does not help there,
  // because the type is genuinely text/html. SVG is excluded from the inline
  // set for the same reason - it is a script-bearing document, not just a
  // picture.
  const INLINE_SAFE = new Set([
    '.png', '.jpg', '.jpeg', '.gif', '.webp',
    '.mp4', '.webm', '.mov',
    '.pdf',
  ]);
  await app.register(staticPlugin, {
    root: resolve(process.cwd(), env.UPLOAD_DIR),
    prefix: '/uploads/',
    decorateReply: false,
    // Private files live under UPLOAD_DIR/.private and are only handed out by
    // the API after a permission check. @fastify/static serves dot-paths by
    // default ('allow'); 'ignore' answers 404, as if they weren't there.
    dotfiles: 'ignore',
    setHeaders: (res, path) => {
      const dot = path.lastIndexOf('.');
      const ext = dot === -1 ? '' : path.slice(dot).toLowerCase();
      // A sandboxed, script-free context even for the inline types, so a file
      // that slips past the extension check still can't execute or reach back
      // out to the network.
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; media-src 'self'; sandbox");
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (!INLINE_SAFE.has(ext)) {
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', 'attachment');
      }
    },
  });

  app.get('/health', async () => ({ ok: true, version: '1.0.0', ts: Date.now() }));

  await app.register(
    async (api) => {
      // Routes pick up their error handler when registered, so the root
      // `setErrorHandler` further down never reaches /api/v1: these routes
      // answer with Fastify's default body ({ statusCode, code, error, message }),
      // and that is what the four clients parse — keep it. This only stops a
      // 5xx from echoing internals (raw SQL errors) back to the client.
      api.setErrorHandler((err, req, reply) => {
        if ((err.statusCode ?? 500) < 500) return reply.send(err); // → default handler, unchanged
        // Database unreachable: switch to cache mode (lib/staleCache.ts) and
        // answer this request from it too. `req.user` is set when requireUser /
        // optionalUser got as far as the session check, which is the query
        // that fails; without it the caller gets the public copy.
        if (isDbUnavailable(err)) {
          tripDb();
          req.log.warn({ err, requestId: req.id }, 'database unreachable — answering from cache');
          answerFromCache(req, reply, sessionOf(req));
          return; // not `return reply`: Fastify sends a returned value a second time
        }
        req.log.error({ err, requestId: req.id }, 'unhandled error');
        return reply.code(500).send({
          statusCode: 500,
          error: 'Internal Server Error',
          message: 'Something went wrong on our side. Please try again.',
          requestId: req.id,
        });
      });
      // Cache mode (lib/staleCache.ts): while the database is unreachable,
      // nothing under /api/v1 waits on it — this runs before any hook or
      // preHandler that would query. /media/* only presigns an S3 URL, so it
      // stays live. No session check (that's a query): a valid token
      // signature picks the caller's own copy.
      api.addHook('onRequest', async (req, reply) => {
        if (!dbDown() || req.url.startsWith('/api/v1/media/')) return;
        const sid = await req.jwtVerify().then(() => sessionOf(req), () => null);
        return answerFromCache(req, reply, sid);
      });
      // Every iOS update is mandatory (lib/appUpdate.ts): an app older than
      // the App Store's live version gets nothing but the update answer.
      if (env.APP_UPDATE_ENFORCE) {
        api.addHook('onRequest', async (req, reply) => {
          const android = isAndroidUpdateRequired(androidBuild(req.headers), env.ANDROID_MIN_VERSION_CODE);
          if (!android && !isUpdateRequired(iosClient(req.headers), liveIosVersion())) return;
          return reply.code(426).send({
            statusCode: 426,
            error: 'UpdateRequired',
            code: 'UpdateRequired',
            message: android ? ANDROID_UPDATE_MESSAGE : UPDATE_REQUIRED_MESSAGE,
            requestId: req.id,
          });
        });
      }
      // Keeps the bot-badge settings the serializers read synchronously fresh
      // (a no-op until the 30s cache goes stale).
      api.addHook('onRequest', async () => {
        await refreshBotBadge();
      });
      // Remember every good JSON GET for cache mode. /admin/* is skipped: its
      // bearer token isn't a session, so its answers would be filed as public.
      api.addHook('onSend', async (req, reply, payload) => {
        if (
          req.method === 'GET' &&
          reply.statusCode === 200 &&
          typeof payload === 'string' &&
          !reply.hasHeader(STALE_HEADER) &&
          !req.url.startsWith('/api/v1/admin') &&
          String(reply.getHeader('content-type') ?? '').includes('json')
        ) {
          rememberResponse(sessionOf(req), req.url, payload);
        }
        return payload;
      });
      await api.register(authRoutes, { prefix: '/auth' });
      await api.register(accountRoutes, { prefix: '/account' });
      await api.register(usersRoutes, { prefix: '/users' });
      await api.register(followsRoutes); // mounts /follows + /users/:id/{followers,following}
      await api.register(blocksRoutes); // mounts /blocks + /mutes
      await api.register(postsRoutes);
      await api.register(repliesRoutes);
      await api.register(interactionsRoutes);
      await api.register(messagesRoutes);
      await api.register(messageExtrasRoutes); // messages v2 (iOS builds 51+)
      await api.register(gifsRoutes, { prefix: '/gifs' }); // the GIF picker, proxied to GIPHY
      await api.register(meRoutes, { prefix: '/me' }); // Settings v2 (iOS builds 51+)
      await api.register(settingsRootRoutes); // /auth/reauth, /interests, /legal/*, /support/problems
      await api.register(notificationsRoutes, { prefix: '/notifications' });
      await api.register(clubsRoutes, { prefix: '/clubs' });
      if (env.OPINIONS_ENABLED) await api.register(opinionsRoutes, { prefix: '/opinions' });
      await api.register(toolsRoutes, { prefix: '/tools' });
      // Read-only SEO API for the page renderer. Key-gated inside the module;
      // with SEO_API_KEY unset every route answers 401 (see env.ts).
      await api.register(seoRoutes, { prefix: '/seo' });
      if (env.WORK_ENABLED) await api.register(jobsRoutes);
      if (env.DROPS_ENABLED) await api.register(dropsRoutes, { prefix: '/drops' });
      // Refer & User Fest (migration 070). No prefix: the module mounts /refer*
      // and the public /invites/:code, which is not under /refer.
      if (env.REFER_ENABLED) await api.register(referRoutes);
      await api.register(companiesRoutes, { prefix: '/companies' });
      await api.register(adsRoutes, { prefix: '/ads' });
      await api.register(analyticsRoutes, { prefix: '/analytics' });
      // Event Tracking v3 batch sink. The older POST /analytics/events stays
      // registered above so shipped app builds keep working.
      await api.register(eventsRoutes, { prefix: '/events' });
      await api.register(premiumRoutes, { prefix: '/premium' });
      await api.register(supportRoutes, { prefix: '/support' });
      await api.register(innovationRoutes, { prefix: '/innovation' });
      await api.register(uploadsRoutes, { prefix: '/uploads' });
      await api.register(mediaRoutes); // GET /media/<key> — S3 media via presigned redirect
      await api.register(professionalRoutes, { prefix: '/professional' });
      await api.register(searchRoutes, { prefix: '/search' });
      await api.register(payoutsRoutes, { prefix: '/payouts' });
      await api.register(devicesRoutes, { prefix: '/devices' });
      await api.register(paymentsRoutes, { prefix: '/payments' });
      await api.register(fundingRoutes, { prefix: '/funding' });
      await api.register(servicesRoutes, { prefix: '/services' });
      await api.register(trendingRoutes, { prefix: '/trending' });
      await api.register(webNetworkRoutes, { prefix: '/web-network' });
      await api.register(heroCardsRoutes); // /admin/* (Search admin panel) + GET /news
    },
    { prefix: '/api/v1' },
  );

  app.setNotFoundHandler((req, reply) => {
    reply.code(404).send({
      error: 'NotFound',
      message: `route ${req.method} ${req.url} not found`,
      requestId: req.id,
    });
  });

  app.setErrorHandler((err, req, reply) => {
    const requestId = req.id;
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({
        error: err.code,
        message: err.message,
        details: err.details,
        requestId,
      });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: 'ValidationError',
        message: 'validation failed',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        requestId,
      });
    }
    if ((err as { validation?: unknown }).validation) {
      return reply.code(400).send({
        error: 'ValidationError',
        message: err.message,
        requestId,
      });
    }
    if (err.statusCode && err.statusCode < 500) {
      return reply.code(err.statusCode).send({
        error: err.name || 'Error',
        message: err.message,
        requestId,
      });
    }
    req.log.error({ err, requestId }, 'unhandled error');
    return reply.code(500).send({
      error: 'InternalServerError',
      message: 'something went wrong',
      requestId,
    });
  });

  return app;
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  buildServer()
    .then(async (app) => {
      await app.listen({ port: env.PORT, host: env.HOST });
      app.log.info(`lokips backend listening on ${env.HOST}:${env.PORT}`);

      // Account lifecycle: purge accounts whose 31-day grace period elapsed and
      // send the 7-/1-day reminders. Both passes are idempotent (a re-run finds
      // nothing due, and reminders carry their own sent-marker), so this runs
      // hourly rather than as a single nightly tick — accounts are removed
      // promptly once their date passes rather than up to a day late, and two
      // machines waking together cannot double-delete or double-mail. `unref`
      // keeps the timer from holding the process open at shutdown.
      void runAccountLifecycleJobs(app.log);
      setInterval(() => void runAccountLifecycleJobs(app.log), 60 * 60 * 1000).unref();
      // Data downloads (Settings v2) are deleted once their 7 days are up.
      setInterval(() => void sweepExpiredExports(), 60 * 60 * 1000).unref();
      // A gift plan's 30 days (Refer & User Fest, lib/refer.ts).
      if (env.REFER_ENABLED) setInterval(() => void expireGiftPlans(), 60 * 60 * 1000).unref();

      // Cache mode's health check (lib/staleCache.ts): every 10 minutes while
      // live, with exponential backoff while the database is unreachable.
      watchDatabase(() => getDb().prepare('SELECT 1').get());

      // Campaign notifications (lib/campaigns.ts). Every 15 minutes, not
      // hourly: sends are confined to five IST slot hours, and an hourly timer
      // started at an arbitrary boot time drifts far enough to skip one
      // entirely. Volume is bounded by the slots, the per-campaign cooldowns
      // and the 2h global gap — never by the tick rate. A sweep outside a slot
      // returns without touching the database.
      setInterval(() => void runCampaignJobs(app.log), 15 * 60 * 1000).unref();

      // Notifications v3 (lib/notifications/). Installing the triggers is
      // cheap and idempotent; every one of them checks NOTIF_V3 before doing
      // anything, so with the flag off this subscribes and then stays silent.
      installNotifications();

      // Notifications v3 scheduled jobs (section 7). Each checks NOTIF_V3 and
      // its own IST window first, so with the flag off -- or at the wrong hour
      // -- a tick is a no-op. All are safe to run twice: nudges are guarded by
      // nudge_log, everything else by a cooldown.
      setInterval(() => void runNudgeJobs(), 60 * 60 * 1000).unref();
      setInterval(() => void runReengagementJobs(), 60 * 60 * 1000).unref();
      setInterval(() => void runProfileViewsDigest(), 60 * 60 * 1000).unref();
      setInterval(() => void runMilestoneJobs(), 60 * 60 * 1000).unref();
      setInterval(() => void runNotificationCleanup(), 60 * 60 * 1000).unref();
      // drop_expired / drop_event_ended: nothing is deleted when a drop ends, so a sweep claims them.
      setInterval(() => void sweepDropLifecycle(), 10 * 60 * 1000).unref();

      /**
       * The admin portal's engine — admin spec sections 4.2, 7.6 and 8.3.
       *
       * All of it runs HERE, in the main backend, because it needs the event
       * stream and the push sender. The admin API only reads and writes
       * configuration; it cannot send anything, which is the separation
       * section 8.3 asks for and what lets the portal run as a restricted
       * database role.
       */
      installAutomations();

      // Every minute: due automation runs, and campaign batches. Both take
      // their work with FOR UPDATE SKIP LOCKED or a status transition, so
      // several instances running this at once is safe.
      setInterval(() => {
        void runAutomationWorker().catch((err) =>
          app.log.error({ err }, 'automation worker failed'),
        );
        void runCampaignSender().catch((err) =>
          app.log.error({ err }, 'campaign sender failed'),
        );
      }, 60 * 1000).unref();

      /**
       * Metrics refresh (section 4.2): today and yesterday every 15 minutes,
       * and the last 7 days — plus 35 days of revenue — at 03:10 IST.
       *
       * Yesterday as well as today because late client events arrive after
       * midnight; 35 days of revenue because a refund has to remove a booking
       * from the day it was created, long after the fact.
       */
      setInterval(() => {
        void runMetricsRefresh().catch((err) =>
          app.log.error({ err }, 'metrics refresh failed'),
        );
      }, 15 * 60 * 1000).unref();

      setInterval(() => {
        // 03:10 IST. Checked on an hourly tick rather than scheduled, to match
        // how every other job here handles its IST window.
        const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
        if (ist.getUTCHours() !== 3) return;
        void runNightlyMetricsRefresh().catch((err) =>
          app.log.error({ err }, 'nightly metrics refresh failed'),
        );
      }, 60 * 60 * 1000).unref();

      // Notification Copy Deck v2 (lib/engagementPush.ts, lib/notifCrons.ts).
      // Batched engagement pushes flush every 2 minutes — the spec's 10-minute
      // window is enforced by the query, not the tick rate, same reasoning as
      // the campaign sweep above.
      setInterval(() => void flushPushBatches(), 2 * 60 * 1000).unref();
      setInterval(() => void runPostLowReachCheck(), 30 * 60 * 1000).unref();
      setInterval(() => void runCollabPendingCheck(), 60 * 60 * 1000).unref();
      setInterval(() => void runVideoFollowNudge(), 5 * 60 * 1000).unref();

      // Web Network media: delete uploads whose 24h window elapsed (dev guide
      // §9, "no exceptions"). Hourly and idempotent — a re-run finds nothing.
      // Belt: an S3 bucket lifecycle rule enforces the same TTL server-side
      // (no-op unless S3_BUCKET is set) — see server.ts's boot-time call to
      // ensureMediaLifecycleRule below.
      void runMediaCleanup(app.log);
      setInterval(() => void runMediaCleanup(app.log), 60 * 60 * 1000).unref();

      // Category labels on Search's Trending list (lib/topicCategories.ts).
      // Every 10 minutes per the admin handoff; a tag is re-done at most hourly,
      // so most ticks touch nothing. Runs once at boot so labels appear right
      // after a deploy.
      void runTopicCategorizer(app.log);
      setInterval(() => void runTopicCategorizer(app.log), 10 * 60 * 1000).unref();

      // Bot house accounts (src/bots, docs/bots): source ingester, nightly
      // planner and the per-minute runner. Inert until bot_settings.enabled
      // is switched on, and dry-run until bot_settings.dry_run is switched off.
      startBotSchedulers(app);

      // Graceful shutdown (Fly/Render send SIGTERM): drain in-flight requests,
      // then close the Postgres pool so connections are released cleanly.
      let closing = false;
      const shutdown = (sig: string) => {
        if (closing) return;
        closing = true;
        app.log.info(`${sig} received — shutting down`);
        app
          .close()
          .then(() => closeDb())
          .then(() => process.exit(0))
          .catch((err) => {
            app.log.error({ err }, 'error during shutdown');
            process.exit(1);
          });
      };
      process.on('SIGTERM', () => shutdown('SIGTERM'));
      process.on('SIGINT', () => shutdown('SIGINT'));
    })
    .catch((err) => {
      console.error('failed to start server', err);
      process.exit(1);
    });
}

process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});
