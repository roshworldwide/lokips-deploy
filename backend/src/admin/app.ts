/**
 * The admin API's Fastify app — sections 1 and 11.
 *
 * This is a **separate deployable** from the product API. It is never mounted
 * on `/api/v1`, it listens on its own port, and it has its own CORS origin,
 * its own auth and its own database role. Section 1 states the reason plainly:
 * a bug in one must not expose the other. Mounting these routes on the public
 * app would mean one mistake in a preHandler exposes every Lokips user's
 * aggregate behaviour to anybody holding a product JWT.
 */
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { env } from '../env.js';
import { readSession, type AdminSession } from './session.js';

/** Section 11: request bodies are limited to 64 KB. */
const BODY_LIMIT = 64 * 1024;

/**
 * Paths exempt from the session check, and rate-limited far harder (section
 * 11: 10/min/IP rather than 300/min/session).
 *
 * A prefix list, not a per-route flag, because the cost of forgetting the flag
 * on a new auth route is an endpoint that requires the session it exists to
 * create — a loud failure — while forgetting to *add* a route here leaves it
 * open. Erring toward "everything needs a session" is the safe direction.
 */
const PUBLIC_PREFIXES = ['/admin/auth/', '/admin/invites/'];

export function isPublicPath(path: string): boolean {
  return PUBLIC_PREFIXES.some((p) => path.startsWith(p));
}

/** Plain-English error, never a stack trace (section 11). */
export class AdminError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    admin?: AdminSession;
  }
}

/**
 * Require a live session. Section 2.2: every endpoint except the auth, invite
 * and reset endpoints answers exactly this when there isn't one.
 */
export async function requireAdmin(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const session = await readSession(req);
  if (!session) throw new AdminError(401, 'Sign in required.');
  req.admin = session;
}

export async function buildAdminApp(): Promise<FastifyInstance> {
  const app = Fastify({
    bodyLimit: BODY_LIMIT,
    trustProxy: true, // behind a load balancer; needed for a real req.ip
    logger: {
      // Silent under vitest: `app.inject()` in the plumbing tests would
      // otherwise print a request line per assertion and bury the results.
      level:
        env.NODE_ENV === 'test' ? 'silent'
        : env.NODE_ENV === 'production' ? 'info'
        : 'debug',
      /**
       * Section 11: never log passwords, codes, cookies, tokens, TOTP secrets
       * or WebAuthn responses. Fastify logs headers on request, and `cookie`
       * is where the session token lives, so redaction is not optional.
       */
      redact: {
        paths: [
          'req.headers.cookie',
          'req.headers.authorization',
          'res.headers["set-cookie"]',
        ],
        remove: true,
      },
    },
  });

  /**
   * Accept a body-less write.
   *
   * Section 11: "Requests with no body (logout, estimate, test, cancel,
   * revoke-all) are sent without a `Content-Type`, so allow empty bodies."
   * Fastify 4 answers 415 for a POST with no content-type, so every one of
   * those five buttons would fail. This parser accepts an empty payload and
   * nothing else — a non-empty body with an unknown content-type is still
   * refused, so this does not become a way to smuggle a form post past the
   * JSON check below.
   */
  app.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => {
    if (!body || (body as Buffer).length === 0) return done(null, undefined);
    done(new AdminError(415, 'Send JSON.'), undefined);
  });

  await app.register(cookie);

  /**
   * Exactly one origin, never '*' (section 1). `*` is not merely lax here: a
   * wildcard is incompatible with `credentials: include`, so the portal's
   * cookie would stop being sent and every call would 401 for a reason that
   * looks nothing like CORS.
   */
  await app.register(cors, {
    origin: [env.ADMIN_WEB_ORIGIN],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
  });

  await app.register(rateLimit, {
    global: false,
    // Both buckets are per-minute (section 11).
    timeWindow: '1 minute',
    max: 300,
  });

  /**
   * CSRF, section 11.
   *
   * `SameSite=Strict` already stops a cross-site form post from carrying the
   * cookie, so this is the second lock rather than the only one — but it is the
   * one that still holds if the cookie attributes are ever loosened, and it
   * costs one header comparison.
   *
   * Checked on the request hook rather than per route, so a new write endpoint
   * cannot be added without it.
   */
  app.addHook('onRequest', async (req) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;

    const origin = req.headers.origin;
    if (origin !== env.ADMIN_WEB_ORIGIN) {
      // Deliberately not "wrong origin": this is not information a cross-site
      // caller needs confirmed.
      throw new AdminError(403, 'Refused.');
    }

    // A request that carries a body must say it is JSON.
    const length = Number(req.headers['content-length'] ?? 0);
    const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (length > 0 && type !== 'application/json') {
      throw new AdminError(415, 'Send JSON.');
    }
  });

  /** Section 11: the admin API sends HSTS and `Cache-Control: no-store`. */
  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    // Every response here is either a session-scoped answer or an aggregate
    // nobody should find in a shared cache.
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    return payload;
  });

  /**
   * One error shape: `{ message }` in plain English (section 11).
   *
   * The default Fastify handler leaks validation internals and, in development,
   * stack traces. The frontend reads `message` verbatim for sign-in calls
   * (`http.ts`), so the wording here IS the user interface.
   */
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AdminError) {
      return reply.code(err.status).send({ message: err.message });
    }
    // Fastify's own typed errors: body too large, bad JSON, rate limit.
    const code = (err as { statusCode?: number }).statusCode;
    if (code === 429) {
      return reply.code(429).send({ message: 'Too many requests. Try again in a minute.' });
    }
    if (code && code >= 400 && code < 500) {
      const safe =
        code === 413 ? 'That is too large to send.'
        : code === 400 ? 'That request was malformed.'
        : code === 415 ? 'Send JSON.'
        : 'That request was refused.';
      return reply.code(code).send({ message: safe });
    }
    req.log.error({ err }, 'admin api error');
    return reply.code(500).send({ message: 'Something went wrong.' });
  });

  app.setNotFoundHandler((_req, reply) => {
    reply.code(404).send({ message: 'Not found.' });
  });

  /** Liveness only. No session, no database, nothing to leak. */
  app.get('/health', async () => ({ ok: true }));

  return app;
}

/** The hard per-IP limit for auth, invite and reset routes (section 11). */
export const AUTH_RATE_LIMIT = {
  rateLimit: { max: 10, timeWindow: '1 minute' },
} as const;

/** The per-session limit for everything else (section 11). */
export const SESSION_RATE_LIMIT = {
  rateLimit: {
    max: 300,
    timeWindow: '1 minute',
    /**
     * Keyed by the session cookie, not the IP: several admins behind one office
     * NAT must not share a budget, and an unauthenticated caller has no session
     * so it falls back to the IP.
     */
    keyGenerator: (req: FastifyRequest) => req.cookies?.['__Host-lokips_admin'] ?? req.ip,
  },
} as const;
