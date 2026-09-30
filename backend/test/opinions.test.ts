import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

const BASE = '/api/v1';

const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'DELETE', url: string, who: TestUser, payload?: object) =>
  app.inject({ method, url: `${BASE}${url}`, headers: who.auth, ...(payload ? { payload } : {}) });

describe('opinions', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('gives every account its own opinion id, visible only to the owner', async () => {
    const a = await signup(app);
    const b = await signup(app);
    expect(a.user.opinionId).toMatch(/^opinion[a-z0-9]{6}$/);
    expect(b.user.opinionId).toMatch(/^opinion[a-z0-9]{6}$/);
    expect(a.user.opinionId).not.toBe(b.user.opinionId);

    const me = (await call(app, 'GET', '/auth/me', a)).json().user;
    expect(me.opinionId).toBe(a.user.opinionId);

    const profile = await call(app, 'GET', `/users/${a.user.username}`, b);
    expect(profile.statusCode).toBe(200);
    expect(JSON.stringify(profile.json())).not.toContain(a.user.opinionId as string);
  });

  it('shows opinions under the opinion id only, never the author', async () => {
    const creator = await signup(app);
    const author = await signup(app);

    const created = await call(app, 'POST', '/opinions/topics', creator, { title: 'Remote work?', body: 'Thoughts' });
    expect(created.statusCode).toBe(201);
    const topic = created.json().topic;
    expect(topic.creator.username).toBe(creator.user.username);

    const posted = await call(app, 'POST', `/opinions/topics/${topic.id}/opinions`, author, { body: 'Love it' });
    expect(posted.statusCode).toBe(201);
    expect(posted.json().opinion).toMatchObject({ opinionId: author.user.opinionId, isMine: true });

    const detail = await call(app, 'GET', `/opinions/topics/${topic.id}`, creator);
    const text = JSON.stringify(detail.json());
    expect(detail.json().opinions).toHaveLength(1);
    expect(detail.json().opinions[0]).toMatchObject({ opinionId: author.user.opinionId, isMine: false });
    expect(detail.json().topic.opinionsCount).toBe(1);
    expect(text).not.toContain(author.user.id);
    expect(text).not.toContain(author.user.username);

    const mine = (await call(app, 'GET', '/opinions/me', author)).json();
    expect(mine.opinionId).toBe(author.user.opinionId);
    expect(mine.opinions).toHaveLength(1);
    expect(mine.opinions[0].topic).toEqual({ id: topic.id, title: 'Remote work?' });
  });

  it('filters topics by creator for the profile tab', async () => {
    const a = await signup(app);
    const b = await signup(app);
    await call(app, 'POST', '/opinions/topics', a, { title: 'A topic' });
    await call(app, 'POST', '/opinions/topics', b, { title: 'B topic' });

    const list = (await call(app, 'GET', `/opinions/topics?userId=${a.user.id}`, b)).json();
    expect(list.topics.map((t: { title: string }) => t.title)).toEqual(['A topic']);
  });

  it('only lets owners delete, and reporting is idempotent', async () => {
    const creator = await signup(app);
    const author = await signup(app);
    const other = await signup(app);
    const topic = (await call(app, 'POST', '/opinions/topics', creator, { title: 'T' })).json().topic;
    const opinion = (await call(app, 'POST', `/opinions/topics/${topic.id}/opinions`, author, { body: 'x' })).json()
      .opinion;

    expect((await call(app, 'DELETE', `/opinions/${opinion.id}`, other)).statusCode).toBe(403);
    expect((await call(app, 'DELETE', `/opinions/topics/${topic.id}`, other)).statusCode).toBe(403);

    for (let i = 0; i < 2; i++) {
      const r = await call(app, 'POST', `/opinions/${opinion.id}/report`, other, { reason: 'spam' });
      expect(r.statusCode).toBe(200);
    }

    expect((await call(app, 'DELETE', `/opinions/${opinion.id}`, author)).statusCode).toBe(200);
    expect((await call(app, 'GET', `/opinions/topics/${topic.id}`, creator)).json().opinions).toHaveLength(0);
    expect((await call(app, 'DELETE', `/opinions/topics/${topic.id}`, creator)).statusCode).toBe(200);
    expect((await call(app, 'GET', `/opinions/topics/${topic.id}`, creator)).statusCode).toBe(404);
  });
});
