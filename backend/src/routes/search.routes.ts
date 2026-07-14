import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { optionalUser, tryCurrentUserId } from '../auth/middleware.js';
import { parseQuery } from '../lib/validate.js';
import { decoratePosts } from './posts.routes.js';
import { publicUser, type PostRow, type UserRow } from '../lib/serializers.js';

const SearchQuery = z
  .object({
    q: z.string().trim().min(1).max(120),
    type: z.enum(['all', 'users', 'posts', 'tools', 'hashtags', 'clubs', 'jobs']).default('all'),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

const routes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, SearchQuery);
    const term = q.q.replace(/[%_]/g, '');
    const like = `%${term}%`;
    const tag = term.startsWith('#') ? term.slice(1).toLowerCase() : term.toLowerCase();
    const db = getDb();
    const viewer = tryCurrentUserId(req);
    const out: Record<string, unknown> = {};

    if (q.type === 'all' || q.type === 'users') {
      const rows = (await db
        .prepare('SELECT * FROM users WHERE username ILIKE ? OR name ILIKE ? ORDER BY is_verified DESC LIMIT ?')
        .all(like, like, q.limit)) as UserRow[];
      out.users = rows.map((r) => publicUser(r));
    }
    if (q.type === 'all' || q.type === 'posts') {
      const rows = (await db
        .prepare(
          'SELECT * FROM posts WHERE deleted_at IS NULL AND content ILIKE ? ORDER BY created_at DESC LIMIT ?',
        )
        .all(like, q.limit)) as PostRow[];
      out.posts = await decoratePosts(rows, viewer);
    }
    if (q.type === 'all' || q.type === 'hashtags') {
      const rows = (await db
        .prepare(
          `SELECT p.* FROM posts p
             JOIN post_hashtags h ON h.post_id = p.id
            WHERE h.tag = ? AND p.deleted_at IS NULL
            ORDER BY p.created_at DESC LIMIT ?`,
        )
        .all(tag, q.limit)) as PostRow[];
      out.hashtagPosts = await decoratePosts(rows, viewer);
      out.hashtag = tag;
    }
    if (q.type === 'all' || q.type === 'tools') {
      out.tools = await db
        .prepare(
          `SELECT id, name, slug, tagline, category, image_url, price_inr FROM tools
           WHERE is_published = 1 AND (name ILIKE ? OR tagline ILIKE ? OR description ILIKE ?)
           ORDER BY created_at DESC LIMIT ?`,
        )
        .all(like, like, like, q.limit);
    }
    if (q.type === 'all' || q.type === 'clubs') {
      out.clubs = await db
        .prepare(
          'SELECT id, name, slug, description, category, avatar_url FROM clubs WHERE name ILIKE ? OR description ILIKE ? LIMIT ?',
        )
        .all(like, like, q.limit);
    }
    if (q.type === 'all' || q.type === 'jobs') {
      out.jobs = await db
        .prepare('SELECT id, title, company, location, mode, type FROM jobs WHERE title ILIKE ? OR company ILIKE ? LIMIT ?')
        .all(like, like, q.limit);
    }

    return out;
  });
};

export default routes;
