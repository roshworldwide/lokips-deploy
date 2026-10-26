/**
 * Drops v2 (iOS builds 51+): what the `meta` field of POST /drops carries —
 * mentions placed by user id, and a reshared drop baked into the photo — and
 * how mentions and reshares read back on every drop.
 *
 * iOS shows no server message when a drop fails to post, so a bad entry in
 * `meta` is clamped or dropped, never a 400. (A reshare the author doesn't
 * allow is the one refusal, in drops.routes.ts.)
 *
 * Android places mentions as `stickers` (handle, centre in percent of the
 * frame, degrees). Those are converted here into the iOS form (user id, centre
 * 0–1, radians), so a mention made on either app shows on both.
 */
import { getDb } from '../db.js';
import { activeUserSql } from './accountStatus.js';
import { isBlockedEitherWay } from './blocks.js';
import { mentionAllowed } from './dropRules.js';
import { messagingCheck } from './messaging.js';
import { makeId } from './paginate.js';
import type { DropMentionStored } from './messageView.js';

export const MAX_MENTIONS = 10;

export interface MentionPlacement {
  userId: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

export interface ResharePlacement {
  dropId: string;
  rect: { x: number; y: number; w: number; h: number };
  rotation: number;
}

/** What drops.reshare_json holds: the placement plus the original's author. */
export interface StoredReshare extends ResharePlacement {
  authorId: string;
}

const TAU = 2 * Math.PI;
const num = (v: unknown, def: number) => (typeof v === 'number' && Number.isFinite(v) ? v : def);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Rotations accumulate across gestures; keep the same angle, bounded. */
const angle = (r: number) => Math.round((r % TAU) * 10_000) / 10_000;
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 128;

export function parseMeta(raw: string | undefined): { mentions: MentionPlacement[]; reshare: ResharePlacement | null } {
  const none = { mentions: [], reshare: null };
  if (!raw || raw.length > 20_000) return none;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return none;
  }
  if (!v || typeof v !== 'object') return none;
  const o = v as { mentions?: unknown; reshare?: unknown };

  const mentions: MentionPlacement[] = [];
  const seen = new Set<string>();
  for (const m of Array.isArray(o.mentions) ? o.mentions : []) {
    if (!m || typeof m !== 'object') continue;
    const e = m as Record<string, unknown>;
    if (!isId(e.userId) || seen.has(e.userId)) continue;
    seen.add(e.userId);
    mentions.push({
      userId: e.userId,
      x: clamp(num(e.x, 0.5), 0, 1),
      y: clamp(num(e.y, 0.5), 0, 1),
      scale: clamp(num(e.scale, 1), 0.5, 2.5),
      rotation: angle(num(e.rotation, 0)),
    });
    if (mentions.length >= MAX_MENTIONS * 3) break; // filtered and capped later
  }

  let reshare: ResharePlacement | null = null;
  if (o.reshare && typeof o.reshare === 'object') {
    const r = o.reshare as Record<string, unknown>;
    const rect = (r.rect && typeof r.rect === 'object' ? r.rect : {}) as Record<string, unknown>;
    if (isId(r.dropId)) {
      reshare = {
        dropId: r.dropId,
        // The card can be dragged partly off the canvas and scaled past it.
        rect: {
          x: clamp(num(rect.x, 0.11), -1, 2),
          y: clamp(num(rect.y, 0.11), -1, 2),
          w: clamp(num(rect.w, 0.78), 0.05, 2),
          h: clamp(num(rect.h, 0.78), 0.05, 2),
        },
        rotation: angle(num(r.rotation, 0)),
      };
    }
  }
  return { mentions, reshare };
}

/** The placements the author may make: live accounts that allow it, never self or across a block, at most 10. */
export async function allowedMentions(authorId: string, placements: MentionPlacement[]): Promise<MentionPlacement[]> {
  const out: MentionPlacement[] = [];
  for (const p of placements) {
    if (out.length >= MAX_MENTIONS) break;
    if (await mentionAllowed(authorId, p.userId)) out.push(p);
  }
  return out;
}

/** Android mention stickers, by handle, for the accounts they name. */
export function stickerMentionHandles(stickersJson: string | null): string[] {
  try {
    const s = (stickersJson ? JSON.parse(stickersJson) : []) as { type?: string; handle?: string }[];
    return [...new Set(s.filter((x) => x.type === 'mention' && x.handle).map((x) => x.handle!.replace(/^@/, '').toLowerCase()))];
  } catch {
    return [];
  }
}

// ─── Reading back ────────────────────────────────────────────────────────────

