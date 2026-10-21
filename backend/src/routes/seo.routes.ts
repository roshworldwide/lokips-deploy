import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { getDb } from '../db.js';
import { env } from '../env.js';
import { Unauthorized } from '../lib/errors.js';
import {
  embedState,
  ownPostEmbedState,
  postState,
  robotsFor,
  statusFor,
  toolState,
  userState,
  opinionsTopicState,
  type SeoPost,
  type SeoUser,
} from '../lib/seoVisibility.js';

/**
 * The SEO read API.
 *
 * Spec: `Lokips_SEO_Implementation.md` sections 8.3 and 10.3. Read-only, and
 * the only consumer is the page renderer (`web/netlify/functions/render.mts`),
 * which calls it server-side to build each page's first HTML response.
 *
 * ## Three rules this module exists to enforce
 *
 * 1. **Every logical result is HTTP 200.** A missing profile is
 *    `{ status: 404 }` in the body, not a 404 response. The renderer needs to
 *    tell "this page should 404" from "the API is broken" — the first becomes a
 *    404 page, the second a 503 that asks Google to come back. Collapsing them
 *    would let an outage de-index the site.
 *
 * 2. **Select only public columns, in the query.** Never `SELECT *` and filter
 *    afterwards: that is how email, phone, date of birth and `is_internal`
 *    end up one careless spread away from an indexable page. Section 10.3
 *    lists what may never be returned.
 *
 * 3. **An opinion is never tied to an account.** `/opinions/:slug` returns
 *    text, counts and a date — no author field of any kind, not even the
 *    pseudonymous `authorOpinionId`, and not the topic creator. An indexed
 *    page is permanent, so one leak would retroactively attribute every
 *    opinion that account has written (see `CLAUDE.md`).
 */

/** Matches `web/src/routes.ts`. The patterns are checked again here. */
const HANDLE_RE = /^[a-z][a-z0-9_]{2,19}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const TOPIC_SLUG_RE = /^[A-Za-z0-9]{1,100}$/;
const SITEMAP_NAME_RE = /^[a-z0-9-]{1,40}$/;

/** The public user columns, and nothing else. */
const USER_COLS = `u.id, u.username, u.name, u.bio, u.status, u.deleted_at,
  u.is_private, COALESCE(u.is_bot, 0) AS is_bot,
  COALESCE(u.search_visible, 1) AS search_visible,
  u.avatar_url, u.website, u.is_verified, u.created_at, u.updated_at`;

/** The public post columns, and nothing else. */
const POST_COLS = `p.id, p.user_id, p.content, p.media_json, p.media_meta_json, p.media_type,
  p.created_at, p.deleted_at, p.scheduled_at, p.parent_id,
  p.likes_count, p.replies_count, p.reposts_count`;

type UserRow = SeoUser & {
  avatar_url: string | null;
  website: string | null;
  is_verified: number;
  created_at: number;
  updated_at: number;
};

type PostRow = {
  id: string;
  user_id: string;
  content: string;
  media_json: string;
  media_meta_json: string;
  media_type: string | null;
  created_at: number;
  deleted_at: number | null;
  scheduled_at: number | null;
  parent_id: string | null;
  likes_count: number;
  replies_count: number;
  reposts_count: number;
};

/** Parse a JSON column that may be malformed, without taking the request down. */
function parseJsonArray(raw: string | null): unknown[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const mediaUrls = (p: PostRow): string[] =>
  parseJsonArray(p.media_json).filter((x): x is string => typeof x === 'string');

/** The narrow shape the visibility functions take. */
const toSeoPost = (p: PostRow): SeoPost => ({
  id: p.id,
  user_id: p.user_id,
  content: p.content,
  media: mediaUrls(p),
  media_type: p.media_type,
  created_at: p.created_at,
  deleted_at: p.deleted_at,
  scheduled_at: p.scheduled_at,
  parent_id: p.parent_id,
});

/** ISO 8601 with the IST offset, which is what the templates render. */
function iso(ms: number | null | undefined): string | null {
  if (!ms) return null;
  // +05:30 is fixed; India has no DST, so this needs no timezone library.
  return new Date(ms + 5.5 * 3600_000).toISOString().replace('Z', '+05:30');
}

/** A calendar date in IST, with no time — all an opinion may carry. */
function istDate(ms: number): string {
  return new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10);
}

