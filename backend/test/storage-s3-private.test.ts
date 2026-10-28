import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Readable } from 'node:stream';

/**
 * Production stores files in S3 with no Supabase (the EC2 setup), which no
 * other test runs. Here S3 is an in-memory fake, and the private files the
 * iOS 51+ features write — voice notes, message files, the data download —
 * must land under `private/` where the read, sign and delete paths look.
 */
const h = vi.hoisted(() => ({
  objects: new Map<string, Buffer>(),
  signed: [] as string[],
}));

vi.mock('@aws-sdk/client-s3', () => {
  const cmd = (kind: string) =>
    class {
      kind = kind;
      constructor(public input: Record<string, unknown>) {}
    };
  class S3Client {
    async send(c: { kind: string; input: { Key?: string; Body?: unknown } }) {
      const key = String(c.input.Key ?? '');
      switch (c.kind) {
        case 'PutObject': {
          const body = c.input.Body;
          let buf: Buffer;
          if (Buffer.isBuffer(body)) buf = body;
          else if (body instanceof Uint8Array) buf = Buffer.from(body);
          else {
            const chunks: Buffer[] = [];
            for await (const ch of body as AsyncIterable<Buffer>) chunks.push(Buffer.from(ch));
            buf = Buffer.concat(chunks);
          }
          h.objects.set(key, buf);
          return {};
        }
        case 'GetObject': {
          const buf = h.objects.get(key);
          if (!buf) throw Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey' });
          return { Body: Readable.from(buf), ContentLength: buf.length };
        }
        case 'DeleteObject':
          h.objects.delete(key);
          return {};
        case 'GetBucketPolicy':
          throw new Error('NoSuchBucketPolicy');
        case 'ListObjectsV2':
          return { Contents: [], IsTruncated: false };
        default:
          return {};
      }
    }
  }
  return {
    S3Client,
    PutObjectCommand: cmd('PutObject'),
    GetObjectCommand: cmd('GetObject'),
    DeleteObjectCommand: cmd('DeleteObject'),
    HeadObjectCommand: cmd('HeadObject'),
    PutBucketLifecycleConfigurationCommand: cmd('PutBucketLifecycleConfiguration'),
    GetBucketLifecycleConfigurationCommand: cmd('GetBucketLifecycleConfiguration'),
    PutBucketPolicyCommand: cmd('PutBucketPolicy'),
    GetBucketPolicyCommand: cmd('GetBucketPolicy'),
    ListObjectsV2Command: cmd('ListObjectsV2'),
  };
});

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: async (_client: unknown, command: { input: { Key: string } }) => {
    h.signed.push(command.input.Key);
    return `https://lokips-media.s3.example/${command.input.Key}?X-Amz-Signature=x`;
  },
}));

vi.mock('../src/env.js', async (importOriginal) => {
  const real = (await importOriginal()) as { env: Record<string, unknown> };
  return {
    ...real,
    env: { ...real.env, S3_BUCKET: 'lokips-media', SUPABASE_URL: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined },
  };
});

const { makeApp, signup } = await import('./helpers.js');
type TestUser = Awaited<ReturnType<typeof signup>>;

const M4A = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypM4A '), Buffer.alloc(40, 1)]);

describe('private files in S3 (production storage)', () => {
  let app: FastifyInstance;
  let a: TestUser;
  let b: TestUser;
  const call = (method: string, url: string, who: TestUser, payload?: unknown) =>
    app.inject({ method: method as 'GET', url: `/api/v1${url}`, headers: who.auth, ...(payload !== undefined ? { payload: payload as object } : {}) });

  beforeAll(async () => {
    app = await makeApp();
    a = await signup(app);
    b = await signup(app);
    await call('POST', `/follows/${b.user.id}`, a);
    await call('POST', `/follows/${a.user.id}`, b);
  });
  afterAll(async () => {
    await app.close();
  });

  it('stores a voice note under private/, streams it back, and deletes it with the message', async () => {
    const cid = (await call('POST', '/conversations', a, { targetUserId: b.user.id })).json().conversationId;
    const t = (await call('POST', '/messages/uploads', a, { conversationId: cid, kind: 'voice', contentType: 'audio/mp4', sizeBytes: M4A.length })).json();
    const url = new URL(t.upload.url);
    const put = await app.inject({ method: 'PUT', url: url.pathname + url.search, headers: { 'content-type': 'audio/mp4' }, payload: M4A });
    expect(put.statusCode).toBe(200);
    const key = [...h.objects.keys()].find((k) => k.startsWith('private/') && k.includes(t.mediaId));
    expect(key).toBeTruthy();
    expect(h.objects.get(key!)!.equals(M4A)).toBe(true);

    const sent = (await call('POST', `/conversations/${cid}/messages`, a, { type: 'voice', mediaIds: [t.mediaId], voice: { durationSec: 2, waveform: [1, 2] } })).json().message;
    const voice = await app.inject({ method: 'GET', url: new URL(sent.voice.url).pathname, headers: b.auth });
    expect(voice.statusCode).toBe(200);
    expect(voice.rawPayload.equals(M4A)).toBe(true);

    expect((await call('POST', `/conversations/${cid}/messages/${sent.id}/delete`, a, { scope: 'everyone' })).statusCode).toBe(200);
    await new Promise((r) => setTimeout(r, 50));
    expect(h.objects.has(key!)).toBe(false);
  });

  it('stores the data download under private/ and signs exactly that key', async () => {
    await call('POST', '/auth/reauth', a, { password: 'Lokips#Test7' });
    expect((await call('POST', '/me/exports', a)).statusCode).toBe(200);
    let status = '';
    for (let i = 0; i < 50 && status !== 'ready'; i++) {
      await new Promise((r) => setTimeout(r, 50));
      status = (await call('GET', '/me/exports/latest', a)).json().status;
    }
    expect(status).toBe('ready');
    const key = [...h.objects.keys()].find((k) => k.startsWith('private/export_'));
    expect(key).toBeTruthy();
    expect(h.objects.get(key!)!.subarray(0, 2).toString()).toBe('PK');
    const link = (await call('POST', '/me/exports/latest/link', a)).json();
    expect(link.url.startsWith('https://')).toBe(true);
    expect(h.signed).toContain(key);
  });

  it('streams a private file kept on this disk instead of signing an S3 link to nothing', async () => {
    const { putPrivateObject, signPrivateUrl, readPrivateObject } = await import('../src/lib/storage.js');
    // S3 is set and Supabase isn't (the EC2 stack): putPrivateObject keeps
    // project-library files on disk.
    const ref = await putPrivateObject('proj_abc123.zip', Buffer.from('PK-project'), 'application/zip');
    const id = ref.slice('private:'.length);
    expect([...h.objects.keys()].some((k) => k.endsWith(id))).toBe(false);
    const before = h.signed.length;
    expect(await signPrivateUrl(id, 300)).toBeNull();
    expect(h.signed.length).toBe(before);
    expect((await readPrivateObject(id))?.toString()).toBe('PK-project');
  });
});
