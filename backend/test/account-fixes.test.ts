import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

/** Client 2026-08-17 issues 1, 4, 5. */
describe('private profiles keep their counts; change-password; OTP-only reset', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await makeApp();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('a locked profile still shows real follower/following counts (issue 1)', async () => {
    const b = await signup(app);
    const followers: TestUser[] = [];
    for (let i = 0; i < 3; i++) {
      const f = await signup(app);
      followers.push(f);
      await app.inject({ method: 'POST', url: `/api/v1/follows/${b.user.id}`, headers: f.auth });
    }
    await app.inject({ method: 'POST', url: `/api/v1/follows/${followers[0].user.id}`, headers: b.auth });

    // B goes private — existing follows must be untouched.
    await app.inject({ method: 'PATCH', url: '/api/v1/users/me', headers: b.auth, payload: { isPrivate: true } });

    const stranger = await signup(app);
    const view = (
      await app.inject({ method: 'GET', url: `/api/v1/users/${b.user.username}`, headers: stranger.auth })
    ).json();
    expect(view.isLocked).toBe(true);
    expect(view.user.followers).toBe(3);   // was: undefined → rendered as 0
    expect(view.user.following).toBe(1);

    // An existing follower still sees the full profile with the counts.
    const fView = (
      await app.inject({ method: 'GET', url: `/api/v1/users/${b.user.username}`, headers: followers[0].auth })
    ).json();
    expect(fView.user.followers).toBe(3);
  });

  it('POST /auth/change-password verifies the current password (issue 4)', async () => {
    const u = await signup(app);
    const wrong = await app.inject({
      method: 'POST', url: '/api/v1/auth/change-password', headers: u.auth,
      payload: { currentPassword: 'not-the-password', newPassword: 'brand-new-pass-1' },
    });
    expect(wrong.statusCode).toBe(400);

    const ok = await app.inject({
      method: 'POST', url: '/api/v1/auth/change-password', headers: u.auth,
      payload: { currentPassword: 'Lokips#Test7', newPassword: 'brand-new-pass-1' },
    });
    expect(ok.statusCode).toBe(200);

    // Old password dead, new password lives.
    const oldLogin = await app.inject({
      method: 'POST', url: '/api/v1/auth/login',
      payload: { identifier: u.user.username, password: 'Lokips#Test7' },
    });
    expect(oldLogin.statusCode).toBe(401);
    const newLogin = await app.inject({
      method: 'POST', url: '/api/v1/auth/login',
      payload: { identifier: u.user.username, password: 'brand-new-pass-1' },
    });
    expect(newLogin.statusCode).toBe(200);
  });

  it('the reset email is OTP-only — no link anywhere (issue 5)', async () => {
    const { passwordResetEmail } = await import('../src/providers/email.js');
    const msg = passwordResetEmail('123456');
    expect(msg.html).toContain('123456');
    expect(msg.html).not.toMatch(/href=/);
    expect(msg.html).not.toContain('reset-password');
    expect(msg.text).toContain('123456');
    expect(msg.text).not.toContain('http');
  });
});