type Envelope =
  | { status: 200; robots: string; canonicalPath: string; data: unknown }
  | { status: 301; location: string }
  | { status: 404 }
  | { status: 410 };

/**
 * Media for a post, pairing `media_json` with the parallel `media_meta_json`
 * (migration 050). A missing meta entry means "unknown", and the client
 * measures on load.
 *
 * URLs are returned as stored. The `onSend` hook in `server.ts` rewrites
 * direct S3 URLs to `/api/v1/media/<key>`, which is what makes them stable and
 * non-expiring — section 10.6's requirement, already satisfied by that hook.
 */
function buildMedia(p: PostRow) {
  const urls = mediaUrls(p);
  const meta = parseJsonArray(p.media_meta_json) as ({
    width?: number;
    height?: number;
    duration?: number;
  } | null)[];
  const isVideo = p.media_type === 'video';
  return urls.map((url, i) => {
    const m = meta[i] ?? null;
    return {
      type: isVideo && i === 0 ? ('video' as const) : ('image' as const),
      url,
      ...(m?.width ? { width: m.width } : {}),
      ...(m?.height ? { height: m.height } : {}),
      ...(m?.duration ? { durationSec: m.duration } : {}),
      // No alt-text column exists yet; the renderer falls back to
      // "Photo posted by {name}".
      alt: null,
      // No thumbnail column either: the player derives a poster from the
      // video. See clipHasThumbnail in lib/seoVisibility.ts.
      thumbnailUrl: isVideo && i === 0 ? url : null,
    };
  });
}

const authorOf = (u: UserRow) => ({
  handle: u.username,
  name: u.name,
  avatarUrl: u.avatar_url,
});

function buildPost(p: PostRow, author: UserRow) {
  return {
    id: p.id,
    kind: p.media_type === 'video' ? 'clip' : p.parent_id ? 'reply' : 'post',
    text: p.content,
    createdAt: iso(p.created_at),
    editedAt: null, // no edit tracking on posts yet
    media: buildMedia(p),
    likeCount: p.likes_count,
    replyCount: p.replies_count,
    repostCount: p.reposts_count,
    author: authorOf(author),
  };
}

