import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { getDb } from '../db.js';
import { env } from '../env.js';
import { Unauthorized } from '../lib/errors.js';
import {
  embedState,
  ownPostEmbedState,
  postState,
  robotsFor,
  toolState,
  userState,
  opinionsTopicState,
  hashtagState,
  trendingState,
  type SeoPost,
  type SeoUser,
} from '../lib/seoVisibility.js';
import {
  authorActiveSql,
  publishedSql,
  MEDIA_LIVE_SQL,
  THREAD_HEAD_SQL,
} from './posts.routes.js';

/**
 * The author conditions that make a post's AUTHOR eligible for indexing —
 * `authorEligible` in `lib/seoVisibility.ts`, expressed in SQL.
 *
 * Shared by the hashtag page and every sitemap bucket so the two cannot
 * drift: the page decides with the function, the bucket pre-filters with this,
 * and then re-checks with the function.
 */
const SEO_AUTHOR_SQL = `u.is_bot = 0 AND u.is_private = 0
  AND u.search_visible = 1 AND u.status = 'active' AND u.deleted_at IS NULL`;

/**
 * The predicate every public post surface in this backend already uses.
 *
 * Reused rather than rewritten, deliberately: hand-rolling it here is how the
 * first draft of this file ended up with `scheduled_at IS NULL` (which hides a
 * post scheduled in the PAST, contradicting `isPublished`) and with no
 * `club_id IS NULL` at all — club posts are club-only and were one query away
 * from being indexed. `posts.routes.ts` is the source of truth for "a post the
 * public may see"; if that rule changes, this follows automatically.
 *
 * - `club_id IS NULL`      — club posts are not public (Clubs is iOS-only).
 * - `publishedSql`         — unscheduled, or scheduled in the past.
 * - `authorActiveSql`      — author not deactivated / pending deletion.
 * - `THREAD_HEAD_SQL`      — a thread continuation is not its own page.
 * - `MEDIA_LIVE_SQL`       — excludes posts whose media is a dead Supabase URL.
 */
const PUBLIC_POST_SQL = `p.deleted_at IS NULL AND p.club_id IS NULL
  AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND ${MEDIA_LIVE_SQL}`;

/** `PUBLIC_POST_SQL` plus "is its own page", for anything addressable. */
const PUBLIC_TOP_LEVEL_POST_SQL = `${PUBLIC_POST_SQL} AND ${THREAD_HEAD_SQL}`;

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

/**
 * Whether Opinions may reach search at all. OPINIONS_ENABLED (default off since
 * 2026-10-22, when Opinions left Android and web) wins over SEO_INDEX_OPINIONS:
 * with it off, a topic page is a 404 and no sitemap lists one, so the data the
 * flag keeps is not published through the renderer instead.
 */
const opinionsInSearch = () => env.OPINIONS_ENABLED && env.SEO_INDEX_OPINIONS;
const SITEMAP_NAME_RE = /^[a-z0-9-]{1,40}$/;

/** The public user columns, and nothing else. */
const USER_COLS = `u.id, u.username, u.name, u.bio, u.status, u.deleted_at,
  u.is_private, u.is_bot, u.search_visible,
  u.avatar_url, u.website, u.is_verified, u.created_at, u.updated_at`;

/**
 * The same user columns, every one prefixed, for a SELECT that also pulls post
 * columns.
 *
 * **This is not a style choice.** `users` and `posts` share `id`, `created_at`
 * and `deleted_at`. Selecting both unprefixed emits duplicate output names and
 * node-postgres keeps the LAST value, so `row.id` silently became the author's
 * user id and `row.deleted_at` the author's deletion time — producing reply
 * links to `/post/<userId>` and a deleted-check against the wrong column. The
 * prefix makes the collision impossible rather than merely unlikely.
 *
 * `is_bot` and `search_visible` are no longer wrapped in COALESCE: migration
 * 055 declares both NOT NULL DEFAULT, and the wrapper stopped Postgres
 * matching the partial indexes that same migration creates.
 */
const USER_COLS_PREFIXED = `u.id AS au_id, u.username AS au_username, u.name AS au_name,
  u.bio AS au_bio, u.status AS au_status, u.deleted_at AS au_deleted_at,
  u.is_private AS au_is_private, u.is_bot AS au_is_bot,
  u.search_visible AS au_search_visible, u.avatar_url AS au_avatar_url,
  u.website AS au_website, u.is_verified AS au_is_verified,
  u.created_at AS au_created_at, u.updated_at AS au_updated_at`;

