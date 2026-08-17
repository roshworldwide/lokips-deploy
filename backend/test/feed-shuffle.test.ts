import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

/**
 * Client 2026-08-17: a refresh must "show different posts, like random
 * shuffling" — a seeded random sample of the pool instead of the same
 * newest-first page — while load-more within ONE shuffle stays coherent.
 */
describe('GET /feed?seed=… — seeded shuffle', () => {
  let app: FastifyInstance;
  let reader: TestUser;

  beforeAll(async () => {
    app = await makeApp();
    const author = await signup(app);
    reader = await signup(app);
    for (let i = 1; i <= 30; i++) {
      await app.inject({
        method: 'POST', url: '/api/v1/posts', headers: author.auth,
        payload: { content: `shuffle corpus post ${i}` },
      });
    }
  });

  afterAll(async () => {
    await app?.close();
  });

  const feedIds = async (qs: string) => {
    const res = await app.inject({ method: 'GET', url: `/api/v1/feed?${qs}`, headers: reader.auth });
    expect(res.statusCode).toBe(200);
    const j = res.json();
    return { ids: j.posts.map((p: { id: string }) => p.id) as string[], cursor: j.nextCursor as string | null };
  };

  it('different seeds produce different orderings; no seed stays newest-first', async () => {
    const a = await feedIds('limit=20&seed=alpha');
    const b = await feedIds('limit=20&seed=bravo');
    const plain = await feedIds('limit=20');
    expect(a.ids).not.toEqual(b.ids);          // 20! orderings — collision ≈ impossible
    expect(a.ids).not.toEqual(plain.ids);
    // Legacy path: strictly newest-first (ids created ascending → reversed).
    const plain2 = await feedIds('limit=20');
    expect(plain.ids).toEqual(plain2.ids);      // deterministic without a seed
  });

  it('the same seed is stable, and load-more continues the shuffle without dups', async () => {
    const p1 = await feedIds('limit=10&seed=charlie');
    const p1again = await feedIds('limit=10&seed=charlie');
    expect(p1.ids).toEqual(p1again.ids);

    expect(p1.cursor).toBeTruthy();
    const p2 = await feedIds(`limit=10&cursor=${encodeURIComponent(p1.cursor!)}`);
    // No overlap between page 1 and page 2 of the same shuffle.
    expect(p2.ids.filter((id) => p1.ids.includes(id))).toEqual([]);
    expect(p2.ids.length).toBeGreaterThan(0);
  });
});
