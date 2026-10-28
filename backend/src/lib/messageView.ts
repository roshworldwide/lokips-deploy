/**
 * How messages and conversations read to the iOS app (builds 51+), shared by
 * routes/messages.routes.ts and routes/messageExtras.routes.ts.
 *
 * Compatibility rules this file keeps:
 *   - A legacy message (type NULL) keeps its old shape and gets no `type`, so
 *     the clients go on inferring "📷 Photo" / "📎 name" exactly as before.
 *   - New kinds carry `type` plus their block (`voice`, `file`, `poll`,
 *     `dropMention`). Shared posts never get an invented type.
 *   - The live old app decodes strictly: `document` is either absent/null or
 *     a full {name, size}; booleans are booleans.
 *   - Timestamps are epoch ms numbers, except poll `votedAt` (an ISO string).
 */
import { getDb } from '../db.js';

// ─── Rows ────────────────────────────────────────────────────────────────────

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  media_url: string | null;
  document_json: string | null;
  reply_to: string | null;
  shared_post_id: string | null;
  created_at: number;
  read_at: number | null;
  deleted_for_everyone: number;
  deleted_for_json: string;
  client_id?: string | null;
  type?: string | null;
  media_id?: string | null;
  voice_json?: string | null;
  drop_mention_json?: string | null;
}

export const KNOWN_TYPES = new Set(['text', 'image', 'video', 'voice', 'file', 'poll', 'gif', 'drop_mention']);

export function absUrl(url: string | null | undefined, origin: string): string | null {
  if (!url) return null;
  return url.startsWith('/') ? `${origin}${url}` : url;
}

function parseJson<T>(s: string | null | undefined): T | null {
  if (!s) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}

// ─── Message requests ────────────────────────────────────────────────────────

export interface RequestFlags {
  pendingRequest: boolean;
  incomingRequest: boolean;
}

const NO_REQUEST: RequestFlags = { pendingRequest: false, incomingRequest: false };

interface ConvRequest {
  id: string;
  request_from: string | null;
  request_status: string | null;
}

/**
 * Whether a conversation is an unanswered request, as `viewer` sees it.
 *
 * A request ends when the recipient accepts, replies, or follows the requester
 * back — the follow-back is checked here (and recorded), since it happens
 * outside messaging. After a decline the requester still sees it as pending
 * ("they won't be told"); the recipient doesn't see the chat at all.
 */
export async function requestFlags(conv: ConvRequest, viewer: string): Promise<RequestFlags> {
  if (!conv.request_from || (conv.request_status !== 'pending' && conv.request_status !== 'declined')) return NO_REQUEST;
  const db = getDb();
  const followedBack = await db
    .prepare(
      `SELECT 1 FROM conversation_participants cp
        JOIN follows f ON f.follower_id = cp.user_id AND f.followed_id = ?
       WHERE cp.conversation_id = ? AND cp.user_id <> ? LIMIT 1`,
    )
    .get(conv.request_from, conv.id, conv.request_from);
  if (followedBack) {
    await db
      .prepare(`UPDATE conversations SET request_status = 'accepted' WHERE id = ? AND request_status IN ('pending','declined')`)
      .run(conv.id);
    await db.prepare('UPDATE conversation_participants SET hidden_at = NULL WHERE conversation_id = ?').run(conv.id);
    return NO_REQUEST;
  }
  if (viewer === conv.request_from) return { pendingRequest: true, incomingRequest: false };
  return { pendingRequest: false, incomingRequest: conv.request_status === 'pending' };
}

export async function conversationRequest(conversationId: string): Promise<ConvRequest | undefined> {
  return (await getDb()
    .prepare('SELECT id, request_from, request_status FROM conversations WHERE id = ?')
    .get(conversationId)) as ConvRequest | undefined;
}

// ─── Typing / recording activity ─────────────────────────────────────────────