/** Rebuild a `SeoUser`-shaped author from an `au_`-prefixed joined row. */
function authorFromPrefixed(r: Record<string, unknown>): UserRow {
  return {
    id: r.au_id as string,
    username: r.au_username as string,
    name: r.au_name as string,
    bio: (r.au_bio as string) ?? null,
    status: r.au_status as string,
    deleted_at: (r.au_deleted_at as number) ?? null,
    is_private: (r.au_is_private as number) ?? 0,
    is_bot: (r.au_is_bot as number) ?? 0,
    search_visible: (r.au_search_visible as number) ?? 1,
    avatar_url: (r.au_avatar_url as string) ?? null,
    website: (r.au_website as string) ?? null,
    is_verified: (r.au_is_verified as number) ?? 0,
    created_at: r.au_created_at as number,
    updated_at: r.au_updated_at as number,
  };
}

/** The public post columns, and nothing else. */
const POST_COLS = `p.id, p.user_id, p.content, p.media_json, p.media_meta_json, p.media_type,
  p.created_at, p.deleted_at, p.scheduled_at, p.parent_id, p.club_id,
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
  club_id: string | null;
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
  club_id: p.club_id,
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
      // NOT the video's own URL: both consumers treat thumbnailUrl as an
      // image (og:image, <img src>), and handing them an .mp4 produces a
      // broken link preview. There is no thumbnail column; until there is,
      // honestly null.
      thumbnailUrl: null,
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
          WHERE ${PUBLIC_TOP_LEVEL_POST_SQL}
            AND p.created_at >= ?
            AND u.is_bot = 0 AND u.is_private = 0
            AND u.search_visible = 1
          GROUP BY lower(tag)
          ORDER BY n DESC
          LIMIT 10`,
      )
      .all<{ tag: string; n: number }>(since)
      .catch(() => [])) as { tag: string; n: number }[];

    const cats = (await db
      .prepare(
        `SELECT DISTINCT category AS name FROM tools
          WHERE is_published = 1 AND category IS NOT NULL AND category <> ''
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
      // `username` is citext, so `=` is already case-insensitive and uses the
      // unique index. lower() on both sides defeated it.
      .prepare(`SELECT ${USER_COLS} FROM users u WHERE u.username = ?`)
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
          WHERE p.user_id = ? AND ${PUBLIC_TOP_LEVEL_POST_SQL}`,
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
          WHERE p.user_id = ? AND ${PUBLIC_TOP_LEVEL_POST_SQL}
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

    /**
     * Replies live in their own `replies` table — NOT in `posts`.
     *
     * The first draft queried `posts WHERE parent_id = ?`, which is the THREAD
     * feature (a self-reply chain: `thread_id` + `is_thread_head` +
     * `parent_id`), an entirely different concept. The result was that
     * `replies` came back empty on every post while `replyCount` — read from
     * the trigger-maintained `posts.replies_count`, which counts rows in
     * `replies` — still said "12 replies". A page claiming replies it does not
     * show breaks the spec's "every count must match the body" rule.
     *
     * `is_hidden = 0` is moderation: `replies` DOES have a removal flag even
     * though `posts` does not, so a hidden reply is excluded here.
     *
     * A reply has no media and no engagement counts of its own, so it is built
     * by hand rather than through `buildPost`.
     */
    const replyRows = (await db
      .prepare(
        `SELECT r.id, r.content, r.created_at, r.user_id, ${USER_COLS_PREFIXED}
           FROM replies r JOIN users u ON u.id = r.user_id
          WHERE r.post_id = ? AND r.is_hidden = 0
          ORDER BY r.created_at ASC LIMIT 20`,
      )
      .all<Record<string, unknown>>(p.id)) as Record<string, unknown>[];

    const replies = replyRows
      .map((r) => {
        const replyAuthor = authorFromPrefixed(r);
        // A reply is judged by its AUTHOR's eligibility (section 4.3): the
        // reply itself has no media, schedule or club to disqualify it.
        const asPost: SeoPost = {
          id: r.id as string,
          user_id: r.user_id as string,
          content: (r.content as string) ?? '',
          media: [],
          media_type: null,
          created_at: r.created_at as number,
          deleted_at: null,
          scheduled_at: null,
          parent_id: p.id,
          // A reply inherits its post's reach: `replies` has no club_id, and a
          // club post never reaches here because `postState` 404s it above.
          club_id: null,
        };
        const es = embedState(asPost, replyAuthor, now);
        if (es === 'unavailable') return null;
        // A reply is not addressable on its own in the web app, so a `link`
        // embed points at the post it belongs to, not at the reply.
        if (es === 'link') return { embedState: 'link', path: `/post/${p.id}` };
        return {
          embedState: 'full',
          id: r.id as string,
          text: asPost.content,
          createdAt: iso(asPost.created_at),
          author: authorOf(replyAuthor),
        };
      })
      .filter(Boolean);

    /**
     * The previous post in a THREAD, when this post is a continuation.
     * `posts.parent_id` is the thread link, not a reply link (see above).
     */
    let parent: unknown = null;
    if (p.parent_id) {
      const pr = await db
        .prepare(
          `SELECT ${POST_COLS}, ${USER_COLS_PREFIXED} FROM posts p JOIN users u ON u.id = p.user_id
            WHERE p.id = ?`,
        )
        .get<Record<string, unknown>>(p.parent_id);
      const parentAuthor = pr ? authorFromPrefixed(pr) : null;
      const parentPost = pr ? toSeoPost(pr as unknown as PostRow) : null;
      const es = embedState(parentPost, parentAuthor, now);
      parent =
        es === 'unavailable'
          ? { embedState: 'unavailable' }
          : es === 'link'
            ? { embedState: 'link', path: `/post/${parentPost!.id}` }
            : { embedState: 'full', ...buildPost(pr as unknown as PostRow, parentAuthor!) };
    }

    // `PUBLIC_TOP_LEVEL_POST_SQL`, not a hand-written filter: the first draft
    // used `scheduled_at IS NULL`, which hides a post scheduled in the PAST
    // even though it is published, and omitted `club_id IS NULL` entirely.
    const moreRows = (await db
      .prepare(
        `SELECT p.id, p.content FROM posts p
          WHERE p.user_id = ? AND p.id <> ? AND ${PUBLIC_TOP_LEVEL_POST_SQL}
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
           FROM tools t
           LEFT JOIN users u
             ON u.id = t.owner_id
            AND u.status = 'active' AND u.deleted_at IS NULL
            AND u.is_private = 0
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
        // `price_inr` is NOT NULL DEFAULT 0, so the null branch was
        // unreachable and every free tool read "Price: ₹0". 0 means free.
        price: !t.price_inr ? 'Free' : `₹${t.price_inr}`,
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
    if (!env.OPINIONS_ENABLED || !TOPIC_SLUG_RE.test(slug)) return { status: 404 };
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

  /**
   * `/trending` — the ranked tags (sections 3.1, 6.6).
   *
   * Always indexable (`trendingState`): it is a hub page, and its value is the
   * outbound links. Only tags whose OWN page would be indexable are listed, so
   * this page never points at a `noindex` one — the same `>= 3 indexable posts
   * in 30 days` rule `hashtagState` applies.
   */
  app.get('/trending', async (): Promise<Envelope> => {
    const db = getDb();
    const since = Date.now() - 30 * 24 * 3600_000;
    const rows = (await db
      .prepare(
        `SELECT lower(t) AS tag, COUNT(*) AS n
           FROM posts p JOIN users u ON u.id = p.user_id,
                LATERAL jsonb_array_elements_text(p.hashtags_json::jsonb) AS t
          WHERE ${PUBLIC_TOP_LEVEL_POST_SQL} AND ${SEO_AUTHOR_SQL}
            AND p.created_at >= ?
          GROUP BY lower(t)
          HAVING COUNT(*) >= 3
          ORDER BY n DESC, tag ASC
          LIMIT 50`,
      )
      .all<{ tag: string; n: number }>(since)) as { tag: string; n: number }[];

    return {
      status: 200,
      robots: robotsFor(trendingState())!,
      canonicalPath: '/trending',
      data: {
        tags: rows.map((r, i) => ({
          rank: i + 1,
          tag: r.tag.normalize('NFC'),
          postCount: r.n,
        })),
      },
    };
  });

  /**
   * A hashtag's hub page (sections 3.1, 4.4).
   *
   * Indexable once at least 3 indexable posts carry the tag in the last 30
   * days (`hashtagState`) — below that it is thin content, and a site that
   * publishes a page per one-off tag generates thousands of near-empty URLs.
   *
   * The tag is matched case-insensitively against the stored JSON array and
   * the canonical form is lowercase NFC, so one visible tag is one URL.
   */
  app.get('/hashtag/:tag', async (req): Promise<Envelope> => {
    const raw = String((req.params as { tag: string }).tag ?? '');
    const tag = raw.normalize('NFC').toLowerCase();
    // Unicode-aware: Hindi and other scripts are first-class.
    if (!/^[\p{L}\p{M}\p{N}_]{1,100}$/u.test(tag)) return { status: 404 };
    const db = getDb();

    const since = Date.now() - 30 * 24 * 3600_000;
    const rows = (await db
      .prepare(
        `SELECT ${POST_COLS}, ${USER_COLS_PREFIXED}
           FROM posts p JOIN users u ON u.id = p.user_id
          WHERE ${PUBLIC_TOP_LEVEL_POST_SQL} AND ${SEO_AUTHOR_SQL}
            AND EXISTS (
              SELECT 1 FROM jsonb_array_elements_text(p.hashtags_json::jsonb) AS t
               WHERE lower(t) = ?
            )
          ORDER BY p.created_at DESC LIMIT 30`,
      )
      .all<Record<string, unknown>>(tag)) as Record<string, unknown>[];

    const now = Date.now();
    // Counted with the real function, so the page's own robots value and the
    // hashtags sitemap cannot disagree about this tag.
    const indexable = rows.filter(
      (r) =>
        postState(toSeoPost(r as unknown as PostRow), authorFromPrefixed(r), now) === 'index',
    );
    const recent = indexable.filter((r) => (r.created_at as number) >= since);
    const state = hashtagState(recent.length);

    return {
      status: 200,
      robots: robotsFor(state)!,
      canonicalPath: `/hashtag/${encodeURIComponent(tag)}`,
      data: {
        tag,
        postCount: indexable.length,
        posts: indexable.map((r) =>
          buildPost(r as unknown as PostRow, authorFromPrefixed(r)),
        ),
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

  /**
   * An epoch-millis column as an IST calendar bucket.
   *
   * `to_char(to_timestamp(x / 1000), ...)` formats in the SERVER's `TimeZone`,
   * which is UTC on RDS - so "today's posts" was a UTC day while the spec and
   * the product both mean IST. A post made at 02:00 IST landed in the previous
   * day's bucket. `AT TIME ZONE` makes it explicit and independent of server
   * configuration. India has no DST, so a fixed zone name is safe.
   */
  const istBucket = (col: string, fmt: string): string =>
    `to_char(to_timestamp(${col} / 1000) AT TIME ZONE 'Asia/Kolkata', '${fmt}')`;

  /**
   * The user predicate the profile sitemap and `userState` must agree on.
   *
   * Shared so the index, the bucket file and the page cannot drift: a URL in a
   * sitemap that its own page answers `noindex` for is a crawl budget leak and
   * a Search Console warning.
   */
  const SITEMAP_USER_SQL = SEO_AUTHOR_SQL;

  /**
   * The sitemap index.
   *
   * The bucket queries deliberately do NOT catch. They used to
   * `.catch(() => [])`, so a transient database failure returned HTTP 200 with
   * an index that silently omitted every profile and post sitemap — telling
   * Google "these no longer exist". An outage must look like an outage: an
   * uncaught error becomes a 5xx, which the renderer turns into 503 +
   * Retry-After, and Google comes back.
   */
  app.get('/sitemaps/index.xml', async (_req, reply) => {
    const db = getDb();
    const files: { name: string; lastmod: number | null }[] = [{ name: 'pages', lastmod: Date.now() }];

    // Only buckets that actually have something in them (section 8.3).
    const months = (await db
      .prepare(
        `SELECT ${istBucket('u.created_at', 'YYYY-MM')} AS m, MAX(u.created_at) AS last
           FROM users u
          WHERE ${SITEMAP_USER_SQL}
            AND (COALESCE(btrim(u.bio), '') <> ''
                 OR EXISTS (SELECT 1 FROM posts p
                             WHERE p.user_id = u.id AND ${PUBLIC_TOP_LEVEL_POST_SQL}))
          GROUP BY m ORDER BY m`,
      )
      .all<{ m: string; last: number }>()) as { m: string; last: number }[];
    for (const r of months) files.push({ name: `profiles-${r.m}`, lastmod: r.last });

    const days = (await db
      .prepare(
        `SELECT ${istBucket('p.created_at', 'YYYY-MM-DD')} AS d, MAX(p.created_at) AS last
           FROM posts p JOIN users u ON u.id = p.user_id
          WHERE ${PUBLIC_TOP_LEVEL_POST_SQL} AND ${SITEMAP_USER_SQL}
          GROUP BY d ORDER BY d DESC LIMIT 400`,
      )
      .all<{ d: string; last: number }>()) as { d: string; last: number }[];
    for (const r of days) files.push({ name: `posts-${r.d}`, lastmod: r.last });

    files.push({ name: 'hashtags', lastmod: Date.now() });
    files.push({ name: 'tools', lastmod: Date.now() });
    if (opinionsInSearch()) files.push({ name: 'opinions', lastmod: Date.now() });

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
      // The fixed hub pages. `/trending` earns its place here because it is
      // always indexable and is the crawl path to every tag.
      const now = Date.now();
      return sendXml(
        reply,
        urlset([
          { path: '/', lastmod: now },
          { path: '/trending', lastmod: now },
          { path: '/ai-network', lastmod: now },
          { path: '/videos', lastmod: now },
          ...(opinionsInSearch() ? [{ path: '/opinions', lastmod: now }] : []),
        ]),
      );
    }

    const monthly = name.match(/^profiles-(\d{4})-(\d{2})$/);
    if (monthly) {
      const rows = (await db
        .prepare(
          `SELECT ${USER_COLS},
                  (SELECT COUNT(*) FROM posts p
                    WHERE p.user_id = u.id AND ${PUBLIC_TOP_LEVEL_POST_SQL}) AS n
             FROM users u
            WHERE ${istBucket('u.created_at', 'YYYY-MM')} = ? AND ${SITEMAP_USER_SQL}
            ORDER BY u.id LIMIT ?`,
        )
        .all<UserRow & { n: number }>(`${monthly[1]}-${monthly[2]}`, LIMIT)) as (UserRow & {
        n: number;
      })[];
      /**
       * Decided by `userState`, the same function the PAGE uses - not by a
       * second filter written in SQL.
       *
       * The first version kept only rows with at least one post, which
       * silently dropped every public account that has a bio and no posts.
       * `userState` indexes those (section 4.1), so the sitemap was
       * contradicting the page. Running the real function is the only way the
       * two provably agree.
       */
      return sendXml(
        reply,
        urlset(
          rows
            .filter((r) => userState(r, r.n) === 'index')
            .map((r) => ({ path: `/profile/${r.username.toLowerCase()}`, lastmod: r.updated_at })),
        ),
      );
    }

    const daily = name.match(/^posts-(\d{4}-\d{2}-\d{2})$/);
    if (daily) {
      const rows = (await db
        .prepare(
          `SELECT ${POST_COLS}, ${USER_COLS_PREFIXED}
             FROM posts p JOIN users u ON u.id = p.user_id
            WHERE ${istBucket('p.created_at', 'YYYY-MM-DD')} = ?
              AND ${PUBLIC_TOP_LEVEL_POST_SQL} AND ${SITEMAP_USER_SQL}
            ORDER BY p.id LIMIT ?`,
        )
        .all<Record<string, unknown>>(daily[1], LIMIT)) as Record<string, unknown>[];
      /**
       * Decided by `postState`, the same function the page uses.
       *
       * Replicating the thin-content rule in SQL does not work: `length()`
       * counts code points while the page counts GRAPHEMES, and graphemes are
       * always fewer - so `length(content) >= 20` over-includes, listing posts
       * whose own page answers `noindex`. Running the function is exact.
       */
      const nowMs = Date.now();
      return sendXml(
        reply,
        urlset(
          rows
            .filter((r) => {
              const post = toSeoPost(r as unknown as PostRow);
              return postState(post, authorFromPrefixed(r), nowMs) === 'index';
            })
            .map((r) => ({ path: `/post/${r.id as string}`, lastmod: r.created_at as number })),
        ),
      );
    }

    if (name === 'hashtags') {
      /**
       * The tags worth a page: at least 3 indexable posts in the last 30 days
       * (section 4.4), most active first, capped at the top 10,000.
       *
       * The `>= 3` threshold is the same number `hashtagState` uses, so a tag
       * listed here is one whose page answers `index` — the page and the
       * sitemap agree by construction rather than by coincidence.
       */
      const since = Date.now() - 30 * 24 * 3600_000;
      const rows = (await db
        .prepare(
          `SELECT lower(t) AS tag, COUNT(*) AS n, MAX(p.created_at) AS last
             FROM posts p JOIN users u ON u.id = p.user_id,
                  LATERAL jsonb_array_elements_text(p.hashtags_json::jsonb) AS t
            WHERE ${PUBLIC_TOP_LEVEL_POST_SQL} AND ${SEO_AUTHOR_SQL}
              AND p.created_at >= ?
            GROUP BY lower(t)
            HAVING COUNT(*) >= 3
            ORDER BY n DESC, tag ASC
            LIMIT ?`,
        )
        .all<{ tag: string; n: number; last: number }>(since, LIMIT)) as {
        tag: string;
        n: number;
        last: number;
      }[];
      return sendXml(
        reply,
        urlset(
          rows.map((r) => ({
            path: `/hashtag/${encodeURIComponent(r.tag.normalize('NFC'))}`,
            lastmod: r.last,
          })),
        ),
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
      if (!opinionsInSearch()) return reply.code(404).send();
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
