import type { FastifyPluginAsync } from 'fastify';
import type { MultipartFile } from '@fastify/multipart';
import { extname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { requireUser } from '../auth/middleware.js';
import { BadRequest } from '../lib/errors.js';
import { putObject, putPrivateObject } from '../lib/storage.js';
import { scanArchive } from '../lib/archiveScan.js';
import { sanitizeFilename } from '../lib/filenames.js';
import { imageSize } from '../lib/imageSize.js';

const ALLOWED_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg',
  '.mp4', '.webm', '.mov',
  '.pdf', '.txt', '.md', '.csv',
  // Web Network project libraries (client 2026-08-01): the publish and
  // version-upload flows advertise these, but the route rejected them all —
  // every project-file upload died here with "disallowed file type".
  '.zip', '.rar', '.7z', '.tar', '.gz', '.tgz',
  '.js', '.ts', '.jsx', '.tsx', '.py', '.java', '.cpp', '.c', '.h',
  '.html', '.css', '.json', '.ipynb',
]);

// The largest file this route takes: a post video (the iOS composer allows
// 200 MB from builds 51+, the same as a drop). Set per request, above the
// 50 MB multipart default in server.ts; every other type has its own, smaller
// ceiling below, enforced while the bytes stream in.
const UPLOAD_MAX_BYTES = 200 * 1024 * 1024;

/**
 * Per-type size ceilings (checklist 4.2). One blanket cap (the video budget)
 * once let a 50 MB "avatar" through. These are counted against the real bytes
 * as they arrive, so a lying Content-Length changes nothing.
 */
const MAX_BYTES_BY_EXT: Record<string, number> = {
  '.png': 10 * 1024 * 1024,
  '.jpg': 10 * 1024 * 1024,
  '.jpeg': 10 * 1024 * 1024,
  '.gif': 10 * 1024 * 1024,
  '.webp': 10 * 1024 * 1024,
  '.svg': 2 * 1024 * 1024,
  '.mp4': 200 * 1024 * 1024,
  '.webm': 200 * 1024 * 1024,
  '.mov': 200 * 1024 * 1024,
  '.pdf': 20 * 1024 * 1024,
};

/** Documents, source files and archives — generous, but not video-sized. */
const DEFAULT_MAX_BYTES = 25 * 1024 * 1024;

/**
 * Extensions that may keep a renderable content type. Everything else is stored
 * as application/octet-stream so it downloads instead of executing.
 *
 * The static-file hardening in server.ts only covers the LOCAL disk path.
 * Production stores uploads in Supabase Storage, which serves them from its own
 * origin using the content type we hand it at upload time — so without this,
 * an uploaded .html was still served as text/html in production, just on the
 * Supabase origin rather than api.lokips.com. Same class of bug (checklist
 * 4.1), lower blast radius, and it has to be fixed here rather than there.
 */
const INLINE_SAFE_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp',
  '.mp4', '.webm', '.mov',
  '.pdf',
]);

/** The content type actually persisted, ignoring what the client claimed. */
function safeContentType(ext: string, claimed: string | undefined): string {
  return INLINE_SAFE_EXT.has(ext) ? claimed || 'application/octet-stream' : 'application/octet-stream';
}

/**
 * Magic-byte prefixes for the formats we claim to accept as images/video/
 * archives. An extension is a claim by the uploader; this checks the bytes
 * actually match, so `payload.php` renamed to `.png` is rejected rather than
 * stored. Types with no reliable signature (text, source code) are absent —
 * they are stored as octet-stream anyway, so a wrong guess costs nothing.
 */