interface Person {
  id: string;
  name: string;
  username: string;
  avatar_url: string | null;
  is_verified: number;
  subscription_tier: string | null;
}

const personJson = (u: Person) => ({
  handle: u.username,
  name: u.name || u.username,
  ...(u.avatar_url ? { avatarUrl: u.avatar_url } : {}),
  isVerified: u.is_verified === 1,
  plan: u.subscription_tier ?? 'free',
});

type DropMetaRow = { id: string; mentions_json?: string | null; reshare_json?: string | null; stickers_json?: string | null };

/** `mentions` and `reshare` for each drop, keyed by drop id, with the people resolved. */
export async function dropMetaFor(rows: DropMetaRow[]): Promise<Map<string, { mentions: object[]; reshare?: object }>> {
  const out = new Map<string, { mentions: object[]; reshare?: object }>();
  const parsed = rows.map((r) => {
    let mentions: MentionPlacement[] = [];
    let reshare: StoredReshare | null = null;
    try {
      mentions = r.mentions_json ? (JSON.parse(r.mentions_json) as MentionPlacement[]) : [];
    } catch {
      /* none */
    }
    try {
      reshare = r.reshare_json ? (JSON.parse(r.reshare_json) as StoredReshare) : null;
    } catch {
      /* none */
    }
    // Android's mention stickers, for a drop that has no iOS mentions.
    let stickers: { handle: string; x: number; y: number; scale: number; rotation: number }[] = [];
    if (mentions.length === 0 && r.stickers_json) {
      try {
        stickers = (JSON.parse(r.stickers_json) as { type?: string; handle?: string; x?: number; y?: number; scale?: number; rotation?: number }[])
          .filter((s) => s.type === 'mention' && s.handle)
          .map((s) => ({
            handle: s.handle!.replace(/^@/, '').toLowerCase(),
            x: clamp(num(s.x, 50) / 100, 0, 1),
            y: clamp(num(s.y, 50) / 100, 0, 1),
            scale: clamp(num(s.scale, 1), 0.5, 2.5),
            rotation: angle((num(s.rotation, 0) * Math.PI) / 180),
          }));
      } catch {
        /* none */
      }
    }
    return { id: r.id, mentions, reshare, stickers };
  });

  const ids = new Set<string>();
  const handles = new Set<string>();
  for (const p of parsed) {
    for (const m of p.mentions) ids.add(m.userId);
    if (p.reshare?.authorId) ids.add(p.reshare.authorId);
    for (const s of p.stickers) handles.add(s.handle);
  }
  const db = getDb();
  const cols = 'u.id, u.name, u.username, u.avatar_url, u.is_verified, u.subscription_tier';
  const byId = new Map<string, Person>();
  const byHandle = new Map<string, Person>();
  if (ids.size > 0) {
    const list = [...ids];
    const people = (await db
      .prepare(`SELECT ${cols} FROM users u WHERE u.id IN (${list.map(() => '?').join(',')}) AND u.deleted_at IS NULL AND ${activeUserSql('u')}`)
      .all(...list)) as Person[];
    for (const u of people) byId.set(u.id, u);
  }
  if (handles.size > 0) {
    const people = (await db
      .prepare(`SELECT ${cols} FROM users u WHERE lower(u.username) = ANY(?::text[]) AND u.deleted_at IS NULL AND ${activeUserSql('u')}`)
      .all([...handles])) as Person[];
    for (const u of people) byHandle.set(u.username.toLowerCase(), u);
  }

  for (const p of parsed) {
    const mentions: object[] = [];
    for (const m of p.mentions) {
      const u = byId.get(m.userId);
      if (u) mentions.push({ userId: u.id, ...personJson(u), x: m.x, y: m.y, scale: m.scale, rotation: m.rotation });
    }
    for (const s of p.stickers) {
      const u = byHandle.get(s.handle);
      if (u) mentions.push({ userId: u.id, ...personJson(u), x: s.x, y: s.y, scale: s.scale, rotation: s.rotation });
    }
    const entry: { mentions: object[]; reshare?: object } = { mentions };
    if (p.reshare) {
      const a = byId.get(p.reshare.authorId);
      entry.reshare = {
        dropId: p.reshare.dropId,
        authorId: p.reshare.authorId,
        ...(a ? personJson(a) : { handle: '' }),
        rect: p.reshare.rect,
        rotation: p.reshare.rotation,
      };
    }
    out.set(p.id, entry);
  }
  return out;
}

// ─── The DM card ─────────────────────────────────────────────────────────────

