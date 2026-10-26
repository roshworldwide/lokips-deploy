/**
 * Public object storage.
 *
 *   • All public media (feed/profile — every unprefixed putObject — and the
 *     prefixed Web Network analysis uploads): AWS S3 when S3_BUCKET is set,
 *     under PUBLIC_MEDIA_PREFIX for the unprefixed case. A direct bucket
 *     policy 403'd every object in production (Block Public Access / missing
 *     s3:PutBucketPolicy), so reads go through the `/api/v1/media/<key>`
 *     proxy (see "Media proxy" below), which presigns a GET instead of
 *     depending on the bucket being public. Falls back to Supabase Storage
 *     (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) when S3 isn't configured,
 *     then local UPLOAD_DIR served at /uploads/ (dev default).
 *   • Private project files: Supabase Storage, or S3 under PRIVATE_S3_PREFIX,
 *     or local disk — see the "Private objects" section below.
 *
 * Clients accept all three URL shapes — they only prepend the API origin to a
 * relative, `/`-prefixed URL.
 *
 * Supabase talks to the Storage REST API directly with `fetch` rather than
 * @supabase/supabase-js: that SDK bundles a Realtime client which requires a
 * native WebSocket (Node 22+) and fails to construct on Node 20, even though we
 * never use realtime. Two plain HTTP calls need no SDK. S3 signing (SigV4) is
 * genuinely fiddly to hand-roll correctly, so that one path uses the official
 * @aws-sdk/client-s3 instead.
 */
import { existsSync, mkdirSync, createReadStream, statSync } from 'node:fs';
import { readFile, writeFile, unlink, copyFile } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import { resolve } from 'node:path';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  PutBucketLifecycleConfigurationCommand,
  GetBucketLifecycleConfigurationCommand,
  PutBucketPolicyCommand,
  GetBucketPolicyCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../env.js';

export function s3Configured(): boolean {
  return Boolean(env.S3_BUCKET);
}

/**
 * Where feed and profile media live in S3. Production has S3_BUCKET set, so
 * every new upload lands here (checked against the live API 2026-10-16: new
 * clips are `/api/v1/media/media/<id>`). Rows from before the switch (~mid
 * September 2026) still point at Supabase Storage, whose project hostname no
 * longer resolves — those files are unreachable from here. See backend.md.
 *
 * Deliberately a different folder from the AI-analysis uploads
 * (lib/webNetworkMedia.ts's WEB_NETWORK_MEDIA_PREFIX, which S3 expires after
 * 24h and Grok fetches once): the two kinds of "video" share a bucket but
 * nothing else, so no lifecycle or policy rule for one can ever touch the
 * other. Before this prefix existed, feed media landed in the bucket ROOT,
 * which the boot-time public-read policy (scoped to the analysis prefix) did
 * not cover — every image and video uploaded after the switch to S3 returned
 * 403 AccessDenied to the apps. See [ensurePublicReadPolicy] for how those
 * root-level objects are recovered.
 */
export const PUBLIC_MEDIA_PREFIX = 'media';

export function storageConfigured(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

let _s3: S3Client | null = null;
function s3(): S3Client {
  if (!_s3) {
    _s3 = new S3Client({
      region: env.S3_REGION,
      // Falls through to the SDK's default credential chain (env vars, an
      // instance/task role, ~/.aws/credentials) when these are unset.
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
          : undefined,
    });
  }
  return _s3;
}

function s3PublicUrl(key: string): string {
  const base = env.S3_PUBLIC_BASE_URL?.replace(/\/+$/, '');
  if (base) return `${base}/${key}`;
  return `https://${env.S3_BUCKET}.s3.${env.S3_REGION}.amazonaws.com/${key}`;
}

// ─── Media proxy (GET /api/v1/media/<key>) ───────────────────────────────────
//
// The bare `https://bucket.s3.../key` URLs putObject hands out only work if
// the bucket policy in [ensurePublicReadPolicy] actually landed. In production
// it never did (Block Public Access / missing s3:PutBucketPolicy) and every
// feed image and video 403'd the moment storage moved off Supabase. Rather
// than depend on bucket configuration at all, the media already stored on S3
// is addressed through the API: `/api/v1/media/<key>` 302s to a presigned GET
// minted with the same credentials that did the upload. See
// routes/media.routes.ts and the onSend rewrite in server.ts.

/** The direct URL prefix stored by putObject — what the onSend rewrite looks for. */
export function s3DirectBase(): string {
  return s3PublicUrl('');
}

/**
 * Keys the proxy will serve: feed/profile media (`media/<id>`), the root-level
 * uploads from before PUBLIC_MEDIA_PREFIX existed, and the Web Network
 * analysis uploads. `private/` is deliberately not matchable — those objects
 * are only ever reachable through [signPrivateUrl] after a permission check.
 */
export function isPublicMediaKey(key: string): boolean {
  return /^(?:media\/|web-network-uploads\/)?[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(key);
}

/** Short-lived presigned GET for a public-prefix object — the proxy's redirect target. */
export async function signPublicUrl(key: string, ttlSeconds = 3600): Promise<string> {
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }), { expiresIn: ttlSeconds });
}