/**
 * Who is typing or recording. Kept in memory — it is worth nothing after 8 s
 * and is rebuilt from the next 3-second heartbeat — so it never touches the
 * database on the 2-second thread poll. One backend process serves the API;
 * with several, this would move to a shared store.
 */
const ACTIVITY_TTL_MS = 8_000;
const activity = new Map<string, Map<string, { state: 'typing' | 'recording'; at: number }>>();

export function setActivity(conversationId: string, userId: string, state: 'typing' | 'recording' | 'idle', now = Date.now()): void {
  let byUser = activity.get(conversationId);
  if (state === 'idle') {
    byUser?.delete(userId);
    if (byUser && byUser.size === 0) activity.delete(conversationId);
    return;
  }
  if (!byUser) {
    byUser = new Map();
    activity.set(conversationId, byUser);
  }
  byUser.set(userId, { state, at: now });
}

export function activityFor(conversationId: string, viewer: string, now = Date.now()): { userId: string; state: string }[] {
  const byUser = activity.get(conversationId);
  if (!byUser) return [];
  const out: { userId: string; state: string }[] = [];
  for (const [userId, a] of byUser) {
    if (now - a.at > ACTIVITY_TTL_MS) {
      byUser.delete(userId);
      continue;
    }
    if (userId !== viewer) out.push({ userId, state: a.state });
  }
  if (byUser.size === 0) activity.delete(conversationId);
  return out;
}

/** Test hook. */
export function clearActivity(): void {
  activity.clear();
}

// ─── Polls ───────────────────────────────────────────────────────────────────

export interface PollInfo {
  id: string;
  question: string;
  multiple: boolean;
  closed: boolean;
  totalVoters: number;
  options: {
    id: string;
    text: string;
    votes: number;
    mine: boolean;
    voters: { id: string; name: string; handle: string; avatarUrl: string | null }[];
  }[];
}

export async function loadPolls(messageIds: string[], viewer: string, origin: string): Promise<Map<string, PollInfo>> {
  const out = new Map<string, PollInfo>();
  if (messageIds.length === 0) return out;
  const db = getDb();
  const ph = messageIds.map(() => '?').join(',');
  const polls = (await db
    .prepare(`SELECT message_id, question, multiple, closed_at FROM message_polls WHERE message_id IN (${ph})`)
    .all(...messageIds)) as { message_id: string; question: string; multiple: boolean; closed_at: number | null }[];
  if (polls.length === 0) return out;
  const options = (await db
    .prepare(`SELECT id, message_id, text FROM message_poll_options WHERE message_id IN (${ph}) ORDER BY message_id, position`)
    .all(...messageIds)) as { id: string; message_id: string; text: string }[];
  const votes = (await db
    .prepare(
      `SELECT v.message_id, v.option_id, v.user_id, u.name, u.username, u.avatar_url
         FROM message_poll_votes v JOIN users u ON u.id = v.user_id
        WHERE v.message_id IN (${ph})
        ORDER BY v.voted_at DESC, v.user_id`,
    )
    .all(...messageIds)) as {
    message_id: string;
    option_id: string;
    user_id: string;
    name: string;
    username: string;
    avatar_url: string | null;
  }[];

  for (const p of polls) {
    const mine = votes.filter((v) => v.message_id === p.message_id);
    out.set(p.message_id, {
      id: p.message_id,
      question: p.question,
      multiple: !!p.multiple,
      closed: p.closed_at != null,
      totalVoters: new Set(mine.map((v) => v.user_id)).size,
      options: options
        .filter((o) => o.message_id === p.message_id)
        .map((o) => {
          const forOption = mine.filter((v) => v.option_id === o.id);
          return {
            id: o.id,
            text: o.text,
            votes: forOption.length,
            mine: forOption.some((v) => v.user_id === viewer),
            // The three most recent; the full list is GET …/poll/votes.
            voters: forOption.slice(0, 3).map((v) => ({
              id: v.user_id,
              name: v.name || v.username,
              handle: v.username,
              avatarUrl: absUrl(v.avatar_url, origin),
            })),
          };
        }),
    });
  }
  return out;
}

