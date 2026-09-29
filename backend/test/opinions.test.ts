import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

const BASE = '/api/v1';

/**
 * L.Topics and pseudonymous opinions.
 *
 * The first block is the important one: it pins the privacy contract from
 * `lib/serializers.ts`. Opinions carry a stable per-account Opinion ID and
 * never an account, so these assert two things at once — that the pseudonym IS
 * present and consistent, and that nothing resolving it to a real user ever
 * reaches a client.
 *
 * These are not style checks. If an identity leaks, every opinion the account
 * has already written becomes attributable retroactively and there is no way
 * back. They should fail loudly rather than be updated to match new output.
 */

type Topic = { id: string; title: string; opinionsCount: number; creator: { id: string; username: string } | null };
type Opinion = {
  id: string;
  topicId: string;
  body: string;
  agreeCount: number;
  disagreeCount: number;
  opinionId: string | null;
  isMine: boolean;
  myVote: -1 | 1 | null;
};

const createTopic = async (app: FastifyInstance, who: TestUser, over: Record<string, unknown> = {}) => {
  const res = await app.inject({
    method: 'POST',
    url: `${BASE}/topics`,
    headers: who.auth,
    payload: { title: `Topic ${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, ...over },
  });
  expect(res.statusCode).toBe(201);
  return res.json().topic as Topic;
};

const addOpinion = async (app: FastifyInstance, topicId: string, who: TestUser, body = 'my take') => {
  const res = await app.inject({
    method: 'POST',
    url: `${BASE}/topics/${topicId}/opinions`,
    headers: who.auth,
    payload: { body },
  });
  expect(res.statusCode).toBe(201);
  return res.json().opinion as Opinion;
};

const listOpinions = async (app: FastifyInstance, topicId: string, who: TestUser | null) =>
  (
    await app.inject({
      method: 'GET',
      url: `${BASE}/topics/${topicId}/opinions`,
      ...(who ? { headers: who.auth } : {}),
    })
  ).json().opinions as Opinion[];

const vote = (app: FastifyInstance, opinionId: string, who: TestUser, value: 1 | -1) =>
  app.inject({ method: 'POST', url: `${BASE}/opinions/${opinionId}/vote`, headers: who.auth, payload: { value } });

describe('opinion pseudonymity', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('never returns an account on any opinion response, to anyone', async () => {
    const author = await signup(app);
    const stranger = await signup(app);
    const topic = await createTopic(app, author);
    const created = await addOpinion(app, topic.id, author, 'something identifying-free');

    // The author's own echo from POST.
    expect(created).not.toHaveProperty('authorId');
    expect(created).not.toHaveProperty('author_id');
    expect(created).not.toHaveProperty('author');
    expect(created).not.toHaveProperty('user');
    expect(created).not.toHaveProperty('username');

    // Every viewer: the author, a stranger, and a logged-out caller.
    for (const viewer of [author, stranger, null]) {
      const [o] = await listOpinions(app, topic.id, viewer);
      expect(o).toBeDefined();
      for (const leaky of ['authorId', 'author_id', 'author', 'user', 'userId', 'username', 'avatar']) {
        expect(o).not.toHaveProperty(leaky);
      }
      // Whatever the shape grows into, no value may be the author's id/handle.
      // `opinionId` is exempt by design — it is the pseudonym, asserted below.
      const serialized = JSON.stringify(o);
      expect(serialized).not.toContain(author.user.id);
      expect(serialized).not.toContain(author.user.username);
    }
  });

  it('publishes a well-formed Opinion ID, identical across that author\'s opinions', async () => {
    const author = await signup(app);
    const other = await signup(app);
    const topicA = await createTopic(app, author);
    const topicB = await createTopic(app, author);

    const a1 = await addOpinion(app, topicA.id, author, 'first');
    const a2 = await addOpinion(app, topicB.id, author, 'second, different topic');
    const b1 = await addOpinion(app, topicA.id, other, 'somebody else');

    expect(a1.opinionId).toMatch(/^opinion[0-9a-z]{6}$/);
    // Stable for one account, across topics — this is what makes it a pseudonym.
    expect(a2.opinionId).toBe(a1.opinionId);
    // And distinct between accounts.
    expect(b1.opinionId).not.toBe(a1.opinionId);
  });

  it('gives every account an Opinion ID without the caller asking for one', async () => {
    // Exercises the column DEFAULT. The backfill half of migration 045 can't be
    // reached from here — `resetSchema()` runs every migration before any row
    // exists, so no account in a test can predate the column.
    const user = await signup(app);
    const me = await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: user.auth });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.opinionId).toMatch(/^opinion[0-9a-z]{6}$/);
  });

  it('does not expose an Opinion ID on anybody else\'s user record', async () => {
    // The pseudonym is only worth something while nothing pairs it with an
    // account. `publicUser()` must omit it; `selfUser()` may include it.
    const subject = await signup(app);
    const viewer = await signup(app);

    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/users/${subject.user.username}`,
      headers: viewer.auth,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    const profile = body.user ?? body;
    expect(profile.opinionId).toBeUndefined();

    // Belt and braces: the real ID must not appear anywhere in the payload.
    const mine = await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: subject.auth });
    const realId = mine.json().user.opinionId as string;
    expect(realId).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain(realId);
  });

  it('computes isMine per viewer rather than exposing identity', async () => {
    const author = await signup(app);
    const stranger = await signup(app);
    const topic = await createTopic(app, author);
    await addOpinion(app, topic.id, author);

    expect((await listOpinions(app, topic.id, author))[0].isMine).toBe(true);
    expect((await listOpinions(app, topic.id, stranger))[0].isMine).toBe(false);
    expect((await listOpinions(app, topic.id, null))[0].isMine).toBe(false);
  });

  it("exposes no route listing another user's opinions, only /opinions/mine", async () => {
    const author = await signup(app);
    const stranger = await signup(app);
    const topic = await createTopic(app, author);
    await addOpinion(app, topic.id, author, 'only mine');

    const mine = await app.inject({ method: 'GET', url: `${BASE}/opinions/mine`, headers: author.auth });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().opinions).toHaveLength(1);

    // The same endpoint for somebody else returns *their* (empty) list, never the author's.
    const theirs = await app.inject({ method: 'GET', url: `${BASE}/opinions/mine`, headers: stranger.auth });
    expect(theirs.json().opinions).toHaveLength(0);

    // And it is not reachable without a session.
    const anon = await app.inject({ method: 'GET', url: `${BASE}/opinions/mine` });
    expect(anon.statusCode).toBe(401);
  });

  it("refuses to delete somebody else's opinion without hinting who owns it", async () => {
    const author = await signup(app);
    const stranger = await signup(app);
    const topic = await createTopic(app, author);
    const opinion = await addOpinion(app, topic.id, author);

    const res = await app.inject({
      method: 'DELETE',
      url: `${BASE}/opinions/${opinion.id}`,
      headers: stranger.auth,
    });
    expect(res.statusCode).toBe(403);
    const body = JSON.stringify(res.json());
    expect(body).not.toContain(author.user.id);
    expect(body).not.toContain(author.user.username);
  });
});

