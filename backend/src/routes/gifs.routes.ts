import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../auth/middleware.js';
import { giphyPage } from '../lib/messageGifs.js';
import { parseQuery } from '../lib/validate.js';

const PageQuery = z.object({
  q: z.string().trim().max(50).default(''),
  offset: z.coerce.number().int().min(0).default(0),
});

/**
 * The message GIF picker (composer v2), proxied to GIPHY so the key stays on
 * the server: `GET /gifs/trending` and `GET /gifs/search?q=`, both
 * `?offset=` → `{ items: Gif[], nextOffset }` (see lib/giphy.ts).
 */
const gifsRoutes: FastifyPluginAsync = async (app) => {
  const limited = { preHandler: requireUser, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };

  app.get('/trending', limited, async (req) => giphyPage('', parseQuery(req, PageQuery).offset));

  app.get('/search', limited, async (req) => {
    const { q, offset } = parseQuery(req, PageQuery);
    return giphyPage(q, offset);
  });
};

export default gifsRoutes;
