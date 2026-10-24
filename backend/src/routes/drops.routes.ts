import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import type { MultipartFile } from '@fastify/multipart';
import { extname } from 'node:path';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { activeUserSql } from '../lib/accountStatus.js';
import { hiddenUserIds, isBlockedEitherWay } from '../lib/blocks.js';
import { BadRequest, Forbidden, NotFound } from '../lib/errors.js';
import { sanitizeFilename } from '../lib/filenames.js';
import { makeId } from '../lib/paginate.js';
import { pushTo } from '../lib/pushNotify.js';
import { putObject } from '../lib/storage.js';
import { parse, parseBody, parseParams, IdParam } from '../lib/validate.js';
import { authorActiveSql } from './posts.routes.js';

/**
 * Drops — experimental, registered only when DROPS_ENABLED (migration 055).
 * Contract: the "Drops product contract" shipped with the Android handoff.
 *
 *   GET    /drops/mine              { drops }   my live drops, oldest first
 *   GET    /drops/people            { people }  followed accounts with live drops
 *   GET    /drops/events            { events }  every live event, with its drops
 *   POST   /drops                   { drops }   multipart: file (+ eventId, duration, stickers, repliesOff)
 *   DELETE /drops/:id               own drop only
 *   POST   /drops/:id/like          { liked }
 *   POST   /drops/:id/replies       { text } → { reply }
 *   GET    /drops/:id/replies       own drop only
 *   GET    /drops/:id/viewers       own drop only: who saw it, and who liked it
 *   POST   /drops/seen              { ring: <userId> | "event:<id>" }
 *   POST   /drops/events            multipart: cover (+ name, location, hours)
 *   DELETE /drops/events/:id        the event's creator only; takes its drops
 *
 * Like and view counts appear only on the viewer's own drops (spec: "Do not
 * invent them", and nobody else sees them). The owner of a drop cannot like or
 * reply to it.
 */

const MB = 1024 * 1024;
/** Spec: "Reject files over 200 MB". Above the global 50 MB multipart cap, so set per request. */
export const DROP_MAX_BYTES = 200 * MB;
const COVER_MAX_BYTES = 10 * MB;
/** Spec: "Video longer than 59 seconds is split into 59 second drops." */
export const DROP_CHUNK_SEC = 59;
/** How long a drop outside an event stays up. The contract leaves it open; stories convention. */
const DROP_TTL_MS = 24 * 60 * 60 * 1000;
const EVENT_HOURS = [12, 18, 24, 36, 48];

// The bytes must match the extension, as in uploads.routes.ts. MP4 and MOV are
// both ISO-BMFF: a box type at offset 4 (ftyp almost always; old QuickTime
// files can open with moov/mdat/wide/free).
const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isIsoBmff = (b: Buffer) =>
  b.length > 12 && ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(b.subarray(4, 8).toString('latin1'));
const isWebm = (b: Buffer) => b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3;

const MEDIA: Record<string, { kind: 'photo' | 'video'; type: string; magic: (b: Buffer) => boolean }> = {
  '.jpg': { kind: 'photo', type: 'image/jpeg', magic: isJpeg },
  '.jpeg': { kind: 'photo', type: 'image/jpeg', magic: isJpeg },
  '.mp4': { kind: 'video', type: 'video/mp4', magic: isIsoBmff },
  '.mov': { kind: 'video', type: 'video/quicktime', magic: isIsoBmff },
  '.webm': { kind: 'video', type: 'video/webm', magic: isWebm },
};

/**
 * One window per 59 seconds of video. An unknown length (the server has no
 * demuxer, so it is the client's measurement) is one window the viewer plays
 * until the file ends.
 */
export function splitSegments(durationSec: number | null): { start: number; end: number }[] {
  if (!durationSec || !Number.isFinite(durationSec) || durationSec <= 0) return [{ start: 0, end: DROP_CHUNK_SEC }];
  const out: { start: number; end: number }[] = [];
  for (let start = 0; start < durationSec; start += DROP_CHUNK_SEC) {
    out.push({ start, end: Math.min(start + DROP_CHUNK_SEC, durationSec) });
  }
  return out;
}