const MAGIC: Record<string, (b: Buffer) => boolean> = {
  '.png': (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  '.jpg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.jpeg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.gif': (b) => b.length > 6 && b.subarray(0, 6).toString('latin1').startsWith('GIF8'),
  '.webp': (b) =>
    b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  '.pdf': (b) => b.length > 5 && b.subarray(0, 5).toString('latin1') === '%PDF-',
  // 'PK\x03\x04' (normal), 'PK\x05\x06' (empty archive), 'PK\x07\x08' (spanned).
  '.zip': (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07),
};

/**
 * Reads the optional `visibility` multipart field. Fastify's multipart parser
 * exposes non-file parts on `file.fields`; anything other than the exact string
 * "private" means public, so a malformed value fails safe in the direction that
 * doesn't break existing uploads.
 */
function readVisibility(fields: unknown): 'private' | 'public' {
  const part = (fields as Record<string, { value?: unknown } | undefined> | undefined)?.visibility;
  return part && typeof part.value === 'string' && part.value === 'private' ? 'private' : 'public';
}

/** A positive finite number from a multipart text field, else null. */
function readNumberField(fields: unknown, key: string): number | null {
  const part = (fields as Record<string, { value?: unknown } | undefined> | undefined)?.[key];
  if (!part || typeof part.value !== 'string') return null;
  const n = Number(part.value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

/**
 * Media spec §2: "On upload store width, height, and for video also duration."
 *
 * Images are measured from their own bytes — already in hand, so the honest
 * answer is free and does not depend on trusting the uploader. Video needs a
 * demuxer this deployment does not have (no ffprobe), so its dimensions and
 * duration are taken from the client, which measured them to render the picker
 * preview anyway.
 *
 * Client-supplied values are bounded but never rejected: the spec forbids
 * refusing a file over its shape, so an implausible number degrades to "unknown"
 * and the client falls back to measuring on load, exactly as it does today.
 */
function mediaMeta(buffer: Buffer, fields: unknown): {
  width?: number;
  height?: number;
  duration?: number;
} {
  const probed = imageSize(buffer);
  if (probed) return { width: probed.width, height: probed.height };

  const w = readNumberField(fields, 'width');
  const h = readNumberField(fields, 'height');
  const d = readNumberField(fields, 'duration');
  const out: { width?: number; height?: number; duration?: number } = {};
  // Width and height are only meaningful together — one alone cannot give an
  // aspect, and storing half a pair invites a divide-by-undefined downstream.
  if (w && h && w <= 100_000 && h <= 100_000) {
    out.width = Math.round(w);
    out.height = Math.round(h);
  }
  // 24h is far past any plausible upload and well past the 200MB size ceiling.
  if (d && d <= 86_400) out.duration = d;
  return out;
}

/**
 * The file's bytes, refusing more than `maxBytes` for its type. Past the cap
 * the rest is drained, not kept, so a 200 MB ".jpg" never sits in memory.
 */
async function readCapped(file: MultipartFile, maxBytes: number, ext: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of file.file) {
    size += chunk.length;
    if (size <= maxBytes) chunks.push(chunk as Buffer);
  }
  if (file.file.truncated) throw BadRequest(`file exceeds ${Math.round(UPLOAD_MAX_BYTES / (1024 * 1024))} MB limit`);
  if (size > maxBytes) throw BadRequest(`${ext} files are limited to ${Math.round(maxBytes / (1024 * 1024))} MB`);
  return Buffer.concat(chunks);
}

const routes: FastifyPluginAsync = async (app) => {
  app.post(
    '/',
    { preHandler: requireUser, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req) => {
      if (!req.isMultipart()) throw BadRequest('multipart/form-data expected');
      const file = await req.file({ limits: { fileSize: UPLOAD_MAX_BYTES } });
      if (!file) throw BadRequest('no file uploaded');

      const safeName = sanitizeFilename(file.filename);
      const ext = extname(safeName).toLowerCase();
      if (!ALLOWED_EXT.has(ext)) throw BadRequest(`disallowed file type: ${ext || '(none)'}`);

      const body = await readCapped(file, MAX_BYTES_BY_EXT[ext] ?? DEFAULT_MAX_BYTES, ext);

      const check = MAGIC[ext];
      if (check && !check(body)) throw BadRequest(`file content does not match its ${ext} extension`);

      // Structural inspection of project archives — zip-slip entry names,
      // executables inside the bundle, decompression bombs (checklist 4.5).
      scanArchive(body, ext);

      // The object name is generated here and never contains anything the
      // caller supplied, so the stored path cannot be steered.
      const id = `${Date.now().toString(36)}_${randomBytes(6).toString('hex')}${ext}`;
      const storedType = safeContentType(ext, file.mimetype);

      // `visibility=private` (a multipart field alongside the file) stores the
      // object where nothing can read it without going through an endpoint
      // that checks permission first — see GET /tools/:id/versions/:vid/file.
      // Used by the project-library upload flow (checklist 4.4). Anything else
      // — avatars, banners, post media — stays public, as before.
      if (readVisibility(file.fields) === 'private') {
        const ref = await putPrivateObject(id, body, storedType);
        return { url: ref, filename: safeName, mimeType: storedType, visibility: 'private' as const };
      }

      // Supabase Storage when configured (absolute URL), else local disk
      // (/uploads/<id>).
      const url = await putObject(id, body, storedType);

      // Additive (media spec §2). Absent keys mean "not known", which is what
      // every client already assumes, so older builds are unaffected.
      return {
        url,
        filename: safeName,
        mimeType: storedType,
        visibility: 'public' as const,
        ...mediaMeta(body, file.fields),
      };
    },
  );
};

export default routes;