describe('L.Topics', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('attributes topics to their creator — the opposite of opinions', async () => {
    const creator = await signup(app);
    const topic = await createTopic(app, creator);
    expect(topic.creator?.id).toBe(creator.user.id);
    expect(topic.creator?.username).toBe(creator.user.username);
  });

  it('filters by creator handle for the profile tab, and is empty for an unknown handle', async () => {
    const creator = await signup(app);
    const other = await signup(app);
    const mine = await createTopic(app, creator);
    await createTopic(app, other);

    const res = await app.inject({ method: 'GET', url: `${BASE}/topics?creator=${creator.user.username}` });
    const topics = res.json().topics as Topic[];
    expect(topics.map((t) => t.id)).toEqual([mine.id]);

    const unknown = await app.inject({ method: 'GET', url: `${BASE}/topics?creator=nobody_${Date.now()}` });
    expect(unknown.statusCode).toBe(200);
    expect(unknown.json().topics).toEqual([]);
  });

  it('keeps opinionsCount in step via the trigger', async () => {
    const creator = await signup(app);
    const topic = await createTopic(app, creator);
    const o1 = await addOpinion(app, topic.id, creator, 'one');
    await addOpinion(app, topic.id, await signup(app), 'two');

    const after = await app.inject({ method: 'GET', url: `${BASE}/topics/${topic.id}` });
    expect((after.json().topic as Topic).opinionsCount).toBe(2);

    await app.inject({ method: 'DELETE', url: `${BASE}/opinions/${o1.id}`, headers: creator.auth });
    const afterDelete = await app.inject({ method: 'GET', url: `${BASE}/topics/${topic.id}` });
    expect((afterDelete.json().topic as Topic).opinionsCount).toBe(1);
  });

  it('lets only the creator delete a topic, cascading its opinions', async () => {
    const creator = await signup(app);
    const stranger = await signup(app);
    const topic = await createTopic(app, creator);
    await addOpinion(app, topic.id, stranger);

    const denied = await app.inject({
      method: 'DELETE',
      url: `${BASE}/topics/${topic.id}`,
      headers: stranger.auth,
    });
    expect(denied.statusCode).toBe(403);

    const ok = await app.inject({ method: 'DELETE', url: `${BASE}/topics/${topic.id}`, headers: creator.auth });
    expect(ok.statusCode).toBe(200);

    const gone = await app.inject({ method: 'GET', url: `${BASE}/topics/${topic.id}` });
    expect(gone.statusCode).toBe(404);
  });
});

describe('opinion voting', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('flips agree→disagree as a single move rather than double-counting', async () => {
    const author = await signup(app);
    const voter = await signup(app);
    const topic = await createTopic(app, author);
    const opinion = await addOpinion(app, topic.id, author);

    const up = (await vote(app, opinion.id, voter, 1)).json().opinion as Opinion;
    expect(up.agreeCount).toBe(1);
    expect(up.disagreeCount).toBe(0);
    expect(up.myVote).toBe(1);

    const flipped = (await vote(app, opinion.id, voter, -1)).json().opinion as Opinion;
    expect(flipped.agreeCount).toBe(0);
    expect(flipped.disagreeCount).toBe(1);
    expect(flipped.myVote).toBe(-1);
  });

  it('withdraws the vote when the same button is pressed twice', async () => {
    const author = await signup(app);
    const voter = await signup(app);
    const topic = await createTopic(app, author);
    const opinion = await addOpinion(app, topic.id, author);

    await vote(app, opinion.id, voter, 1);
    const withdrawn = (await vote(app, opinion.id, voter, 1)).json().opinion as Opinion;
    expect(withdrawn.agreeCount).toBe(0);
    expect(withdrawn.myVote).toBeNull();
  });

  it('rejects a vote value outside {1, -1}', async () => {
    const author = await signup(app);
    const topic = await createTopic(app, author);
    const opinion = await addOpinion(app, topic.id, author);

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/opinions/${opinion.id}/vote`,
      headers: author.auth,
      payload: { value: 5 },
    });
    expect(res.statusCode).toBe(400);
  });
});
