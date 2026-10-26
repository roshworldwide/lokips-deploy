import { makeReceipt } from '../deliveryReceipt.js';
import { mentionAllowed } from '../dropRules.js';
import { getDb } from '../../db.js';
import { eventBus, type TrackedEvent } from '../analytics/track.js';
import { cleanSnippet, formatName } from './render.js';
import { notify, v3Enabled } from './engine.js';

/**
 * Triggers - section 6 of "Lokips - Notifications v3".
 *
 * Every trigger listens to a *server* tracked event from Event Tracking v3.
 * That indirection is the point: a notification can only fire for something
 * that actually committed to the database, because `trackServer()` is called
 * after the transaction. A trigger wired directly into a route would fire on
 * writes that later rolled back.
 *
 * Nothing here runs unless `NOTIF_V3` is on, so the v2 path keeps working
 * untouched until the flag flips (section 14).
 *
 * Drops triggers are absent, not forgotten: Drops has no tables or routes in
 * this backend, so `drop_liked`, `drop_reply_sent` and the rest are never
 * emitted and nothing could subscribe to them. Their rules and templates exist
 * so the day Drops ships this file is the only thing that needs adding.
 */

interface ActorInfo {
  name: string;
  username: string;
}

async function actorOf(userId: string | null | undefined): Promise<ActorInfo | null> {
  if (!userId) return null;
  const row = (await getDb()
    .prepare('SELECT name, username FROM users WHERE id = ? AND deleted_at IS NULL')
    .get(userId)) as { name: string; username: string } | undefined;
  return row ?? null;
}

/** `{name}` for a template: display first name, or @handle. */
async function nameVar(userId: string | null | undefined): Promise<string> {
  const a = await actorOf(userId);
  return formatName(a?.name, a?.username);
}

async function postSnippet(postId: string): Promise<string> {
  const row = (await getDb()
    .prepare('SELECT content FROM posts WHERE id = ? AND deleted_at IS NULL')
    .get(postId)) as { content: string } | undefined;
  return cleanSnippet(row?.content ?? '');
}

/** Does the post still exist? A deleted object must not be notified about. */
async function postAlive(postId: string): Promise<boolean> {
  return !!(await getDb().prepare('SELECT 1 FROM posts WHERE id = ? AND deleted_at IS NULL').get(postId));
}

const props = (e: TrackedEvent) => e.props as Record<string, string | number | boolean | undefined>;
const str = (e: TrackedEvent, k: string) => {
  const v = props(e)[k];
  return typeof v === 'string' ? v : undefined;
};

/**
 * Section 2.6: a reply that mentions you is one `post_reply`, not a reply plus
 * a mention. If this object already produced an exempt row for this user,
 * the mention is skipped.
 */
async function alreadyNotifiedExempt(userId: string, objectId: string): Promise<boolean> {
  const row = await getDb()
    .prepare(
      `SELECT 1 FROM notifications
        WHERE user_id = ? AND object_id = ? AND category = 'exempt'
          AND created_at > ? LIMIT 1`,
    )
    .get(userId, objectId, Date.now() - 10 * 60_000);
  return !!row;
}

let installed = false;

/**
 * Subscribe every trigger to the tracked-event bus. Idempotent: calling it
 * twice would otherwise double every notification.
 */
