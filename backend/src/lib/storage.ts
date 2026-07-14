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
