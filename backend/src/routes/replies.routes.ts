import type { FastifyPluginAsync } from 'fastify';
import { v3Enabled } from '../lib/notifications/engine.js';
import { renderOrEmpty, formatName } from '../lib/notifications/render.js';
import { trackServer } from '../lib/analytics/track.js';
import { z } from 'zod';
import { getDb } from '../db.js';
import { isHiddenStatus } from '../lib/accountStatus.js';
import { hiddenUserIds, isBlockedEitherWay } from '../lib/blocks.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, Cursor, IdParam } from '../lib/validate.js';
import { decodeCursor, encodeCursor, makeId } from '../lib/paginate.js';
import { notifyEngagement } from '../lib/engagementPush.js';
import { authorBotBadge } from '../bots/badge.js';

const CreateReplyBody = z
  .object({
    content: z.string().trim().min(1).max(2000),
    parentReplyId: z.string().min(1).max(128).optional(),
    mentionedUsers: z.array(z.string().min(1).max(60)).max(20).default([]),
  })
  .strict();

const ReplyIdParam = z.object({ id: z.string().min(1).max(128) }).strict();

// Cursor + optional parent reply — Cursor itself is .strict(), so extend here.
const RepliesQuery = z
  .object({
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    parent: z.string().min(1).max(128).optional(),
  })
  .strict();

type ReplyRow = {
  id: string;
  post_id: string;
  parent_reply_id: string | null;
  user_id: string;
  content: string;
  mentioned_users_json: string;
  is_hidden: number;
  hidden_by: string | null;
  created_at: number;
};

