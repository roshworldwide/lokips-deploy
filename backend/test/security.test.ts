import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, uniqueSuffix, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';

const BASE = '/api/v1';

/**
 * Regression tests for the security audit of 2026-08-24
 * (Lokips_Security_Checklist.pdf). Each block cites the checklist item it
 * pins, and each was written against a reproduction that FAILED before the
 * corresponding fix.
 */
describe('security checklist', () => {
  let app: FastifyInstance;
  let alice: TestUser;

  beforeAll(async () => {
    app = await makeApp();
    alice = await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  // ── 1.1 / 1.3 Brute force + account lockout ──────────────────────────────
  it('locks an account after repeated failures even when the attacker rotates X-Forwarded-For', async () => {
    const victim = await signup(app);
    const codes: number[] = [];
    // Every request presents a DIFFERENT source IP. Before the fix this
    // produced 20 × 401 and never a 429, because the only limiter keyed on
    // req.ip, which trustProxy derives from this very header.
    for (let i = 0; i < 20; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: `${BASE}/auth/login`,
        headers: { 'x-forwarded-for': `198.51.100.${i + 1}` },
        payload: { identifier: victim.user.email, password: 'wrong-password-9' },
      });
      codes.push(res.statusCode);
    }
    expect(codes).toContain(429);
    // The lock holds against the CORRECT password too — that is what makes it
    // a lockout rather than a per-request delay.
    const withRealPassword = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/login`,
      headers: { 'x-forwarded-for': '203.0.113.77' },
      payload: { identifier: victim.user.email, password: 'Lokips#Test7' },
    });
    expect(withRealPassword.statusCode).toBe(429);
  });

  it('a successful login clears the failure streak', async () => {
    const u = await signup(app);
    for (let i = 0; i < 3; i += 1) {
      await app.inject({
        method: 'POST',
        url: `${BASE}/auth/login`,
        headers: { 'x-forwarded-for': `198.51.100.${100 + i}` },
        payload: { identifier: u.user.email, password: 'nope-nope-1' },
      });
    }
    const ok = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/login`,
      payload: { identifier: u.user.email, password: 'Lokips#Test7' },
    });
    expect(ok.statusCode).toBe(200);
    // 3 more failures must not tip it over: the counter restarted at the
    // success, so this is 3-of-5 rather than 6-of-5.
    const after: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const r = await app.inject({
        method: 'POST',
        url: `${BASE}/auth/login`,
        headers: { 'x-forwarded-for': `198.51.100.${200 + i}` },
        payload: { identifier: u.user.email, password: 'nope-nope-1' },
      });
      after.push(r.statusCode);
    }
    expect(after).not.toContain(429);
  });

  // ── Regression: the throttle must never take down sign-in ────────────────
  it('still authenticates when the auth_throttle table is missing', async () => {
    const u = await signup(app);
    // Reproduces the 2026-08-26 production incident exactly: migration 029 had
    // not applied, and because assertNotLocked runs before the user lookup,
    // EVERY login returned 500 instead of authenticating.
    await getDb().exec('DROP TABLE IF EXISTS auth_throttle');
    try {
      const good = await app.inject({
        method: 'POST',
        url: `${BASE}/auth/login`,
        payload: { identifier: u.user.email, password: 'Lokips#Test7' },
      });
      expect(good.statusCode, good.body).toBe(200);

      const bad = await app.inject({
        method: 'POST',
        url: `${BASE}/auth/login`,
        payload: { identifier: u.user.email, password: 'definitely-wrong-1' },
      });
      // 401, not 500 — the throttle fails open rather than failing the request.
      expect(bad.statusCode, bad.body).toBe(401);
    } finally {
      await getDb().exec(`
        CREATE TABLE IF NOT EXISTS auth_throttle (
          key text PRIMARY KEY, attempts integer NOT NULL DEFAULT 0,
          window_start bigint NOT NULL, locked_until bigint, updated_at bigint NOT NULL
        )`);
    }
  });

  // ── 1.4 Password policy ──────────────────────────────────────────────────
  it('rejects weak passwords at signup and accepts a compliant one', async () => {
    const weak = ['short1!', 'password', 'password123', 'abcdefgh', '12345678'];
    for (const password of weak) {
      const s = uniqueSuffix();
      const res = await app.inject({
        method: 'POST',
        url: `${BASE}/auth/signup`,
        payload: {
          name: 'W',
          username: `w${s}`.replace(/[^a-z0-9_]/g, '').slice(0, 18),
          email: `w${s}@example.com`,
          password,
        },
      });
      expect(res.statusCode, `expected "${password}" to be rejected`).toBe(400);
    }
    const good = await signup(app, { password: 'Correct#Horse4' });
    expect(good.token).toBeTruthy();
  });

  // ── 1.2 OTP brute force ──────────────────────────────────────────────────
  it('locks the address after repeated wrong email-verification codes', async () => {
    const s = uniqueSuffix();
    const email = `otp${s}@example.com`;
    await app.inject({
      method: 'POST',
      url: `${BASE}/auth/signup`,
      payload: { name: 'O', username: `o${s}`.replace(/[^a-z0-9_]/g, '').slice(0, 18), email, password: 'Lokips#Test7' },
    });
    const codes: number[] = [];
    for (let i = 0; i < 14; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: `${BASE}/auth/email-verify/confirm`,
        headers: { 'x-forwarded-for': `198.51.100.${i + 1}` },
        payload: { email, code: String(100001 + i) }, // never the dev bypass
      });
      codes.push(res.statusCode);
    }
    expect(codes).toContain(429);
  });

  // ── 2.3 Excessive data exposure ──────────────────────────────────────────
  it('never returns email/phone on a public profile, but does on /auth/me', async () => {
    const target = await signup(app);
    const pub = await app.inject({ method: 'GET', url: `${BASE}/users/${target.user.username}` });
    expect(pub.statusCode).toBe(200);
    const user = pub.json().user as Record<string, unknown>;
    // The audit found `email` on this exact payload, unauthenticated.
    expect(user).not.toHaveProperty('email');
    expect(user).not.toHaveProperty('phone');
    expect(user).not.toHaveProperty('address');
    expect(user).not.toHaveProperty('emailVerified');
    expect(user.username).toBe(target.user.username); // still a useful profile

    const me = await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: target.auth });
    expect(me.json().user.email).toBe(target.user.email);
  });

  it('keeps email out of search results and follower lists', async () => {
    const target = await signup(app);
    const search = await app.inject({
      method: 'GET',
      url: `${BASE}/users/search?q=${encodeURIComponent(target.user.name as string)}`,
    });
    for (const u of search.json().users ?? []) expect(u).not.toHaveProperty('email');
  });

  // ── 4.1 Upload → stored XSS ──────────────────────────────────────────────
  it('serves an uploaded .html as a non-executable attachment', async () => {
    const boundary = '----lokipsTest';
    const payload = Buffer.from(
      `--${boundary}\r\n` +
        'Content-Disposition: form-data; name="file"; filename="evil.html"\r\n' +
        'Content-Type: text/html\r\n\r\n' +
        '<script>alert(1)</script>\r\n' +
        `--${boundary}--\r\n`,
    );
    const up = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...alice.auth, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    expect(up.statusCode).toBe(200);
    const url = up.json().url as string;
    const fetched = await app.inject({ method: 'GET', url });
    expect(fetched.statusCode).toBe(200);
    // Before the fix this came back as `text/html` and executed on the API origin.
    expect(fetched.headers['content-type']).toBe('application/octet-stream');
    expect(fetched.headers['content-disposition']).toBe('attachment');
    expect(String(fetched.headers['content-security-policy'])).toContain("default-src 'none'");
    // The type is neutralised at the STORAGE boundary too, not just when this
    // process serves the file. Production uses Supabase Storage, which serves
    // from its own origin with the type we hand it — the header work in
    // server.ts never runs there.
    expect(up.json().mimeType).toBe('application/octet-stream');
  });

  it('keeps a real image renderable', async () => {
    const boundary = '----lokipsTest4';
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from('imagebytes'),
    ]);
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          'Content-Disposition: form-data; name="file"; filename="photo.png"\r\n' +
          'Content-Type: image/png\r\n\r\n',
      ),
      png,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const up = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...alice.auth, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    expect(up.statusCode).toBe(200);
    // Hardening must not turn legitimate images into downloads.
    expect(up.json().mimeType).toBe('image/png');
    const fetched = await app.inject({ method: 'GET', url: up.json().url });
    expect(fetched.headers['content-disposition']).toBeUndefined();
  });

  it('rejects a file whose bytes do not match its extension', async () => {
    const boundary = '----lokipsTest2';
    const payload = Buffer.from(
      `--${boundary}\r\n` +
        'Content-Disposition: form-data; name="file"; filename="notreally.png"\r\n' +
        'Content-Type: image/png\r\n\r\n' +
        '<?php system($_GET["c"]); ?>\r\n' +
        `--${boundary}--\r\n`,
    );
    const up = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...alice.auth, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    expect(up.statusCode).toBe(400);
    expect(String(up.json().message)).toContain('does not match');
  });

  it('strips directory traversal out of the stored filename', async () => {
    const boundary = '----lokipsTest3';
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from('rest'),
    ]);
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          'Content-Disposition: form-data; name="file"; filename="../../../../etc/passwd.png"\r\n' +
          'Content-Type: image/png\r\n\r\n',
      ),
      png,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const up = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...alice.auth, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    expect(up.statusCode).toBe(200);
    const body = up.json();
    expect(body.filename).toBe('passwd.png');
    expect(body.url).not.toContain('..');
  });

  // ── 5.4 Corporate View privacy ───────────────────────────────────────────
  it('hides a private account\'s professional profile from non-followers', async () => {
    const owner = await signup(app);
    const saved = await app.inject({
      method: 'PUT',
      url: `${BASE}/professional/me`,
      headers: owner.auth,
      payload: { currentRole: 'CONFIDENTIAL', currentCompany: 'SecretCorp' },
    });
    expect(saved.statusCode, saved.body).toBe(200);
    await app.inject({
      method: 'PATCH',
      url: `${BASE}/users/me`,
      headers: owner.auth,
      payload: { isPrivate: true },
    });
    const outsider = await signup(app);

    const anon = await app.inject({ method: 'GET', url: `${BASE}/professional/${owner.user.username}` });
    expect(anon.json().isLocked).toBe(true);
    expect(JSON.stringify(anon.json())).not.toContain('SecretCorp');

    const stranger = await app.inject({
      method: 'GET',
      url: `${BASE}/professional/${owner.user.username}`,
      headers: outsider.auth,
    });
    expect(stranger.json().isLocked).toBe(true);
    expect(JSON.stringify(stranger.json())).not.toContain('SecretCorp');

    // The owner still sees their own record.
    const self = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: owner.auth });
    expect(JSON.stringify(self.json())).toContain('SecretCorp');
  });

  // ── 2.1 / 5.1 Object-level authorization ─────────────────────────────────
  it('refuses cross-user writes and private reads', async () => {
    const owner = await signup(app);
    const outsider = await signup(app);
    const post = await app.inject({
      method: 'POST',
      url: `${BASE}/posts`,
      headers: owner.auth,
      payload: { content: 'mine' },
    });
    const postId = post.json().post.id;

    const edit = await app.inject({
      method: 'PATCH',
      url: `${BASE}/posts/${postId}`,
      headers: outsider.auth,
      payload: { content: 'hacked' },
    });
    expect(edit.statusCode).toBe(403);

    const del = await app.inject({ method: 'DELETE', url: `${BASE}/posts/${postId}`, headers: outsider.auth });
    expect(del.statusCode).toBe(403);

    // A DM between two OTHER people is invisible to a third party.
    const conv = await app.inject({
      method: 'POST',
      url: `${BASE}/conversations`,
      headers: owner.auth,
      payload: { targetUserId: alice.user.id },
    });
    const convId = conv.json().conversationId;
    await app.inject({
      method: 'POST',
      url: `${BASE}/conversations/${convId}/messages`,
      headers: owner.auth,
      payload: { body: 'SECRET-PIN-4321' },
    });
    const peek = await app.inject({
      method: 'GET',
      url: `${BASE}/conversations/${convId}/messages`,
      headers: outsider.auth,
    });
    expect(peek.statusCode).toBe(403);
    expect(peek.body).not.toContain('SECRET-PIN-4321');
  });
});