/**
 * Object ids are minted by the caller from a timestamp + random bytes, so a
 * traversal sequence can't reach here through the upload route. This is the
 * belt to that braces (checklist 4.3): `resolve(dir, id)` on the local-disk
 * path would happily write outside UPLOAD_DIR if a future caller ever passed a
 * name derived from user input, and the failure would be silent.
 */
function assertSafeObjectId(id: string): void {
  if (!/^[A-Za-z0-9._-]+$/.test(id) || id.startsWith('.')) {
    throw new Error(`unsafe storage object id: ${id.slice(0, 64)}`);
  }
}

/** A folder-like grouping within the bucket (e.g. `web-network-uploads`) — same charset as an id, plus `/`. */
function assertSafePrefix(prefix: string): void {
  if (!/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(prefix)) {
    throw new Error(`unsafe storage prefix: ${prefix.slice(0, 64)}`);
  }
}

/** Object key given `id` and an optional folder-like `prefix`. */
function objectKey(id: string, prefix?: string): string {
  assertSafeObjectId(id);
  if (!prefix) return id;
  assertSafePrefix(prefix);
  return `${prefix}/${id}`;
}

/**
 * Store bytes under `id` (optionally namespaced by `prefix`, e.g. the Web
 * Network media uploads' `web-network-uploads` folder); returns the URL to
 * persist and serve — an absolute public URL for S3/Supabase, or a relative
 * `/uploads/<key>` for local disk.
 */
