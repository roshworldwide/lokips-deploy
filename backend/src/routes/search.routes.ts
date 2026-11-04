import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { env } from '../env.js';
import { optionalUser, tryCurrentUserId } from '../auth/middleware.js';
import { parseQuery } from '../lib/validate.js';
import { decoratePosts, publishedSql, authorActiveSql, VIDEO_SQL, THREAD_HEAD_SQL, MEDIA_LIVE_SQL } from './posts.routes.js';
import { decorateTool, type ToolRow } from './tools.routes.js';
import { extractHashtags, hashtagQueryTags, publicUser, type PostRow, type UserRow } from '../lib/serializers.js';

const SearchQuery = z
  .object({
    q: z.string().trim().min(1).max(120),
    type: z.enum(['all', 'users', 'posts', 'tools', 'hashtags', 'clips', 'clubs', 'jobs']).default('all'),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    // Posts and hashtag posts only: the server sorts and pages (Android handoff, item 11).
    sort: z.enum(['latest', 'top']).default('latest'),
    offset: z.coerce.number().int().min(0).max(1000).default(0),
  })
  .strict();

const routes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, SearchQuery);
    const term = q.q.replace(/[%_]/g, '');
    const like = `%${term}%`;
    // Every #tag in the query ("#Delhi #JantarMantar" — a curated Search card
    // can carry several, and its tap searches them all), lowercased like
    // post_hashtags; a plain word is its own tag. A `type=hashtags` query is
    // hashtags through and through, so every word of it counts, # or not
    // (`hashtagQueryTags`: the Android app takes the first # off).
    const found = q.type === 'hashtags' ? hashtagQueryTags(term) : extractHashtags(term);
    const tags = found.length ? found : [term.replace(/^#+/, '').toLowerCase()];
    const db = getDb();
    // Top = most liked and replied to, newest breaking ties; Latest = newest. `id` keeps paging stable.
    const order = (a: string) =>
      q.sort === 'top'
        ? `ORDER BY (${a}likes_count + ${a}replies_count) DESC, ${a}created_at DESC, ${a}id DESC`
        : `ORDER BY ${a}created_at DESC, ${a}id DESC`;
    const viewer = tryCurrentUserId(req);
    const out: Record<string, unknown> = {};

    if (q.type === 'all' || q.type === 'users') {
      // "People" results are profiles CONNECTED to the search, not just name
      // matches: accounts whose name/username matches, accounts that POSTED
      // with the keyword/hashtag, and accounts that LIKED such a post.
      const rows = (await db
        .prepare(
          `SELECT * FROM users u
           WHERE u.deleted_at IS NULL AND COALESCE(u.status, 'active') = 'active' AND (
             u.username ILIKE ? OR u.name ILIKE ?
             OR EXISTS (
               SELECT 1 FROM posts p
               WHERE p.user_id = u.id AND p.deleted_at IS NULL AND p.content ILIKE ?
             )
             OR EXISTS (
               SELECT 1 FROM post_likes pl JOIN posts p ON p.id = pl.post_id
               WHERE pl.user_id = u.id AND p.deleted_at IS NULL AND p.content ILIKE ?
             )
           )
           ORDER BY u.is_verified DESC, u.created_at ASC LIMIT ?`,
        )
        .all(like, like, like, like, q.limit)) as UserRow[];
      out.users = rows.map((r) => publicUser(r));
    }
    if (q.type === 'all' || q.type === 'posts') {
      const rows = (await db
        .prepare(
          `SELECT * FROM posts p WHERE deleted_at IS NULL AND ${publishedSql()} AND ${authorActiveSql()} AND ${MEDIA_LIVE_SQL} AND content ILIKE ? ${order('')} LIMIT ? OFFSET ?`,
        )
        .all(like, q.limit, q.offset)) as PostRow[];
      out.posts = await decoratePosts(rows, viewer);
    }
    if (q.type === 'all' || q.type === 'hashtags') {
      const rows = (await db
        .prepare(
          `SELECT p.* FROM posts p
            WHERE EXISTS (SELECT 1 FROM post_hashtags h WHERE h.post_id = p.id AND h.tag = ANY (?::text[]))
              AND p.deleted_at IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND ${MEDIA_LIVE_SQL}
            ${order('p.')} LIMIT ? OFFSET ?`,
        )
        .all(tags, q.limit, q.offset)) as PostRow[];
      out.hashtagPosts = await decoratePosts(rows, viewer);
      out.hashtag = tags.join(' #');
    }
    if (q.type === 'all' || q.type === 'clips') {
      // Clips (Blank 65): video posts whose caption has the query as a
      // keyword or a #hashtag — most watched first, then newest.
      const rows = (await db
        .prepare(
          `SELECT p.* FROM posts p
            WHERE p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')}
              AND ${THREAD_HEAD_SQL} AND ${VIDEO_SQL} AND ${MEDIA_LIVE_SQL}
              AND (p.content ILIKE ? OR EXISTS (SELECT 1 FROM post_hashtags h WHERE h.post_id = p.id AND h.tag = ANY (?::text[])))
            ORDER BY p.impressions_count DESC, p.created_at DESC, p.id DESC
            LIMIT ?`,
        )
        .all(like, tags, q.limit)) as PostRow[];
      out.clips = await decoratePosts(rows, viewer);
    }
    if (q.type === 'all' || q.type === 'tools') {
      // FULL decorated tool cards — search results render the card itself
      // (image, publisher, counts), not just a name. Tag matches included.
      const toolRows = (await db
        .prepare(
          `SELECT DISTINCT t.* FROM tools t
           LEFT JOIN tool_tags tt ON tt.tool_id = t.id
           WHERE t.is_published = 1 AND t.status IS DISTINCT FROM 'deprecated' AND (
             t.name ILIKE ? OR t.tagline ILIKE ? OR t.description ILIKE ? OR tt.tag ILIKE ?
           )
           ORDER BY t.created_at DESC LIMIT ?`,
        )
        .all(like, like, like, like, q.limit)) as ToolRow[];
      out.tools = await Promise.all(toolRows.map((r) => decorateTool(r, viewer)));
    }
    if (q.type === 'all' || q.type === 'clubs') {
      out.clubs = await db
        .prepare(
          'SELECT id, name, slug, description, category, avatar_url FROM clubs WHERE name ILIKE ? OR description ILIKE ? LIMIT ?',
        )
        .all(like, like, q.limit);
    }
    if (env.WORK_ENABLED && (q.type === 'all' || q.type === 'jobs')) {
      out.jobs = await db
        .prepare('SELECT id, title, company, location, mode, type FROM jobs WHERE title ILIKE ? OR company ILIKE ? LIMIT ?')
        .all(like, like, q.limit);
    }

    return out;
  });
};

export default routes;
