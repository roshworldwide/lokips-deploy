import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import staticPlugin from '@fastify/static';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { env, corsOrigins } from './env.js';
import { initDb, closeDb } from './db.js';
import { AppError } from './lib/errors.js';

import accountRoutes from './routes/account.routes.js';
import { runAccountLifecycleJobs } from './lib/accountPurge.js';
import authRoutes from './routes/auth.routes.js';
import usersRoutes from './routes/users.routes.js';
import followsRoutes from './routes/follows.routes.js';
import blocksRoutes from './routes/blocks.routes.js';
import postsRoutes from './routes/posts.routes.js';
import repliesRoutes from './routes/replies.routes.js';
import interactionsRoutes from './routes/interactions.routes.js';
import messagesRoutes from './routes/messages.routes.js';
import notificationsRoutes from './routes/notifications.routes.js';
import clubsRoutes from './routes/clubs.routes.js';
import toolsRoutes from './routes/tools.routes.js';
import jobsRoutes from './routes/jobs.routes.js';
import companiesRoutes from './routes/companies.routes.js';
import adsRoutes from './routes/ads.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import premiumRoutes from './routes/premium.routes.js';
import supportRoutes from './routes/support.routes.js';
import innovationRoutes from './routes/innovation.routes.js';
import uploadsRoutes from './routes/uploads.routes.js';
import professionalRoutes from './routes/professional.routes.js';
import searchRoutes from './routes/search.routes.js';
import payoutsRoutes from './routes/payouts.routes.js';
import devicesRoutes from './routes/devices.routes.js';
import paymentsRoutes from './routes/payments.routes.js';
import fundingRoutes from './routes/funding.routes.js';
import servicesRoutes from './routes/services.routes.js';
import trendingRoutes from './routes/trending.routes.js';

export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === 'production' ? 'info' : 'debug',
    },
    trustProxy: true,
    bodyLimit: 12 * 1024 * 1024, // 12 MB
    genReqId: () => `req_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 8)}`,
  });

  // Apply the Postgres schema + migrations eagerly so a bad DB fails fast at boot.
  await initDb();
  mkdirSync(resolve(process.cwd(), env.UPLOAD_DIR), { recursive: true });

  // CSP is intentionally OFF here: this process is a JSON API, not an HTML
  // origin, so a Content-Security-Policy on its responses protects nothing. The
  // web app's CSP is delivered by the static host (see Phase 5 / vercel.json).
  // Helmet's other headers (HSTS, nosniff, frameguard, etc.) still apply.
  await app.register(helmet, { contentSecurityPolicy: false });
  // Production CORS allowlist comes from CORS_ORIGIN and MUST include the web
  // origins, e.g. https://lokips.com,https://www.lokips.com. Native iOS uses
  // URLSession (no Origin header → allowed by the `!origin` branch below).
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true); // server-to-server / curl / native apps
      cb(null, corsOrigins.includes(origin));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });
  await app.register(rateLimit, {
    max: 200,
    timeWindow: '1 minute',
    allowList: ['127.0.0.1'],
  });
  await app.register(jwt, {
    secret: env.JWT_SECRET,
    sign: { expiresIn: '7d' },
  });
  await app.register(multipart, {
    // Video posts need a much higher per-file cap than images. Kept in sync with
    // UPLOAD_MAX_BYTES in uploads.routes.ts (the truncation-reject message).
    limits: { fileSize: 50 * 1024 * 1024, files: 4 },
  });
  await app.register(staticPlugin, {
    root: resolve(process.cwd(), env.UPLOAD_DIR),
    prefix: '/uploads/',
    decorateReply: false,
  });

  app.get('/health', async () => ({ ok: true, version: '1.0.0', ts: Date.now() }));

  await app.register(
    async (api) => {
      await api.register(authRoutes, { prefix: '/auth' });
      await api.register(accountRoutes, { prefix: '/account' });
      await api.register(usersRoutes, { prefix: '/users' });
      await api.register(followsRoutes); // mounts /follows + /users/:id/{followers,following}
      await api.register(blocksRoutes); // mounts /blocks + /mutes
      await api.register(postsRoutes);
      await api.register(repliesRoutes);
      await api.register(interactionsRoutes);
      await api.register(messagesRoutes);
      await api.register(notificationsRoutes, { prefix: '/notifications' });
      await api.register(clubsRoutes, { prefix: '/clubs' });
      await api.register(toolsRoutes, { prefix: '/tools' });
      await api.register(jobsRoutes);
      await api.register(companiesRoutes, { prefix: '/companies' });
      await api.register(adsRoutes, { prefix: '/ads' });
      await api.register(analyticsRoutes, { prefix: '/analytics' });
      await api.register(premiumRoutes, { prefix: '/premium' });
      await api.register(supportRoutes, { prefix: '/support' });
      await api.register(innovationRoutes, { prefix: '/innovation' });
      await api.register(uploadsRoutes, { prefix: '/uploads' });
      await api.register(professionalRoutes, { prefix: '/professional' });
      await api.register(searchRoutes, { prefix: '/search' });
      await api.register(payoutsRoutes, { prefix: '/payouts' });
      await api.register(devicesRoutes, { prefix: '/devices' });
      await api.register(paymentsRoutes, { prefix: '/payments' });
      await api.register(fundingRoutes, { prefix: '/funding' });
      await api.register(servicesRoutes, { prefix: '/services' });
      await api.register(trendingRoutes, { prefix: '/trending' });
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

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  buildServer()
    .then(async (app) => {
      await app.listen({ port: env.PORT, host: env.HOST });

      // Account lifecycle: purge accounts whose 31-day grace period elapsed and
      // send the 7-/1-day reminders. The spec asks for a nightly 02:00 IST job;
      // both passes are idempotent (a re-run finds nothing due, and reminders
      // carry their own sent-marker), so this runs hourly instead — accounts
      // are removed promptly once their date passes rather than up to a day
      // late, and two machines waking together cannot double-delete or
      // double-mail. `unref` keeps the timer from holding the process open.
      void runAccountLifecycleJobs(app.log);
      setInterval(() => void runAccountLifecycleJobs(app.log), 60 * 60 * 1000).unref();
      app.log.info(`lokips backend listening on ${env.HOST}:${env.PORT}`);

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
