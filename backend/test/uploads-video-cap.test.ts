import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

/**
 * POST /uploads takes post videos up to 200 MB (the iOS composer's limit from
 * build 51), while every other type keeps its own smaller ceiling, counted as
 * the bytes arrive.
 */
function multipart(filename: string, content: Buffer) {
  const boundary = '----lokipsUploadCap';
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('upload size caps', () => {
  let app: FastifyInstance;
  let u: TestUser;
  const upload = (name: string, bytes: Buffer) => {
    const m = multipart(name, bytes);
    return app.inject({ method: 'POST', url: '/api/v1/uploads', headers: { ...u.auth, ...m.headers }, payload: m.payload });
  };

  beforeAll(async () => {
    app = await makeApp();
    u = await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  it('accepts a video over the old 50 MB limit', async () => {
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), Buffer.alloc(51 * 1024 * 1024)]);
    const res = await upload('clip.mp4', mp4);
    expect(res.statusCode).toBe(200);
    expect(res.json().url).toBeTruthy();
  }, 60_000);

  it('still refuses an image over its own 10 MB limit', async () => {
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(11 * 1024 * 1024)]);
    const res = await upload('big.jpg', jpg);
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toBe('.jpg files are limited to 10 MB');
  }, 60_000);

  it('takes a small image as before', async () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
    expect((await upload('small.jpg', jpg)).statusCode).toBe(200);
  });

  it('never serves a private upload from /uploads', async () => {
    const boundary = '----lokipsPrivate';
    const payload = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="visibility"\r\n\r\nprivate\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="notes.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
      Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(40, 2)]),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: { ...u.auth, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    expect(res.statusCode).toBe(200);
    const ref = res.json().url as string;
    expect(ref.startsWith('private:')).toBe(true);
    const id = ref.slice('private:'.length);
    expect((await app.inject({ method: 'GET', url: `/uploads/.private/${id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/uploads/%2Eprivate/${id}` })).statusCode).toBe(404);
  });
});
