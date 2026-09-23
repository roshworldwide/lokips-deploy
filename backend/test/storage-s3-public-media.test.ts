import { describe, it, expect, vi, beforeEach } from 'vitest';

// Feed media vs AI-analysis media in the one S3 bucket. Guards the regression
// where post uploads landed in the bucket ROOT (no policy → 403 in the apps)
// while only `web-network-uploads/` was made readable at boot.

const h = vi.hoisted(() => ({
  sent: [] as Array<{ kind: string; input: Record<string, unknown> }>,
  rootKeys: [] as string[],
  existingPolicy: null as null | Record<string, unknown>,
}));

vi.mock('@aws-sdk/client-s3', () => {
  const cmd = (kind: string) =>
    class {
      kind = kind;
      constructor(public input: Record<string, unknown>) {}
    };
  class S3Client {
    async send(c: { kind: string; input: Record<string, unknown> }) {
      h.sent.push({ kind: c.kind, input: c.input });
      switch (c.kind) {
        case 'ListObjectsV2':
          return {
            Contents: [...h.rootKeys, 'private/should_never_be_listed.zip', 'media/x.jpg'].map((Key) => ({ Key })),
            IsTruncated: false,
          };
        case 'GetBucketPolicy':
          if (!h.existingPolicy) throw new Error('NoSuchBucketPolicy');
          return { Policy: JSON.stringify(h.existingPolicy) };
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
    PutBucketLifecycleConfigurationCommand: cmd('PutBucketLifecycleConfiguration'),
    GetBucketLifecycleConfigurationCommand: cmd('GetBucketLifecycleConfiguration'),
    PutBucketPolicyCommand: cmd('PutBucketPolicy'),
    GetBucketPolicyCommand: cmd('GetBucketPolicy'),
    ListObjectsV2Command: cmd('ListObjectsV2'),
  };
});

vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: async () => 'https://signed.example/x' }));

vi.mock('../src/env.js', () => ({
  env: {
    S3_BUCKET: 'lokips-media',
    S3_REGION: 'ap-south-1',
    UPLOAD_DIR: './uploads',
    SUPABASE_STORAGE_BUCKET: 'media',
    SUPABASE_STORAGE_PRIVATE_BUCKET: 'private',
  },
}));

const { putObject, ensurePublicReadPolicy, PUBLIC_MEDIA_PREFIX, isPublicMediaKey, signPublicUrl } = await import('../src/lib/storage.js');
const arn = (k: string) => `arn:aws:s3:::lokips-media/${k}`;
const lokipsStatement = () => {
  const put = h.sent.find((s) => s.kind === 'PutBucketPolicy');
  if (!put) return null;
  const policy = JSON.parse(put.input.Policy as string) as { Statement: Array<Record<string, unknown>> };
  return { policy, mine: policy.Statement.find((s) => s.Sid === 'LokipsPublicReadMedia') };
};

beforeEach(() => {
  h.sent.length = 0;
  h.rootKeys = [];
  h.existingPolicy = null;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('S3: feed media is separate from AI-analysis media', () => {
  it('an unprefixed (feed/profile) upload never touches S3 — Supabase/local only (client 2026-09-21)', async () => {
    const url = await putObject('mu30ma2y_b3b8f695c8f8.mp4', Buffer.from('x'), 'video/mp4');
    expect(h.sent.some((s) => s.kind === 'PutObject')).toBe(false);
    expect(url).toBe('/uploads/mu30ma2y_b3b8f695c8f8.mp4'); // no SUPABASE_URL in this env → local disk
    expect(PUBLIC_MEDIA_PREFIX).toBe('media'); // legacy S3 folder the proxy still serves
  });

  it('an AI-analysis upload keeps its own prefix (the one S3 expires after 24h)', async () => {
    await putObject('wn_ab12_c3d4.mp4', Buffer.from('x'), 'video/mp4', { prefix: 'web-network-uploads' });
    expect(h.sent.find((s) => s.kind === 'PutObject')!.input.Key).toBe('web-network-uploads/wn_ab12_c3d4.mp4');
  });

  it('boot policy: both prefixes + the legacy root-level objects, private/ never, other statements kept', async () => {
    h.rootKeys = ['mu2zdutz_6a1e23ca1478.jpg', 'mu30ma2y_b3b8f695c8f8.mp4'];
    h.existingPolicy = {
      Version: '2012-10-17',
      Statement: [
        { Sid: 'SomeoneElses', Effect: 'Deny', Principal: '*', Action: 's3:*', Resource: arn('*'), Condition: {} },
        // The pre-fix statement: analysis prefix only.
        { Sid: 'LokipsPublicReadMedia', Effect: 'Allow', Principal: '*', Action: 's3:GetObject', Resource: arn('web-network-uploads/*') },
      ],
    };
    await ensurePublicReadPolicy(['media', 'web-network-uploads']);

    const { policy, mine } = lokipsStatement()!;
    expect(policy.Statement.map((s) => s.Sid)).toEqual(['SomeoneElses', 'LokipsPublicReadMedia']);
    expect(mine!.Resource).toEqual([
      arn('media/*'),
      arn('web-network-uploads/*'),
      arn('mu2zdutz_6a1e23ca1478.jpg'),
      arn('mu30ma2y_b3b8f695c8f8.mp4'),
    ]);
    expect(JSON.stringify(mine)).not.toContain('private');
  });

  it('is idempotent: an up-to-date statement is not rewritten on every boot', async () => {
    h.rootKeys = ['a_b.jpg'];
    h.existingPolicy = {
      Version: '2012-10-17',
      Statement: [
        {
          Sid: 'LokipsPublicReadMedia',
          Effect: 'Allow',
          Principal: '*',
          Action: 's3:GetObject',
          Resource: [arn('media/*'), arn('web-network-uploads/*'), arn('a_b.jpg')],
        },
      ],
    };
    await ensurePublicReadPolicy(['media', 'web-network-uploads']);
    expect(h.sent.some((s) => s.kind === 'PutBucketPolicy')).toBe(false);
  });

  it('still opens the prefixes when the bucket cannot be listed (no s3:ListBucket)', async () => {
    const original = h.rootKeys;
    h.rootKeys = null as unknown as string[]; // makes the mocked ListObjectsV2 throw
    await ensurePublicReadPolicy(['media', 'web-network-uploads']);
    h.rootKeys = original;
    expect(lokipsStatement()!.mine!.Resource).toEqual([arn('media/*'), arn('web-network-uploads/*')]);
  });
});

describe('S3: media proxy (GET /api/v1/media/<key>)', () => {
  it('serves feed media, legacy root uploads and analysis uploads — never private/ or traversal', () => {
    expect(isPublicMediaKey('media/mu30ma2y_b3b8f695c8f8.mp4')).toBe(true);
    expect(isPublicMediaKey('mu2zdutz_6a1e23ca1478.jpg')).toBe(true);
    expect(isPublicMediaKey('web-network-uploads/wn_ab_cd.mp4')).toBe(true);
    expect(isPublicMediaKey('private/secret.zip')).toBe(false);
    expect(isPublicMediaKey('media/../private/secret.zip')).toBe(false);
    expect(isPublicMediaKey('media/.hidden')).toBe(false);
    expect(isPublicMediaKey('')).toBe(false);
  });

  it('redirect target is a presigned GET on the bucket object', async () => {
    await expect(signPublicUrl('media/a.jpg')).resolves.toBe('https://signed.example/x');
  });
});