/** The longest a photo stays up: the composers offer 15, 30, 45 or 60 seconds. */
export const DROP_PHOTO_MAX_SEC = 60;

/**
 * A photo is one window from 0 to how long it stays up, sent as `duration`
 * (iOS, 2026-10-23). Without one it is 0–0, and each client shows its own
 * default, as before.
 */
export function photoWindow(durationSec: number | null): { start: number; end: number } {
  if (!durationSec || !Number.isFinite(durationSec) || durationSec <= 0) return { start: 0, end: 0 };
  return { start: 0, end: Math.min(Math.round(durationSec), DROP_PHOTO_MAX_SEC) };
}

/** A multipart text field sent before the file part, else undefined. */
function field(fields: unknown, key: string): string | undefined {
  const part = (fields as Record<string, { value?: unknown } | undefined> | undefined)?.[key];
  return part && typeof part.value === 'string' ? part.value : undefined;
}

/**
 * The request's file part, with this route's own size cap. Text fields sent
 * BEFORE the file are already on `fields`, so a caller can validate them
 * before any bytes are stored.
 */
async function filePart(req: FastifyRequest, maxBytes: number): Promise<MultipartFile> {
  if (!req.isMultipart()) throw BadRequest('multipart/form-data expected');
  const file = await req.file({ limits: { fileSize: maxBytes } });
  if (!file) throw BadRequest('no file uploaded');
  return file;
}

/** Checks the bytes against the extension and stores them as public media. */
async function storeMedia(file: MultipartFile, maxBytes: number) {
  const ext = extname(sanitizeFilename(file.filename)).toLowerCase();
  const media = MEDIA[ext];
  if (!media) throw BadRequest(`disallowed file type: ${ext || '(none)'}`);
  const body = await file.toBuffer();
  if (file.file.truncated) throw BadRequest(`file exceeds ${maxBytes / MB} MB limit`);
  if (!media.magic(body)) throw BadRequest(`file content does not match its ${ext} extension`);
  const url = await putObject(`${makeId('drop')}${ext}`, body, media.type);
  return { url, kind: media.kind };
}

interface DropRow {
  id: string;
  user_id: string;
  event_id: string | null;
  media_url: string;
  kind: 'photo' | 'video';
  start_sec: number;
  end_sec: number;
  created_at: number;
  name: string;
  username: string;
  avatar_url: string | null;
  is_private: number;
  follows_author: boolean;
  is_liked: boolean;
  is_seen: boolean;
  like_count: number | null;
  view_count: number | null;
  stickers_json: string | null;
  replies_off: boolean;
}

interface EventRow {
  id: string;
  user_id: string;
  name: string;
  cover_url: string;
  location: string;
  hours: number;
  created_at: number;
  expires_at: number;
}

// Params, in order: viewer ×5.
const DROP_SELECT = `
  SELECT d.id, d.user_id, d.event_id, d.media_url, d.kind, d.start_sec, d.end_sec, d.created_at,
         d.stickers_json, d.replies_off,
         u.name, u.username, u.avatar_url, u.is_private,
         EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followed_id = d.user_id) AS follows_author,
         EXISTS (SELECT 1 FROM drop_likes l WHERE l.drop_id = d.id AND l.user_id = ?) AS is_liked,
         EXISTS (SELECT 1 FROM drop_views v WHERE v.drop_id = d.id AND v.user_id = ?) AS is_seen,
         CASE WHEN d.user_id = ? THEN (SELECT COUNT(*) FROM drop_likes l WHERE l.drop_id = d.id) END AS like_count,
         CASE WHEN d.user_id = ? THEN (SELECT COUNT(*) FROM drop_views v WHERE v.drop_id = d.id) END AS view_count
    FROM drops d JOIN users u ON u.id = d.user_id`;
const ORDER = 'ORDER BY d.created_at, d.start_sec';

