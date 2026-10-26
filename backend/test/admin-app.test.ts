import { describe, it, expect, beforeAll } from 'vitest';
import type { FastifyInstance } from 'fastify';

/**
 * The admin app's request plumbing, exercised through `app.inject()`.
 *
 * These are the parts of spec section 12 that need no database, because they
 * are all decided before a handler runs:
 *
 *  - 12.2 "no cookie gives 401 everywhere except the auth, invite and reset
 *    endpoints" — `readSession` returns null the moment the cookie is absent,
 *    so no query is issued;
 *  - 12.3 "a POST with `Origin: https://evil.example` is rejected, and the
 *    preflight allows only the admin origin";
 *  - section 11's body-less-write allowance, error envelope and headers.
 *
 * The rest of section 12 needs Postgres, which this machine does not have.
 */

const ORIGIN = 'https://adminras.lokips.com';

describe('admin app', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.ADMIN_API = 'true';
    process.env.ADMIN_WEB_ORIGIN = ORIGIN;
    process.env.WEBAUTHN_RP_ID = 'adminras.lokips.com';
    process.env.ADMIN_ENC_KEY = 'test-only-admin-enc-key-at-least-32-chars-long';
    const { buildAdminApp } = await import('../src/admin/app.js');
    const { adminAuthRoutes } = await import('../src/admin/routes/auth.routes.js');
    const { adminInviteRoutes } = await import('../src/admin/routes/invites.routes.js');
    const { adminTeamRoutes } = await import('../src/admin/routes/team.routes.js');
    const { adminMetricsRoutes } = await import('../src/admin/routes/metrics.routes.js');
    const { adminNotificationRoutes } = await import('../src/admin/routes/notifications.routes.js');
    const { adminAutomationRoutes } = await import('../src/admin/routes/automations.routes.js');
    app = await buildAdminApp();
    await app.register(adminAuthRoutes);
    await app.register(adminInviteRoutes);
    await app.register(adminTeamRoutes);
    await app.register(adminMetricsRoutes);
    await app.register(adminNotificationRoutes);
    await app.register(adminAutomationRoutes);
    await app.ready();
  });

  it('answers /health without a session or a database', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('401s a protected endpoint with no cookie, in the contract envelope', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/me' });
    expect(res.statusCode).toBe(401);
    // The frontend reads `message`; anything else renders "Something went wrong."
    expect(res.json()).toEqual({ message: 'Sign in required.' });
  });

  it('401s every protected GET with no cookie', async () => {
    /**
     * Every read surface in the portal. The point is coverage rather than
     * depth: a new endpoint registered without `requireAdmin` would serve the
     * product's analytics to anyone who found the URL, and the preHandler is
     * applied per plugin — so forgetting one plugin opens all of its routes
     * at once.
     */
    for (const url of [
      '/admin/team',
      '/admin/activity',
      '/admin/account/sessions',
      '/admin/account/passkeys',
      '/admin/meta/last-updated',
      '/admin/metrics/overview?from=2026-10-01T00:00:00Z&to=2026-10-20T00:00:00Z',
      '/admin/metrics/timeseries?from=2026-10-01T00:00:00Z&to=2026-10-20T00:00:00Z&metric=dau&interval=day',
      '/admin/metrics/retention?from=2026-10-01T00:00:00Z&to=2026-10-20T00:00:00Z',
      '/admin/metrics/funnel?from=2026-10-01T00:00:00Z&to=2026-10-20T00:00:00Z',
      '/admin/metrics/platform-split?from=2026-10-01T00:00:00Z&to=2026-10-20T00:00:00Z',
      '/admin/metrics/top-categories?from=2026-10-01T00:00:00Z&to=2026-10-20T00:00:00Z',
      '/admin/drops/summary?from=2026-10-01T00:00:00Z&to=2026-10-20T00:00:00Z',
      '/admin/drops/events/top?from=2026-10-01T00:00:00Z&to=2026-10-20T00:00:00Z',
      '/admin/revenue/summary?from=2026-10-01T00:00:00Z&to=2026-10-20T00:00:00Z',
      '/admin/revenue/bookings?from=2026-10-01T00:00:00Z&to=2026-10-20T00:00:00Z',
      '/admin/notifications/rules',
      '/admin/notifications/templates',
      '/admin/notifications/templates/new_follower',
      '/admin/notifications/templates/new_follower/versions',
      '/admin/notifications/abtests',
      '/admin/notifications/campaigns',
      '/admin/segments',
      '/admin/automations',
      '/admin/automations/events',
      '/admin/automations/attributes',
    ]) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(401);
    }
  });

  it('401s every protected write with no cookie', async () => {
    // Same reasoning, for the side that changes things.
    for (const [method, url] of [
      ['PUT', '/admin/notifications/rules'],
      ['PUT', '/admin/notifications/templates/new_follower'],
      ['POST', '/admin/notifications/templates/new_follower/toggle'],
      ['POST', '/admin/notifications/campaigns'],
      ['POST', '/admin/automations'],
      ['PUT', '/admin/automations/abc'],
      ['POST', '/admin/automations/abc/toggle'],
      ['POST', '/admin/automations/abc/test'],
      ['POST', '/admin/team/invite'],
      ['DELETE', '/admin/team/abc'],
    ] as const) {
      const res = await app.inject({
        method,
        url,
        headers: { origin: ORIGIN, 'content-type': 'application/json' },
        payload: {},
      });
      expect(res.statusCode, `${method} ${url}`).toBe(401);
    }
  });

  it('refuses a write from another origin (CSRF)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
      payload: { email: 'a@b.co', password: 'x'.repeat(12) },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ message: 'Refused.' });
  });

  it('refuses a write with no Origin header at all', async () => {
    // A non-browser client, or a form post from a page that strips it. The
    // check is `=== ADMIN_WEB_ORIGIN`, so absent must fail closed.
    const res = await app.inject({
      method: 'POST',
      url: '/admin/auth/logout',
    });
    expect(res.statusCode).toBe(403);
  });

  it('allows a body-less write from the admin origin', async () => {
    /**
     * Section 11: logout, estimate, test, cancel and revoke-all are sent with
     * no body and no Content-Type. Fastify 4 answers 415 for a POST with no
     * content-type, so without the catch-all parser in `app.ts` all five
     * buttons in the portal would fail.
     *
     * Logout with no session is the one that needs no database.
     */
    const res = await app.inject({
      method: 'POST',
      url: '/admin/auth/logout',
      headers: { origin: ORIGIN },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({});
  });

  it('clears the cookie on logout, with __Host- attributes', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/auth/logout',
      headers: { origin: ORIGIN },
    });
    const setCookie = String(res.headers['set-cookie'] ?? '');
    expect(setCookie).toContain('__Host-lokips_admin');
    // __Host- is refused by the browser unless all three hold, so clearing
    // has to repeat them or the old cookie simply stays.
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).not.toContain('Domain=');
  });

  it('refuses a non-JSON body', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      headers: { origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'email=a@b.co&password=hunter2hunter2',
    });
    expect(res.statusCode).toBe(415);
    expect(res.json()).toEqual({ message: 'Send JSON.' });
  });

  it('allows the preflight only from the admin origin', async () => {
    const good = await app.inject({
      method: 'OPTIONS',
      url: '/admin/auth/login',
      headers: {
        origin: ORIGIN,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });
    expect(good.headers['access-control-allow-origin']).toBe(ORIGIN);
    // Required for the cookie to be sent at all, and incompatible with '*'.
    expect(good.headers['access-control-allow-credentials']).toBe('true');

    const bad = await app.inject({
      method: 'OPTIONS',
      url: '/admin/auth/login',
      headers: {
        origin: 'https://evil.example',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sends no-store and HSTS on every response', async () => {
    // Section 11. An admin aggregate in a shared cache is the failure this
    // prevents; HSTS is belt-and-braces behind the load balancer.
    const res = await app.inject({ method: 'GET', url: '/admin/me' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['strict-transport-security']).toContain('max-age=31536000');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  it('404s an unknown path in the contract envelope', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/not-a-thing' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ message: 'Not found.' });
  });

  it('rejects a malformed body with a message, not a validation dump', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      payload: { email: 'not-an-email', password: 'x'.repeat(12) },
    });
    expect(res.statusCode).toBe(400);
    const json = res.json();
    expect(json).toHaveProperty('message');
    expect(Object.keys(json)).toEqual(['message']);
    // No zod issue array, no stack trace (section 11).
    expect(JSON.stringify(json)).not.toContain('invalid_string');
  });

  it('tells an out-of-date bundle to reload rather than 404ing', async () => {
    // The frontend still calls the single-step POST /admin/auth/passkey until
    // section 10.1 ships. A 404 there renders "Something went wrong."
    const res = await app.inject({
      method: 'POST',
      url: '/admin/auth/passkey',
      headers: { origin: ORIGIN },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/out of date/i);
  });
});
