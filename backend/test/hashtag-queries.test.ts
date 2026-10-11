import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import { hashtagQueryTags } from '../src/lib/serializers.js';

const BASE = '/api/v1';

type Post = { id: string; content: string };

// The boss's report (2026-10-11): a curated Search card's hashtags — the
// Trending hero's "#Delhi #Jantarmantar", the News hero's "#delhi #CECresign
// #protest" — opened with no #delhi posts, though many were live. The Android
// app sends a hashtag query with its first # taken off, so "Delhi" was not
// read as a tag. Every app's request must find every tag, ignoring case.
describe('hashtag queries (curated cards, any app)', () => {
  let app: FastifyInstance;
  let author: TestUser;
  const posts: Record<string, Post> = {};

  beforeAll(async () => {
    app = await makeApp();
    // type=all also searches tools, which filters on tools.status: production
    // has the column (the tools audit added it), schema.pg.sql doesn't yet.
    await getDb().prepare('ALTER TABLE tools ADD COLUMN IF NOT EXISTS status text').run();
    author = await signup(app);
    const make = async (key: string, content: string) => {
      const res = await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: author.auth, payload: { content } });
      posts[key] = res.json().post as Post;
    };
    await make('delhiCap', 'Huge crowd at the march #Delhi');
    await make('delhiLower', 'Police barricades near the venue #delhi');
    await make('both', 'Live from the protest #Delhi #JantarMantar');
    await make('jantar', 'Speeches at #Jantarmantar');
    await make('cec', 'The CEC has to go #CECresign');
    await make('protest', 'Students join in #protest');
    await make('other', 'Unrelated post #cricket');
  });
  afterAll(async () => {
    await app.close();
  });

  const search = async (q: string, type: string) =>
    (await app.inject({ method: 'GET', url: `${BASE}/search?q=${encodeURIComponent(q)}&type=${type}&limit=50` })).json() as {
      hashtagPosts?: Post[];
      posts?: Post[];
    };
  const byHashtag = async (tag: string) =>
    (await app.inject({ method: 'GET', url: `${BASE}/posts/by-hashtag/${encodeURIComponent(tag)}` })).json() as { posts: Post[] };
  const ids = (list: Post[] | undefined) => (list ?? []).map((p) => p.id).sort();
  const of = (...keys: string[]) => keys.map((k) => posts[k].id).sort();

  it('reads every word of a hashtag query as a tag, lowercased', () => {
    expect(hashtagQueryTags('#Delhi #Jantarmantar')).toEqual(['delhi', 'jantarmantar']);
    expect(hashtagQueryTags('Delhi #Jantarmantar')).toEqual(['delhi', 'jantarmantar']);
    expect(hashtagQueryTags('delhi, #CECresign  #protest')).toEqual(['delhi', 'cecresign', 'protest']);
    expect(hashtagQueryTags('#DELHI! #delhi')).toEqual(['delhi']);
    expect(hashtagQueryTags('  ')).toEqual([]);
  });

  it("the Trending hero's #Delhi #Jantarmantar finds all its posts from every app", async () => {
    const want = of('delhiCap', 'delhiLower', 'both', 'jantar');
    // Android: the first # taken off, type=hashtags — this missed every #delhi post.
    expect(ids((await search('Delhi #Jantarmantar', 'hashtags')).hashtagPosts)).toEqual(want);
    // iOS 1.0.19: the card's hashtags as they are.
    expect(ids((await search('#Delhi #Jantarmantar', 'hashtags')).hashtagPosts)).toEqual(want);
    // Web: the same, with type=all.
    expect(ids((await search('#Delhi #Jantarmantar', 'all')).hashtagPosts)).toEqual(want);
    // A hashtag feed handed the card's whole string: each post once.
    expect(ids((await byHashtag('Delhi #Jantarmantar')).posts)).toEqual(want);
  });

  it("the News hero's #delhi #CECresign #protest (Read Now) finds the #delhi posts too", async () => {
    const want = of('delhiCap', 'delhiLower', 'both', 'cec', 'protest');
    expect(ids((await search('delhi #CECresign #protest', 'hashtags')).hashtagPosts)).toEqual(want);
    expect(ids((await search('#delhi #CECresign #protest', 'hashtags')).hashtagPosts)).toEqual(want);
    expect(ids((await byHashtag('delhi #CECresign #protest')).posts)).toEqual(want);
  });

  it('ignores case, newest first, and leaves plain-word search alone', async () => {
    const delhi = of('delhiCap', 'delhiLower', 'both');
    expect(ids((await search('#DELHI', 'hashtags')).hashtagPosts)).toEqual(delhi);
    expect(ids((await byHashtag('DeLhI')).posts)).toEqual(delhi);
    const times = ((await byHashtag('Delhi')).posts as unknown as { createdAt: number }[]).map((p) => p.createdAt);
    expect(times).toEqual([...times].sort((a, b) => b - a));
    // Not a hashtag query: still the text match it always was.
    expect(ids((await search('crowd at the march', 'posts')).posts)).toEqual(of('delhiCap'));
  });
});
