import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, Cursor, IdParam } from '../lib/validate.js';
import { decodeCursor, decodeFeedCursor, encodeCursor, encodeFeedCursor, makeId } from '../lib/paginate.js';
import { extractHashtags, publicPost, safeParse, type PollShape, type PostRow } from '../lib/serializers.js';
import { hiddenUserIds, isBlockedEitherWay } from '../lib/blocks.js';
import { hiddenAccountIds } from '../lib/accountStatus.js';

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * `scheduledAt` accepts either epoch millis (UTC) or an ISO-8601 instant, and is
 * always normalized to epoch millis. Timezone choice is a client concern: the
 * client resolves the user's picked wall-clock time to an absolute instant and
 * sends that; the server only ever stores/compares UTC millis.
 */
const ScheduledAt = z
  .union([z.number().int(), z.string().min(1).max(64)])
  .transform((v) => (typeof v === 'number' ? v : Date.parse(v)))
  .refine((v) => Number.isFinite(v), { message: 'scheduledAt must be epoch millis or an ISO-8601 instant' })
  .refine((v) => v <= Date.now() + ONE_YEAR_MS, { message: 'scheduledAt is more than a year away' });

const CreatePostBody = z
  .object({
    content: z.string().max(5000).default(''),
    media: z.array(z.string().url()).max(8).default([]),
    mediaType: z.enum(['image', 'video']).optional(),
    clubId: z.string().min(1).max(128).optional(),
    threadId: z.string().min(1).max(128).optional(),
    parentId: z.string().min(1).max(128).optional(),
    isThreadHead: z.boolean().default(true),
    replyPermission: z.enum(['everyone', 'following', 'mentioned', 'verified']).default('everyone'),
    scheduledAt: ScheduledAt.nullish(),
    // 2-4 non-empty option labels. Every client has shipped a poll button
    // since launch, but this schema is `.strict()` and never accepted the key,
    // so the payload was dropped on the floor (migration 033).
    poll: z.array(z.string().trim().min(1).max(80)).min(2).max(4).optional(),
  })
  .strict()
  .refine((b) => b.content.trim().length > 0 || b.media.length > 0, {
    message: 'post must have content or media',
    path: ['content'],
  });

const UpdatePostBody = z
  .object({
    content: z.string().max(5000).optional(),
    media: z.array(z.string().url()).max(8).optional(),
    replyPermission: z.enum(['everyone', 'following', 'mentioned', 'verified']).optional(),
    // `null` publishes a scheduled post immediately; a value re-schedules it.
    scheduledAt: ScheduledAt.nullish(),
  })
  .strict();

const HashtagParam = z.object({ tag: z.string().min(1).max(60) }).strict();

const PollVoteBody = z.object({ optionIndex: z.number().int().min(0).max(3) }).strict();

/**
 * Hashtags that mark a post as "news" for `GET /posts/news`. Lowercased, i.e.
 * exactly how `post_hashtags.tag` stores tags.
 */
const NEWS_TAGS = [
  'news',
  'breaking',
  'breakingnews',
  'update',
  'updates',
  'headline',
  'headlines',
  'alert',
  'currentaffairs',
  'worldnews',
  'technews',
];

