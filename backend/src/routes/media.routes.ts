import type { FastifyPluginAsync } from 'fastify';
import { NotFound } from '../lib/errors.js';
import { isPublicMediaKey, s3Configured, signPublicUrl } from '../lib/storage.js';

/** How long a client may reuse the 302 before asking again — under the presign TTL. */
const REDIRECT_MAX_AGE_S = 50 * 60;
const PRESIGN_TTL_S = 60 * 60;

/**
 * GET /media/<key> — public feed/profile media, served as a redirect to a
 * presigned S3 GET (see the "Media proxy" note in lib/storage.ts). Nothing is
 * streamed through this process: the browser / Coil / ExoPlayer follow the
 * 302 and pull bytes (Range requests included) straight from S3.
 */
const routes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { '*': string } }>(
    '/media/*',
    // A feed page fans out into dozens of these at once — keep it out of the
    // 200/min budget the JSON endpoints share.
    { config: { rateLimit: { max: 1200, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const key = req.params['*'];
      if (!s3Configured() || !isPublicMediaKey(key)) throw NotFound('media not found');
      const url = await signPublicUrl(key, PRESIGN_TTL_S);
      reply.header('Cache-Control', `public, max-age=${REDIRECT_MAX_AGE_S}`);
      return reply.redirect(302, url);
    },
  );
};

export default routes;
