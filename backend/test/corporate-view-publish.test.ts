import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

describe('professional: Corporate View is published-only', () => {
  let app: FastifyInstance;
  let auth: Record<string, string>;
  let username: string;

  const publish = (published: boolean) =>
    app.inject({ method: 'PUT', url: `${BASE}/professional/me/publish`, headers: auth, payload: { published } });

  const publicProfile = async () =>
    (await app.inject({ method: 'GET', url: `${BASE}/users/${username}` })).json();

  beforeAll(async () => {
    app = await makeApp();
    const u = await signup(app);
    auth = u.auth;
    username = u.user.username;
  });

  afterAll(async () => {
    await app.close();
  });

  it('is off for a brand-new account, on its own profile and everyone else’s', async () => {
    const me = (await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: auth })).json();
    expect(me.user.cvPublished).toBe(false);
    const other = await publicProfile();
    expect(other.user.cvPublished).toBe(false);

    const pro = (await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: auth })).json();
    expect(pro.published).toBe(false);
    expect(pro.canPublish).toBe(false);
  });

  it('refuses to publish an empty record', async () => {
    const r = await publish(true);
    expect(r.statusCode).toBe(400);
    expect((await publicProfile()).user.cvPublished).toBe(false);
  });

  it('a saved role alone is a DRAFT — it does not publish anything', async () => {
    const saved = await app.inject({
      method: 'PUT',
      url: `${BASE}/professional/me`,
      headers: auth,
      payload: { currentRole: 'Designer', currentCompany: 'Acme' },
    });
    expect(saved.statusCode).toBe(200);
    expect((await publicProfile()).user.cvPublished).toBe(false);
    expect((await publish(true)).statusCode).toBe(400);
  });

  it('publishes once there is real content, and only after the explicit switch', async () => {
    const saved = await app.inject({
      method: 'PUT',
      url: `${BASE}/professional/me`,
      headers: auth,
      payload: { skills: ['Figma', 'Prototyping'] },
    });
    expect(saved.statusCode).toBe(200);
    expect((await publicProfile()).user.cvPublished).toBe(false);
    expect((await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: auth })).json().canPublish).toBe(true);

    expect((await publish(true)).statusCode).toBe(200);
    expect((await publicProfile()).user.cvPublished).toBe(true);
  });

  it('turning it off again hides the tag', async () => {
    expect((await publish(false)).statusCode).toBe(200);
    expect((await publicProfile()).user.cvPublished).toBe(false);
    expect((await publish(true)).statusCode).toBe(200);
    expect((await publicProfile()).user.cvPublished).toBe(true);
  });

  it('emptying the record un-publishes it, so no profile advertises an empty CV', async () => {
    const cleared = await app.inject({
      method: 'PUT',
      url: `${BASE}/professional/me`,
      headers: auth,
      payload: { skills: [], experiences: [], education: [] },
    });
    expect(cleared.statusCode).toBe(200);
    expect((await publicProfile()).user.cvPublished).toBe(false);
  });
});