const NewsQuery = z
  .object({
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
const ByUserParam = z.object({ userId: z.string().min(1).max(128) }).strict();

/**
 * `social` = everything that is not a video post; `video` = the video feed.
 * `seed` (client 2026-08-17): a fresh random string per REFRESH makes page 1 a
 * seeded random sample of each tier instead of the same newest-first window —
 * "show different posts, like random shuffling". The seed rides inside the
 * returned cursor so load-more pages continue the SAME shuffle without dups.
 * No seed = the legacy newest-first ordering (Android/web unchanged).
 */
const FeedQuery = Cursor.extend({
  contentType: z.enum(['social', 'video']).optional(),
  seed: z.string().min(1).max(64).optional(),
}).strict();

const ReportPostBody = z
  .object({
    reason: z.string().trim().min(1).max(120),
    details: z.string().trim().max(2000).optional(),
  })
  .strict();

/**
 * SQL predicate: this post is live *right now*. A future `scheduled_at` keeps it
 * out of every read path until the instant passes, at which point the same
 * predicate starts matching — i.e. the post publishes itself. See the note on
 * `GET /feed` for why this is a filter rather than a background sweep.
 */
export function publishedSql(alias?: string): string {
  const p = alias ? `${alias}.` : '';
  return `(${p}scheduled_at IS NULL OR ${p}scheduled_at <= (EXTRACT(EPOCH FROM now()) * 1000)::bigint)`;
}

/**
 * SQL predicate: this post's author isn't deactivated / pending_deletion right
 * now. Applied everywhere `publishedSql` is (migration 031 — account
 * lifecycle) — a deactivated account's posts disappear from every feed/search/
 * profile surface, including its own, and reappear automatically the moment
 * the account is reactivated (same filter-not-sweep shape as `publishedSql`,
 * no extra bookkeeping needed on deactivate/reactivate).
 */
export function authorActiveSql(alias?: string): string {
  const p = alias ? `${alias}.` : '';
  return `NOT EXISTS (SELECT 1 FROM users u WHERE u.id = ${p}user_id AND u.status IN ('deactivated', 'pending_deletion'))`;
}

/** Single-row equivalent of {@link authorActiveSql}, for read paths that already have the id in hand. */
async function isAuthorUnavailable(userId: string): Promise<boolean> {
  const row = await getDb()
    .prepare(`SELECT 1 AS ok FROM users WHERE id = ? AND status IN ('deactivated', 'pending_deletion')`)
    .get(userId);
  return !!row;
}

/**
 * A post counts as "video" if the client tagged it `media_type = 'video'` OR any
 * attached media URL has a video extension (older posts predate media_type).
 * COALESCE keeps the expression 3-valued-logic-safe so `NOT (...)` works for the
 * social feed.
 */
const VIDEO_SQL = `(COALESCE(p.media_type, '') = 'video' OR COALESCE(p.media_json, '') ~* '\\.(mp4|mov|m4v|webm|avi)')`;

// A post is feed-visible only if it isn't a thread continuation. Heads have
// is_thread_head = 1 (the column default); continuations carry the head's id
// (or the web's synthetic thread-… key) in thread_id with is_thread_head = 0.
const THREAD_HEAD_SQL = "(p.thread_id IS NULL OR p.is_thread_head = 1)";

/**
 * v2 feed cursor: an independent keyset position per feed tier, because the
 * interleaved page is not one sortable stream. Encoded `v2|<json>` base64url;
 * anything that doesn't decode to that shape is a legacy cursor.
 */
type InterleavePos = { createdAt?: number; h?: string; id: string };
type InterleaveCursor = Record<number, InterleavePos | undefined> & { s?: string };

function encodeInterleaveCursor(pos: InterleaveCursor): string {
  return Buffer.from(`v2|${JSON.stringify(pos)}`, 'utf8').toString('base64url');
}

function decodeInterleaveCursor(raw?: string): InterleaveCursor | null {
  if (!raw) return null;
  try {
    const s = Buffer.from(raw, 'base64url').toString('utf8');
    if (!s.startsWith('v2|')) return null;
    const parsed = JSON.parse(s.slice(3)) as InterleaveCursor;
    return typeof parsed === 'object' && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Interest strings are free text chosen at signup ("Artificial Intelligence"),
 * while post topics live in `post_hashtags.tag` — lowercase [a-z0-9_]. Expand
 * each interest into the tag spellings it could plausibly match.
 */
export function interestTokens(interests: string[]): string[] {
  const out = new Set<string>();
  for (const raw of interests) {
    const lower = raw.trim().toLowerCase();
    if (!lower) continue;
    out.add(lower); // "technology"
    const squashed = lower.replace(/[^a-z0-9]/g, '');
    if (squashed) out.add(squashed); // "artificial intelligence" → "artificialintelligence"
    for (const w of lower.split(/[^a-z0-9]+/)) if (w.length >= 3) out.add(w); // → "artificial", "intelligence"
  }
  return [...out];
}

async function loadInterestTokens(userId: string): Promise<string[]> {
  const rows = (await getDb().prepare('SELECT interest FROM user_interests WHERE user_id = ?').all(userId)) as {
    interest: string;
  }[];
  return interestTokens(rows.map((r) => r.interest));
}

type Counts = { likes: number; reposts: number; comments: number; shares: number; impressions: number };

async function loadCounts(postIds: string[]): Promise<Map<string, Counts>> {
  const out = new Map<string, Counts>();
  if (postIds.length === 0) return out;
  const db = getDb();
  for (const id of postIds) out.set(id, { likes: 0, reposts: 0, comments: 0, shares: 0, impressions: 0 });
  // Likes/reposts/shares/impressions come from the denormalized trigger-maintained
  // counters (one query instead of four GROUP BY scans per page).
  //
  // The reply count deliberately does NOT: it is counted live from `replies`,
  // the table the replies actually live in. `posts.replies_count` was silently
  // drifting to 0 for rows whose reply was inserted while the trigger was not
  // installed (see migration 017), which is the "A replied to B's post, still
  // shows 0 replies" bug — and it showed up in the feed, the post detail view
  // and the profile alike because every read path funnels through here. The
  // live count also matches what `GET /posts/:id/replies` returns, since both
  // exclude replies the post author has hidden.
  const ph = postIds.map(() => '?').join(',');
  const rows = (await db
    .prepare(
      `SELECT p.id,
              p.likes_count, p.reposts_count, p.shares_count, p.impressions_count,
              (SELECT COUNT(*) FROM replies r WHERE r.post_id = p.id AND r.is_hidden = 0) AS replies_live
         FROM posts p WHERE p.id IN (${ph})`,
    )
    .all(...postIds)) as {
    id: string;
    likes_count: number;
    reposts_count: number;
    replies_live: number;
    shares_count: number;
    impressions_count: number;
  }[];
  for (const r of rows) {
    out.set(r.id, {
      likes: r.likes_count,
      reposts: r.reposts_count,
      comments: Number(r.replies_live) || 0,
      shares: r.shares_count,
      impressions: r.impressions_count,
    });
  }
  return out;
}

async function loadAuthors(userIds: string[]) {
  const map = new Map<
    string,
    { name: string; username: string; avatar: string | null; subscriptionTier: string; isBot: number }
  >();
  if (userIds.length === 0) return map;
  const ph = userIds.map(() => '?').join(',');
  const rows = (await getDb()
    .prepare(`SELECT id, name, username, avatar_url, subscription_tier, is_bot FROM users WHERE id IN (${ph})`)
    .all(...userIds)) as {
    id: string;
    name: string;
    username: string;
    avatar_url: string | null;
    subscription_tier: string;
    is_bot: number;
  }[];
  for (const r of rows)
    map.set(r.id, {
      name: r.name,
      username: r.username,
      avatar: r.avatar_url,
      subscriptionTier: r.subscription_tier,
      isBot: r.is_bot,
    });
  return map;
}

async function loadViewerState(viewerId: string | null, postIds: string[]) {
  const out = new Map<string, { isLiked: boolean; isReposted: boolean; isSaved: boolean }>();
  for (const id of postIds) out.set(id, { isLiked: false, isReposted: false, isSaved: false });
  if (!viewerId || postIds.length === 0) return out;
  const ph = postIds.map(() => '?').join(',');
  const db = getDb();
  for (const r of (await db.prepare(`SELECT post_id FROM post_likes WHERE user_id = ? AND post_id IN (${ph})`).all(viewerId, ...postIds)) as { post_id: string }[]) {
    const v = out.get(r.post_id);
    if (v) v.isLiked = true;
  }
  for (const r of (await db.prepare(`SELECT post_id FROM post_reposts WHERE user_id = ? AND post_id IN (${ph})`).all(viewerId, ...postIds)) as { post_id: string }[]) {
    const v = out.get(r.post_id);
    if (v) v.isReposted = true;
  }
  for (const r of (await db.prepare(`SELECT post_id FROM post_saves WHERE user_id = ? AND post_id IN (${ph})`).all(viewerId, ...postIds)) as { post_id: string }[]) {
    const v = out.get(r.post_id);
    if (v) v.isSaved = true;
  }
  return out;
}

/**
 * Poll tallies for a page of posts: the per-option vote counts plus the
 * viewer's own choice (null when they have not voted, or are logged out).
 * Two queries for the whole page, never one per post.
 */
async function loadPolls(rows: PostRow[], viewerId: string | null): Promise<Map<string, PollShape>> {
  const out = new Map<string, PollShape>();
  const pollRows = rows.filter((r) => r.poll_json);
  if (pollRows.length === 0) return out;
  for (const r of pollRows) {
    const options = safeParse<string[]>(r.poll_json ?? null);
    if (!options || options.length < 2) continue;
    out.set(r.id, { options, votes: options.map(() => 0), totalVotes: 0, myVote: null });
  }
  const ids = [...out.keys()];
  if (ids.length === 0) return out;
  const ph = ids.map(() => '?').join(',');
  const db = getDb();
  const tallies = (await db
    .prepare(
      `SELECT post_id, option_index, COUNT(*)::int AS n FROM post_poll_votes
        WHERE post_id IN (${ph}) GROUP BY post_id, option_index`,
    )
    .all(...ids)) as { post_id: string; option_index: number; n: number }[];
  for (const t of tallies) {
    const poll = out.get(t.post_id);
    if (!poll || t.option_index < 0 || t.option_index >= poll.votes.length) continue;
    poll.votes[t.option_index] = t.n;
    poll.totalVotes += t.n;
  }
  if (viewerId) {
    const mine = (await db
      .prepare(`SELECT post_id, option_index FROM post_poll_votes WHERE user_id = ? AND post_id IN (${ph})`)
      .all(viewerId, ...ids)) as { post_id: string; option_index: number }[];
    for (const m of mine) {
      const poll = out.get(m.post_id);
      if (poll) poll.myVote = m.option_index;
    }
  }
  return out;
}

export async function decoratePosts(rows: PostRow[], viewerId: string | null) {
  // Single choke point for every post read path (feed, trending, by-user,
  // by-hashtag, saved), so a block hides content everywhere consistently.
  const hidden = await hiddenUserIds(viewerId);
  if (hidden.size > 0) rows = rows.filter((r) => !hidden.has(r.user_id));
  // Deactivated / pending-deletion authors vanish from EVERY post surface —
  // feed, profile, hashtag, trending, search, saved — because they all funnel
  // through here. A post outliving the decision to deactivate is the failure
  // this prevents.
  const inactive = await hiddenAccountIds(rows.map((r) => r.user_id));
  if (inactive.size > 0) rows = rows.filter((r) => !inactive.has(r.user_id));
  const ids = rows.map((r) => r.id);
  const counts = await loadCounts(ids);
  const authors = await loadAuthors([...new Set(rows.map((r) => r.user_id))]);
  const state = await loadViewerState(viewerId, ids);
  const polls = await loadPolls(rows, viewerId);
  return rows.map((r) =>
    publicPost(
      r,
      authors.get(r.user_id) ?? null,
      counts.get(r.id) ?? { likes: 0, reposts: 0, comments: 0, shares: 0, impressions: 0 },
      state.get(r.id) ?? { isLiked: false, isReposted: false, isSaved: false },
      polls.get(r.id) ?? null,
    ),
  );
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/posts', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreatePostBody);
    const id = makeId('pst');
    const now = Date.now();
    const hashtags = extractHashtags(body.content);
    const db = getDb();

    if (body.clubId) {
      const member = (await db
        .prepare("SELECT muted_until FROM club_members WHERE club_id = ? AND user_id = ? AND status = 'active'")
        .get(body.clubId, userId)) as { muted_until: number | null } | undefined;
      if (!member) throw Forbidden('not a club member');
      // A club mute has to actually stop them posting — otherwise the admin
      // action is a toast and nothing else (migration 028). `muted_until = 0`
      // means indefinitely; any other value expires on its own.
      const muted = member.muted_until !== null && (member.muted_until === 0 || member.muted_until > now);
      if (muted) throw Forbidden('you are muted in this club');
    }

    // A scheduled instant that has already passed is just "post now".
    const scheduledAt = body.scheduledAt != null && body.scheduledAt > now ? body.scheduledAt : null;

    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO posts (id, user_id, content, media_json, media_type, hashtags_json, club_id, thread_id, parent_id, is_thread_head, reply_permission, created_at, scheduled_at, poll_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        userId,
        body.content,
        JSON.stringify(body.media),
        body.mediaType ?? null,
        JSON.stringify(hashtags),
        body.clubId ?? null,
        body.threadId ?? null,
        body.parentId ?? null,
        body.isThreadHead ? 1 : 0,
        body.replyPermission,
        // A scheduled post is stamped with its SCHEDULED time — the audience
        // sees "4:00 PM" on a post that went live at 4:00 PM, not the moment
        // the author pressed Schedule (client 2026-08-04, issue 5). Ordering
        // and the live-gate both key off these columns and stay consistent.
        scheduledAt ?? now,
        scheduledAt,
        body.poll ? JSON.stringify(body.poll) : null,
      );
      const insTag = db.prepare('INSERT INTO post_hashtags (post_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING');
      for (const t of hashtags) await insTag.run(id, t);
    })();

    const row = (await db.prepare('SELECT * FROM posts WHERE id = ?').get(id)) as PostRow;
    reply.code(201);
    return { post: (await decoratePosts([row], userId))[0] };
  });

  // The author's own not-yet-published posts, soonest first. Everyone else is
  // served by the `published` filter and never sees these.
  app.get('/posts/scheduled', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, Cursor);
    const rows = (await getDb()
      .prepare(
        `SELECT * FROM posts
          WHERE user_id = ? AND deleted_at IS NULL
            AND scheduled_at IS NOT NULL AND scheduled_at > (EXTRACT(EPOCH FROM now()) * 1000)::bigint
          ORDER BY scheduled_at ASC, id ASC LIMIT ?`,
      )
      .all(me, q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, me), nextCursor: null };
  });

  app.get('/posts/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const viewer = tryCurrentUserId(req);
    const row = (await getDb().prepare('SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL').get(id)) as PostRow | undefined;
    if (!row) throw NotFound('post not found');
    // A future-scheduled post exists only for its author until it publishes.
    if (row.scheduled_at && row.scheduled_at > Date.now() && row.user_id !== viewer) throw NotFound('post not found');
    // A block hides content in BOTH directions everywhere. The feed already
    // filtered this author out; the direct read has to agree or a cached id /
    // deep link keeps the post reachable (client 2026-08-16, issue 13).
    if (await isBlockedEitherWay(viewer, row.user_id)) throw NotFound('post not found');
    if (await isAuthorUnavailable(row.user_id)) throw NotFound('post not found');
    return { post: (await decoratePosts([row], viewer))[0] };
  });

  /**
   * The full thread a post belongs to, oldest first — the x.com "view post"
   * page renders these connected under the head, before the replies (client
   * 2026-08-18, issue 4: threads existed in the data but nothing ever served
   * them back, so the thread "vanished" after posting).
   *
   * Thread key: continuations carry `thread_id` = the head's id (mobile) or
   * the web's synthetic `thread-…` key; a mobile head's own thread_id is NULL,
   * so the key is COALESCE(thread_id, id). Returns every member INCLUDING the
   * head; a post with no thread returns `{ posts: [] }`.
   */
  app.get('/posts/:id/thread', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const viewer = tryCurrentUserId(req);
    const db = getDb();
    const row = (await db.prepare('SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL').get(id)) as PostRow | undefined;
    if (!row) throw NotFound('post not found');
    if (row.scheduled_at && row.scheduled_at > Date.now() && row.user_id !== viewer) throw NotFound('post not found');
    if (await isBlockedEitherWay(viewer, row.user_id)) throw NotFound('post not found');

    const key = row.thread_id ?? row.id;
    const hasThread =
      row.thread_id !== null ||
      !!(await db.prepare('SELECT 1 FROM posts WHERE thread_id = ? AND deleted_at IS NULL LIMIT 1').get(key));
    if (!hasThread) return { posts: [] };

    const params: unknown[] = [key, key];
    let where = `(p.id = ? OR p.thread_id = ?) AND p.deleted_at IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')}`;
    if (viewer) {
      // Authors see their own still-scheduled continuations.
      where = `(p.id = ? OR p.thread_id = ?) AND p.deleted_at IS NULL AND (${publishedSql('p')} OR p.user_id = ?) AND ${authorActiveSql('p')}`;
      params.push(viewer);
    }
    const rows = (await db
      .prepare(`SELECT p.* FROM posts p WHERE ${where} ORDER BY p.created_at ASC, p.id ASC LIMIT 25`)
      .all(...params)) as PostRow[];
    return { posts: await decoratePosts(rows, viewer) };
  });

  app.patch('/posts/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, UpdatePostBody);
    const db = getDb();
    const row = (await db.prepare('SELECT user_id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id)) as { user_id: string } | undefined;
    if (!row) throw NotFound('post not found');
    if (row.user_id !== userId) throw Forbidden('not your post');
    const sets: string[] = [];
    const vals: unknown[] = [];
    let newHashtags: string[] | null = null;
    if (body.content !== undefined) {
      newHashtags = extractHashtags(body.content);
      sets.push('content = ?', 'hashtags_json = ?');
      vals.push(body.content, JSON.stringify(newHashtags));
    }
    if (body.media) {
      sets.push('media_json = ?');
      vals.push(JSON.stringify(body.media));
    }
    if (body.replyPermission) {
      sets.push('reply_permission = ?');
      vals.push(body.replyPermission);
    }
    // `scheduledAt: null` publishes now; a future instant re-schedules; a past
    // instant is treated as "publish now".
    if (body.scheduledAt !== undefined) {
      sets.push('scheduled_at = ?');
      vals.push(body.scheduledAt != null && body.scheduledAt > Date.now() ? body.scheduledAt : null);
    }
    await db.transaction(async () => {
      if (sets.length > 0) await db.prepare(`UPDATE posts SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
      if (newHashtags) {
        await db.prepare('DELETE FROM post_hashtags WHERE post_id = ?').run(id);
        const insTag = db.prepare('INSERT INTO post_hashtags (post_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING');
        for (const t of newHashtags) await insTag.run(id, t);
      }
    })();
    const updated = (await db.prepare('SELECT * FROM posts WHERE id = ?').get(id)) as PostRow;
    return { post: (await decoratePosts([updated], userId))[0] };
  });

  app.delete('/posts/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT user_id FROM posts WHERE id = ?').get(id)) as { user_id: string } | undefined;
    if (!row) throw NotFound('post not found');
    if (row.user_id !== userId) throw Forbidden('not your post');
    await db.prepare('UPDATE posts SET deleted_at = ? WHERE id = ?').run(Date.now(), id);
    return { ok: true };
  });

  /**
   * PERSONALIZED, INTERLEAVED FEED.
   *
   * Every post gets a computed `feed_tier` (disjoint — a post lands in its
   * BEST tier only):
   *
   *   0 — the viewer's own posts and posts by accounts they FOLLOW
   *   1 — posts whose hashtags overlap the viewer's INTEREST topics
   *   2 — TRENDING: posted in the last 7 days with engagement (≥1 like)
   *   3 — everything else (recent fallback)
   *
   * The page is assembled by ROTATION, not by exhausting tiers in order: at
   * most {@link BLOCK} (3) consecutive posts from one tier, then the next tier
   * takes over (followed → interests → trending → recent → back to followed),
   * skipping tiers with nothing left. A page holds `limit` (default 20) posts.
   * Because a tier block never exceeds 3, no author can occupy more than 3
   * consecutive slots either. Same logic serves the Videos tab via
   * `contentType=video`.
   *
   * Paging: each tier is an independent keyset stream ordered
   * `(created_at DESC, id DESC)`; the cursor stores a per-tier position
   * (`v2|{tier→createdAt_id}` base64url). Legacy single-stream cursors from
   * older clients still page through the pre-interleave path below.
   *
   * Degenerate cases fall back gracefully: an anonymous viewer (or one with no
   * follows/interests) has empty tiers 0–1 and gets trending+recent rotation;
   * with no trending either it's plain reverse-chronological.
   */
  app.get('/feed', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, FeedQuery);
    const viewer = tryCurrentUserId(req);

    // ── base set + tier CASE (shared by both paths) ───────────────────────
    // Thread continuations never appear as standalone feed items — only the
    // head does; the rest render on the head's post page (client 2026-08-18).
    const base = ['p.deleted_at IS NULL', 'p.club_id IS NULL', publishedSql('p'), authorActiveSql('p'), THREAD_HEAD_SQL];
    if (q.contentType === 'video') base.push(VIDEO_SQL);
    else if (q.contentType === 'social') base.push(`NOT ${VIDEO_SQL}`);
    // Muting a user hides their posts from the muter's feed entirely, until
    // they unmute (it used to only suppress push notifications).
    const muteParams: unknown[] = [];
    if (viewer) {
      base.push('NOT EXISTS (SELECT 1 FROM user_mutes mu WHERE mu.muter_id = ? AND mu.muted_id = p.user_id)');
      muteParams.push(viewer);
    }

    const TRENDING_SQL = `(p.created_at > ? AND EXISTS (SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id))`;
    const trendingSince = Date.now() - 7 * 24 * 60 * 60 * 1000;

    const tierParams: unknown[] = [];
    let tierSql: string;
    if (viewer) {
      const tokens = await loadInterestTokens(viewer);
      tierParams.push(viewer, viewer, tokens, trendingSince);
      tierSql = `CASE
            WHEN p.user_id = ? THEN 0
            WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followed_id = p.user_id) THEN 0
            WHEN EXISTS (
              SELECT 1 FROM post_hashtags h
               WHERE h.post_id = p.id AND h.tag = ANY (?::text[])
            ) THEN 1
            WHEN ${TRENDING_SQL} THEN 2
            ELSE 3
          END`;
    } else {
      tierParams.push(trendingSince);
      tierSql = `CASE WHEN ${TRENDING_SQL} THEN 2 ELSE 3 END`;
    }

    // ── legacy cursors: keep the old single-stream keyset so clients that
    //    started paging before this deploy finish their scroll coherently ──
    const legacyCur = q.cursor && !decodeInterleaveCursor(q.cursor) ? decodeFeedCursor(q.cursor) : null;
    if (legacyCur) {
      // Bind order must match SQL text order: SELECT-list tier binds, then the
      // inner WHERE (mute), then the outer keyset.
      const params: unknown[] = [...tierParams, ...muteParams];
      let outer: string;
      if (legacyCur.tier !== null) {
        outer =
          '(ranked.feed_tier > ? OR (ranked.feed_tier = ? AND (ranked.created_at < ? OR (ranked.created_at = ? AND ranked.id < ?))))';
        params.push(legacyCur.tier, legacyCur.tier, legacyCur.createdAt, legacyCur.createdAt, legacyCur.id);
      } else {
        outer = '(ranked.created_at < ? OR (ranked.created_at = ? AND ranked.id < ?))';
        params.push(legacyCur.createdAt, legacyCur.createdAt, legacyCur.id);
      }
      const rows = (await getDb()
        .prepare(
          `SELECT * FROM (
               SELECT p.*, ${tierSql} AS feed_tier
                 FROM posts p
                WHERE ${base.join(' AND ')}
             ) ranked
            WHERE ${outer}
            ORDER BY ranked.feed_tier ASC, ranked.created_at DESC, ranked.id DESC
            LIMIT ?`,
        )
        .all(...params, q.limit)) as (PostRow & { feed_tier: number })[];
      const last = rows[rows.length - 1];
      const next = rows.length === q.limit ? encodeFeedCursor(Number(last.feed_tier), last.created_at, last.id) : null;
      return { posts: await decoratePosts(rows, viewer), nextCursor: next };
    }

    // ── interleaved path ──────────────────────────────────────────────────
    const cursorPos = decodeInterleaveCursor(q.cursor) ?? {};
    // A refresh sends a fresh `seed`; load-more finds it inside the cursor.
    // With a seed, every tier is ordered by md5(seed || id) — a stable random
    // permutation of the WHOLE tier pool, so each refresh surfaces different
    // posts while pagination within one shuffle stays gap- and dup-free.
    const seed = q.seed ?? (typeof cursorPos.s === 'string' ? cursorPos.s : undefined);
    const db = getDb();
    const tiers = viewer ? [0, 1, 2, 3] : [2, 3];

    // Fetch up to `limit` candidates per tier (worst case one tier fills the
    // whole page). Each tier is its own keyset stream.
    const pools = new Map<number, (PostRow & { feed_tier: number; shuffle_key?: string })[]>();
    await Promise.all(
      tiers.map(async (t) => {
        const shuffleSelect = seed ? 'md5(? || p.id) AS shuffle_key, ' : '';
        const params: unknown[] = seed
          ? [seed, ...tierParams, ...muteParams, t]
          : [...tierParams, ...muteParams, t];
        let keyset = 'TRUE';
        const pos = cursorPos[t];
        if (pos && seed && pos.h) {
          keyset = '(ranked.shuffle_key > ? OR (ranked.shuffle_key = ? AND ranked.id > ?))';
          params.push(pos.h, pos.h, pos.id);
        } else if (pos && !seed && pos.createdAt !== undefined) {
          keyset = '(ranked.created_at < ? OR (ranked.created_at = ? AND ranked.id < ?))';
          params.push(pos.createdAt, pos.createdAt, pos.id);
        }
        const order = seed
          ? 'ranked.shuffle_key ASC, ranked.id ASC'
          : 'ranked.created_at DESC, ranked.id DESC';
        const rows = (await db
          .prepare(
            `SELECT * FROM (
                 SELECT ${shuffleSelect}p.*, ${tierSql} AS feed_tier
                   FROM posts p
                  WHERE ${base.join(' AND ')}
               ) ranked
              WHERE ranked.feed_tier = ? AND ${keyset}
              ORDER BY ${order}
              LIMIT ?`,
          )
          .all(...params, q.limit)) as (PostRow & { feed_tier: number; shuffle_key?: string })[];
        pools.set(t, rows);
      }),
    );

    // Rotate: up to BLOCK posts per tier per turn, cycling tiers, skipping
    // exhausted ones, until the page is full or nothing is left.
    const BLOCK = 3;
    const idx = new Map<number, number>(tiers.map((t) => [t, 0]));
    const page: (PostRow & { feed_tier: number; shuffle_key?: string })[] = [];
    while (page.length < q.limit) {
      let progressed = false;
      for (const t of tiers) {
        const pool = pools.get(t)!;
        let i = idx.get(t)!;
        let took = 0;
        while (took < BLOCK && i < pool.length && page.length < q.limit) {
          page.push(pool[i]);
          i++;
          took++;
        }
        idx.set(t, i);
        if (took > 0) progressed = true;
        if (page.length >= q.limit) break;
      }
      if (!progressed) break;
    }

    // Per-tier next positions: last consumed row per tier, else carry the
    // incoming position (an untouched tier keeps its place).
    const nextPos: InterleaveCursor = {};
    if (seed) nextPos.s = seed;
    let anyRemaining = false;
    for (const t of tiers) {
      const pool = pools.get(t)!;
      const consumed = idx.get(t)!;
      if (consumed > 0) {
        const lastRow = pool[consumed - 1];
        nextPos[t] = seed
          ? { h: lastRow.shuffle_key, id: lastRow.id }
          : { createdAt: lastRow.created_at, id: lastRow.id };
      } else if (cursorPos[t]) {
        nextPos[t] = cursorPos[t];
      }
      // More rows may exist when the pool wasn't fully consumed, or was
      // fetched full (there could be another page behind it).
      if (consumed < pool.length || pool.length === q.limit) anyRemaining = true;
    }
    const next = page.length === q.limit && anyRemaining ? encodeInterleaveCursor(nextPos) : null;
    return { posts: await decoratePosts(page, viewer), nextCursor: next };
  });

  app.get('/feed/following', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, FeedQuery);
    const cur = decodeCursor(q.cursor);
    const params: unknown[] = [me];
    let where = `p.deleted_at IS NULL AND p.club_id IS NULL AND f.follower_id = ? AND ${publishedSql('p')} AND ${authorActiveSql('p')}`;
    if (q.contentType === 'video') where += ` AND ${VIDEO_SQL}`;
    else if (q.contentType === 'social') where += ` AND NOT ${VIDEO_SQL}`;
    if (cur) {
      where += ' AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM posts p JOIN follows f ON f.followed_id = p.user_id
         WHERE ${where} AND ${THREAD_HEAD_SQL} ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
      )
      .all(...params, q.limit)) as PostRow[];
    const next = rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    return { posts: await decoratePosts(rows, me), nextCursor: next };
  });

  app.get('/feed/trending', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, Cursor);
    const since = Date.now() - 1000 * 60 * 60 * 48; // 48h
    const rows = (await getDb()
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) * 1
              + (SELECT COUNT(*) FROM post_reposts r WHERE r.post_id = p.id) * 2
              + (SELECT COUNT(*) FROM replies   c WHERE c.post_id = p.id) * 3 AS score
         FROM posts p
         WHERE p.deleted_at IS NULL AND p.club_id IS NULL AND p.created_at >= ? AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND ${THREAD_HEAD_SQL}
         ORDER BY score DESC, p.created_at DESC LIMIT ?`,
      )
      .all(since, q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, tryCurrentUserId(req)) };
  });

  app.get('/posts/by-user/:userId', { preHandler: optionalUser }, async (req) => {
    const { userId } = parseParams(req, ByUserParam);
    const q = parseQuery(req, Cursor);
    const cur = decodeCursor(q.cursor);
    const viewer = tryCurrentUserId(req);
    // Blocked either way -> the author has no visible posts for this viewer.
    if (await isBlockedEitherWay(viewer, userId)) return { posts: [], nextCursor: null };
    const params: unknown[] = [userId];
    let where = 'user_id = ? AND deleted_at IS NULL AND club_id IS NULL';
    // Authors see their own pending scheduled posts on their profile; nobody else does.
    if (viewer !== userId) where += ` AND ${publishedSql()}`;
    // A deactivated/pending_deletion author's posts hide from EVERYONE, self
    // included — matches the profile-withhold above, which already turns this
    // whole endpoint moot for a viewer (they get the anonymized stub instead).
    where += ` AND ${authorActiveSql()}`;
    if (cur) {
      where += ' AND (created_at < ? OR (created_at = ? AND id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(`SELECT * FROM posts WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ?`)
      .all(...params, q.limit)) as PostRow[];
    const next = rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    return { posts: await decoratePosts(rows, viewer), nextCursor: next };
  });

  // Posts a user has reposted (web Profile "Reposts" tab). Ordered by repost time.
  app.get('/posts/reposts-by-user/:userId', { preHandler: optionalUser }, async (req) => {
    const { userId } = parseParams(req, ByUserParam);
    const q = parseQuery(req, Cursor);
    if (await isBlockedEitherWay(tryCurrentUserId(req), userId)) return { posts: [], nextCursor: null };
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM post_reposts r
           JOIN posts p ON p.id = r.post_id
          WHERE r.user_id = ? AND p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')}
          ORDER BY r.created_at DESC LIMIT ?`,
      )
      .all(userId, q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, tryCurrentUserId(req)), nextCursor: null };
  });

  app.get('/posts/by-hashtag/:tag', { preHandler: optionalUser }, async (req) => {
    const { tag } = parseParams(req, HashtagParam);
    const q = parseQuery(req, Cursor);
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM posts p
           JOIN post_hashtags h ON h.post_id = p.id
          WHERE h.tag = ? AND p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND ${THREAD_HEAD_SQL}
          ORDER BY p.created_at DESC LIMIT ?`,
      )
      .all(tag.toLowerCase(), q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, tryCurrentUserId(req)) };
  });

  /**
   * Recent posts carrying any news-ish hashtag (NEWS_TAGS). Same visibility
   * rules as the feed — published, not deleted, not club posts, blocked users
   * hidden by decoratePosts — with the standard keyset cursor over
   * (created_at DESC, id DESC). Response: `{ posts, nextCursor }`.
   */
  app.get('/posts/news', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, NewsQuery);
    const cur = decodeCursor(q.cursor);
    const viewer = tryCurrentUserId(req);
    const params: unknown[] = [NEWS_TAGS];
    let where = `p.deleted_at IS NULL AND p.club_id IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND ${THREAD_HEAD_SQL}
      AND EXISTS (SELECT 1 FROM post_hashtags h WHERE h.post_id = p.id AND h.tag = ANY (?::text[]))`;
    if (cur) {
      where += ' AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(`SELECT p.* FROM posts p WHERE ${where} ORDER BY p.created_at DESC, p.id DESC LIMIT ?`)
      .all(...params, q.limit)) as PostRow[];
    const next = rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    return { posts: await decoratePosts(rows, viewer), nextCursor: next };
  });

  app.get('/posts/saved', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, Cursor);
    const rows = (await getDb()
      .prepare(
        `SELECT p.* FROM posts p JOIN post_saves s ON s.post_id = p.id
         WHERE s.user_id = ? AND p.deleted_at IS NULL AND ${publishedSql('p')} AND ${authorActiveSql('p')}
         ORDER BY s.saved_at DESC LIMIT ?`,
      )
      .all(me, q.limit)) as PostRow[];
    return { posts: await decoratePosts(rows, me) };
  });

  /**
   * PIN a post to the author's profile. One at a time — pinning replaces any
   * previous pin. Only the post's author may pin it. `users.pinned_post_id`
   * holds the pin; the profile feed lifts that post to the top.
   */
  /**
   * Cast (or change) this account's vote on a post's poll. One row per
   * (post, user) — the composite primary key makes a second vote an UPDATE,
   * so a user can switch their choice but never stuff the ballot.
   * Returns the fresh tally so the client renders results without a refetch.
   */
  app.post('/posts/:id/poll/vote', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { optionIndex } = parseBody(req, PollVoteBody);
    const db = getDb();
    const row = (await db.prepare('SELECT id, user_id, poll_json FROM posts WHERE id = ?').get(id)) as
      | { id: string; user_id: string; poll_json: string | null }
      | undefined;
    if (!row) throw NotFound('post not found');
    if (await isBlockedEitherWay(userId, row.user_id)) throw NotFound('post not found');
    const options = safeParse<string[]>(row.poll_json);
    if (!options || options.length < 2) throw NotFound('post has no poll');
    if (optionIndex >= options.length) throw Forbidden('option out of range');
    await db
      .prepare(
        `INSERT INTO post_poll_votes (post_id, user_id, option_index, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (post_id, user_id) DO UPDATE SET option_index = EXCLUDED.option_index, created_at = EXCLUDED.created_at`,
      )
      .run(id, userId, optionIndex, Date.now());
    const tallies = (await db
      .prepare('SELECT option_index, COUNT(*)::int AS n FROM post_poll_votes WHERE post_id = ? GROUP BY option_index')
      .all(id)) as { option_index: number; n: number }[];
    const votes = options.map(() => 0);
    let totalVotes = 0;
    for (const t of tallies) {
      if (t.option_index >= 0 && t.option_index < votes.length) {
        votes[t.option_index] = t.n;
        totalVotes += t.n;
      }
    }
    const poll: PollShape = { options, votes, totalVotes, myVote: optionIndex };
    return { poll };
  });

  app.post('/posts/:id/pin', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT user_id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id)) as
      | { user_id: string }
      | undefined;
    if (!row) throw NotFound('post');
    if (row.user_id !== me) throw Forbidden('you can only pin your own posts');
    await db.prepare('UPDATE users SET pinned_post_id = ? WHERE id = ?').run(id, me);
    return { ok: true, isPinned: true, pinnedPostId: id };
  });

  /** Unpin — clears the pin only when it still points at this post. */
  app.delete('/posts/:id/pin', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await getDb().prepare('UPDATE users SET pinned_post_id = NULL WHERE id = ? AND pinned_post_id = ?').run(me, id);
    return { ok: true, isPinned: false, pinnedPostId: null };
  });

  /**
   * REPORT a post — recorded for the Lokips moderation team (mirrors the tools
   * report flow). Idempotent per reporter+post so a double tap doesn't spam.
   */
  app.post('/posts/:id/report', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, ReportPostBody);
    const db = getDb();
    const exists = await db.prepare('SELECT 1 AS ok FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
    if (!exists) throw NotFound('post');
    const already = await db
      .prepare("SELECT 1 AS ok FROM post_reports WHERE post_id = ? AND reporter_id = ? AND status = 'open'")
      .get(id, me);
    if (!already) {
      await db
        .prepare('INSERT INTO post_reports (post_id, reporter_id, reason, details, status, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, me, body.reason, body.details ?? null, 'open', Date.now());
    }
    return { ok: true };
  });
};

export default routes;
