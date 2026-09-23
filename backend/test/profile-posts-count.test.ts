import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

/**
 * `postsCount` on the public profile — the figure the iOS profile screen shows
 * beside the back button ("total posts count including the reposts",
 * Blank 58.pdf).
 *
 * It has to agree with the list rendered underneath it, so the same exclusions
 * apply as GET /posts/by-user and /posts/reposts-by-user: deleted posts, club
 * posts and thread continuations don't count, reposts do.
 */
describe('users: postsCount includes reposts and matches the profile list', () => {
  let app: FastifyInstance;
  let author: Awaited<ReturnType<typeof signup>>;
  let other: Awaited<ReturnType<typeof signup>>;

  const countOf = async (username: string) =>
    (await app.inject({ method: 'GET', url: `${BASE}/users/${username}` })).json().user.postsCount;

  const post = async (body: Record<string, unknown>) =>
    (await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: author.auth, payload: body })).json();

  beforeAll(async () => {
    app = await makeApp();
    author = await signup(app);
    other = await signup(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('is 0 for a brand-new account', async () => {
    expect(await countOf(author.user.username)).toBe(0);
  });

  it('counts the user’s own posts', async () => {
    await post({ content: 'first' });
    await post({ content: 'second' });
    expect(await countOf(author.user.username)).toBe(2);
  });

  it('counts a repost the user made, on top of their own posts', async () => {
    const theirs = (
      await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: other.auth, payload: { content: 'by other' } })
    ).json().post;

    // Author reposts someone else's post -> their own count goes up by one,
    // the original author's does not.
    const beforeOther = await countOf(other.user.username);
    await app.inject({ method: 'POST', url: `${BASE}/posts/${theirs.id}/repost`, headers: author.auth });

    expect(await countOf(author.user.username)).toBe(3);
    expect(await countOf(other.user.username)).toBe(beforeOther);
  });

  it('drops back when a post is deleted', async () => {
    const doomed = (await post({ content: 'delete me' })).post;
    expect(await countOf(author.user.username)).toBe(4);
    await app.inject({ method: 'DELETE', url: `${BASE}/posts/${doomed.id}`, headers: author.auth });
    expect(await countOf(author.user.username)).toBe(3);
  });

  it('agrees with what the profile actually lists', async () => {
    const listed = (
      await app.inject({ method: 'GET', url: `${BASE}/posts/by-user/${author.user.id}?limit=50` })
    ).json().posts.filter((p: { threadId: string | null; isThreadHead: boolean }) => !p.threadId || p.isThreadHead);
    const reposted = (
      await app.inject({ method: 'GET', url: `${BASE}/posts/reposts-by-user/${author.user.id}?limit=50` })
    ).json().posts;

    expect(await countOf(author.user.username)).toBe(listed.length + reposted.length);
  });
});
