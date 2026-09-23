import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import {
  assertWithinLimit,
  currentMonth,
  incrementUsage,
  remainingUsage,
  runMediaCleanup,
} from '../src/lib/webNetworkMedia.js';

const BASE = '/api/v1';

function multipart(filename: string, content: Buffer, type = 'application/octet-stream') {
  const boundary = '----lokipsMediaBoundary';
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
        `Content-Type: ${type}\r\n\r\n`,
    ),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('web-network media analysis', () => {
  let app: FastifyInstance;
  let user: TestUser;

  beforeAll(async () => {
    app = await makeApp();
    user = await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  it('rejects a disallowed file type before storing anything', async () => {
    const { payload, headers } = multipart('note.txt', Buffer.from('hello'));
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/web-network/upload-media`,
      headers: { ...headers, ...user.auth },
      payload,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/videos or JPG/i);
  });

  it('rejects an oversize image', async () => {
    const { payload, headers } = multipart('big.png', Buffer.alloc(6 * 1024 * 1024), 'image/png');
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/web-network/upload-media`,
      headers: { ...headers, ...user.auth },
      payload,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/Max 5MB/);
  });

  it('stores a valid image and records the upload with a 24h expiry', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(64).fill(0)]);
    const { payload, headers } = multipart('shot.png', png, 'image/png');
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/web-network/upload-media`,
      headers: { ...headers, ...user.auth },
      payload,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.mediaUrl).toContain('/uploads/web-network-uploads/wn_');
    expect(body.expiresAt).toBeGreaterThan(Date.now());

    const row = await getDb()
      .prepare('SELECT * FROM media_uploads WHERE storage_url = ?')
      .get<{ user_id: string; media_type: string; status: string; expires_at: number; created_at: number }>(
        body.mediaUrl,
      );
    expect(row?.user_id).toBe(user.user.id);
    expect(row?.media_type).toBe('image');
    expect(row?.status).toBe('processing');
    expect(row!.expires_at - row!.created_at).toBe(24 * 60 * 60 * 1000);
  });

  it('analyze-media returns 400 when Grok is not configured', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/web-network/analyze-media`,
      headers: user.auth,
      payload: { mediaUrl: '/uploads/wn_whatever.png', mediaType: 'image' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('tracks monthly usage and enforces the free-plan image limit', async () => {
    const u = await signup(app);
    const id = u.user.id;

    let left = await remainingUsage(id);
    expect(left.images).toBe(10);
    expect(left.videos).toBe(5);

    for (let i = 0; i < 10; i++) {
      await assertWithinLimit(id, 'image'); // must not throw yet
      await incrementUsage(id, 'image');
    }
    left = await remainingUsage(id);
    expect(left.images).toBe(0);
    await expect(assertWithinLimit(id, 'image')).rejects.toMatchObject({ statusCode: 403 });
    // videos are a separate bucket
    await expect(assertWithinLimit(id, 'video')).resolves.toBeUndefined();

    const row = await getDb()
      .prepare('SELECT images_used FROM media_usage WHERE user_id = ? AND month = ?')
      .get<{ images_used: number }>(id, currentMonth());
    expect(row?.images_used).toBe(10);
  });

  it('runMediaCleanup removes expired uploads and stamps deleted_at', async () => {
    const past = Date.now() - 1000;
    await getDb()
      .prepare(
        `INSERT INTO media_uploads (id, user_id, media_type, storage_url, status, created_at, expires_at)
         VALUES (?, ?, 'image', ?, 'completed', ?, ?)`,
      )
      .run('wn_expired_test', user.user.id, '/uploads/wn_expired_test.png', past - 1000, past);

    await runMediaCleanup();

    const row = await getDb()
      .prepare('SELECT deleted_at FROM media_uploads WHERE id = ?')
      .get<{ deleted_at: number | null }>('wn_expired_test');
    expect(row?.deleted_at).toBeGreaterThan(0);
  });
});