// ─── Reactions ───────────────────────────────────────────────────────────────

export interface ReactionSummary {
  emoji: string;
  count: number;
  mine: boolean;
}

export async function loadReactions(messageIds: string[], viewer: string): Promise<Map<string, ReactionSummary[]>> {
  const out = new Map<string, ReactionSummary[]>();
  if (messageIds.length === 0) return out;
  const rows = (await getDb()
    .prepare(
      `SELECT message_id, user_id, emoji, created_at FROM message_reactions
        WHERE message_id IN (${messageIds.map(() => '?').join(',')})
        ORDER BY created_at, user_id`,
    )
    .all(...messageIds)) as { message_id: string; user_id: string; emoji: string; created_at: number }[];
  const acc = new Map<string, Map<string, { count: number; mine: boolean; first: number }>>();
  for (const r of rows) {
    let byEmoji = acc.get(r.message_id);
    if (!byEmoji) acc.set(r.message_id, (byEmoji = new Map()));
    const e = byEmoji.get(r.emoji) ?? { count: 0, mine: false, first: Number(r.created_at) };
    e.count += 1;
    if (r.user_id === viewer) e.mine = true;
    byEmoji.set(r.emoji, e);
  }
  for (const [mid, byEmoji] of acc) {
    out.set(
      mid,
      [...byEmoji.entries()]
        .sort((a, b) => b[1].count - a[1].count || a[1].first - b[1].first)
        .map(([emoji, e]) => ({ emoji, count: e.count, mine: e.mine })),
    );
  }
  return out;
}

/** The heart is stored and returned fully qualified (with U+FE0F) so it renders red. */
export function normalizeEmoji(emoji: string): string {
  return emoji === '❤' ? '❤️' : emoji;
}

// ─── Drop mention cards ──────────────────────────────────────────────────────

export interface DropMentionStored {
  dropId: string;
  authorId: string;
  authorHandle: string;
  mentionedUserId: string;
  mentionedHandle: string;
  eventId?: string | null;
  eventName?: string | null;
  kind: 'photo' | 'video';
  thumbnailUrl?: string | null;
}

async function dropMentionBlocks(
  stored: DropMentionStored[],
  viewer: string,
  origin: string,
  now = Date.now(),
): Promise<Map<string, Record<string, unknown>>> {
  const out = new Map<string, Record<string, unknown>>();
  if (stored.length === 0) return out;
  const ids = [...new Set(stored.map((s) => s.dropId))];
  const db = getDb();
  const live = (await db
    .prepare(
      `SELECT d.id, d.user_id, u.is_private
         FROM drops d JOIN users u ON u.id = d.user_id
        WHERE d.id IN (${ids.map(() => '?').join(',')}) AND d.expires_at > ?
          AND u.deleted_at IS NULL AND COALESCE(u.status, 'active') = 'active'`,
    )
    .all(...ids, now)) as { id: string; user_id: string; is_private: number }[];
  const liveMap = new Map(live.map((d) => [d.id, d]));
  const { canReshareDrop } = await import('./dropRules.js');
  for (const s of stored) {
    const d = liveMap.get(s.dropId);
    const available = !!d;
    const canReshare = available && viewer === s.mentionedUserId ? await canReshareDrop(s.dropId, viewer) : false;
    out.set(s.dropId, {
      dropId: s.dropId,
      authorId: s.authorId,
      authorHandle: s.authorHandle,
      mentionedUserId: s.mentionedUserId,
      mentionedHandle: s.mentionedHandle,
      ...(s.eventId ? { eventId: s.eventId } : {}),
      ...(s.eventName ? { eventName: s.eventName } : {}),
      kind: s.kind,
      ...(available && s.thumbnailUrl ? { thumbnailUrl: absUrl(s.thumbnailUrl, origin) } : {}),
      available,
      canReshare,
    });
  }
  return out;
}