export async function putObject(id: string, body: Buffer, contentType: string, opts?: { prefix?: string }): Promise<string> {
  // Unprefixed (feed/profile) uploads go under PUBLIC_MEDIA_PREFIX so they
  // share the same S3 folder — and the same public-read policy / proxy path
  // — as the legacy S3-period rows. See the file header.
  if (s3Configured()) {
    const key = objectKey(id, opts?.prefix ?? PUBLIC_MEDIA_PREFIX);
    await s3().send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType || 'application/octet-stream',
      }),
    );
    return s3PublicUrl(key);
  }

  const key = objectKey(id, opts?.prefix);
  if (storageConfigured()) {
    const base = env.SUPABASE_URL!.replace(/\/+$/, '');
    const apiKey = env.SUPABASE_SERVICE_ROLE_KEY!;
    const bucket = env.SUPABASE_STORAGE_BUCKET;
    const path = key.split('/').map(encodeURIComponent).join('/');

    const res = await fetch(`${base}/storage/v1/object/${bucket}/${path}`, {
      method: 'POST',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': contentType || 'application/octet-stream',
        'x-upsert': 'false',
      },
      body: new Uint8Array(body),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Supabase Storage upload failed (${res.status}): ${detail.slice(0, 200)}`);
    }
    return `${base}/storage/v1/object/public/${bucket}/${path}`;
  }

  const dir = resolve(process.cwd(), env.UPLOAD_DIR, opts?.prefix ?? '');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  await writeFile(resolve(dir, id), body);
  return `/uploads/${key}`;
}

/**
 * Delete a public object by the URL `putObject` returned. Best-effort and
 * idempotent — an already-gone object is not an error. Used by the Web Network
 * media 24-hour auto-delete job (dev guide §9: "no exceptions") — belt to the
 * S3 bucket lifecycle rule's braces (see [ensureMediaLifecycleRule]): whichever
 * fires first, deletion isn't hostage to the other.
 */
export async function deleteObject(url: string): Promise<void> {
  if (s3Configured() && url.startsWith(s3PublicUrl(''))) {
    const key = decodeURIComponent(new URL(url).pathname.replace(/^\/+/, ''));
    await s3().send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    return;
  }

  if (storageConfigured() && /^https?:\/\//.test(url)) {
    const marker = `/object/public/${env.SUPABASE_STORAGE_BUCKET}/`;
    const at = url.indexOf(marker);
    const key = at === -1 ? url.split('/').pop() : decodeURIComponent(url.slice(at + marker.length));
    if (!key) return;
    const base = env.SUPABASE_URL!.replace(/\/+$/, '');
    const apiKey = env.SUPABASE_SERVICE_ROLE_KEY!;
    const bucket = env.SUPABASE_STORAGE_BUCKET;
    const res = await fetch(`${base}/storage/v1/object/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'DELETE',
      headers: { apikey: apiKey, Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok && res.status !== 404) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Supabase Storage delete failed (${res.status}): ${detail.slice(0, 200)}`);
    }
    return;
  }

  const key = decodeURIComponent(url.replace(/^\/uploads\//, ''));
  const path = resolve(process.cwd(), env.UPLOAD_DIR, key);
  await unlink(path).catch(() => {});
}

/**
 * Ensures the bucket expires everything under `prefix` after `days` — real,
 * bucket-enforced TTL for the Web Network media uploads (dev guide §9), not
 * just our own cron (lib/webNetworkMedia.ts's `runMediaCleanup`, which is the
 * fallback if this never runs or the IAM role can't manage lifecycle rules).
 * Called once at boot; a PutBucketLifecycleConfiguration failure is logged and
 * swallowed — deletion still happens on schedule via the cron path either way.
 *
 * ponytail: replaces the whole rule set with just this one rule if called
 * again with a different prefix/days — fine while this is the only rule this
 * app manages, but would clobber a rule added by hand in the AWS console.
 * Switch to read-merge-write (already have GetBucketLifecycleConfiguration
 * imported for it) if that ever matters.
 */
export async function ensureMediaLifecycleRule(prefix: string, days: number): Promise<void> {
  if (!s3Configured()) return;
  try {
    const existing = await s3()
      .send(new GetBucketLifecycleConfigurationCommand({ Bucket: env.S3_BUCKET }))
      .catch(() => null);
    const already = existing?.Rules?.some(
      (r) => r.ID === MEDIA_LIFECYCLE_RULE_ID && r.Expiration?.Days === days && r.Filter?.Prefix === `${prefix}/`,
    );
    if (already) return;

    await s3().send(
      new PutBucketLifecycleConfigurationCommand({
        Bucket: env.S3_BUCKET,
        LifecycleConfiguration: {
          Rules: [
            {
              ID: MEDIA_LIFECYCLE_RULE_ID,
              Status: 'Enabled',
              Filter: { Prefix: `${prefix}/` },
              Expiration: { Days: days },
            },
          ],
        },
      }),
    );
  } catch (err) {
    console.error(
      '[storage] could not set the S3 lifecycle rule (needs s3:GetLifecycleConfiguration/PutLifecycleConfiguration) — ' +
        'the media cleanup cron is still the deletion path:',
      err instanceof Error ? err.message : err,
    );
  }
}

const MEDIA_LIFECYCLE_RULE_ID = 'lokips-web-network-media-ttl';

/**
 * A bucket policy statement can allow a prefix, but not "everything except
 * `private/`" — so the feed media that landed in the bucket root before
 * PUBLIC_MEDIA_PREFIX existed can only be made readable by naming each object.
 * They are a closed set (uploads between the switch to S3 and this deploy),
 * so that is what [ensurePublicReadPolicy] does. ponytail: a bucket policy is
 * capped at 20 KB (~250 object ARNs); past this limit the remainder is logged
 * and left 403 — copy them under PUBLIC_MEDIA_PREFIX and rewrite the stored
 * URLs if that ever happens.
 */
const LEGACY_ROOT_OBJECT_LIMIT = 200;

async function legacyRootObjectKeys(): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const page = await s3().send(
      new ListObjectsV2Command({ Bucket: env.S3_BUCKET, Delimiter: '/', ContinuationToken: token }),
    );
    for (const o of page.Contents ?? []) {
      // Delimiter already excludes folders; the charset check keeps a key
      // that could not have come from putObject out of the policy document.
      if (o.Key && !o.Key.includes('/') && /^[A-Za-z0-9._-]+$/.test(o.Key)) keys.push(o.Key);
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token && keys.length <= LEGACY_ROOT_OBJECT_LIMIT);
  if (keys.length > LEGACY_ROOT_OBJECT_LIMIT) {
    console.error(
      `[storage] ${keys.length} legacy root-level objects exceed the ${LEGACY_ROOT_OBJECT_LIMIT} the bucket policy can list; ` +
        `the rest stay unreadable — migrate them under "${PUBLIC_MEDIA_PREFIX}/".`,
    );
    return keys.slice(0, LEGACY_ROOT_OBJECT_LIMIT);
  }
  return keys.sort();
}

/**
 * `putObject` hands out a plain `https://bucket.s3.../key` URL (checklist:
 * "Public object storage") that the apps, the web client and Grok fetch
 * directly — so every public prefix needs a public-read bucket policy, or
 * every download 403s even though the upload itself succeeded. AWS buckets
 * default to no public policy, so this has to be provisioned, same as the
 * lifecycle rule above. Fire-and-forget at boot; a failure here (e.g. Block
 * Public Access still on, or the IAM role lacks s3:PutBucketPolicy) is logged,
 * not thrown — someone has to fix the bucket by hand, but the app still starts.
 *
 * One statement (Sid LokipsPublicReadMedia) is owned by this function and
 * rewritten whenever its resource list drifts from what is wanted: the given
 * prefixes plus the legacy root-level objects (see [legacyRootObjectKeys]).
 * `private/` is never in that list — it is read only through presigned URLs.
 */
export async function ensurePublicReadPolicy(prefixes: string[]): Promise<void> {
  if (!s3Configured()) return;
  const sid = 'LokipsPublicReadMedia';
  const bucketArn = `arn:aws:s3:::${env.S3_BUCKET}`;
  const shown = prefixes.map((p) => `"${p}/*"`).join(', ');
  try {
    const legacy = await legacyRootObjectKeys().catch((err: unknown) => {
      console.error(
        '[storage] could not list legacy root-level objects (needs s3:ListBucket); prefixes only:',
        err instanceof Error ? err.message : err,
      );
      return [] as string[];
    });
    const wanted = [...prefixes.map((p) => `${bucketArn}/${p}/*`), ...legacy.map((k) => `${bucketArn}/${k}`)];

    const existing = await s3()
      .send(new GetBucketPolicyCommand({ Bucket: env.S3_BUCKET }))
      .catch(() => null);
    const policy = existing?.Policy ? (JSON.parse(existing.Policy) as { Statement?: unknown[] }) : { Statement: [] };
    const statements = (Array.isArray(policy.Statement) ? policy.Statement : []).filter(
      (s): s is Record<string, unknown> => typeof s === 'object' && s !== null,
    );
    const current = statements.find((s) => s.Sid === sid);
    const currentResources = ([] as unknown[]).concat(current?.Resource ?? []).map(String).sort();
    if (current && currentResources.join(' ') === [...wanted].sort().join(' ')) return;

    const next = statements.filter((s) => s.Sid !== sid);
    next.push({ Sid: sid, Effect: 'Allow', Principal: '*', Action: 's3:GetObject', Resource: wanted });
    await s3().send(
      new PutBucketPolicyCommand({
        Bucket: env.S3_BUCKET,
        Policy: JSON.stringify({ Version: '2012-10-17', Statement: next }),
      }),
    );
    console.log(
      `[storage] public-read bucket policy set for ${shown}` +
        (legacy.length ? ` + ${legacy.length} legacy root-level object(s)` : ''),
    );
  } catch (err) {
    console.error(
      `[storage] could not set the public-read bucket policy for ${shown} ` +
        '(needs s3:GetBucketPolicy/s3:PutBucketPolicy, and "Block Public Access" must allow bucket policies) — ' +
        'feed media, avatars and Grok media analysis downloads will 403 until this is fixed:',
      err instanceof Error ? err.message : err,
    );
  }
}

// ─── Private objects (checklist 4.4: Private File Access) ────────────────────
//
// Project-library files are NOT public. A public URL is a permanent, guessable-
// enough capability that survives losing collaborator access, so these objects
// live in a bucket with public reads off (or, locally, in a directory the
// `/uploads` static mount does not serve) and are only ever handed out as
// short-lived signed URLs by an endpoint that re-checks permission first.
//
// The value persisted in the database is the sentinel `private:<id>` rather
// than a URL, so nothing can accidentally serialise a fetchable link: every
// read has to go through `signPrivateUrl` / `readPrivateObject`.

const PRIVATE_PREFIX = 'private:';

/**
 * S3 key prefix for private objects — kept out of every path
 * [ensurePublicReadPolicy] is ever called with, so these objects stay
 * unreadable by a bare `https://bucket.s3.../key` URL. The only way out is a
 * short-lived [signPrivateUrl] presigned GET.
 */
const PRIVATE_S3_PREFIX = 'private';

/** Local directory for private objects — deliberately NOT under the static root. */
function privateDir(): string {
  return resolve(process.cwd(), env.UPLOAD_DIR, '.private');
}

export function isPrivateRef(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(PRIVATE_PREFIX);
}

export function privateRefId(value: string): string {
  return value.slice(PRIVATE_PREFIX.length);
}

/** Store bytes privately; returns the `private:<id>` reference to persist. */
export async function putPrivateObject(id: string, body: Buffer, contentType: string): Promise<string> {
  assertSafeObjectId(id);
  if (storageConfigured()) {
    const base = env.SUPABASE_URL!.replace(/\/+$/, '');
    const key = env.SUPABASE_SERVICE_ROLE_KEY!;
    const bucket = env.SUPABASE_STORAGE_PRIVATE_BUCKET;
    const res = await fetch(`${base}/storage/v1/object/${bucket}/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': contentType || 'application/octet-stream',
        'x-upsert': 'false',
      },
      body: new Uint8Array(body),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Supabase Storage private upload failed (${res.status}): ${detail.slice(0, 200)}`);
    }
    return `${PRIVATE_PREFIX}${id}`;
  }

  const dir = privateDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  await writeFile(resolve(dir, id), body);
  return `${PRIVATE_PREFIX}${id}`;
}

