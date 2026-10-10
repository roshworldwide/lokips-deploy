import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';
import { getDb } from '../src/db.js';

const BASE = '/api/v1';

// The list reads the actor's name/handle/avatar live — a name missing from the
// frozen payload is what showed "Unknown User liked your post".
describe('notification actor', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('carries the current name, falling back to the username', async () => {
    const author = await signup(app);
    const fan = await signup(app);
    const post = (await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: author.auth, payload: { content: 'hello' } })).json().post;
    await app.inject({ method: 'POST', url: `${BASE}/posts/${post.id}/like`, headers: fan.auth });
    await getDb().prepare(`UPDATE users SET name = '' WHERE id = ?`).run(fan.user.id);

    const list = (await app.inject({ method: 'GET', url: `${BASE}/notifications`, headers: author.auth })).json().notifications;
    expect(list[0].payload).toEqual(
      expect.objectContaining({ userName: fan.user.username, userHandle: fan.user.username, postPreview: 'hello' }),
    );
  });
});