// ─── Messages ────────────────────────────────────────────────────────────────

const FALLBACK: Record<string, (r: MessageRow, poll?: PollInfo) => string> = {
  image: () => '📷 Photo',
  video: () => '📹 Video',
  voice: () => '🎤 Voice message',
  file: () => '📎 File',
  poll: (_r, poll) => `📊 Poll: ${poll?.question ?? ''}`.trim(),
  gif: () => 'GIF',
  drop_mention: () => 'Mentioned you in their drop',
};

/**
 * Serialize one page of messages for `viewer`. `sharedPosts` comes from the
 * route's own share hydration (null when the viewer can no longer open it).
 */
export async function serializeMessages(
  rows: MessageRow[],
  viewer: string,
  origin: string,
  sharedPosts: Map<string, unknown>,
): Promise<Record<string, unknown>[]> {
  const live = rows.filter((r) => r.deleted_for_everyone !== 1);
  const ids = live.map((r) => r.id);
  const [polls, reactions] = await Promise.all([
    loadPolls(live.filter((r) => r.type === 'poll').map((r) => r.id), viewer, origin),
    loadReactions(ids, viewer),
  ]);
  const mediaIds = live.map((r) => r.media_id).filter((m): m is string => !!m);
  const media = new Map<string, { id: string; kind: string; name: string | null; content_type: string; size_bytes: number; scan_status: string }>();
  if (mediaIds.length > 0) {
    const mrows = (await getDb()
      .prepare(
        `SELECT id, kind, name, content_type, size_bytes, scan_status FROM message_media WHERE id IN (${mediaIds.map(() => '?').join(',')})`,
      )
      .all(...mediaIds)) as { id: string; kind: string; name: string | null; content_type: string; size_bytes: number; scan_status: string }[];
    for (const m of mrows) media.set(m.id, m);
  }
  const mentionStored = live
    .filter((r) => r.type === 'drop_mention')
    .map((r) => parseJson<DropMentionStored>(r.drop_mention_json))
    .filter((s): s is DropMentionStored => !!s && typeof s.dropId === 'string');
  const mentions = await dropMentionBlocks(mentionStored, viewer, origin);

  return rows.map((r) => serializeOne(r, viewer, origin, sharedPosts, polls, reactions, media, mentions));
}