async function decorateReplies(rows: ReplyRow[], viewerId: string | null) {
  // Comments from blocked/blocking users disappear everywhere too.
  const hiddenAuthors = await hiddenUserIds(viewerId);
  if (hiddenAuthors.size > 0) rows = rows.filter((r) => !hiddenAuthors.has(r.user_id));
  const ids = rows.map((r) => r.id);
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const db = getDb();

  // Comments by a deactivated / pending-deletion author STAY VISIBLE but are
  // anonymised: removing them would leave holes mid-thread and silently rewrite
  // conversations other people are part of. The name must not leak and must not
  // link anywhere, so `isAuthorUnavailable` tells clients to render it plain
  // (and an anonymised bot carries no badge either).
  const authors = new Map<
    string,
    { name: string; username: string; avatar: string | null; unavailable: boolean; isBot: boolean; isVerified: boolean; plan: string }
  >();
  if (userIds.length) {
    const ph = userIds.map(() => '?').join(',');
    for (const a of (await db
      .prepare(`SELECT id, name, username, avatar_url, status, is_bot, is_verified, subscription_tier FROM users WHERE id IN (${ph})`)
      .all(...userIds)) as
      | {
          id: string;
          name: string;
          username: string;
          avatar_url: string | null;
          status: string | null;
          is_bot: number;
          is_verified: number;
          subscription_tier: string | null;
        }[]) {
      const hidden = isHiddenStatus(a.status);
      authors.set(a.id, {
        name: hidden ? 'Deactivated User' : a.name,
        username: hidden ? '' : a.username,
        avatar: hidden ? null : a.avatar_url,
        unavailable: hidden,
        isBot: !hidden && a.is_bot === 1,
        isVerified: !hidden && a.is_verified === 1,
        plan: hidden ? 'free' : (a.subscription_tier ?? 'free'),
      });
    }
  }

  const likeCounts = new Map<string, number>();
  const childCounts = new Map<string, number>();
  const repostCounts = new Map<string, number>();
  const saveCounts = new Map<string, number>();
  const liked = new Set<string>();
  const reposted = new Set<string>();
  const saved = new Set<string>();
  if (ids.length) {
    const ph = ids.map(() => '?').join(',');
    for (const r of (await db.prepare(`SELECT reply_id, COUNT(*) AS c FROM reply_likes WHERE reply_id IN (${ph}) GROUP BY reply_id`).all(...ids)) as
      | { reply_id: string; c: number }[]) likeCounts.set(r.reply_id, r.c);
    for (const r of (await db.prepare(`SELECT reply_id, COUNT(*) AS c FROM reply_reposts WHERE reply_id IN (${ph}) GROUP BY reply_id`).all(...ids)) as
      | { reply_id: string; c: number }[]) repostCounts.set(r.reply_id, r.c);
    for (const r of (await db.prepare(`SELECT reply_id, COUNT(*) AS c FROM reply_saves WHERE reply_id IN (${ph}) GROUP BY reply_id`).all(...ids)) as
      | { reply_id: string; c: number }[]) saveCounts.set(r.reply_id, r.c);
    // repliesCount is the WHOLE subtree under each reply, not just direct
    // children (client 2026-08-16): when D replies to C, which replied to B,
    // D's reply must count at B as well — "all reply posts under user B's
    // reply mark at user B's reply post count", exactly like the post-level
    // counter that already counts every reply on the post.
    for (const r of (await db
      .prepare(
        `WITH RECURSIVE sub AS (
           SELECT id, parent_reply_id AS root FROM replies
           WHERE parent_reply_id IN (${ph}) AND is_hidden = 0
           UNION ALL
           SELECT r.id, s.root FROM replies r
           JOIN sub s ON r.parent_reply_id = s.id
           WHERE r.is_hidden = 0
         )
         SELECT root, COUNT(*) AS c FROM sub GROUP BY root`,
      )
      .all(...ids)) as { root: string; c: number }[]) childCounts.set(r.root, r.c);
    if (viewerId) {
      for (const r of (await db.prepare(`SELECT reply_id FROM reply_likes WHERE user_id = ? AND reply_id IN (${ph})`).all(viewerId, ...ids)) as
        | { reply_id: string }[]) liked.add(r.reply_id);
      for (const r of (await db.prepare(`SELECT reply_id FROM reply_reposts WHERE user_id = ? AND reply_id IN (${ph})`).all(viewerId, ...ids)) as
        | { reply_id: string }[]) reposted.add(r.reply_id);
      for (const r of (await db.prepare(`SELECT reply_id FROM reply_saves WHERE user_id = ? AND reply_id IN (${ph})`).all(viewerId, ...ids)) as
        | { reply_id: string }[]) saved.add(r.reply_id);
    }
  }

  return rows.map((r) => {
    const author = authors.get(r.user_id);
    return {
      id: r.id,
      postId: r.post_id,
      parentReplyId: r.parent_reply_id,
      userId: r.user_id,
      authorName: author?.name ?? 'Unknown',
      authorHandle: author?.username ?? 'unknown',
      authorAvatar: author?.avatar ?? null,
      // Deactivated / pending-deletion author: the comment stays, the identity
      // does not. Clients render the name unlinked when this is true.
      isAuthorUnavailable: author?.unavailable ?? false,
      authorIsVerified: author?.isVerified ?? false,
      // The author's plan badge (handoff 27 Oct 2026, "Badges after every name"); `free` draws none.
      authorPlan: author?.plan ?? 'free',
      ...authorBotBadge(author?.isBot),
      content: r.content,
      mentionedUsers: JSON.parse(r.mentioned_users_json) as string[],
      isHidden: !!r.is_hidden,
      hiddenBy: r.hidden_by,
      timestamp: new Date(r.created_at).toISOString(),
      createdAt: r.created_at,
      likes: likeCounts.get(r.id) ?? 0,
      repliesCount: childCounts.get(r.id) ?? 0,
      reposts: repostCounts.get(r.id) ?? 0,
      saves: saveCounts.get(r.id) ?? 0,
      isLiked: liked.has(r.id),
      isReposted: reposted.has(r.id),
      isSaved: saved.has(r.id),
    };
  });
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/posts/:id/replies', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const { id: postId } = parseParams(req, IdParam);
    const body = parseBody(req, CreateReplyBody);
    const db = getDb();

    const post = (await db.prepare('SELECT user_id, reply_permission FROM posts WHERE id = ? AND deleted_at IS NULL').get(postId)) as
      | { user_id: string; reply_permission: string }
      | undefined;
    if (!post) throw NotFound('post not found');

    // permission check
    if (post.reply_permission === 'following') {
      if (post.user_id !== userId) {
        const ok = await db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followed_id = ?').get(post.user_id, userId);
        if (!ok) throw Forbidden('only people the author follows can reply');
      }
    } else if (post.reply_permission === 'verified') {
      const v = (await db.prepare('SELECT is_verified FROM users WHERE id = ?').get(userId)) as { is_verified: number } | undefined;
      if (!v?.is_verified) throw Forbidden('only verified users can reply');
    } else if (post.reply_permission === 'mentioned') {
      const me = (await db.prepare('SELECT username FROM users WHERE id = ?').get(userId)) as { username: string } | undefined;
      const post2 = (await db.prepare('SELECT content FROM posts WHERE id = ?').get(postId)) as { content: string } | undefined;
      if (post.user_id !== userId && (!me || !post2 || !post2.content.toLowerCase().includes(`@${me.username.toLowerCase()}`)))
        throw Forbidden('only mentioned users can reply');
    }

    if (body.parentReplyId) {
      const parent = (await db.prepare('SELECT post_id FROM replies WHERE id = ?').get(body.parentReplyId)) as { post_id: string } | undefined;
      if (!parent || parent.post_id !== postId) throw NotFound('parent reply not found');
    }

    const id = makeId('rep');
    const now = Date.now();
    await db.prepare(
      `INSERT INTO replies (id, post_id, parent_reply_id, user_id, content, mentioned_users_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, postId, body.parentReplyId ?? null, userId, body.content, JSON.stringify(body.mentionedUsers), now);

    if (post.user_id !== userId) {
      const me = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(userId)) as
        | { name: string; username: string; avatar_url: string | null }
        | undefined;
      const notificationId = makeId('ntf');
      await db.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, post_id, payload_json, created_at)
         VALUES (?, ?, ?, 'reply', ?, ?, ?)`,
      ).run(
        notificationId,
        post.user_id,
        userId,
        postId,
        JSON.stringify({ userName: me?.name, userHandle: me?.username, userAvatar: me?.avatar_url, commentText: body.content.slice(0, 240) }),
        now,
      );
      // The v3 engine sends this type from its own trigger. Firing both would
      // push the same event twice during the rollout, so the v2 path runs
      // only while the engine is off.
      if (!v3Enabled()) {
        void notifyEngagement(post.user_id, 'reply', postId, {
          title: `${me?.name ?? 'Someone'} replied to you`,
          body: renderOrEmpty('post_reply', 'B', { name: formatName(me?.name), reply_snippet: '' }).body,
          actorId: userId,
          notificationId,
        });
      }
    }

    const row = (await db.prepare('SELECT * FROM replies WHERE id = ?').get(id)) as ReplyRow;
    const parentAuthorId = row.parent_reply_id
      ? (((await db.prepare('SELECT user_id FROM replies WHERE id = ?').get(row.parent_reply_id)) as
          | { user_id: string }
          | undefined)?.user_id ?? null)
      : (post.user_id ?? null);

    // After commit. `parent_author_id` is who gets the notification, so it is
    // the post's author for a top-level reply and the replied-to reply's
    // author for a nested one.
    trackServer(
      'reply_created',
      userId,
      {
        reply_id: id,
        post_id: postId,
        parent_id: row.parent_reply_id ?? null,
        parent_author_id: parentAuthorId,
        is_reply_to_reply: !!row.parent_reply_id,
      },
      req,
    );
    reply.code(201);
    return { reply: (await decorateReplies([row], userId))[0] };
  });

  /**
   * ONE level of the conversation, X.com style. Without `parent`: the post's
   * direct replies (parent_reply_id IS NULL). With `?parent=<replyId>`: that
   * reply's direct children. Nested replies are NEVER bundled into the parent
   * page — the client opens a reply as its own post to go deeper.
   */
  app.get('/posts/:id/replies', { preHandler: optionalUser }, async (req) => {
    const { id: postId } = parseParams(req, IdParam);
    const q = parseQuery(req, RepliesQuery);
    const cur = decodeCursor(q.cursor);
    // The thread of a blocked author's post is as invisible as the post
    // itself (mirrors GET /posts/:id — client 2026-08-16, issue 13).
    const postOwner = (await getDb()
      .prepare('SELECT user_id FROM posts WHERE id = ? AND deleted_at IS NULL')
      .get(postId)) as { user_id: string } | undefined;
    if (postOwner && (await isBlockedEitherWay(tryCurrentUserId(req), postOwner.user_id))) {
      throw NotFound('post not found');
    }
    const params: unknown[] = [postId];
    let where = 'post_id = ? AND is_hidden = 0';
    if (q.parent) {
      where += ' AND parent_reply_id = ?';
      params.push(q.parent);
    } else {
      where += ' AND parent_reply_id IS NULL';
    }
    if (cur) {
      where += ' AND (created_at > ? OR (created_at = ? AND id > ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(`SELECT * FROM replies WHERE ${where} ORDER BY created_at ASC, id ASC LIMIT ?`)
      .all(...params, q.limit)) as ReplyRow[];
    const nextCursor =
      rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    return { replies: await decorateReplies(rows, tryCurrentUserId(req)), nextCursor };
  });

  /** A single reply, decorated — lets the client open any reply as a full post. */
  app.get('/replies/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, ReplyIdParam);
    const row = (await getDb().prepare('SELECT * FROM replies WHERE id = ? AND is_hidden = 0').get(id)) as ReplyRow | undefined;
    if (!row) throw NotFound('reply not found');
    const [decorated] = await decorateReplies([row], tryCurrentUserId(req));
    if (!decorated) throw NotFound('reply not found');
    return { reply: decorated };
  });

  app.post('/replies/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, ReplyIdParam);
    const db = getDb();
    const exists = await db.prepare('SELECT 1 FROM reply_likes WHERE reply_id = ? AND user_id = ?').get(id, userId);
    if (exists) {
      await db.prepare('DELETE FROM reply_likes WHERE reply_id = ? AND user_id = ?').run(id, userId);
      return { isLiked: false };
    }
    const r = await db.prepare('SELECT 1 FROM replies WHERE id = ?').get(id);
    if (!r) throw NotFound('reply not found');
    await db.prepare('INSERT INTO reply_likes (reply_id, user_id, created_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
    return { isLiked: true };
  });

  app.post('/replies/:id/repost', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, ReplyIdParam);
    const db = getDb();
    const exists = await db.prepare('SELECT 1 FROM reply_reposts WHERE reply_id = ? AND user_id = ?').get(id, userId);
    if (exists) {
      await db.prepare('DELETE FROM reply_reposts WHERE reply_id = ? AND user_id = ?').run(id, userId);
      return { isReposted: false };
    }
    const r = await db.prepare('SELECT 1 FROM replies WHERE id = ?').get(id);
    if (!r) throw NotFound('reply not found');
    await db.prepare('INSERT INTO reply_reposts (reply_id, user_id, created_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
    return { isReposted: true };
  });

  app.post('/replies/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, ReplyIdParam);
    const db = getDb();
    const exists = await db.prepare('SELECT 1 FROM reply_saves WHERE reply_id = ? AND user_id = ?').get(id, userId);
    if (exists) {
      await db.prepare('DELETE FROM reply_saves WHERE reply_id = ? AND user_id = ?').run(id, userId);
      return { isSaved: false };
    }
    const r = await db.prepare('SELECT 1 FROM replies WHERE id = ?').get(id);
    if (!r) throw NotFound('reply not found');
    await db.prepare('INSERT INTO reply_saves (reply_id, user_id, saved_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
    return { isSaved: true };
  });

  app.post('/replies/:id/hide', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, ReplyIdParam);
    const db = getDb();
    const r = (await db.prepare('SELECT post_id FROM replies WHERE id = ?').get(id)) as { post_id: string } | undefined;
    if (!r) throw NotFound('reply not found');
    const p = (await db.prepare('SELECT user_id FROM posts WHERE id = ?').get(r.post_id)) as { user_id: string } | undefined;
    if (!p || p.user_id !== userId) throw Forbidden('only post author can hide replies');
    await db.prepare('UPDATE replies SET is_hidden = 1, hidden_by = ? WHERE id = ?').run(userId, id);
    return { ok: true };
  });

  // Hard-delete a reply. Allowed for the reply's author OR the post's author.
  // Cascading FK deletes drop nested children.
  app.delete('/replies/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, ReplyIdParam);
    const db = getDb();
    const r = (await db.prepare('SELECT user_id, post_id FROM replies WHERE id = ?').get(id)) as
      | { user_id: string; post_id: string }
      | undefined;
    if (!r) throw NotFound('reply not found');
    const post = (await db.prepare('SELECT user_id FROM posts WHERE id = ?').get(r.post_id)) as { user_id: string } | undefined;
    if (r.user_id !== userId && post?.user_id !== userId) throw Forbidden('not your reply');
    await db.prepare('DELETE FROM replies WHERE id = ?').run(id);
    return { ok: true };
  });
};

export default routes;
