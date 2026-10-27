import { existsSync, mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { env } from '../env.js';
import { AppError } from './errors.js';

export type StorageBackend = 'supabase' | 's3' | 'local';

function supabaseConfigured(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

function s3Configured(): boolean {
  return Boolean(env.S3_BUCKET && env.MEDIA_PUBLIC_BASE_URL);
}

/** Which backend `putObject` will write to. Resolved once from env. */
export function storageBackend(): StorageBackend {
  switch (env.STORAGE_BACKEND) {
    case 's3':
      if (!s3Configured()) throw new Error('STORAGE_BACKEND=s3 needs S3_BUCKET and MEDIA_PUBLIC_BASE_URL');
      return 's3';
    case 'supabase':
      if (!supabaseConfigured()) throw new Error('STORAGE_BACKEND=supabase needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
      return 'supabase';
    case 'local':
      return 'local';
    default:
      if (s3Configured()) return 's3';
      if (supabaseConfigured()) return 'supabase';
      return 'local';
  }
}

/** True when uploads go to a remote object store (Supabase or S3) rather than local disk. */
export function storageConfigured(): boolean {
  return storageBackend() !== 'local';
}

function supabasePublicBase(): string {
  return `${env.SUPABASE_URL!.replace(/\/+$/, '')}/storage/v1/object/public/${env.SUPABASE_STORAGE_BUCKET}/`;
}

function s3PublicBase(): string {
  return `${env.MEDIA_PUBLIC_BASE_URL!.replace(/\/+$/, '')}/`;
}

// ---------- S3 ----------
// The SDK is loaded lazily so deployments that still use Supabase Storage do
// not pay its startup cost, and so the module keeps importing cleanly in tests.

type S3Module = typeof import('@aws-sdk/client-s3');
let _s3: { mod: S3Module; client: InstanceType<S3Module['S3Client']> } | null = null;

async function s3(): Promise<NonNullable<typeof _s3>> {
  if (!_s3) {
    const mod = await import('@aws-sdk/client-s3');
    // Credentials come from the ECS task role (or the standard env/profile chain locally).
    const client = new mod.S3Client({ region: env.AWS_REGION });
    _s3 = { mod, client };
  }
  return _s3;
}

async function putS3(id: string, body: Buffer, contentType: string): Promise<string> {
  const { mod, client } = await s3();
  try {
    await client.send(
      new mod.PutObjectCommand({
        Bucket: env.S3_BUCKET!,
        Key: id,
        Body: body,
        ContentType: contentType || 'application/octet-stream',
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  } catch (err) {
    console.error('[storage] S3 upload failed', err instanceof Error ? err.message : err);
    throw new AppError(502, 'UploadFailed', 'Upload failed. Please try again in a moment.');
  }
  return `${s3PublicBase()}${encodeURIComponent(id)}`;
}

async function deleteS3(key: string): Promise<boolean> {
  const { mod, client } = await s3();
  await client.send(new mod.DeleteObjectCommand({ Bucket: env.S3_BUCKET!, Key: decodeURIComponent(key) }));
  return true;
}

// ---------- Supabase Storage ----------

async function putSupabase(id: string, body: Buffer, contentType: string): Promise<string> {
  const base = env.SUPABASE_URL!.replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY!;
  const bucket = env.SUPABASE_STORAGE_BUCKET;
  const path = encodeURIComponent(id);

  const res = await fetch(`${base}/storage/v1/object/${bucket}/${path}`, {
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
    if (res.status === 413 || /EntityTooLarge|Payload too large|maximum allowed size/i.test(detail)) {
      console.error(
        `[storage] bucket rejected object as too large: ${body.length} bytes ` +
        `(${(body.length / (1024 * 1024)).toFixed(2)} MB)`,
      );
      throw new AppError(
        413,
        'PayloadTooLarge',
        'This video is too large to upload. Please choose a shorter clip and try again.',
      );
    }
    console.error('[storage] Supabase upload failed', res.status, detail.slice(0, 300));
    throw new AppError(502, 'UploadFailed', 'Upload failed. Please try again in a moment.');
  }
  return `${supabasePublicBase()}${path}`;
}

async function deleteSupabase(path: string): Promise<boolean> {
  const base = env.SUPABASE_URL!.replace(/\/+$/, '');
  const bucket = env.SUPABASE_STORAGE_BUCKET;
  const res = await fetch(`${base}/storage/v1/object/${bucket}/${path}`, {
    method: 'DELETE',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY!}`,
    },
  });
  return res.ok;
}

// ---------- public API ----------

export async function putObject(id: string, body: Buffer, contentType: string): Promise<string> {
  switch (storageBackend()) {
    case 's3':
      return putS3(id, body, contentType);
    case 'supabase':
      return putSupabase(id, body, contentType);
    default: {
      const dir = resolve(process.cwd(), env.UPLOAD_DIR);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      await writeFile(resolve(dir, id), body);
      return `/uploads/${id}`;
    }
  }
}

/**
 * Deletes the object behind a stored URL. Recognises URLs from every backend
 * that is configured, not just the active one, so objects uploaded before a
 * backend switch can still be removed (and the reverse after a rollback).
 */
export async function deleteObject(url: string): Promise<boolean> {
  try {
    if (url.startsWith('http')) {
      if (s3Configured() && url.startsWith(s3PublicBase())) {
        return await deleteS3(url.slice(s3PublicBase().length));
      }
      if (supabaseConfigured() && url.startsWith(supabasePublicBase())) {
        return await deleteSupabase(url.slice(supabasePublicBase().length));
      }
      return false;
    }
    if (url.startsWith('/uploads/')) {
      const { unlink } = await import('node:fs/promises');
      const { resolve, basename } = await import('node:path');
      await unlink(resolve(process.cwd(), env.UPLOAD_DIR, basename(url)));
      return true;
    }
  } catch {
  }
  return false;
}


const APP_MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/** Supabase-only: the bucket has its own size cap that must be at least the app's. S3 has no such cap. */
export async function ensureStorageBucketLimit(): Promise<void> {
  if (storageBackend() !== 'supabase') return;
  const base = env.SUPABASE_URL!.replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY!;
  const bucket = env.SUPABASE_STORAGE_BUCKET;
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  try {
    const res = await fetch(`${base}/storage/v1/bucket/${bucket}`, { headers });
    if (!res.ok) {
      console.error('[storage] could not read bucket config', res.status);
      return;
    }
    const cfg = (await res.json()) as {
      id: string; name: string; public?: boolean;
      file_size_limit?: number | null; allowed_mime_types?: string[] | null;
    };
    const current = cfg.file_size_limit ?? 0;
    if (current >= APP_MAX_UPLOAD_BYTES) return;
    const upd = await fetch(`${base}/storage/v1/bucket/${bucket}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        id: cfg.id,
        name: cfg.name,
        public: cfg.public ?? true,
        file_size_limit: APP_MAX_UPLOAD_BYTES,
        allowed_mime_types: cfg.allowed_mime_types ?? null,
      }),
    });
    if (upd.ok) {
      console.log(`[storage] raised bucket file_size_limit ${current} -> ${APP_MAX_UPLOAD_BYTES}`);
    } else {
      console.error('[storage] failed to raise bucket file_size_limit', upd.status, (await upd.text()).slice(0, 200));
    }
  } catch (err) {
    console.error('[storage] ensureStorageBucketLimit error', err instanceof Error ? err.message : err);
  }
}
