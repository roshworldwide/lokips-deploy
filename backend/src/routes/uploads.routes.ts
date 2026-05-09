import type { FastifyPluginAsync } from 'fastify';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { resolve, extname, basename } from 'node:path';
import { randomBytes } from 'node:crypto';
import { requireUser } from '../auth/middleware.js';
import { BadRequest } from '../lib/errors.js';
import { env } from '../env.js';

const ALLOWED_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg',
  '.mp4', '.webm', '.mov',
  '.pdf', '.txt', '.md', '.csv',
]);

const routes: FastifyPluginAsync = async (app) => {
  app.post('/', { preHandler: requireUser }, async (req) => {
    if (!req.isMultipart()) throw BadRequest('multipart/form-data expected');
    const file = await req.file();
    if (!file) throw BadRequest('no file uploaded');

    const safeName = basename(file.filename || 'upload').replace(/[^\w.\-]/g, '_').slice(0, 80);
    const ext = extname(safeName).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) throw BadRequest(`disallowed file type: ${ext || '(none)'}`);

    const dir = resolve(process.cwd(), env.UPLOAD_DIR);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

    const id = `${Date.now().toString(36)}_${randomBytes(6).toString('hex')}${ext}`;
    const dest = resolve(dir, id);

    await pipeline(file.file, createWriteStream(dest));
    if (file.file.truncated) throw BadRequest('file exceeds 10 MB limit');

    return { url: `/uploads/${id}`, filename: safeName, mimeType: file.mimetype };
  });
};

export default routes;