function serializeDrop(r: DropRow, me: string) {
  return {
    id: r.id,
    kind: r.kind,
    mediaUrl: r.media_url,
    startSec: r.start_sec,
    endSec: r.end_sec,
    postedAt: r.created_at,
    authorId: r.user_id,
    authorName: r.name || r.username,
    authorHandle: r.username,
    eventId: r.event_id,
    isMine: r.user_id === me,
    isLiked: r.is_liked,
    // Spec: "If the account is private, only followers can reply." POST /:id/replies enforces it,
    // and the composer's "Disable reply" (repliesOff) closes it for everyone.
    canReply: r.user_id !== me && !r.replies_off && (!r.is_private || r.follows_author),
    likeCount: r.like_count,
    viewCount: r.view_count,
    // Additive (migration 059). Stored only after `Stickers` validated it.
    stickers: r.stickers_json ? (JSON.parse(r.stickers_json) as unknown[]) : [],
    repliesOff: r.replies_off,
  };
}

/** "Unseen" ignores the viewer's own drops — you can't owe yourself a view. */
const isUnseen = (rows: DropRow[], me: string) => rows.some((r) => !r.is_seen && r.user_id !== me);

function serializeEvent(e: EventRow, drops: DropRow[], me: string) {
  return {
    id: e.id,
    name: e.name,
    coverUrl: e.cover_url,
    location: e.location,
    hours: e.hours,
    createdAt: e.created_at,
    expiresAt: e.expires_at,
    ownerId: e.user_id,
    segments: drops.map((d) => serializeDrop(d, me)),
    unseen: isUnseen(drops, me),
  };
}

/** A live drop the viewer may see (author active, no block either way), else 404. */
async function visibleDrop(id: string, me: string): Promise<{ id: string; user_id: string; replies_off: boolean }> {
  const row = (await getDb()
    .prepare(`SELECT d.id, d.user_id, d.replies_off FROM drops d WHERE d.id = ? AND d.expires_at > ? AND ${authorActiveSql('d')}`)
    .get(id, Date.now())) as { id: string; user_id: string; replies_off: boolean } | undefined;
  if (!row || (await isBlockedEitherWay(me, row.user_id))) throw NotFound('This drop is no longer available.');
  return row;
}

/** A live event the viewer may see, else 404. */
async function visibleEvent(id: string, me: string): Promise<EventRow> {
  const row = (await getDb()
    .prepare(`SELECT * FROM drop_events e WHERE e.id = ? AND e.expires_at > ? AND ${authorActiveSql('e')}`)
    .get(id, Date.now())) as EventRow | undefined;
  if (!row || (await isBlockedEitherWay(me, row.user_id))) throw NotFound('This event has ended.');
  return row;
}

const LikeBody = z.object({ liked: z.boolean() }).strict();
const ReplyBody = z.object({ text: z.string().trim().min(1).max(500) }).strict();
const SeenBody = z.object({ ring: z.string().min(1).max(160) }).strict();
const EventFields = z
  .object({
    name: z.string().trim().min(2).max(60),
    location: z.string().trim().min(2).max(80),
    hours: z.coerce.number().int().refine((h) => EVENT_HOURS.includes(h), 'hours must be 12, 18, 24, 36 or 48'),
  })
  .strict();

/**
 * What the composer places on a drop — the prototype's sticker shapes, flat:
 * position in percent of the frame, then the face. Every field is bounded so a
 * client can't park arbitrary JSON here, and nothing is a free URL that other
 * viewers' apps would fetch: a GIF or an `image` (the bundled sticker pack,
 * 2026-10-21) is the id of one the app bundles, and a link's `href` is only
 * ever shown as its label. `graphic` is the prototype's drawn set, which the
 * pack replaced; it stays accepted for builds already installed.
 */
