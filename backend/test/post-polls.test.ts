import { describe, it, expect, beforeAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

/**
 * Client 2026-08-21, issue 5: "poll icon is not responding". Every client has
 * shipped a poll button since launch with nothing behind it — `CreatePostBody`
 * is `.strict()` and had no `poll` key, so the web's payload was rejected and
 * iOS showed a "coming soon" toast. These cover the storage that finally backs
 * it, and in particular that one account cannot vote twice.
 */
describe('post polls', () => {
  let app: FastifyInstance;
  let author: TestUser;
  let voter: TestUser;
  let pollPostId: string;

  beforeAll(async () => {
    app = await makeApp();
    author = await signup(app);
    voter = await signup(app);
    const res = await app.inject({
      method: 'POST', url: '/api/v1/posts', headers: author.auth,
      payload: { content: 'Which next?', poll: ['Dark mode', 'Offline drafts', 'Threads'] },
    });
    expect(res.statusCode).toBe(201);
    pollPostId = res.json().post.id;
  });

  it('returns the poll with a zeroed tally before anyone votes', async () => {
    const post = (await app.inject({
      method: 'GET', url: `/api/v1/posts/${pollPostId}`, headers: author.auth,
    })).json().post;
    expect(post.poll.options).toEqual(['Dark mode', 'Offline drafts', 'Threads']);
    expect(post.poll.votes).toEqual([0, 0, 0]);
    expect(post.poll.totalVotes).toBe(0);
    expect(post.poll.myVote).toBeNull();
  });

  it('a post without a poll carries poll: null', async () => {
    const plain = (await app.inject({
      method: 'POST', url: '/api/v1/posts', headers: author.auth,
      payload: { content: 'no poll here' },
    })).json().post;
    expect(plain.poll).toBeNull();
  });

  it('records a vote and reports it back to the voter', async () => {
    const res = await app.inject({
      method: 'POST', url: `/api/v1/posts/${pollPostId}/poll/vote`,
      headers: voter.auth, payload: { optionIndex: 1 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().poll.votes).toEqual([0, 1, 0]);
    expect(res.json().poll.myVote).toBe(1);
  });

  it('a second vote MOVES the vote instead of adding one', async () => {
    await app.inject({
      method: 'POST', url: `/api/v1/posts/${pollPostId}/poll/vote`,
      headers: voter.auth, payload: { optionIndex: 2 },
    });
    const post = (await app.inject({
      method: 'GET', url: `/api/v1/posts/${pollPostId}`, headers: voter.auth,
    })).json().post;
    expect(post.poll.votes).toEqual([0, 0, 1]);
    expect(post.poll.totalVotes).toBe(1);
    expect(post.poll.myVote).toBe(2);
  });

  it("does not leak one viewer's choice to another", async () => {
    const post = (await app.inject({
      method: 'GET', url: `/api/v1/posts/${pollPostId}`, headers: author.auth,
    })).json().post;
    expect(post.poll.totalVotes).toBe(1);
    expect(post.poll.myVote).toBeNull();
  });

  it('rejects an option index outside the poll', async () => {
    const res = await app.inject({
      method: 'POST', url: `/api/v1/posts/${pollPostId}/poll/vote`,
      headers: voter.auth, payload: { optionIndex: 3 },
    });
    expect(res.statusCode).toBe(403);
  });

  it('rejects a poll with fewer than two options', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/v1/posts', headers: author.auth,
      payload: { content: 'bad', poll: ['only one'] },
    });
    expect(res.statusCode).toBe(400);
  });

  it('rejects voting on a post that has no poll', async () => {
    const plain = (await app.inject({
      method: 'POST', url: '/api/v1/posts', headers: author.auth,
      payload: { content: 'plain post' },
    })).json().post;
    const res = await app.inject({
      method: 'POST', url: `/api/v1/posts/${plain.id}/poll/vote`,
      headers: voter.auth, payload: { optionIndex: 0 },
    });
    expect(res.statusCode).toBe(404);
  });
});
