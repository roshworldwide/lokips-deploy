import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, uniqueSuffix, type TestUser } from './helpers.js';

const BASE = '/api/v1';

/**
 * Coverage for the 2026-08-24 security audit items that are enforceable in a
 * request: password policy and account lockout (1.x), upload validation (4.x),
 * authorization on project libraries (5.3), and the public-payload trim (2.3).
 */
describe('security hardening', () => {
  let app: FastifyInstance;
  let owner: TestUser;
  let outsider: TestUser;

  beforeAll(async () => {
    app = await makeApp();
    owner = await signup(app);
    outsider = await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  // ── 1.4 Password policy ──────────────────────────────────────────────────
  it('rejects a weak password at signup and names the rule that failed', async () => {
    const s = uniqueSuffix();
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/signup`,
      payload: { name: 'Weak', username: `weak${s}`.slice(0, 20), email: `weak_${s}@x.com`, password: 'short1' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/at least 8 characters/i);

    const common = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/signup`,
      payload: { name: 'Weak', username: `weakb${s}`.slice(0, 20), email: `weakb_${s}@x.com`, password: 'password123' },
    });
    expect(common.statusCode).toBe(400);
    expect(common.json().message).toMatch(/too common/i);

    const noDigit = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/signup`,
      payload: { name: 'Weak', username: `weakc${s}`.slice(0, 20), email: `weakc_${s}@x.com`, password: 'abcdefghij' },
    });
    expect(noDigit.statusCode).toBe(400);
    expect(noDigit.json().message).toMatch(/number or a symbol/i);
  });

  // ── 1.3 Account lockout, keyed on the identifier rather than the IP ───────
  it('locks an account after five wrong passwords, even from rotating IPs', async () => {
    const victim = await signup(app);
    let last = 0;
    for (let i = 0; i < 6; i++) {
      const res = await app.inject({
        method: 'POST',
        url: `${BASE}/auth/login`,
        // A different forwarded address every time: the per-IP limiter cannot
        // see these as one attacker, so only the per-account lock can stop it.
        headers: { 'x-forwarded-for': `198.51.100.${i + 1}` },
        payload: { identifier: victim.user.email, password: 'WrongPass#9' },
      });
      last = res.statusCode;
    }
    expect(last).toBe(429);

    // The correct password is refused too, until the lock lapses.
    const correct = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/login`,
      payload: { identifier: victim.user.email, password: 'Lokips#Test7' },
    });
    expect(correct.statusCode).toBe(429);
  }, 30_000);

  it('a successful login clears the failure streak', async () => {
    const user = await signup(app);
    for (let i = 0; i < 3; i++) {
      await app.inject({
        method: 'POST',
        url: `${BASE}/auth/login`,
        payload: { identifier: user.user.email, password: 'WrongPass#9' },
      });
    }
    const ok = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/login`,
      payload: { identifier: user.user.email, password: 'Lokips#Test7' },
    });
    expect(ok.statusCode).toBe(200);
    // Three more failures would have tripped the lock had the streak survived.
    let last = 0;
    for (let i = 0; i < 3; i++) {
      const res = await app.inject({
        method: 'POST',
        url: `${BASE}/auth/login`,
        payload: { identifier: user.user.email, password: 'WrongPass#9' },
      });
      last = res.statusCode;
    }
    expect(last).toBe(401);
    // Each login verifies a bcrypt hash (~0.7s), so this case needs well past
    // vitest's 5s default.
  }, 30_000);

  // ── change-password ──────────────────────────────────────────────────────
  it('change-password requires the current password and enforces the policy', async () => {
    const user = await signup(app);
    const wrong = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/change-password`,
      headers: user.auth,
      payload: { currentPassword: 'NotTheOne#1', newPassword: 'BrandNew#2026' },
    });
    expect(wrong.statusCode).toBe(400);

    const weak = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/change-password`,
      headers: user.auth,
      payload: { currentPassword: 'Lokips#Test7', newPassword: 'password' },
    });
    expect(weak.statusCode).toBe(400);

    const ok = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/change-password`,
      headers: user.auth,
      payload: { currentPassword: 'Lokips#Test7', newPassword: 'BrandNew#2026' },
    });
    expect(ok.statusCode).toBe(200);

    const relogin = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/login`,
      payload: { identifier: user.user.email, password: 'BrandNew#2026' },
    });
    expect(relogin.statusCode).toBe(200);
  }, 30_000);

  // ── 2.3 Excessive data exposure ──────────────────────────────────────────
  it('a public profile carries no email, phone or postal address', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/users/${owner.user.username}`,
      headers: outsider.auth,
    });
    expect(res.statusCode).toBe(200);
    const user = res.json().user as Record<string, unknown>;
    expect(user.email).toBeUndefined();
    expect(user.phone).toBeUndefined();
    expect(user.address).toBeUndefined();
    expect(user.username).toBe(owner.user.username);
  });

  it('the account holder still sees their own contact details', async () => {
    const res = await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: owner.auth });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe(owner.user.email);
  });

  // ── 4.x Upload validation ────────────────────────────────────────────────
  function multipart(fields: { filename: string; content: Buffer | string; extra?: Record<string, string> }) {
    const boundary = '----lokipsTestBoundary';
    const parts: Buffer[] = [];
    for (const [k, v] of Object.entries(fields.extra ?? {})) {
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
    }
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fields.filename}"\r\n` +
          `Content-Type: application/octet-stream\r\n\r\n`,
      ),
      Buffer.isBuffer(fields.content) ? fields.content : Buffer.from(fields.content),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    );
    return {
      payload: Buffer.concat(parts),
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    };
  }

  it('rejects a file whose bytes do not match its extension', async () => {
    const { payload, headers } = multipart({ filename: 'evil.png', content: '<?php echo 1; ?>' });
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...headers, ...owner.auth },
      payload,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/does not match its \.png extension/i);
  });

  it('rejects a disallowed extension and strips traversal from the echoed name', async () => {
    const bad = multipart({ filename: 'payload.sh', content: 'rm -rf /' });
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...bad.headers, ...owner.auth },
      payload: bad.payload,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/disallowed file type/i);

    // A traversal filename with an allowed extension is flattened, never used
    // as a path: the response echoes a bare basename.
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(16),
    ]);
    const trav = multipart({ filename: '../../../etc/passwd.png', content: png });
    const ok = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...trav.headers, ...owner.auth },
      payload: trav.payload,
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().filename).toBe('passwd.png');
    expect(ok.json().url).not.toMatch(/\.\./);
  });

  it('rejects an oversized image against its per-type ceiling', async () => {
    // 11 MB of valid-PNG-headed bytes: under the 50 MB multipart cap, over the
    // 10 MB image ceiling.
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(11 * 1024 * 1024),
    ]);
    const { payload, headers } = multipart({ filename: 'huge.png', content: png });
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...headers, ...owner.auth },
      payload,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/limited to 10 MB/i);
  });

  it('rejects an archive containing a zip-slip entry', async () => {
    const { payload, headers } = multipart({ filename: 'project.zip', content: zipWithEntry('../../evil.txt') });
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...headers, ...owner.auth },
      payload,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/escapes the extraction directory/i);
  });

  it('rejects an archive containing an executable', async () => {
    const { payload, headers } = multipart({ filename: 'project.zip', content: zipWithEntry('setup.exe') });
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...headers, ...owner.auth },
      payload,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/disallowed \.exe file/i);
  });

  it('accepts a well-formed archive', async () => {
    const { payload, headers } = multipart({ filename: 'project.zip', content: zipWithEntry('src/index.js') });
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...headers, ...owner.auth },
      payload,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().mimeType).toBe('application/octet-stream');
  });

  // ── 5.3 Collaboration permissions ────────────────────────────────────────
  it('an outsider cannot submit a version to someone else’s project', async () => {
    const created = await app.inject({
      method: 'POST',
      url: `${BASE}/tools`,
      headers: owner.auth,
      payload: { name: `Proj ${uniqueSuffix()}`, description: 'a project', category: 'Developer Tools' },
    });
    expect(created.statusCode).toBe(201);
    const toolId = created.json().tool.id as string;

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/versions`,
      headers: outsider.auth,
      payload: { version: '1.0.0', notes: 'sneaky' },
    });
    expect(res.statusCode).toBe(403);

    // The owner's own submission still works.
    const mine = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/versions`,
      headers: owner.auth,
      payload: { version: '1.0.0', notes: 'first cut' },
    });
    expect(mine.statusCode).toBe(201);
  });

  // ── 4.4 Private file access ──────────────────────────────────────────────
  it('a private project file is only reachable through the permission gate', async () => {
    const created = await app.inject({
      method: 'POST',
      url: `${BASE}/tools`,
      headers: owner.auth,
      payload: { name: `Private ${uniqueSuffix()}`, description: 'a project', category: 'Developer Tools' },
    });
    const toolId = created.json().tool.id as string;

    // Upload with visibility=private: the response carries an opaque reference,
    // never a fetchable URL.
    const up = multipart({
      filename: 'lib.zip',
      content: zipWithEntry('src/index.js'),
      extra: { visibility: 'private' },
    });
    const uploaded = await app.inject({
      method: 'POST',
      url: `${BASE}/uploads`,
      headers: { ...up.headers, ...owner.auth },
      payload: up.payload,
    });
    expect(uploaded.statusCode).toBe(200);
    const body = uploaded.json();
    expect(body.visibility).toBe('private');
    expect(body.url).toMatch(/^private:/);
    expect(body.url).not.toMatch(/^https?:|^\/uploads\//);

    const version = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/versions`,
      headers: owner.auth,
      payload: { version: '1.0.0', fileUrl: body.url },
    });
    expect(version.statusCode).toBe(201);
    const v = version.json().version;
    // The storage reference never leaves the server; clients get the gate.
    expect(v.isPrivateFile).toBe(true);
    expect(v.fileUrl).toBe(`${BASE}/tools/${toolId}/versions/${v.id}/file`);

    const asOwner = await app.inject({ method: 'GET', url: v.fileUrl, headers: owner.auth });
    expect(asOwner.statusCode).toBe(200);
    expect(asOwner.headers['content-disposition']).toMatch(/attachment/);

    const asOutsider = await app.inject({ method: 'GET', url: v.fileUrl, headers: outsider.auth });
    expect(asOutsider.statusCode).toBe(404);

    const anonymous = await app.inject({ method: 'GET', url: v.fileUrl });
    expect(anonymous.statusCode).toBe(401);
  });

  // ── /account/* and /users/me/* are the same transitions ──────────────────
  it('/account and /users/me expose one account lifecycle', async () => {
    const user = await signup(app);

    const before = await app.inject({ method: 'GET', url: `${BASE}/account/status`, headers: user.auth });
    expect(before.statusCode).toBe(200);
    expect(before.json().status).toBe('active');

    // A stolen session is not enough: the password is required.
    const noPassword = await app.inject({
      method: 'POST',
      url: `${BASE}/account/deactivate`,
      headers: user.auth,
      payload: { password: 'WrongPass#9', reason: 'taking a break' },
    });
    expect(noPassword.statusCode).toBe(401);

    const done = await app.inject({
      method: 'POST',
      url: `${BASE}/account/deactivate`,
      headers: user.auth,
      payload: { password: 'Lokips#Test7', reason: 'taking a break' },
    });
    expect(done.statusCode).toBe(200);

    // Deactivating revoked every session, so signing back in is the way back.
    const back = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/login`,
      payload: { identifier: user.user.email, password: 'Lokips#Test7' },
    });
    expect(back.statusCode).toBe(200);
    const auth = { authorization: `Bearer ${back.json().token}` };

    const status = await app.inject({ method: 'GET', url: `${BASE}/account/status`, headers: auth });
    expect(status.json().status).toBe('deactivated');

    // The /users/me route restores what /account deactivated — one state.
    const restored = await app.inject({ method: 'POST', url: `${BASE}/users/me/reactivate`, headers: auth });
    expect(restored.statusCode).toBe(200);
    const after = await app.inject({ method: 'GET', url: `${BASE}/account/status`, headers: auth });
    expect(after.json().status).toBe('active');
  }, 30_000);

  it('a deactivated account disappears from public surfaces', async () => {
    const ghost = await signup(app);
    const posted = await app.inject({
      method: 'POST',
      url: `${BASE}/posts`,
      headers: ghost.auth,
      payload: { content: `haunting #ghost${uniqueSuffix()}` },
    });
    expect(posted.statusCode).toBe(201);
    const postId = posted.json().post.id as string;

    await app.inject({
      method: 'POST',
      url: `${BASE}/account/deactivate`,
      headers: ghost.auth,
      payload: { password: 'Lokips#Test7', reason: 'taking a break' },
    });

    const feed = await app.inject({ method: 'GET', url: `${BASE}/feed`, headers: outsider.auth });
    const ids = (feed.json().posts as { id: string }[]).map((p) => p.id);
    expect(ids).not.toContain(postId);

    const profile = await app.inject({
      method: 'GET',
      url: `${BASE}/users/${ghost.user.username}`,
      headers: outsider.auth,
    });
    expect(profile.json().isUnavailable).toBe(true);
  }, 30_000);
});

/**
 * The smallest ZIP the central-directory scanner will parse: one stored,
 * empty entry with the given name. Enough to exercise the name checks without
 * pulling in a compression library.
 */
function zipWithEntry(name: string): Buffer {
  const nameBuf = Buffer.from(name, 'utf8');

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); // local file header signature
  local.writeUInt16LE(20, 4); // version needed
  local.writeUInt16LE(0, 6); // flags
  local.writeUInt16LE(0, 8); // method: stored
  local.writeUInt16LE(nameBuf.length, 26);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); // central directory signature
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt32LE(0, 20); // compressed size
  central.writeUInt32LE(0, 24); // uncompressed size
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(0, 42); // offset of local header

  const localBlock = Buffer.concat([local, nameBuf]);
  const centralBlock = Buffer.concat([central, nameBuf]);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8); // entries on this disk
  eocd.writeUInt16LE(1, 10); // total entries
  eocd.writeUInt32LE(centralBlock.length, 12);
  eocd.writeUInt32LE(localBlock.length, 16);

  return Buffer.concat([localBlock, centralBlock, eocd]);
}
