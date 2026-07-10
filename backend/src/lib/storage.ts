/**
 * Media storage. Uploads go to Supabase Storage when SUPABASE_URL +
 * SUPABASE_SERVICE_ROLE_KEY are configured (returning an absolute public URL);
 * otherwise they fall back to the local UPLOAD_DIR served at /uploads/
 * (returning a relative URL). Clients accept both — they only prepend the API
 * origin to relative, `/`-prefixed URLs.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { existsSync, mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { env } from '../env.js';

let _client: SupabaseClient | null | undefined;

function client(): SupabaseClient | null {
  if (_client !== undefined) return _client;
  _client =
    env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
      ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
          auth: { persistSession: false },
        })
      : null;
  return _client;
}

export function storageConfigured(): boolean {
  return client() !== null;
}

/**
 * Store bytes under `id`; returns the URL to persist and serve — an absolute
 * public URL for Supabase Storage, or a relative `/uploads/<id>` for local disk.
 */
export async function putObject(id: string, body: Buffer, contentType: string): Promise<string> {
  const sb = client();
  if (sb) {
    const bucket = env.SUPABASE_STORAGE_BUCKET;
    const { error } = await sb.storage.from(bucket).upload(id, body, { contentType, upsert: false });
    if (error) throw error;
    return sb.storage.from(bucket).getPublicUrl(id).data.publicUrl;
  }
  const dir = resolve(process.cwd(), env.UPLOAD_DIR);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  await writeFile(resolve(dir, id), body);
  return `/uploads/${id}`;
}
