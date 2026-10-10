import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';

const BASE = '/api/v1';

type Post = { id: string; content: string };

// Search results' Clips tab (Blank 65): video posts whose caption has the
// query as a keyword or a #hashtag.
describe('search clips', () => {
  let app: FastifyInstance;
  let author: TestUser;
  beforeAll(async () => {
    app = await makeApp();
    // type=all also searches tools, which filters on tools.status: production
    // has the column (the tools audit added it), schema.pg.sql doesn't yet.
    await getDb().prepare('ALTER TABLE tools ADD COLUMN IF NOT EXISTS status text').run();
    author = await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const post = async (content: string, video: boolean) =>
    (
      await app.inject({
        method: 'POST',
        url: `${BASE}/posts`,
        headers: author.auth,
        payload: video ? { content, media: ['https://cdn.example.com/v.mp4'], mediaType: 'video' } : { content },
      })
    ).json().post as Post;
  const search = async (q: string, type = 'clips') =>
    (await app.inject({ method: 'GET', url: `${BASE}/search?q=${encodeURIComponent(q)}&type=${type}` })).json() as {
      clips?: Post[];
      posts?: Post[];
    };

  it('finds video posts by caption keyword or hashtag, never text posts or deleted clips', async () => {
    const tagged = await post('Golden hour at the #beach', true);
    const keyword = await post('beach volleyball rally', true);
    await post('beach day with friends', false); // not a video
    const gone = await post('old #beach clip', true);
    await getDb().prepare('UPDATE posts SET deleted_at = ? WHERE id = ?').run(Date.now(), gone.id);
    await post('cricket nets session', true); // no match

    const ids = (await search('beach')).clips!.map((p) => p.id);
    expect(new Set(ids)).toEqual(new Set([tagged.id, keyword.id]));
    expect((await search('#beach')).clips!.map((p) => p.id)).toEqual([tagged.id]);
    // type=all carries clips too.
    expect((await search('volleyball', 'all')).clips!.map((p) => p.id)).toEqual([keyword.id]);
  });

  it('puts the most watched first', async () => {
    const quiet = await post('sunrise yoga flow', true);
    const popular = await post('sunrise run along the river', true);
    await getDb().prepare('UPDATE posts SET impressions_count = 500 WHERE id = ?').run(popular.id);
    expect((await search('sunrise')).clips!.map((p) => p.id)).toEqual([popular.id, quiet.id]);
  });

  it("a multi-hashtag query (a curated card's '#Delhi #JantarMantar') finds posts with ANY of them, any case", async () => {
    const a = await post('Crowds in #delhi tonight', false);
    const b = await post('Live from #JantarMantar', false);
    await post('nothing to see #elsewhere', false);
    const r = (await app.inject({ method: 'GET', url: `${BASE}/search?q=${encodeURIComponent('#Delhi #Jantarmantar')}&type=all` })).json() as {
      hashtagPosts: Post[];
    };
    expect(new Set(r.hashtagPosts.map((p) => p.id))).toEqual(new Set([a.id, b.id]));
  });
});
