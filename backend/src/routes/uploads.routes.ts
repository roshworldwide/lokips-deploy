import type { FastifyPluginAsync } from 'fastify';
import { extname, basename } from 'node:path';
import { randomBytes } from 'node:crypto';
import { requireUser } from '../auth/middleware.js';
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

const routes: FastifyPluginAsync = async (app) => {
  app.post('/', { preHandler: requireUser }, async (req) => {
    if (!req.isMultipart()) throw BadRequest('multipart/form-data expected');
    const file = await req.file();
    if (!file) throw BadRequest('no file uploaded');

    const safeName = basename(file.filename || 'upload').replace(/[^\w.\-]/g, '_').slice(0, 80);
    const ext = extname(safeName).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) throw BadRequest(`disallowed file type: ${ext || '(none)'}`);

    const body = await file.toBuffer();
    if (file.file.truncated) throw BadRequest(`file exceeds ${Math.round(UPLOAD_MAX_BYTES / (1024 * 1024))} MB limit`);

    // Supabase Storage when configured (absolute URL), else local disk (/uploads/<id>).
    const id = `${Date.now().toString(36)}_${randomBytes(6).toString('hex')}${ext}`;
    const url = await putObject(id, body, file.mimetype);

    return { url, filename: safeName, mimeType: file.mimetype };
  });
};

export default routes;