/**
 * A time-limited URL for a private object, or null when the object lives on
 * local disk (the caller then streams it with `readPrivateObject`).
 */
export async function signPrivateUrl(id: string, ttlSeconds = 300): Promise<string | null> {
  assertSafeObjectId(id);
  // A copy on this server's disk is streamed by the caller instead. That is
  // where putPrivateObject keeps files when Supabase isn't configured —
  // including the EC2 stack, where S3 IS configured, so signing an S3 URL for
  // it would hand out a link to nothing.
  if (existsSync(resolve(privateDir(), id))) return null;
  const signS3 = () =>
    getSignedUrl(s3(), new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: `${PRIVATE_S3_PREFIX}/${id}` }), {
      expiresIn: ttlSeconds,
    });
  if (!storageConfigured()) return s3Configured() ? signS3() : null;
  const base = env.SUPABASE_URL!.replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY!;
  const bucket = env.SUPABASE_STORAGE_PRIVATE_BUCKET;
  const res = await fetch(`${base}/storage/v1/object/sign/${bucket}/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: ttlSeconds }),
  });
  // A `private:<id>` ref carries no store marker, so a file uploaded while S3
  // was the private store isn't in Supabase — fall through to S3 for it.
  if ((res.status === 404 || res.status === 400) && s3Configured()) return signS3();
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Supabase Storage sign failed (${res.status}): ${detail.slice(0, 200)}`);
  }
  const { signedURL } = (await res.json()) as { signedURL: string };
  return `${base}/storage/v1${signedURL}`;
}

