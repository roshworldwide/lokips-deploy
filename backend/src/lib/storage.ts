/**
 * Media storage. Uploads go to Supabase Storage when SUPABASE_URL +
 * SUPABASE_SERVICE_ROLE_KEY are configured (returning an absolute public URL);
 * otherwise they fall back to the local UPLOAD_DIR served at /uploads/
 * (returning a relative URL). Clients accept both — they only prepend the API
 * origin to relative, `/`-prefixed URLs.
 *
 * This talks to the Storage REST API directly with `fetch` rather than using
 * @supabase/supabase-js: that SDK bundles a Realtime client which requires a
 * native WebSocket (Node 22+) and fails to construct on Node 20, even though we
 * never use realtime. Two plain HTTP calls need no SDK.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { env } from '../env.js';

export function storageConfigured(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

/**
 * Store bytes under `id`; returns the URL to persist and serve — an absolute
 * public URL for Supabase Storage, or a relative `/uploads/<id>` for local disk.
 */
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
      throw new Error(`Supabase Storage upload failed (${res.status}): ${detail.slice(0, 200)}`);
    }
    return `${base}/storage/v1/object/public/${bucket}/${path}`;
  }

  const dir = resolve(process.cwd(), env.UPLOAD_DIR);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  await writeFile(resolve(dir, id), body);
  return `/uploads/${id}`;
}

/**
 * Delete a previously stored object, given the URL `putObject` returned.
 *
 * Resumes are full of personal data and the bucket is public, so "Remove
 * resume" has to remove the FILE, not just the row that points at it — until
 * this existed, a deleted resume stayed fetchable at its original URL forever.
 *
 * Best-effort by design: a storage hiccup must not fail the user's delete, and
 * an object that is already gone is a success.
 */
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
    // Local disk fallback (`/uploads/<id>`).
    if (url.startsWith('/uploads/')) {
      const { unlink } = await import('node:fs/promises');
      const { resolve, basename } = await import('node:path');
      await unlink(resolve(process.cwd(), env.UPLOAD_DIR, basename(url)));
      return true;
    }
  } catch {
    // Already gone, or storage is unreachable — the caller still proceeds.
  }
  return false;
}
