import type { FastifyPluginAsync } from 'fastify';
import { extname, basename } from 'node:path';
import { randomBytes } from 'node:crypto';
import { requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { BadRequest } from '../lib/errors.js';
import { putObject } from '../lib/storage.js';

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

// Must match the multipart `fileSize` limit registered in server.ts. Videos need
// the larger cap; images are far smaller.
const UPLOAD_MAX_BYTES = 50 * 1024 * 1024;

/**
 * Per-type size ceilings (checklist 4.2). The multipart plugin enforces one
 * blanket 50 MB cap, which is the video budget — it let a 50 MB "avatar"
 * through. These are applied after the buffer is read, against the real byte
 * length, so a lying Content-Length changes nothing.
 */
const MAX_BYTES_BY_EXT: Record<string, number> = {
  '.png': 10 * 1024 * 1024,
  '.jpg': 10 * 1024 * 1024,
  '.jpeg': 10 * 1024 * 1024,
  '.gif': 10 * 1024 * 1024,
  '.webp': 10 * 1024 * 1024,
  '.svg': 2 * 1024 * 1024,
  '.mp4': 50 * 1024 * 1024,
  '.webm': 50 * 1024 * 1024,
  '.mov': 50 * 1024 * 1024,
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
function safeContentType(ext: string, claimed: string): string {
  return INLINE_SAFE_EXT.has(ext) ? claimed || 'application/octet-stream' : 'application/octet-stream';
}

/**
 * Magic-byte prefixes for the formats we claim to accept as images/video.
 * An extension is a claim by the uploader; this checks the bytes actually
 * match, so `payload.php` renamed to `.png` is rejected rather than stored.
 */
const MAGIC: Record<string, (b: Buffer) => boolean> = {
  '.png': (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  '.jpg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.jpeg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.gif': (b) => b.length > 6 && b.subarray(0, 6).toString('latin1').startsWith('GIF8'),
  '.webp': (b) => b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  '.pdf': (b) => b.length > 5 && b.subarray(0, 5).toString('latin1') === '%PDF-',
};

const routes: FastifyPluginAsync = async (app) => {
  app.post('/', { preHandler: requireUser, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    if (!req.isMultipart()) throw BadRequest('multipart/form-data expected');
    const file = await req.file();
    if (!file) throw BadRequest('no file uploaded');

    const safeName = basename(file.filename || 'upload').replace(/[^\w.\-]/g, '_').slice(0, 80);
    const ext = extname(safeName).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) throw BadRequest(`disallowed file type: ${ext || '(none)'}`);

    const body = await file.toBuffer();
    const mb = (body.length / (1024 * 1024)).toFixed(2);
    // Hard numbers on every upload — the raw byte size is the one thing we
    // couldn't see when "the same video" uploaded for one user and 413'd for
    // another (the delivered file sizes differed).
    req.log.info(
      { userId: tryCurrentUserId(req), ext, bytes: body.length, mb, mime: file.mimetype, truncated: file.file.truncated },
      'upload received',
    );
    if (file.file.truncated) {
      req.log.warn({ userId: tryCurrentUserId(req), ext, mb }, 'upload rejected: exceeds multipart cap');
      throw BadRequest(`file exceeds ${Math.round(UPLOAD_MAX_BYTES / (1024 * 1024))} MB limit`);
    }

    const maxBytes = MAX_BYTES_BY_EXT[ext] ?? DEFAULT_MAX_BYTES;
    if (body.length > maxBytes) {
      req.log.warn(
        { userId: tryCurrentUserId(req), ext, mb, capMb: Math.round(maxBytes / (1024 * 1024)) },
        'upload rejected: over per-type cap',
      );
      throw BadRequest(`${ext} files are limited to ${Math.round(maxBytes / (1024 * 1024))} MB`);
    }
    const check = MAGIC[ext];
    if (check && !check(body)) throw BadRequest(`file content does not match its ${ext} extension`);

    // Supabase Storage when configured (absolute URL), else local disk (/uploads/<id>).
    const id = `${Date.now().toString(36)}_${randomBytes(6).toString('hex')}${ext}`;
    const storedType = safeContentType(ext, file.mimetype);
    const url = await putObject(id, body, storedType);

    return { url, filename: safeName, mimeType: storedType };
  });
};

export default routes;