const routes: FastifyPluginAsync = async (app) => {
  /**
   * Shared key auth.
   *
   * `SEO_API_KEY` unset means the API is off: every route answers 401 rather
   * than serving without a key. An endpoint that bulk-reads public content is
   * exactly what a scraper wants, so failing closed is the right default.
   *
   * Compared with `timingSafeEqual` on equal-length buffers so the comparison
   * cannot be used as an oracle for the key.
   */
  app.addHook('onRequest', async (req: FastifyRequest, _reply: FastifyReply) => {
    const expected = env.SEO_API_KEY;
    if (!expected) throw Unauthorized('SEO API is not configured');
    const given = req.headers['x-seo-key'];
    if (typeof given !== 'string' || given.length !== expected.length) {
      throw Unauthorized('bad SEO key');
    }
    const { timingSafeEqual } = await import('node:crypto');
    if (!timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
      throw Unauthorized('bad SEO key');
    }
  });

  // The renderer caches on its CDN for 5 minutes; 60s here keeps a visibility
  // change reaching crawlers inside ~20 minutes (section 5.4).
  app.addHook('onSend', async (_req, reply) => {
    reply.header('Cache-Control', 'max-age=60');
  });

  /** Home: the top hashtags and the Web Network categories, for the hub links. */
  app.get('/home', async (): Promise<Envelope> => {
    const db = getDb();
    const since = Date.now() - 7 * 24 * 3600_000;
    // Hashtags from live, published, non-bot posts in the last week.
    const tags = (await db
      .prepare(
        `SELECT lower(tag) AS tag, COUNT(*) AS n
           FROM posts p
           JOIN users u ON u.id = p.user_id,
                LATERAL jsonb_array_elements_text(p.hashtags_json::jsonb) AS tag
          WHERE p.deleted_at IS NULL AND p.scheduled_at IS NULL
            AND p.created_at >= ?
            AND COALESCE(u.is_bot, 0) = 0 AND u.is_private = 0
            AND COALESCE(u.search_visible, 1) = 1
            AND u.status = 'active'
          GROUP BY lower(tag)
          ORDER BY n DESC
          LIMIT 10`,
      )
      .all<{ tag: string; n: number }>(since)
      .catch(() => [])) as { tag: string; n: number }[];

    const cats = (await db
      .prepare(
        `SELECT DISTINCT category AS name FROM tools
          WHERE deleted_at IS NULL AND category IS NOT NULL AND category <> ''
          ORDER BY category LIMIT 40`,
      )
      .all<{ name: string }>()
      .catch(() => [])) as { name: string }[];

    return {
      status: 200,
      robots: robotsFor('index')!,
      canonicalPath: '/',
      data: { hashtags: tags, categories: cats },
    };
  });

  /**
   * Profile.
   *
   * Handle resolution order matters (section 10.5): a current user wins over
   * `handle_history`, so if someone later takes a freed handle their profile
   * is served rather than a 301 to the previous owner.
   */
  app.get('/profile/:handle', async (req): Promise<Envelope> => {
    const raw = String((req.params as { handle: string }).handle ?? '');
    const handle = raw.toLowerCase();
    if (!HANDLE_RE.test(handle)) return { status: 404 };
    const db = getDb();

    const u = await db
      .prepare(`SELECT ${USER_COLS} FROM users u WHERE lower(u.username) = ?`)
      .get<UserRow>(handle);

    if (!u) {
      const old = await db
        .prepare(
          `SELECT u.username FROM handle_history h JOIN users u ON u.id = h.user_id
            WHERE h.old_handle_lower = ?`,
        )
        .get<{ username: string }>(handle);
      if (old) return { status: 301, location: `/profile/${old.username.toLowerCase()}` };
      return { status: 404 };
    }

    // Casing: usernames are citext and stored lowercase, so the canonical path
    // is the lowercased handle. A request for /profile/Bapu 301s to /profile/bapu.
    const canonicalPath = `/profile/${u.username.toLowerCase()}`;

    const countRow = await db
      .prepare(
        `SELECT COUNT(*) AS n FROM posts p
          WHERE p.user_id = ? AND p.deleted_at IS NULL AND p.scheduled_at IS NULL
            AND p.parent_id IS NULL`,
      )
      .get<{ n: number }>(u.id);
    const publicPostCount = countRow?.n ?? 0;

    const state = userState(u, publicPostCount);
    if (state === 'unavailable') return { status: 404 };

    // A private account returns ONLY these four fields (section 10.3).
    if (u.is_private === 1) {
      return {
        status: 200,
        robots: robotsFor(state)!,
        canonicalPath,
        data: {
          handle: u.username,
          name: u.name,
          avatarUrl: u.avatar_url,
          isPrivate: true,
        },
      };
    }

    const [followers, following] = await Promise.all([
      // followers = rows pointing AT this user. The column is `followed_id`;
      // there is no `following_id` in this schema.
      db
        .prepare('SELECT COUNT(*) AS n FROM follows WHERE followed_id = ?')
        .get<{ n: number }>(u.id)
        .catch(() => ({ n: 0 })),
      db
        .prepare('SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?')
        .get<{ n: number }>(u.id)
        .catch(() => ({ n: 0 })),
    ]);

    // The owner's own top-level posts only: no replies, no reposts of other
    // people's posts (section 4.3).
    const rows = (await db
      .prepare(
        `SELECT ${POST_COLS} FROM posts p
          WHERE p.user_id = ? AND p.deleted_at IS NULL AND p.parent_id IS NULL
          ORDER BY p.created_at DESC LIMIT 20`,
      )
      .all<PostRow>(u.id)) as PostRow[];

    const now = Date.now();
    const posts = rows
      .filter((p) => ownPostEmbedState(toSeoPost(p), u, now) === 'full')
      .map((p) => buildPost(p, u));

    return {
      status: 200,
      robots: robotsFor(state)!,
      canonicalPath,
      data: {
        handle: u.username,
        name: u.name,
        bio: u.bio,
        avatarUrl: u.avatar_url,
        website: u.website,
        isPrivate: false,
        isVerified: u.is_verified === 1,
        createdAt: iso(u.created_at),
        profileUpdatedAt: iso(u.updated_at),
        followersCount: followers?.n ?? 0,
        followingCount: following?.n ?? 0,
        postsCount: publicPostCount,
        posts,
      },
    };
  });

  /** A post, a reply or a clip. */
  app.get('/post/:id', async (req): Promise<Envelope> => {
    const id = String((req.params as { id: string }).id ?? '');
    if (!ID_RE.test(id)) return { status: 404 };
    const db = getDb();

    const p = await db.prepare(`SELECT ${POST_COLS} FROM posts p WHERE p.id = ?`).get<PostRow>(id);
    // Posts are soft-deleted, so a missing row genuinely never existed — no
    // tombstone table is needed to tell 404 from 410.
    if (!p) return { status: 404 };

    const author = await db
      .prepare(`SELECT ${USER_COLS} FROM users u WHERE u.id = ?`)
      .get<UserRow>(p.user_id);

    const now = Date.now();
    const state = postState(toSeoPost(p), author ?? null, now);
    if (state === 'gone') return { status: 410 };
    if (state === 'unavailable' || !author) return { status: 404 };

    // Replies, in display order, each with its own embed state.
    const replyRows = (await db
      .prepare(
        `SELECT ${POST_COLS}, ${USER_COLS} FROM posts p
           JOIN users u ON u.id = p.user_id
          WHERE p.parent_id = ? AND p.deleted_at IS NULL
          ORDER BY p.created_at ASC LIMIT 20`,
      )
      .all<PostRow & UserRow>(p.id)) as (PostRow & UserRow)[];

    const replies = replyRows
      .map((r) => {
        const es = embedState(toSeoPost(r), r, now);
        if (es === 'unavailable') return null;
        if (es === 'link') return { embedState: 'link', path: `/post/${r.id}` };
        return { embedState: 'full', ...buildPost(r, r) };
      })
      .filter(Boolean);

    let parent: unknown = null;
    if (p.parent_id) {
      const pr = await db
        .prepare(
          `SELECT ${POST_COLS}, ${USER_COLS} FROM posts p JOIN users u ON u.id = p.user_id
            WHERE p.id = ?`,
        )
        .get<PostRow & UserRow>(p.parent_id);
      const es = embedState(pr ? toSeoPost(pr) : null, pr ?? null, now);
      parent =
        es === 'unavailable'
          ? { embedState: 'unavailable' }
          : es === 'link'
            ? { embedState: 'link', path: `/post/${pr!.id}` }
            : { embedState: 'full', ...buildPost(pr!, pr!) };
    }

    const moreRows = (await db
      .prepare(
        `SELECT p.id, p.content FROM posts p
          WHERE p.user_id = ? AND p.id <> ? AND p.deleted_at IS NULL
            AND p.scheduled_at IS NULL AND p.parent_id IS NULL
          ORDER BY p.created_at DESC LIMIT 5`,
      )
      .all<{ id: string; content: string }>(p.user_id, p.id)) as {
      id: string;
      content: string;
    }[];

    return {
      status: 200,
      robots: robotsFor(state)!,
      canonicalPath: `/post/${p.id}`,
      data: {
        ...buildPost(p, author),
        parent,
        quoted: null, // quote posts are not a distinct row type in this schema
        replies,
        moreFromAuthor: moreRows.map((m) => ({ id: m.id, text: m.content })),
      },
    };
  });

  /** A Web Network tool. */
  app.get('/tool/:id', async (req): Promise<Envelope> => {
    const id = String((req.params as { id: string }).id ?? '');
    if (!ID_RE.test(id)) return { status: 404 };
    const db = getDb();

    // Columns are the real ones: `owner_id` (not user_id), `price_inr` (not
    // price), `is_published` — and there is NO deleted_at on tools, so a
    // removed tool is a deleted row and 404s rather than 410s.
    // `t.id = ? OR t.slug = ?`: the app routes by id, but tools do have a slug
    // and `GET /tools/:id` accepts either, so a slug URL resolves here too.
    const t = await db
      .prepare(
        `SELECT t.id, t.slug, t.name, t.tagline, t.description, t.image_url, t.category,
                t.price_inr, t.is_published, t.owner_id, u.username, u.name AS publisher_name
           FROM tools t LEFT JOIN users u ON u.id = t.owner_id
          WHERE t.id = ? OR t.slug = ?`,
      )
      .get<{
        id: string;
        slug: string | null;
        name: string;
        tagline: string | null;
        description: string | null;
        image_url: string | null;
        category: string | null;
        price_inr: number | null;
        is_published: number;
        owner_id: string | null;
        username: string | null;
        publisher_name: string | null;
      }>(id, id);
    if (!t) return { status: 404 };

    const state = toolState({ isPublished: t.is_published === 1 });

    return {
      status: 200,
      robots: robotsFor(state)!,
      // Always the id form, since that is the app's route. A slug request 301s
      // to it via the renderer's canonicalPath comparison.
      canonicalPath: `/tool/${t.id}`,
      data: {
        id: t.id,
        name: t.name,
        tagline: t.tagline,
        description: t.description,
        imageUrl: t.image_url,
        category: t.category,
        // Rupees, as stored. Rendered as a string so the template does not have
        // to guess a currency.
        price: t.price_inr === null ? null : `₹${t.price_inr}`,
        publisher: t.username ? { handle: t.username, name: t.publisher_name ?? '' } : null,
      },
    };
  });

  /**
   * An Opinions topic.
   *
   * **No author field of any kind is returned**, not even `authorOpinionId`,
   * and not the topic creator. Each opinion carries text, counts and a
   * calendar date in IST — no time, because a timestamp plus a topic is enough
   * to correlate an opinion with an account's activity elsewhere.
   */
  app.get('/opinions/:slug', async (req): Promise<Envelope> => {
    const slug = String((req.params as { slug: string }).slug ?? '');
    if (!TOPIC_SLUG_RE.test(slug)) return { status: 404 };
    const db = getDb();

    const t = await db
      .prepare(
        `SELECT t.id, t.slug, t.description, t.created_at FROM ltopics t
          WHERE t.id = ? OR lower(t.slug) = lower(?)`,
      )
      .get<{ id: string; slug: string; description: string | null; created_at: number }>(
        slug,
        slug,
      );
    if (!t) return { status: 404 };

    const rows = (await db
      .prepare(
        `SELECT o.body, o.created_at,
                (SELECT COUNT(*) FROM opinion_votes v WHERE v.opinion_id = o.id AND v.dir = 1) AS up,
                (SELECT COUNT(*) FROM opinion_votes v WHERE v.opinion_id = o.id AND v.dir = -1) AS down
           FROM opinions o
          WHERE o.topic_id = ?
          ORDER BY (SELECT COUNT(*) FROM opinion_votes v WHERE v.opinion_id = o.id AND v.dir = 1)
                   - (SELECT COUNT(*) FROM opinion_votes v WHERE v.opinion_id = o.id AND v.dir = -1) DESC,
                   o.created_at DESC
          LIMIT 30`,
      )
      .all<{ body: string; created_at: number; up: number; down: number }>(t.id)) as {
      body: string;
      created_at: number;
      up: number;
      down: number;
    }[];

    const state = opinionsTopicState(rows.length, env.SEO_INDEX_OPINIONS);
    return {
      status: 200,
      robots: robotsFor(state)!,
      canonicalPath: `/opinions/${t.slug}`,
      data: {
        topicId: t.id,
        name: t.slug,
        slug: t.slug,
        description: t.description,
        opinions: rows.map((o) => ({
          text: o.body,
          upvotes: o.up,
          downvotes: o.down,
          date: istDate(o.created_at),
        })),
      },
    };
  });

  // ─── Sitemaps (section 8.3) ────────────────────────────────────────────────

  const XML_ESC: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;',
  };
  const xml = (s: string) => s.replace(/[&<>"']/g, (c) => XML_ESC[c]!);

  /** Absolute, percent-encoded, then XML-escaped (section 8.2). */
  const loc = (path: string) => xml(new URL(path, 'https://lokips.com').href);

  function urlset(entries: { path: string; lastmod: number | null }[]): string {
    const body = entries
      .map(
        (e) =>
          `  <url>\n    <loc>${loc(e.path)}</loc>` +
          (e.lastmod ? `\n    <lastmod>${iso(e.lastmod)}</lastmod>` : '') +
          `\n  </url>`,
      )
      .join('\n');
    // No changefreq or priority: Google ignores both (section 8.2).
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
  }

  const sendXml = (reply: FastifyReply, body: string) =>
    reply.header('Content-Type', 'application/xml; charset=utf-8').send(body);

  app.get('/sitemaps/index.xml', async (_req, reply) => {
    const db = getDb();
    const files: { name: string; lastmod: number | null }[] = [{ name: 'pages', lastmod: Date.now() }];

    // Only buckets that actually have something in them (section 8.3).
    const months = (await db
      .prepare(
        `SELECT to_char(to_timestamp(created_at / 1000), 'YYYY-MM') AS m, MAX(created_at) AS last
           FROM users
          WHERE COALESCE(is_bot, 0) = 0 AND is_private = 0
            AND COALESCE(search_visible, 1) = 1 AND status = 'active' AND deleted_at IS NULL
          GROUP BY m ORDER BY m`,
      )
      .all<{ m: string; last: number }>()
      .catch(() => [])) as { m: string; last: number }[];
    for (const r of months) files.push({ name: `profiles-${r.m}`, lastmod: r.last });

    const days = (await db
      .prepare(
        `SELECT to_char(to_timestamp(p.created_at / 1000), 'YYYY-MM-DD') AS d, MAX(p.created_at) AS last
           FROM posts p JOIN users u ON u.id = p.user_id
          WHERE p.deleted_at IS NULL AND p.scheduled_at IS NULL AND p.parent_id IS NULL
            AND COALESCE(u.is_bot, 0) = 0 AND u.is_private = 0
            AND COALESCE(u.search_visible, 1) = 1 AND u.status = 'active'
          GROUP BY d ORDER BY d DESC LIMIT 400`,
      )
      .all<{ d: string; last: number }>()
      .catch(() => [])) as { d: string; last: number }[];
    for (const r of days) files.push({ name: `posts-${r.d}`, lastmod: r.last });

    files.push({ name: 'tools', lastmod: Date.now() });
    if (env.SEO_INDEX_OPINIONS) files.push({ name: 'opinions', lastmod: Date.now() });

    const body =
      `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      files
        .map(
          (f) =>
            `  <sitemap>\n    <loc>${loc(`/sitemaps/${f.name}.xml`)}</loc>` +
            (f.lastmod ? `\n    <lastmod>${iso(f.lastmod)}</lastmod>` : '') +
            `\n  </sitemap>`,
        )
        .join('\n') +
      `\n</sitemapindex>\n`;
    return sendXml(reply, body);
  });

  app.get('/sitemaps/:name.xml', async (req, reply) => {
    const name = String((req.params as { name: string }).name ?? '');
    if (!SITEMAP_NAME_RE.test(name)) return reply.code(404).send();
    const db = getDb();
    // 10,000 per file keeps every response far under Google's 50 MB limit even
    // with percent-encoded Devanagari (section 8.2).
    const LIMIT = 10_000;

    if (name === 'pages') {
      return sendXml(reply, urlset([{ path: '/', lastmod: Date.now() }]));
    }

    const monthly = name.match(/^profiles-(\d{4})-(\d{2})$/);
    if (monthly) {
      const rows = (await db
        .prepare(
          `SELECT u.username, u.updated_at,
                  (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id
                     AND p.deleted_at IS NULL AND p.scheduled_at IS NULL AND p.parent_id IS NULL) AS n
             FROM users u
            WHERE to_char(to_timestamp(u.created_at / 1000), 'YYYY-MM') = ?
              AND COALESCE(u.is_bot, 0) = 0 AND u.is_private = 0
              AND COALESCE(u.search_visible, 1) = 1 AND u.status = 'active'
              AND u.deleted_at IS NULL
            ORDER BY u.id LIMIT ?`,
        )
        .all<{ username: string; updated_at: number; n: number }>(
          `${monthly[1]}-${monthly[2]}`,
          LIMIT,
        )) as { username: string; updated_at: number; n: number }[];
      // Only indexable profiles: an empty one is noindex, so listing it would
      // be telling Google to fetch a page we have asked it not to list.
      return sendXml(
        reply,
        urlset(
          rows
            .filter((r) => r.n > 0)
            .map((r) => ({ path: `/profile/${r.username.toLowerCase()}`, lastmod: r.updated_at })),
        ),
      );
    }

    const daily = name.match(/^posts-(\d{4}-\d{2}-\d{2})$/);
    if (daily) {
      const rows = (await db
        .prepare(
          `SELECT p.id, p.created_at FROM posts p JOIN users u ON u.id = p.user_id
            WHERE to_char(to_timestamp(p.created_at / 1000), 'YYYY-MM-DD') = ?
              AND p.deleted_at IS NULL AND p.scheduled_at IS NULL AND p.parent_id IS NULL
              AND COALESCE(u.is_bot, 0) = 0 AND u.is_private = 0
              AND COALESCE(u.search_visible, 1) = 1 AND u.status = 'active'
              AND (length(p.content) >= 20 OR p.media_json <> '[]')
            ORDER BY p.id LIMIT ?`,
        )
        .all<{ id: string; created_at: number }>(daily[1], LIMIT)) as {
        id: string;
        created_at: number;
      }[];
      return sendXml(
        reply,
        urlset(rows.map((r) => ({ path: `/post/${r.id}`, lastmod: r.created_at }))),
      );
    }

    if (name === 'tools') {
      const rows = (await db
        .prepare(
          `SELECT id, COALESCE(updated_at, created_at) AS last FROM tools
            WHERE is_published = 1 ORDER BY id LIMIT ?`,
        )
        .all<{ id: string; last: number }>(LIMIT)
        .catch(() => [])) as { id: string; last: number }[];
      return sendXml(reply, urlset(rows.map((r) => ({ path: `/tool/${r.id}`, lastmod: r.last }))));
    }

    if (name === 'opinions') {
      if (!env.SEO_INDEX_OPINIONS) return reply.code(404).send();
      const rows = (await db
        .prepare(
          `SELECT t.slug, MAX(o.created_at) AS last FROM ltopics t
             JOIN opinions o ON o.topic_id = t.id
            GROUP BY t.id, t.slug HAVING COUNT(o.id) >= 3
            ORDER BY t.slug LIMIT ?`,
        )
        .all<{ slug: string; last: number }>(LIMIT)
        .catch(() => [])) as { slug: string; last: number }[];
      return sendXml(
        reply,
        urlset(rows.map((r) => ({ path: `/opinions/${r.slug}`, lastmod: r.last }))),
      );
    }

    return reply.code(404).send();
  });
};

export default routes;