const Geom = {
  id: z.string().min(1).max(64),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  scale: z.number().min(0.2).max(4),
  rotation: z.number().min(-360).max(360),
};
const STORY_FONTS = ['modern', 'classic', 'signature', 'typewriter', 'strong', 'neon', 'editor', 'poster', 'bubble', 'deco', 'squeeze'] as const;
const GRAPHICS = ['india', 'ai', 'code', 'neural', 'lol', 'mood', 'arrow', 'frame', 'star', 'burst'] as const;
const Sticker = z.discriminatedUnion('type', [
  z.object({ ...Geom, type: z.literal('text'), text: z.string().trim().min(1).max(500), font: z.enum(STORY_FONTS),
    color: z.enum(['paper', 'ink', 'blue', 'pink', 'silver']), align: z.enum(['left', 'center', 'right']),
    ground: z.enum(['none', 'paper', 'ink']), outline: z.boolean(), shadow: z.boolean(), glow: z.boolean(),
    motion: z.enum(['none', 'type', 'fade', 'pop', 'rise', 'flicker', 'pulse', 'wave']), size: z.number().min(12).max(96) }).strict(),
  z.object({ ...Geom, type: z.literal('gif'), src: z.string().regex(/^[a-z0-9-]{1,32}$/), title: z.string().max(40) }).strict(),
  z.object({ ...Geom, type: z.literal('poll'), question: z.string().trim().min(1).max(120),
    options: z.array(z.string().trim().min(1).max(60)).min(2).max(4) }).strict(),
  z.object({ ...Geom, type: z.literal('time'), label: z.string().trim().min(1).max(40) }).strict(),
  z.object({ ...Geom, type: z.literal('hashtag'), tag: z.string().trim().min(1).max(40) }).strict(),
  z.object({ ...Geom, type: z.literal('location'), name: z.string().trim().min(1).max(60) }).strict(),
  z.object({ ...Geom, type: z.literal('mention'), handle: z.string().trim().min(1).max(40), name: z.string().max(80) }).strict(),
  z.object({ ...Geom, type: z.literal('link'), href: z.string().max(300).regex(/^https?:\/\//i),
    label: z.string().trim().min(1).max(100) }).strict(),
  z.object({ ...Geom, type: z.literal('graphic'), graphic: z.enum(GRAPHICS) }).strict(),
  z.object({ ...Geom, type: z.literal('image'), src: z.string().regex(/^[a-z0-9_]{1,40}$/) }).strict(),
]);
const Stickers = z.array(Sticker).max(20);

/** The `stickers` multipart field: absent or "[]" is none; anything that isn't a valid list is a 400. */
function stickersField(raw: string | undefined): string | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw BadRequest('stickers must be a JSON array');
  }
  const stickers = parse(Stickers, value);
  return stickers.length > 0 ? JSON.stringify(stickers) : null;
}

/**
 * Each account a Mention sticker names gets a `drop_mention` notification and a
 * push — once per post (a split video is one post), never the author, never
 * across a block, live accounts only. `payload.message` is what web and older
 * clients that don't know the type print after the name.
 */