/** Deletes a private object by the `private:<id>` reference [putPrivateObject] returned. Best-effort. */
export async function deletePrivateObject(ref: string): Promise<void> {
  if (!isPrivateRef(ref)) return;
  const id = privateRefId(ref);
  assertSafeObjectId(id);

  // The ref doesn't say which store holds it (see signPrivateUrl) — try both.
  if (s3Configured()) {
    await s3().send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: `${PRIVATE_S3_PREFIX}/${id}` })).catch(() => {});
  }
  if (storageConfigured()) {
    const base = env.SUPABASE_URL!.replace(/\/+$/, '');
    const key = env.SUPABASE_SERVICE_ROLE_KEY!;
    const bucket = env.SUPABASE_STORAGE_PRIVATE_BUCKET;
    await fetch(`${base}/storage/v1/object/${bucket}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    }).catch(() => {});
  }
  if (s3Configured() || storageConfigured()) return;

  await unlink(resolve(privateDir(), id)).catch(() => {});
}

/** Read a locally-stored private object. Null when it isn't on this disk. */
export async function readPrivateObject(id: string): Promise<Buffer | null> {
  assertSafeObjectId(id);
  const path = resolve(privateDir(), id);
  if (!existsSync(path)) return null;
  return readFile(path);
}

// ─── From a file on disk (message uploads) ───────────────────────────────────
//
// A message upload (POST /messages/uploads → signed PUT) can be a 200 MB video,
// so it is spooled to a temp file and sent from there: to S3 as a stream, to
// local disk as a copy. Only the Supabase fallback reads it into memory.

/**
 * Store the file at `path` under `id`. `visibility: 'public'` behaves like
 * putObject (returns the URL to serve); `'private'` like putPrivateObject
 * (returns `private:<id>`, readable only through openPrivateObject).
 */
export async function putFile(
  id: string,
  path: string,
  contentType: string,
  visibility: 'public' | 'private',
): Promise<string> {
  assertSafeObjectId(id);
  const type = contentType || 'application/octet-stream';
  if (s3Configured() && (visibility === 'public' || !storageConfigured())) {
    const key = visibility === 'public' ? objectKey(id, PUBLIC_MEDIA_PREFIX) : `${PRIVATE_S3_PREFIX}/${id}`;
    await s3().send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: key,
        Body: createReadStream(path),
        ContentLength: statSync(path).size,
        ContentType: type,
      }),
    );
    return visibility === 'public' ? s3PublicUrl(key) : `${PRIVATE_PREFIX}${id}`;
  }
  if (storageConfigured()) {
    const body = await readFile(path);
    return visibility === 'public' ? putObject(id, body, type) : putPrivateObject(id, body, type);
  }
  const dir = visibility === 'public' ? resolve(process.cwd(), env.UPLOAD_DIR) : privateDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  await copyFile(path, resolve(dir, id));
  return visibility === 'public' ? `/uploads/${id}` : `${PRIVATE_PREFIX}${id}`;
}

/**
 * A readable stream of a private object, for endpoints that check permission
 * and then send the bytes themselves (message voice notes and files). Null
 * when the object can't be found.
 */
export async function openPrivateObject(ref: string): Promise<{ stream: Readable; length: number | null } | null> {
  if (!isPrivateRef(ref)) return null;
  const id = privateRefId(ref);
  assertSafeObjectId(id);
  const local = resolve(privateDir(), id);
  if (existsSync(local)) return { stream: createReadStream(local), length: statSync(local).size };
  if (s3Configured()) {
    try {
      const out = await s3().send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: `${PRIVATE_S3_PREFIX}/${id}` }));
      if (out.Body) return { stream: out.Body as Readable, length: out.ContentLength ?? null };
    } catch {
      /* fall through to Supabase */
    }
  }
  if (storageConfigured()) {
    const url = await signPrivateUrl(id, 60).catch(() => null);
    if (!url) return null;
    const res = await fetch(url);
    if (!res.ok || !res.body) return null;
    const { Readable: NodeReadable } = await import('node:stream');
    const len = Number(res.headers.get('content-length'));
    return {
      stream: NodeReadable.fromWeb(res.body as never),
      length: Number.isFinite(len) && len > 0 ? len : null,
    };
  }
  return null;
}