/**
 * Puts a "mentioned you in their drop" card in the author's chat with each
 * mentioned person (a `drop_mention` message). It follows the messaging
 * rules: an existing chat is used as is (a block still stops it); a new one
 * opens only where the author may message them, and as a request when the
 * mentioned person doesn't follow the author. No push of its own: the
 * `drop_mention` notification already sends one. Never throws — the drop is
 * already posted.
 */
export async function sendMentionCards(
  authorId: string,
  drop: { id: string; kind: 'photo' | 'video'; mediaUrl: string; eventId: string | null; eventName: string | null },
  mentionedIds: string[],
  log?: { error: (o: object, m: string) => void },
): Promise<void> {
  const db = getDb();
  const author = (await db.prepare('SELECT username FROM users WHERE id = ?').get(authorId)) as { username: string } | undefined;
  if (!author) return;
  for (const uid of mentionedIds) {
    try {
      if (await isBlockedEitherWay(authorId, uid)) continue;
      const mentioned = (await db.prepare('SELECT username FROM users WHERE id = ?').get(uid)) as { username: string } | undefined;
      if (!mentioned) continue;
      let cid = ((await db
        .prepare(
          `SELECT c.id FROM conversations c
             JOIN conversation_participants a ON a.conversation_id = c.id AND a.user_id = ?
             JOIN conversation_participants b ON b.conversation_id = c.id AND b.user_id = ?
            WHERE (SELECT COUNT(*) FROM conversation_participants WHERE conversation_id = c.id) = 2
            LIMIT 1`,
        )
        .get(authorId, uid)) as { id: string } | undefined)?.id;
      const now = Date.now();
      if (!cid) {
        const target = await messagingCheck(authorId, uid);
        if (!target || target.refusal) continue;
        cid = makeId('cnv');
        const newId = cid;
        await db.transaction(async () => {
          await db.prepare('INSERT INTO conversations (id, created_at, last_message_at) VALUES (?, ?, ?)').run(newId, now, now);
          const ins = db.prepare('INSERT INTO conversation_participants (conversation_id, user_id, joined_at) VALUES (?, ?, ?)');
          await ins.run(newId, authorId, now);
          await ins.run(newId, uid, now);
        })();
      }
      const stored: DropMentionStored = {
        dropId: drop.id,
        authorId,
        authorHandle: author.username,
        mentionedUserId: uid,
        mentionedHandle: mentioned.username,
        eventId: drop.eventId,
        eventName: drop.eventName,
        kind: drop.kind,
        thumbnailUrl: drop.kind === 'photo' ? drop.mediaUrl : null,
      };
      const conversationId = cid;
      await db.transaction(async () => {
        const conv = (await db.prepare('SELECT request_from, request_status FROM conversations WHERE id = ?').get(conversationId)) as {
          request_from: string | null;
          request_status: string | null;
        };
        const isFirst = !(await db.prepare('SELECT 1 FROM messages WHERE conversation_id = ? LIMIT 1').get(conversationId));
        // `body` is what older apps show.
        await db
          .prepare(
            `INSERT INTO messages (id, conversation_id, sender_id, body, created_at, type, drop_mention_json)
             VALUES (?, ?, ?, ?, ?, 'drop_mention', ?)`,
          )
          .run(makeId('msg'), conversationId, authorId, `Mentioned @${mentioned.username} in a drop`, now, JSON.stringify(stored));
        // The same request rules as a typed message (messages.routes.ts).
        if (!conv.request_status && isFirst) {
          const followsBack = await db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followed_id = ?').get(uid, authorId);
          if (!followsBack) {
            await db
              .prepare(`UPDATE conversations SET request_from = ?, request_status = 'pending' WHERE id = ?`)
              .run(authorId, conversationId);
          }
        } else if (conv.request_from && conv.request_from !== authorId && conv.request_status === 'pending') {
          await db.prepare(`UPDATE conversations SET request_status = 'accepted' WHERE id = ?`).run(conversationId);
        } else if (conv.request_from === authorId && conv.request_status === 'declined') {
          await db.prepare(`UPDATE conversations SET request_status = 'pending' WHERE id = ?`).run(conversationId);
        }
        await db.prepare('UPDATE conversation_participants SET hidden_at = NULL WHERE conversation_id = ?').run(conversationId);
        await db.prepare('UPDATE conversations SET last_message_at = ? WHERE id = ?').run(now, conversationId);
        await db
          .prepare('UPDATE conversation_participants SET unread_count = unread_count + 1 WHERE conversation_id = ? AND user_id <> ?')
          .run(conversationId, authorId);
      })();
    } catch (err) {
      log?.error({ err }, 'drop mention card failed');
    }
  }
}