async function notifyMentions(me: string, dropId: string, stickersJson: string | null) {
  const handles = [
    ...new Set(
      ((stickersJson ? JSON.parse(stickersJson) : []) as { type: string; handle?: string }[])
        .filter((s) => s.type === 'mention' && s.handle)
        .map((s) => s.handle!.replace(/^@/, '').toLowerCase()),
    ),
  ];
  if (handles.length === 0) return;
  const db = getDb();
  const named = (await db
    .prepare(`SELECT u.id FROM users u WHERE lower(u.username) = ANY(?::text[]) AND u.id <> ? AND ${activeUserSql('u')}`)
    .all(handles, me)) as { id: string }[];
  if (named.length === 0) return;
  const actor = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(me)) as {
    name: string;
    username: string;
    avatar_url: string | null;
  };
  const name = actor.name || actor.username;
  for (const { id } of named) {
    if (await isBlockedEitherWay(me, id)) continue;
    const notificationId = makeId('ntf');
    await db
      .prepare(`INSERT INTO notifications (id, user_id, actor_id, type, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(
        notificationId,
        id,
        me,
        'drop_mention',
        JSON.stringify({
          userName: name,
          userHandle: actor.username,
          userAvatar: actor.avatar_url,
          dropId,
          message: `${name} mentioned you in their drop`,
        }),
        Date.now(),
      );
    void pushTo(id, {
      title: `${name} mentioned you in their drop`,
      body: 'Open Drops to see it before it’s gone.',
      type: 'drop_mention',
      actorId: me,
      notificationId,
    });
  }
}

const routes: FastifyPluginAsync = async (app) => {
  app.get('/mine', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const rows = (await getDb()
      .prepare(`${DROP_SELECT} WHERE d.user_id = ? AND d.expires_at > ? ${ORDER}`)
      .all(me, me, me, me, me, me, Date.now())) as DropRow[];
    return { drops: rows.map((r) => serializeDrop(r, me)) };
  });

  // Only accounts the viewer follows, and only their drops outside events (an
  // event drop is seen through its event).
  app.get('/people', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const hidden = await hiddenUserIds(me);
    const rows = (await getDb()
      .prepare(
        `${DROP_SELECT}
          WHERE d.event_id IS NULL AND d.expires_at > ? AND ${authorActiveSql('d')}
            AND d.user_id IN (SELECT followed_id FROM follows WHERE follower_id = ?)
          ${ORDER}`,
      )
      .all(me, me, me, me, me, Date.now(), me)) as DropRow[];
    const byUser = new Map<string, DropRow[]>();
    for (const r of rows) {
      if (hidden.has(r.user_id)) continue;
      byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
    }
    // Most recent drop first; the client then puts unseen rings in front.
    const people = [...byUser.values()]
      .sort((a, b) => b[b.length - 1].created_at - a[a.length - 1].created_at)
      .map((drops) => ({
        id: drops[0].user_id,
        name: drops[0].name || drops[0].username,
        handle: drops[0].username,
        avatar: drops[0].avatar_url,
        segments: drops.map((d) => serializeDrop(d, me)),
        unseen: isUnseen(drops, me),
      }));
    return { people };
  });

  // ponytail: every live event and all their drops in one response; paginate
  // when live events number in the hundreds.
  app.get('/events', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const now = Date.now();
    const hidden = await hiddenUserIds(me);
    const db = getDb();
    const events = ((await db
      .prepare(`SELECT * FROM drop_events e WHERE e.expires_at > ? AND ${authorActiveSql('e')} ORDER BY e.created_at DESC`)
      .all(now)) as EventRow[]).filter((e) => !hidden.has(e.user_id));
    const rows = (await db
      .prepare(`${DROP_SELECT} WHERE d.event_id IS NOT NULL AND d.expires_at > ? AND ${authorActiveSql('d')} ${ORDER}`)
      .all(me, me, me, me, me, now)) as DropRow[];
    const byEvent = new Map<string, DropRow[]>();
    for (const r of rows) {
      if (hidden.has(r.user_id)) continue;
      byEvent.set(r.event_id!, [...(byEvent.get(r.event_id!) ?? []), r]);
    }
    return { events: events.map((e) => serializeEvent(e, byEvent.get(e.id) ?? [], me)) };
  });

  app.post(
    '/',
    { preHandler: requireUser, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const me = currentUserId(req);
      // An event that ended is refused before its bytes are stored.
      const file = await filePart(req, DROP_MAX_BYTES);
      const eventId = field(file.fields, 'eventId');
      const event = eventId ? await visibleEvent(eventId, me) : null;
      const stickers = stickersField(field(file.fields, 'stickers'));
      const repliesOff = field(file.fields, 'repliesOff') === 'true';
      const upload = await storeMedia(file, DROP_MAX_BYTES);

      // Bounded, never rejected (same rule as /uploads): a missing or absurd
      // length degrades to "one window, play to the end" (a photo: 0–0).
      const d = Number(field(file.fields, 'duration'));
      const duration = Number.isFinite(d) && d > 0 ? Math.min(d, 86_400) : null;
      const windows = upload.kind === 'video' ? splitSegments(duration) : [photoWindow(duration)];

      const now = Date.now();
      const expiresAt = event ? event.expires_at : now + DROP_TTL_MS;
      const ids = windows.map(() => makeId('drp'));
      const db = getDb();
      await db.transaction(async () => {
        for (const [i, w] of windows.entries()) {
          await db
            .prepare(
              `INSERT INTO drops (id, user_id, event_id, media_url, kind, start_sec, end_sec, created_at, expires_at,
                                  stickers_json, replies_off)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(ids[i], me, event?.id ?? null, upload.url, upload.kind, w.start, w.end, now, expiresAt, stickers, repliesOff);
        }
      })();
      const ph = ids.map(() => '?').join(',');
      const rows = (await db
        .prepare(`${DROP_SELECT} WHERE d.id IN (${ph}) ${ORDER}`)
        .all(me, me, me, me, me, ...ids)) as DropRow[];
      await notifyMentions(me, ids[0], stickers);
      reply.code(201);
      return { drops: rows.map((r) => serializeDrop(r, me)) };
    },
  );

  app.delete('/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT user_id FROM drops WHERE id = ?').get(id)) as
      | { user_id: string }
      | undefined;
    if (!row) throw NotFound('This drop is no longer available.');
    if (row.user_id !== me) throw Forbidden('Only the person who dropped it can delete it.');
    await getDb().prepare('DELETE FROM drops WHERE id = ?').run(id);
    return { ok: true };
  });

  app.post('/:id/like', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { liked } = parseBody(req, LikeBody);
    const drop = await visibleDrop(id, me);
    if (drop.user_id === me) throw Forbidden('You cannot like your own drop.');
    const db = getDb();
    if (liked) {
      await db
        .prepare('INSERT INTO drop_likes (drop_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
        .run(id, me, Date.now());
    } else {
      await db.prepare('DELETE FROM drop_likes WHERE drop_id = ? AND user_id = ?').run(id, me);
    }
    return { ok: true, liked };
  });

  app.post(
    '/:id/replies',
    { preHandler: requireUser, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const me = currentUserId(req);
      const { id } = parseParams(req, IdParam);
      const { text } = parseBody(req, ReplyBody);
      const drop = await visibleDrop(id, me);
      if (drop.user_id === me) throw Forbidden('You cannot reply to your own drop.');
      if (drop.replies_off) throw Forbidden('Replies are off for this drop.');
      const db = getDb();
      // Spec: "If the account is private, only followers can reply."
      const gate = (await db
        .prepare(
          `SELECT u.is_private, EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followed_id = u.id) AS follows
             FROM users u WHERE u.id = ?`,
        )
        .get(me, drop.user_id)) as { is_private: number; follows: boolean };
      if (gate.is_private && !gate.follows) throw Forbidden('Only followers can reply to this drop.');

      const replyId = makeId('drr');
      const now = Date.now();
      await db
        .prepare('INSERT INTO drop_replies (id, drop_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(replyId, id, me, text, now);
      const author = (await db.prepare('SELECT name, username FROM users WHERE id = ?').get(me)) as {
        name: string;
        username: string;
      };
      reply.code(201);
      return { reply: { id: replyId, segmentId: id, authorName: author.name || author.username, text, createdAt: now } };
    },
  );

  // Replies are for the person who dropped it; nobody else can list them.
  app.get('/:id/replies', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const owner = (await db.prepare('SELECT user_id FROM drops WHERE id = ?').get(id)) as { user_id: string } | undefined;
    if (!owner) throw NotFound('This drop is no longer available.');
    if (owner.user_id !== me) throw Forbidden('Only the person who dropped it can read its replies.');
    const hidden = await hiddenUserIds(me);
    const rows = (await db
      .prepare(
        `SELECT r.id, r.user_id, r.body, r.created_at, u.name, u.username
           FROM drop_replies r JOIN users u ON u.id = r.user_id
          WHERE r.drop_id = ? AND ${authorActiveSql('r')}
          ORDER BY r.created_at`,
      )
      .all(id)) as { id: string; user_id: string; body: string; created_at: number; name: string; username: string }[];
    return {
      replies: rows
        .filter((r) => !hidden.has(r.user_id))
        .map((r) => ({ id: r.id, segmentId: id, authorName: r.name || r.username, text: r.body, createdAt: r.created_at })),
    };
  });

  // The owner's "who saw it": everyone with a view row, plus a like without one
  // (a like means they saw it), newest first. Same owner-only rule as replies.
  app.get('/:id/viewers', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const owner = (await db.prepare('SELECT user_id FROM drops WHERE id = ?').get(id)) as { user_id: string } | undefined;
    if (!owner) throw NotFound('This drop is no longer available.');
    if (owner.user_id !== me) throw Forbidden('Only the person who dropped it can see who viewed it.');
    const hidden = await hiddenUserIds(me);
    const rows = (await db
      .prepare(
        `SELECT u.id, u.name, u.username, u.avatar_url, MAX(x.created_at) AS seen_at, BOOL_OR(x.liked) AS liked
           FROM (SELECT user_id, created_at, false AS liked FROM drop_views WHERE drop_id = ?
                 UNION ALL
                 SELECT user_id, created_at, true AS liked FROM drop_likes WHERE drop_id = ?) x
           JOIN users u ON u.id = x.user_id
          WHERE ${activeUserSql('u')}
          GROUP BY u.id, u.name, u.username, u.avatar_url
          ORDER BY seen_at DESC`,
      )
      .all(id, id)) as { id: string; name: string; username: string; avatar_url: string | null; seen_at: number; liked: boolean }[];
    return {
      viewers: rows
        .filter((r) => !hidden.has(r.id))
        .map((r) => ({ id: r.id, name: r.name || r.username, handle: r.username, avatar: r.avatar_url, liked: r.liked, viewedAt: r.seen_at })),
    };
  });

  // Marks every live drop in one ring as viewed — a person's own drops, or an
  // event's. Own drops and blocked authors are skipped, so they never count.
  app.post('/seen', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { ring } = parseBody(req, SeenBody);
    const eventId = ring.startsWith('event:') ? ring.slice('event:'.length) : null;
    const now = Date.now();
    await getDb()
      .prepare(
        `INSERT INTO drop_views (drop_id, user_id, created_at)
         SELECT d.id, ?, ? FROM drops d
          WHERE d.expires_at > ? AND d.user_id <> ?
            AND ${eventId ? 'd.event_id = ?' : 'd.user_id = ? AND d.event_id IS NULL'}
            AND NOT EXISTS (SELECT 1 FROM user_blocks b
                             WHERE (b.blocker_id = ? AND b.blocked_id = d.user_id)
                                OR (b.blocker_id = d.user_id AND b.blocked_id = ?))
         ON CONFLICT DO NOTHING`,
      )
      .run(me, now, now, me, eventId ?? ring, me, me);
    return { ok: true };
  });

  app.post(
    '/events',
    { preHandler: requireUser, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const me = currentUserId(req);
      const file = await filePart(req, COVER_MAX_BYTES);
      const body = parse(EventFields, {
        name: field(file.fields, 'name'),
        location: field(file.fields, 'location'),
        hours: field(file.fields, 'hours'),
      });
      const cover = await storeMedia(file, COVER_MAX_BYTES);
      if (cover.kind !== 'photo') throw BadRequest('The cover must be a JPEG photo.');

      const id = makeId('dre');
      const now = Date.now();
      const event: EventRow = {
        id,
        user_id: me,
        name: body.name,
        cover_url: cover.url,
        location: body.location,
        hours: body.hours,
        created_at: now,
        expires_at: now + body.hours * 60 * 60 * 1000,
      };
      await getDb()
        .prepare(
          `INSERT INTO drop_events (id, user_id, name, cover_url, location, hours, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, me, event.name, event.cover_url, event.location, event.hours, now, event.expires_at);
      reply.code(201);
      return { event: serializeEvent(event, [], me) };
    },
  );

  app.delete('/events/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT user_id FROM drop_events WHERE id = ?').get(id)) as
      | { user_id: string }
      | undefined;
    if (!row) throw NotFound('This event has ended.');
    if (row.user_id !== me) throw Forbidden('Only the person who created the event can delete it.');
    // Its drops go with it (ON DELETE CASCADE), and their likes, views and replies.
    await getDb().prepare('DELETE FROM drop_events WHERE id = ?').run(id);
    return { ok: true };
  });
};

export default routes;
