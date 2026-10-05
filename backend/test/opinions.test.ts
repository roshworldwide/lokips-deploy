import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';

const BASE = '/api/v1';

const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'DELETE', url: string, who: TestUser, payload?: object) =>
  app.inject({ method, url: `${BASE}${url}`, headers: who.auth, ...(payload ? { payload } : {}) });

let n = 0;
const slug = () => `topic${Date.now().toString(36)}${n++}`;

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
    expect(a.user.opinionId).toMatch(/^opinion[A-Z0-9]{6}$/);
    expect(a.user.opinionId).not.toBe(b.user.opinionId);

    const me = (await call(app, 'GET', '/auth/me', a)).json().user;
    expect(me.opinionId).toBe(a.user.opinionId);

    const profile = await call(app, 'GET', `/users/${a.user.username}`, b);
    expect(profile.statusCode).toBe(200);
    expect(JSON.stringify(profile.json())).not.toContain(a.user.opinionId as string);
  });

  it('creates unique, case-insensitive L.Topics', async () => {
    const a = await signup(app);
    const s = slug();
    const created = await call(app, 'POST', '/opinions/topics', a, { slug: s, description: 'Diwali plans?' });
    expect(created.statusCode).toBe(201);
    expect(created.json().topic).toMatchObject({ slug: s, name: `L.${s}`, creatorHandle: a.user.username, opinionCount: 0 });

    const dupe = await call(app, 'POST', '/opinions/topics', a, { slug: s.toUpperCase(), description: 'again' });
    expect(dupe.statusCode).toBe(409);
    expect((await call(app, 'GET', `/opinions/slug-available?slug=${s.toUpperCase()}`, a)).json()).toEqual({
      available: false,
      valid: true,
    });
    const bad = await call(app, 'POST', '/opinions/topics', a, { slug: 'has space', description: 'x' });
    expect(bad.statusCode).toBe(400);
  });

  it('shows opinions under the opinion id only, never the author', async () => {
    const creator = await signup(app);
    const author = await signup(app);
    const s = slug();
    await call(app, 'POST', '/opinions/topics', creator, { slug: s, description: 'Remote work?' });

    const posted = await call(app, 'POST', `/opinions/topics/${s}/opinions`, author, { text: 'Love it', avatarSeed: 'draft-abc' });
    expect(posted.statusCode).toBe(201);
    expect(posted.json().opinion).toMatchObject({ authorOpinionId: author.user.opinionId, isMine: true, avatarSeed: 'draft-abc' });

    const detail = await call(app, 'GET', `/opinions/topics/${s}`, creator);
    const text = JSON.stringify(detail.json());
    expect(detail.json().opinions).toHaveLength(1);
    expect(detail.json().opinions[0]).toMatchObject({ authorOpinionId: author.user.opinionId, isMine: false });
    expect(detail.json().topic.opinionCount).toBe(1);
    expect(text).not.toContain(author.user.id);
    expect(text).not.toContain(author.user.username);

    const mine = (await call(app, 'GET', '/opinions/me', author)).json();
    expect(mine.opinionId).toBe(author.user.opinionId);
    expect(mine.opinions[0].topic).toMatchObject({ slug: s, name: `L.${s}`, description: 'Remote work?' });
  });

  it('orders a thread by vote score and keeps each viewer vote private', async () => {
    const creator = await signup(app);
    const voter = await signup(app);
    const s = slug();
    await call(app, 'POST', '/opinions/topics', creator, { slug: s, description: 'x' });
    const first = (await call(app, 'POST', `/opinions/topics/${s}/opinions`, creator, { text: 'first' })).json().opinion;
    const second = (await call(app, 'POST', `/opinions/topics/${s}/opinions`, creator, { text: 'second' })).json().opinion;

    const voted = (await call(app, 'POST', `/opinions/${first.id}/vote`, voter, { dir: 'up' })).json().opinion;
    expect(voted).toMatchObject({ upvotes: 1, downvotes: 0, myVote: 'up' });
    await call(app, 'POST', `/opinions/${second.id}/vote`, voter, { dir: 'down' });

    const asCreator = (await call(app, 'GET', `/opinions/topics/${s}`, creator)).json().opinions;
    expect(asCreator.map((o: { id: string }) => o.id)).toEqual([first.id, second.id]);
    expect(asCreator[0].myVote).toBeNull();

    const cleared = (await call(app, 'POST', `/opinions/${first.id}/vote`, voter, { dir: null })).json().opinion;
    expect(cleared).toMatchObject({ upvotes: 0, myVote: null });
  });

  it('breaks score ties by upvotes, and a vote lands only on the opinion in the path', async () => {
    const creator = await signup(app);
    const u1 = await signup(app);
    const u2 = await signup(app);
    const s = slug();
    await call(app, 'POST', '/opinions/topics', creator, { slug: s, description: 'x' });
    const post = async (text: string) =>
      (await call(app, 'POST', `/opinions/topics/${s}/opinions`, creator, { text })).json().opinion;
    const quiet = await post('quiet');
    const split = await post('split');
    const last = await post('last');

    await call(app, 'POST', `/opinions/${split.id}/vote`, u1, { dir: 'up' });
    await call(app, 'POST', `/opinions/${split.id}/vote`, u2, { dir: 'down' });

    const list = (await call(app, 'GET', `/opinions/topics/${s}`, creator)).json().opinions;
    // All three score 0; `split` has the most upvotes, so it leads.
    expect(list[0]).toMatchObject({ id: split.id, upvotes: 1, downvotes: 1, score: 0 });
    for (const id of [quiet.id, last.id]) {
      expect(list.find((o: { id: string }) => o.id === id)).toMatchObject({ upvotes: 0, downvotes: 0, score: 0 });
    }

    // Up replaces down for the same voter, on the same opinion.
    const flipped = (await call(app, 'POST', `/opinions/${split.id}/vote`, u2, { dir: 'up' })).json().opinion;
    expect(flipped).toMatchObject({ id: split.id, upvotes: 2, downvotes: 0, score: 2, myVote: 'up' });
  });

  it('lists saved topics and saved opinions independently, per viewer', async () => {
    const a = await signup(app);
    const b = await signup(app);
    const s1 = slug();
    const s2 = slug();
    await call(app, 'POST', '/opinions/topics', a, { slug: s1, description: 'one' });
    await call(app, 'POST', '/opinions/topics', a, { slug: s2, description: 'two' });
    const op = (await call(app, 'POST', `/opinions/topics/${s2}/opinions`, a, { text: 'kept' })).json().opinion;
    await call(app, 'POST', `/opinions/topics/${s1}/save`, b, { saved: true });
    await call(app, 'POST', `/opinions/${op.id}/save`, b, { saved: true });

    const saved = (await call(app, 'GET', '/opinions/saved', b)).json();
    // Saving an opinion under L.<s2> did not save L.<s2>.
    expect(saved.topics.map((t: { slug: string }) => t.slug)).toEqual([s1]);
    expect(saved.opinions).toHaveLength(1);
    expect(saved.opinions[0]).toMatchObject({ id: op.id, isSaved: true, score: 0, topic: { slug: s2, name: `L.${s2}` } });
    expect(JSON.stringify(saved.opinions)).not.toContain(a.user.username);

    expect((await call(app, 'GET', '/opinions/saved', a)).json()).toEqual({ topics: [], opinions: [] });
    await call(app, 'POST', `/opinions/${op.id}/save`, b, { saved: false });
    expect((await call(app, 'GET', '/opinions/saved', b)).json().opinions).toHaveLength(0);
  });

  it('counts a view once per viewer per hour, and saves per viewer', async () => {
    const a = await signup(app);
    const b = await signup(app);
    const s = slug();
    const topic = (await call(app, 'POST', '/opinions/topics', a, { slug: s, description: 'x' })).json().topic;
    const op = (await call(app, 'POST', `/opinions/topics/${s}/opinions`, a, { text: 'y' })).json().opinion;

    const body = { topicIds: [topic.id], opinionIds: [op.id] };
    expect((await call(app, 'POST', '/opinions/views', b, body)).json()).toEqual({
      topics: { [topic.id]: 1 },
      opinions: { [op.id]: 1 },
    });
    expect((await call(app, 'POST', '/opinions/views', b, body)).json().topics[topic.id]).toBe(1);

    await call(app, 'POST', `/opinions/topics/${s}/save`, b, { saved: true });
    await call(app, 'POST', `/opinions/${op.id}/save`, b, { saved: true });
    const asB = (await call(app, 'GET', `/opinions/topics/${s}`, b)).json();
    expect(asB.topic.isSaved).toBe(true);
    expect(asB.opinions[0].isSaved).toBe(true);
    const asA = (await call(app, 'GET', `/opinions/topics/${s}`, a)).json();
    expect(asA.topic.isSaved).toBe(false);
  });

  it('filters topics by creator for the profile tab', async () => {
    const a = await signup(app);
    const b = await signup(app);
    const sa = slug();
    await call(app, 'POST', '/opinions/topics', a, { slug: sa, description: 'A' });
    await call(app, 'POST', '/opinions/topics', b, { slug: slug(), description: 'B' });

    const list = (await call(app, 'GET', `/opinions/topics?userId=${a.user.id}`, b)).json();
    expect(list.topics.map((t: { slug: string }) => t.slug)).toEqual([sa]);
  });

  it('only lets owners delete opinions, and reporting is idempotent', async () => {
    const author = await signup(app);
    const other = await signup(app);
    const s = slug();
    await call(app, 'POST', '/opinions/topics', author, { slug: s, description: 'x' });
    const op = (await call(app, 'POST', `/opinions/topics/${s}/opinions`, author, { text: 'x' })).json().opinion;

    expect((await call(app, 'DELETE', `/opinions/${op.id}`, other)).statusCode).toBe(403);
    for (let i = 0; i < 2; i++) {
      expect((await call(app, 'POST', `/opinions/${op.id}/report`, other, { reason: 'spam' })).statusCode).toBe(200);
    }
    expect((await call(app, 'DELETE', `/opinions/${op.id}`, author)).statusCode).toBe(200);
    expect((await call(app, 'GET', `/opinions/topics/${s}`, author)).json().opinions).toHaveLength(0);
  });

  it("deleting an opinion clears its view log (no FK would), and leaves the topic's", async () => {
    const author = await signup(app);
    const reader = await signup(app);
    const s = slug();
    const topic = (await call(app, 'POST', '/opinions/topics', author, { slug: s, description: 'x' })).json().topic;
    const op = (await call(app, 'POST', `/opinions/topics/${s}/opinions`, author, { text: 'x' })).json().opinion;
    await call(app, 'POST', '/opinions/views', reader, { topicIds: [topic.id], opinionIds: [op.id] });
    const logged = async (kind: string, id: string) =>
      ((await getDb()
        .prepare('SELECT COUNT(*) AS c FROM opinion_view_log WHERE kind = ? AND target_id = ?')
        .get(kind, id)) as { c: number }).c;
    expect(await logged('opinion', op.id)).toBe(1);

    expect((await call(app, 'DELETE', `/opinions/${op.id}`, author)).statusCode).toBe(200);
    expect(await logged('opinion', op.id)).toBe(0);
    expect(await logged('topic', topic.id)).toBe(1);
  });

  it('only lets the creator delete a topic, taking its opinions with it', async () => {
    const creator = await signup(app);
    const other = await signup(app);
    const s = slug();
    const topic = (await call(app, 'POST', '/opinions/topics', creator, { slug: s, description: 'x' })).json().topic;
    expect(topic.isMine).toBe(true);
    const op = (await call(app, 'POST', `/opinions/topics/${s}/opinions`, other, { text: 'x' })).json().opinion;
    await call(app, 'POST', '/opinions/views', other, { topicIds: [topic.id], opinionIds: [op.id] });
    expect((await call(app, 'GET', `/opinions/topics/${s}`, other)).json().topic.isMine).toBe(false);

    expect((await call(app, 'DELETE', `/opinions/topics/${s}`, other)).statusCode).toBe(403);
    expect((await call(app, 'DELETE', `/opinions/topics/${s}`, creator)).statusCode).toBe(200);
    expect((await call(app, 'GET', `/opinions/topics/${s}`, creator)).statusCode).toBe(404);
    expect((await call(app, 'POST', `/opinions/${op.id}/vote`, other, { dir: 'up' })).statusCode).toBe(404);
    expect((await call(app, 'DELETE', `/opinions/topics/${s}`, creator)).statusCode).toBe(404);
    // The slug is free again.
    expect((await call(app, 'GET', `/opinions/slug-available?slug=${s}`, creator)).json().available).toBe(true);
  });
});