export function installNotificationTriggers(): void {
  if (installed) return;
  installed = true;

  /** Wrap so one trigger throwing can never reach the request that emitted it. */
  const on = (event: string, fn: (e: TrackedEvent) => Promise<void>) => {
    eventBus.on(event, (e: TrackedEvent) => {
      if (!v3Enabled()) return;
      void fn(e).catch((err) => console.error(`[notifications] trigger ${event} failed:`, err));
    });
  };

  // ── 6.1 Exempt ─────────────────────────────────────────────────────────────

  on('user_followed', async (e) => {
    const target = str(e, 'target_user_id');
    if (!target || !e.user_id) return;
    await notify({
      type: 'new_follower',
      recipientId: target,
      actorId: e.user_id,
      objectType: 'user',
      objectId: e.user_id,
      vars: { name: await nameVar(e.user_id) },
    });
  });

  on('post_liked', async (e) => {
    const postId = str(e, 'post_id');
    const author = str(e, 'author_id');
    if (!postId || !author || !e.user_id) return;
    await notify({
      type: 'post_like',
      recipientId: author,
      actorId: e.user_id,
      objectType: 'post',
      objectId: postId,
      ids: { postId },
      // The object may have been deleted between the like and this handler.
      objectDeleted: !(await postAlive(postId)),
      vars: { name: await nameVar(e.user_id), post_snippet: await postSnippet(postId) },
    });
  });

  on('post_reposted', async (e) => {
    const postId = str(e, 'post_id');
    const author = str(e, 'author_id');
    if (!postId || !author || !e.user_id) return;
    await notify({
      type: 'post_repost',
      recipientId: author,
      actorId: e.user_id,
      objectType: 'post',
      objectId: postId,
      ids: { postId },
      objectDeleted: !(await postAlive(postId)),
      vars: { name: await nameVar(e.user_id) },
    });
  });

  on('reply_created', async (e) => {
    const postId = str(e, 'post_id');
    const replyId = str(e, 'reply_id');
    const parentAuthor = str(e, 'parent_author_id');
    if (!postId || !replyId || !parentAuthor || !e.user_id) return;
    const row = (await getDb()
      .prepare('SELECT content FROM replies WHERE id = ?')
      .get(replyId)) as { content: string } | undefined;
    await notify({
      type: 'post_reply',
      recipientId: parentAuthor,
      actorId: e.user_id,
      objectType: 'reply',
      objectId: replyId,
      ids: { postId, replyId },
      objectDeleted: !(await postAlive(postId)),
      vars: { name: await nameVar(e.user_id), reply_snippet: cleanSnippet(row?.content ?? '') },
    });
  });

  on('message_sent', async (e) => {
    const conversationId = str(e, 'conversation_id');
    if (!conversationId || !e.user_id) return;
    const isRequest = props(e).is_request === true;
    const others = (await getDb()
      .prepare('SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ?')
      .all(conversationId, e.user_id)) as { user_id: string }[];
    const name = await nameVar(e.user_id);
    // The delivered tick covers messages up to the one this push is for — its
    // own time, not this handler's (a later message must not tick early).
    const sentAt = Number(
      ((await getDb()
        .prepare('SELECT MAX(created_at) AS t FROM messages WHERE conversation_id = ? AND sender_id = ? AND created_at <= ?')
        .get(conversationId, e.user_id, e.occurred_at)) as { t: number | null } | undefined)?.t ?? e.occurred_at,
    );
    for (const o of others) {
      await notify({
        // A request is its own type so it can carry its own copy and its
        // once-per-sender-per-day cooldown (section 6.1).
        type: isRequest ? 'message_request' : 'message',
        recipientId: o.user_id,
        actorId: e.user_id,
        objectType: 'conversation',
        objectId: conversationId,
        ids: { conversationId },
        // No message text here: section 5.4 allows the conversation id and
        // nothing else. The preview is read from the thread by the sender.
        vars: { name, message_preview: '' },
        // The delivered tick, posted by the iOS notification extension.
        pushExtra: { conversationId, deliveryReceipt: makeReceipt(conversationId, o.user_id, sentAt) },
      });
    }
  });

  /**
   * Section 3. Goes to the topic's creator and carries nothing about who wrote
   * the opinion - no name, no handle, no user id, no anonymous id. The engine
   * also refuses to store an actor for this type, so both halves agree.
   */
  on('opinion_posted', async (e) => {
    if (props(e).is_topic_owner === true) return; // 3.4: not your own topic
    const topicId = str(e, 'topic_id');
    const opinionId = str(e, 'opinion_id');
    if (!topicId || !opinionId) return;
    // The table is `ltopics` and its display name is its slug; there is no
    // `title` column and no soft delete on it.
    const topic = (await getDb()
      .prepare('SELECT user_id, slug FROM ltopics WHERE id = ?')
      .get(topicId)) as { user_id: string; slug: string } | undefined;
    if (!topic) return;
    const opinion = (await getDb()
      .prepare('SELECT body FROM opinions WHERE id = ?')
      .get(opinionId)) as { body: string } | undefined;
    await notify({
      type: 'topic_opinion',
      recipientId: topic.user_id,
      // Deliberately null: naming the author would undo the anonymity.
      actorId: null,
      objectType: 'topic',
      objectId: topicId,
      ids: { topicId, opinionId },
      vars: {
        // Topic names are rendered as `L.` + slug (section 9).
        topic: topic.slug.startsWith('L.') ? topic.slug : `L.${topic.slug}`,
        // The snippet is public text from the topic thread, which section 3.5
        // explicitly allows. Nothing else about the opinion is included.
        opinion_snippet: cleanSnippet(opinion?.body ?? ''),
      },
    });
  });

  // ── 6.2 Capped: activity ───────────────────────────────────────────────────

  on('user_mentioned', async (e) => {
    const sourceType = str(e, 'source_type');
    const sourceId = str(e, 'source_id');
    const mentioned = str(e, 'mentioned_user_id');
    if (!sourceId || !mentioned || !e.user_id) return;
    if (sourceType === 'drop') return; // Drops is not built.
    // Their Settings: "Who can mention you" (mentions.who), and never across a block.
    if (!(await mentionAllowed(e.user_id, mentioned))) return;
    // One notification per object: a reply that mentions you is a reply.
    if (await alreadyNotifiedExempt(mentioned, sourceId)) return;
    const snippet =
      sourceType === 'post'
        ? await postSnippet(sourceId)
        : cleanSnippet(
            ((await getDb().prepare('SELECT content FROM replies WHERE id = ?').get(sourceId)) as
              | { content: string }
              | undefined)?.content ?? '',
          );
    await notify({
      type: 'mention',
      recipientId: mentioned,
      actorId: e.user_id,
      objectType: sourceType ?? 'post',
      objectId: sourceId,
      ids: { postId: sourceId },
      vars: { name: await nameVar(e.user_id), snippet },
    });
  });

  on('wn_collaboration_requested', async (e) => {
    const target = str(e, 'target_user_id');
    const toolId = str(e, 'tool_id');
    if (!target || !toolId || !e.user_id) return;
    const tool = (await getDb().prepare('SELECT name FROM tools WHERE id = ?').get(toolId)) as
      | { name: string }
      | undefined;
    await notify({
      type: 'wn_collab_request',
      recipientId: target,
      actorId: e.user_id,
      objectType: 'tool',
      objectId: toolId,
      ids: { toolId },
      vars: { name: await nameVar(e.user_id), tool: tool?.name ?? '' },
    });
  });

  // ── 6.5 Transactional: never capped, never quiet ───────────────────────────

  on('password_reset_completed', async (e) => {
    if (!e.user_id) return;
    await notify({ type: 'tx_password_changed', recipientId: e.user_id });
  });

  on('subscription_started', async (e) => {
    if (!e.user_id) return;
    await notify({
      type: 'tx_subscription_started',
      recipientId: e.user_id,
      vars: { plan_name: str(e, 'plan') ?? '' },
    });
  });

  on('subscription_cancelled', async (e) => {
    if (!e.user_id) return;
    await notify({
      type: 'tx_subscription_cancelled',
      recipientId: e.user_id,
      vars: { plan_name: str(e, 'plan') ?? '', end_date: '' },
    });
  });

  on('payout_requested', async (e) => {
    if (!e.user_id) return;
    const amount = props(e).amount;
    await notify({
      type: 'tx_payout_processing',
      recipientId: e.user_id,
      vars: { amount: typeof amount === 'number' ? `₹${amount}` : '' },
    });
  });

  on('creator_eligibility_reached', async (e) => {
    if (!e.user_id) return;
    await notify({ type: 'tx_creator_payout_unlocked', recipientId: e.user_id });
  });

  on('tool_promoted', async (e) => {
    const toolId = str(e, 'tool_id');
    if (!e.user_id || !toolId) return;
    const tool = (await getDb().prepare('SELECT name FROM tools WHERE id = ?').get(toolId)) as
      | { name: string }
      | undefined;
    const duration = props(e).duration;
    await notify({
      type: 'tx_tool_promoted',
      recipientId: e.user_id,
      objectType: 'tool',
      objectId: toolId,
      ids: { toolId },
      vars: { tool: tool?.name ?? '', duration: typeof duration === 'number' ? String(duration) : '' },
    });
  });
}

/** Test seam: drop every subscription so a suite can re-install cleanly. */
export function __resetTriggers(): void {
  eventBus.removeAllListeners();
  installed = false;
}
