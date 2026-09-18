import { existsSync, mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { env } from '../env.js';
import { AppError } from './errors.js';

export function storageConfigured(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function putObject(id: string, body: Buffer, contentType: string): Promise<string> {
  if (storageConfigured()) {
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
    return `${base}/storage/v1/object/public/${bucket}/${path}`;
  }

  const dir = resolve(process.cwd(), env.UPLOAD_DIR);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  await writeFile(resolve(dir, id), body);
  return `/uploads/${id}`;
}

export async function deleteObject(url: string): Promise<boolean> {
  try {
    if (storageConfigured() && url.startsWith('http')) {
      const base = env.SUPABASE_URL!.replace(/\/+$/, '');
      const bucket = env.SUPABASE_STORAGE_BUCKET;
      const marker = `/storage/v1/object/public/${bucket}/`;
      const at = url.indexOf(marker);
      if (at < 0) return false;
      const path = url.slice(at + marker.length);
      const res = await fetch(`${base}/storage/v1/object/${bucket}/${path}`, {
        method: 'DELETE',
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY!}`,
        },
      });
      return res.ok;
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

export async function ensureStorageBucketLimit(): Promise<void> {
  if (!storageConfigured()) return;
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
