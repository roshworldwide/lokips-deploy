import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp } from './helpers.js';
import { getDb } from '../src/db.js';
import { env } from '../src/env.js';
import { acquireJobLease } from '../src/lib/accountPurge.js';

// Behaviour needed once more than one API instance runs behind a load balancer.

const sent: Array<{ ctor: string; input: Record<string, unknown> }> = [];
vi.mock('@aws-sdk/client-s3', () => {
  class Cmd {
    constructor(public input: Record<string, unknown>) {}
  }
  class PutObjectCommand extends Cmd {}
  class DeleteObjectCommand extends Cmd {}
  class S3Client {
    async send(cmd: Cmd) {
      sent.push({ ctor: cmd.constructor.name, input: cmd.input });
      return {};
    }
  }
  return { S3Client, PutObjectCommand, DeleteObjectCommand };
});

let app: FastifyInstance;
beforeAll(async () => {
  app = await makeApp();
});
afterAll(async () => {
  await app.close();
});

describe('job leases', () => {
  it('grants the lease to exactly one caller per window', async () => {
    expect(await acquireJobLease('test_job', 60_000)).toBe(true);
    expect(await acquireJobLease('test_job', 60_000)).toBe(false);
    expect(await acquireJobLease('test_job', 60_000)).toBe(false);
  });

  it('lets a new caller take over once the previous lease has expired', async () => {
    expect(await acquireJobLease('crashed_job', 60_000)).toBe(true);
    await getDb()
      .prepare('UPDATE job_leases SET expires_at = ? WHERE name = ?')
      .run(Date.now() - 1, 'crashed_job');
    expect(await acquireJobLease('crashed_job', 60_000)).toBe(true);
    expect(await acquireJobLease('crashed_job', 60_000)).toBe(false);
  });

  it('keeps leases for different jobs independent', async () => {
    expect(await acquireJobLease('job_a', 60_000)).toBe(true);
    expect(await acquireJobLease('job_b', 60_000)).toBe(true);
  });
});

describe('storage backend selection', () => {
  const original = { ...env };
  beforeEach(() => {
    Object.assign(env, original);
    sent.length = 0;
  });
  afterAll(() => Object.assign(env, original));

  async function storage() {
    return import('../src/lib/storage.js');
  }

  it('auto: local when nothing is configured', async () => {
    Object.assign(env, { STORAGE_BACKEND: 'auto', S3_BUCKET: undefined, MEDIA_PUBLIC_BASE_URL: undefined, SUPABASE_URL: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined });
    expect((await storage()).storageBackend()).toBe('local');
  });

  it('auto: prefers s3 over supabase when both are configured', async () => {
    Object.assign(env, {
      STORAGE_BACKEND: 'auto',
      S3_BUCKET: 'b', MEDIA_PUBLIC_BASE_URL: 'https://cdn.example.com',
      SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k',
    });
    expect((await storage()).storageBackend()).toBe('s3');
  });

  it('explicit supabase keeps writing to supabase even when s3 is configured', async () => {
    Object.assign(env, {
      STORAGE_BACKEND: 'supabase',
      S3_BUCKET: 'b', MEDIA_PUBLIC_BASE_URL: 'https://cdn.example.com',
      SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k',
    });
    expect((await storage()).storageBackend()).toBe('supabase');
  });

  it('explicit s3 without its variables fails loudly instead of falling back', async () => {
    Object.assign(env, { STORAGE_BACKEND: 's3', S3_BUCKET: undefined, MEDIA_PUBLIC_BASE_URL: undefined });
    const { storageBackend } = await storage();
    expect(() => storageBackend()).toThrow();
  });

  it('s3 put returns a CDN url and delete recognises urls from both backends', async () => {
    Object.assign(env, {
      STORAGE_BACKEND: 's3',
      S3_BUCKET: 'media-bucket', MEDIA_PUBLIC_BASE_URL: 'https://cdn.example.com/',
      SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k', SUPABASE_STORAGE_BUCKET: 'media',
    });
    const { putObject, deleteObject } = await storage();

    const url = await putObject('abc 1.png', Buffer.from('x'), 'image/png');
    expect(url).toBe('https://cdn.example.com/abc%201.png');
    expect(sent[0]).toMatchObject({ ctor: 'PutObjectCommand', input: { Bucket: 'media-bucket', Key: 'abc 1.png', ContentType: 'image/png' } });

    expect(await deleteObject(url)).toBe(true);
    expect(sent[1]).toMatchObject({ ctor: 'DeleteObjectCommand', input: { Bucket: 'media-bucket', Key: 'abc 1.png' } });

    // A pre-migration Supabase URL is routed to the Supabase delete, not S3.
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));
    expect(await deleteObject('https://x.supabase.co/storage/v1/object/public/media/old.png')).toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://x.supabase.co/storage/v1/object/media/old.png',
      expect.objectContaining({ method: 'DELETE' }),
    );
    fetchSpy.mockRestore();
    expect(sent).toHaveLength(2);

    expect(await deleteObject('https://elsewhere.example.com/foo.png')).toBe(false);
  });
});