function serializeOne(
  r: MessageRow,
  viewer: string,
  origin: string,
  sharedPosts: Map<string, unknown>,
  polls: Map<string, PollInfo>,
  reactions: Map<string, ReactionSummary[]>,
  media: Map<string, { id: string; kind: string; name: string | null; content_type: string; size_bytes: number; scan_status: string }>,
  mentions: Map<string, Record<string, unknown>>,
): Record<string, unknown> {
  const wiped = r.deleted_for_everyone === 1;
  const doc = wiped || !r.document_json ? null : parseJson<{ name?: unknown; size?: unknown }>(r.document_json);
  const out: Record<string, unknown> = {
    id: r.id,
    conversationId: r.conversation_id,
    senderId: r.sender_id,
    body: wiped ? '' : r.body,
    mediaUrl: wiped ? null : absUrl(r.media_url, origin),
    // The live old app decodes `document` strictly: both fields or nothing.
    document: doc && typeof doc.name === 'string' && typeof doc.size === 'number' ? { name: doc.name, size: doc.size } : null,
    replyTo: wiped ? null : r.reply_to,
    sharedPostId: wiped ? null : r.shared_post_id,
    sharedPost: wiped || !r.shared_post_id ? null : (sharedPosts.get(r.shared_post_id) ?? null),
    createdAt: Number(r.created_at),
    readAt: r.read_at == null ? null : Number(r.read_at),
    deletedForEveryone: wiped,
    reactions: wiped ? [] : (reactions.get(r.id) ?? []),
  };
  if (r.client_id) out.clientId = r.client_id;
  if (wiped || !r.type) return out;

  out.type = r.type;
  const poll = polls.get(r.id);
  out.fallbackText = (FALLBACK[r.type] ?? (() => ''))(r, poll);
  const m = r.media_id ? media.get(r.media_id) : undefined;
  switch (r.type) {
    case 'voice': {
      const v = parseJson<{ durationSec?: number; waveform?: number[] }>(r.voice_json) ?? {};
      // An uploaded note streams from the authenticated voice endpoint; one
      // sent through the legacy-upload fallback plays from its own URL.
      const url = m
        ? `${origin}/api/v1/conversations/${r.conversation_id}/messages/${r.id}/voice`
        : absUrl(r.media_url, origin);
      if (url) {
        out.voice = {
          // The app's local cache key: unique and never empty.
          mediaId: m?.id ?? r.id,
          status: 'ready',
          url,
          durationSec: typeof v.durationSec === 'number' ? v.durationSec : 0,
          waveform: Array.isArray(v.waveform) ? v.waveform : [],
        };
      }
      break;
    }
    case 'file':
      if (m) {
        const name = m.name ?? 'file';
        const dot = name.lastIndexOf('.');
        out.file = {
          mediaId: m.id,
          name,
          ext: dot >= 0 ? name.slice(dot + 1).toLowerCase() : '',
          mimeType: m.content_type,
          sizeBytes: Number(m.size_bytes),
          scanStatus: m.scan_status,
        };
      }
      break;
    case 'poll':
      if (poll) out.poll = poll;
      break;
    case 'drop_mention': {
      const s = parseJson<DropMentionStored>(r.drop_mention_json);
      const block = s ? mentions.get(s.dropId) : undefined;
      if (block) out.dropMention = block;
      break;
    }
  }
  return out;
}

// ─── Inbox previews ──────────────────────────────────────────────────────────

/**
 * The new preview fields for an inbox row's last message (all optional; the
 * client builds "Voice message (0:12)", "Poll: …", "Sent a clip by @riya").
 */
export async function previewExtras(row: {
  id?: string;
  type?: string | null;
  voice_json?: string | null;
  media_id?: string | null;
  drop_mention_json?: string | null;
  shared_post_id?: string | null;
  shared_post_media_type?: string | null;
  shared_post_author?: string | null;
  shared_post_alive?: boolean | null;
  deleted_for_everyone?: number;
}): Promise<Record<string, unknown>> {
  if (row.deleted_for_everyone === 1) return {};
  const out: Record<string, unknown> = {};
  if (row.type) out.type = row.type;
  if (row.type === 'voice') {
    const v = parseJson<{ durationSec?: number }>(row.voice_json);
    if (typeof v?.durationSec === 'number') out.voiceDurationSec = v.durationSec;
  }
  if (row.type === 'file' && row.media_id) {
    const m = (await getDb().prepare('SELECT name FROM message_media WHERE id = ?').get(row.media_id)) as
      | { name: string | null }
      | undefined;
    if (m?.name) out.fileName = m.name;
  }
  if (row.type === 'poll' && row.id) {
    const p = (await getDb().prepare('SELECT question FROM message_polls WHERE message_id = ?').get(row.id)) as
      | { question: string }
      | undefined;
    if (p) out.pollQuestion = p.question;
  }
  if (row.type === 'drop_mention') {
    const s = parseJson<DropMentionStored>(row.drop_mention_json);
    if (s?.mentionedHandle) out.dropMention = { mentionedHandle: s.mentionedHandle };
  }
  if (row.shared_post_id) {
    out.shared = {
      kind: row.shared_post_media_type === 'video' ? 'clip' : 'post',
      ...(row.shared_post_author && row.shared_post_alive !== false ? { authorHandle: row.shared_post_author } : {}),
      available: row.shared_post_alive !== false,
    };
  }
  return out;
}
