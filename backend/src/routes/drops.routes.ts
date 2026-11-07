import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import type { MultipartFile } from '@fastify/multipart';
import { extname } from 'node:path';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { activeUserSql } from '../lib/accountStatus.js';
import { hiddenUserIds, isBlockedEitherWay } from '../lib/blocks.js';
import { BadRequest, Forbidden, NotFound } from '../lib/errors.js';
import { GIPHY_ID, GIPHY_MAX_OFFSET, GiphyUnavailable, searchGiphy } from '../lib/giphy.js';
import { sanitizeFilename } from '../lib/filenames.js';
import { makeId } from '../lib/paginate.js';
import { trackServer } from '../lib/analytics/track.js';
import { pushTo } from '../lib/pushNotify.js';
import { putObject } from '../lib/storage.js';
import { parse, parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { authorAllowsReply, canReshareDrop, canSeeAuthorDrops, isMentioned, mentionAllowed, visibleAuthors } from '../lib/dropRules.js';
import {
  allowedMentions,
  dropMetaFor,
  parseMeta,
  sendMentionCards,
  stickerMentionHandles,
  type StoredReshare,
} from '../lib/dropMeta.js';
import { settingForUsers } from '../lib/settings.js';
import { absUrl } from '../lib/messageView.js';
import { emailProvider } from '../providers/email.js';
import { authorActiveSql } from './posts.routes.js';
import { apiOrigin } from './messages.routes.js';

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
 *   GET    /drops/gifs?q=&offset=   { enabled, gifs, next }  GIPHY stickers (lib/giphy.ts)
 *
 * Drops v2 (iOS builds 51+, lib/dropMeta.ts and lib/dropRules.ts):
 *   GET    /drops/:id               { drop, person | event, available, canReshare }
 *   GET    /drops/people/:userId    { person }  one account's live drops (profile ring)
 *   GET    /drops/mention-suggestions[?q=&offset=]  { people, nextOffset? }
 *   POST   /drops/:id/reports       { alreadyReported, hiddenSegmentIds }
 *   POST   /drops takes `meta` (mentions by user id, a reshare); every drop
 *   carries authorIsVerified, authorPlan, mentions and reshare. Who sees an
 *   author's drops, and who may reply, follow their Settings (drops.audience,
 *   lists.drops_hidden, drops.replies). A drop someone reported is gone from
 *   their feeds.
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

/** '#RRGGBB' from the phone, else null. A bad value is dropped, never an error. */
function colorField(v: string | undefined): string | null {
  return v && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : null;
}

const POSTER_MAX_BYTES = 300 * 1024;

/**
 * A video's first frame, sent by the phone as base64 text (`poster`, before the file part).
 * Only a real JPEG under 300 KB is stored; anything else is ignored.
 */
async function storePoster(v: string | undefined): Promise<string | null> {
  if (!v || v.length > Math.ceil((POSTER_MAX_BYTES * 4) / 3) + 8) return null;
  const body = Buffer.from(v, 'base64');
  if (body.length < 4 || body.length > POSTER_MAX_BYTES || !(body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff)) return null;
  return putObject(`${makeId('dposter')}.jpg`, body, 'image/jpeg');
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
  // `bytes` is for the `drop_posted` event's `size_mb`; it is the only place
  // the uploaded length is still in hand.
  return { url, kind: media.kind, bytes: body.length };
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
  mentions_json: string | null;
  reshare_json: string | null;
  is_verified: number;
  subscription_tier: string | null;
  color: string | null;
  poster_url: string | null;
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
         d.stickers_json, d.replies_off, d.mentions_json, d.reshare_json, d.color, d.poster_url,
         u.name, u.username, u.avatar_url, u.is_private, u.is_verified, u.subscription_tier,
         EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followed_id = d.user_id) AS follows_author,
         EXISTS (SELECT 1 FROM drop_likes l WHERE l.drop_id = d.id AND l.user_id = ?) AS is_liked,
         EXISTS (SELECT 1 FROM drop_views v WHERE v.drop_id = d.id AND v.user_id = ?) AS is_seen,
         CASE WHEN d.user_id = ? THEN (SELECT COUNT(*) FROM drop_likes l WHERE l.drop_id = d.id) END AS like_count,
         CASE WHEN d.user_id = ? THEN (SELECT COUNT(*) FROM drop_views v WHERE v.drop_id = d.id) END AS view_count
    FROM drops d JOIN users u ON u.id = d.user_id`;
const ORDER = 'ORDER BY d.created_at, d.start_sec';

/** What serializing a page of drops needs beyond the rows, fetched once per page. */
interface DropCtx {
  meta: Map<string, { mentions: object[]; reshare?: object }>;
  replyRule: Map<string, unknown>;
  authorFollowsMe: Set<string>;
  /** Authors the viewer has a pending follow request to. */
  requested: Set<string>;
  /**
   * This request's origin, for [absUrl].
   *
   * It rides on the context rather than being threaded through
   * `serializeDrop`, `serializePerson` and `serializeEvent` separately,
   * because every one of them already receives the context and they nest.
   */
  origin: string;
}

async function dropCtx(me: string, rows: DropRow[], origin: string): Promise<DropCtx> {
  const authors = [...new Set(rows.map((r) => r.user_id))];
  const inAuthors = authors.map(() => '?').join(',');
  const [meta, replyRule, followers, pending] = await Promise.all([
    dropMetaFor(rows),
    settingForUsers(authors, 'drops.replies'),
    authors.length > 0
      ? (getDb()
          .prepare(`SELECT follower_id FROM follows WHERE followed_id = ? AND follower_id IN (${inAuthors})`)
          .all(me, ...authors) as Promise<{ follower_id: string }[]>)
      : Promise.resolve([]),
    authors.length > 0
      ? (getDb()
          .prepare(`SELECT target_id FROM follow_requests WHERE requester_id = ? AND target_id IN (${inAuthors})`)
          .all(me, ...authors) as Promise<{ target_id: string }[]>)
      : Promise.resolve([]),
  ]);
  return {
    meta,
    replyRule,
    authorFollowsMe: new Set(followers.map((f) => f.follower_id)),
    requested: new Set(pending.map((p) => p.target_id)),
    origin,
  };
}

/**
 * **Every URL out of here is absolute.** `S3_PUBLIC_BASE_URL` is set to the
 * media proxy's own path in production, so `putObject` stores a RELATIVE
 * `/api/v1/media/<key>` — which is why every other serializer in this codebase
 * runs its URLs through `absUrl` (see `serializePerson` below, and
 * `lib/serializers.ts`). This one did not, and three fields went out relative:
 * `mediaUrl`, `posterUrl` and `authorAvatarUrl`. Android happens to survive it
 * (`DropsViewModel.mediaUri` resolves against `API_BASE_URL`), but it resolves
 * only the first two, and nothing on iOS or the web resolves any of them.
 * Making them absolute is a no-op for a client that was already resolving.
 */
function serializeDrop(r: DropRow, me: string, ctx: DropCtx) {
  const rule = ctx.replyRule.get(r.user_id);
  const meta = ctx.meta.get(r.id);
  return {
    id: r.id,
    kind: r.kind,
    mediaUrl: absUrl(r.media_url, ctx.origin),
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
    // and the composer's "Disable reply" (repliesOff) closes it for everyone; so
    // does the author's drops.replies setting.
    canReply:
      r.user_id !== me &&
      !r.replies_off &&
      (!r.is_private || r.follows_author) &&
      rule !== 'off' &&
      (rule !== 'following' || ctx.authorFollowsMe.has(r.user_id)),
    likeCount: r.like_count,
    viewCount: r.view_count,
    // Additive (migration 059). Stored only after `Stickers` validated it.
    stickers: r.stickers_json ? (JSON.parse(r.stickers_json) as unknown[]) : [],
    repliesOff: r.replies_off,
    // Drops v2 (iOS). Android ignores these.
    authorIsVerified: r.is_verified === 1,
    authorPlan: r.subscription_tier ?? 'free',
    // Android handoff (drops viewer menu): the viewer's follow state for the author,
    // omitted on their own drops, plus the avatar the menu shows.
    authorAvatarUrl: absUrl(r.avatar_url, ctx.origin),
    ...(r.user_id === me
      ? {}
      : { authorFollowState: r.follows_author ? 'following' : ctx.requested.has(r.user_id) ? 'requested' : 'none' }),
    // Computed by the sending phone (migration 067); absent on older drops.
    ...(r.color ? { color: r.color } : {}),
    ...(r.poster_url ? { posterUrl: absUrl(r.poster_url, ctx.origin) } : {}),
    mentions: meta?.mentions ?? [],
    ...(meta?.reshare ? { reshare: meta.reshare } : {}),
  };
}

/** One account's ring: `drops` is non-empty and all theirs. */
function serializePerson(drops: DropRow[], me: string, ctx: DropCtx) {
  return {
    id: drops[0].user_id,
    name: drops[0].name || drops[0].username,
    handle: drops[0].username,
    avatar: drops[0].avatar_url,
    isVerified: drops[0].is_verified === 1,
    plan: drops[0].subscription_tier ?? 'free',
    segments: drops.map((d) => serializeDrop(d, me, ctx)),
    unseen: isUnseen(drops, me),
  };
}

/** The media of every drop `me` reported: those drops are gone from their feeds. */
async function reportedMedia(me: string): Promise<Set<string>> {
  const rows = (await getDb().prepare('SELECT media_url FROM drop_reports WHERE reporter_id = ?').all(me)) as { media_url: string }[];
  return new Set(rows.map((r) => r.media_url));
}

/** "Unseen" ignores the viewer's own drops — you can't owe yourself a view. */
const isUnseen = (rows: DropRow[], me: string) => rows.some((r) => !r.is_seen && r.user_id !== me);

function serializeEvent(e: EventRow, drops: DropRow[], me: string, ctx: DropCtx) {
  return {
    id: e.id,
    name: e.name,
    coverUrl: e.cover_url,
    location: e.location,
    hours: e.hours,
    createdAt: e.created_at,
    expiresAt: e.expires_at,
    ownerId: e.user_id,
    segments: drops.map((d) => serializeDrop(d, me, ctx)),
    unseen: isUnseen(drops, me),
  };
}

/** A live drop the viewer may see (author active, no block either way), else 404. */
// `event_id` is in the row already and is part of the return type because the
// drop_liked / drop_reply_sent events carry it.
async function visibleDrop(
  id: string,
  me: string,
): Promise<{ id: string; user_id: string; replies_off: boolean; event_id: string | null }> {
  const row = (await getDb()
    .prepare(
      `SELECT d.id, d.user_id, d.replies_off, d.event_id, d.mentions_json, d.stickers_json
         FROM drops d WHERE d.id = ? AND d.expires_at > ? AND ${authorActiveSql('d')}`,
    )
    .get(id, Date.now())) as
    | { id: string; user_id: string; replies_off: boolean; event_id: string | null; mentions_json: string | null; stickers_json: string | null }
    | undefined;
  if (!row || (await isBlockedEitherWay(me, row.user_id))) throw NotFound('This drop is no longer available.');
  // Outside an event, the author's audience applies; a mentioned person may
  // always open the drop they're in.
  if (!row.event_id && row.user_id !== me && !(await canSeeAuthorDrops(me, row.user_id)) && !(await isMentioned(row, me))) {
    throw NotFound('This drop is no longer available.');
  }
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
 * ever shown as its label. `giphy` (2026-10-28) is a GIPHY sticker's id, which
 * the apps turn into a media.giphy.com URL themselves; `ratio` (width over
 * height) lets them size it before it loads. `graphic` is the prototype's
 * drawn set, which the pack replaced; it stays accepted for builds already
 * installed.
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
  z.object({ ...Geom, type: z.literal('giphy'), src: z.string().regex(GIPHY_ID), title: z.string().max(80),
    ratio: z.number().min(0.2).max(5) }).strict(),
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
 * Each account mentioned on a new drop — by user id in iOS's `meta`, or by an
 * Android Mention sticker's handle — gets a `drop_mention` notification, a
 * push, and a card in their chat with the author (lib/dropMeta.ts). Once per
 * post (a split video is one post), never the author, never across a block,
 * live accounts that allow it (mentions.who) only. `payload.message` is what
 * web and older clients that don't know the type print after the name.
 */
async function notifyMentions(
  me: string,
  drop: { id: string; kind: 'photo' | 'video'; mediaUrl: string; eventId: string | null; eventName: string | null },
  stickersJson: string | null,
  mentionIds: string[],
  origin: string,
  log: { error: (o: object, m: string) => void },
) {
  const db = getDb();
  const handles = stickerMentionHandles(stickersJson);
  const ids = new Set(mentionIds);
  if (handles.length > 0) {
    const named = (await db
      .prepare(`SELECT u.id FROM users u WHERE lower(u.username) = ANY(?::text[]) AND u.id <> ? AND ${activeUserSql('u')}`)
      .all(handles, me)) as { id: string }[];
    for (const { id } of named) if (!ids.has(id) && (await mentionAllowed(me, id))) ids.add(id);
  }
  if (ids.size === 0) return;
  const actor = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(me)) as {
    name: string;
    username: string;
    avatar_url: string | null;
  };
  const name = actor.name || actor.username;
  const thumbnail = drop.kind === 'photo' ? absUrl(drop.mediaUrl, origin) : null;
  for (const id of ids) {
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
          dropId: drop.id,
          ...(thumbnail ? { dropThumbnailUrl: thumbnail } : {}),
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
  await sendMentionCards(me, drop, [...ids], log);
}

const ReportBody = z
  .object({
    clientReportId: z.string().trim().min(1).max(64),
    reason: z.enum([
      'spam',
      'nudity',
      'harassment',
      'hate',
      'violence',
      'self_harm',
      'child_safety',
      'illegal_goods',
      'misinformation',
      'impersonation',
      'ip',
      'other',
    ]),
    details: z.string().max(5000).optional(),
    eventId: z.string().max(128).optional(),
    reasonsVersion: z.number().int().min(1).max(1000).default(1),
  })
  .strip();
const UserIdParam = z.object({ userId: z.string().min(1).max(128) }).strict();
const SuggestQuery = z
  .object({ q: z.string().max(100).optional(), offset: z.coerce.number().int().min(0).max(1000).default(0) })
  .strip();
const GifQuery = z
  .object({
    q: z.string().max(100).optional(),
    offset: z.coerce.number().int().min(0).max(GIPHY_MAX_OFFSET).optional(),
  })
  .strip();
const MODERATION_INBOX = 'support@lokips.com';

const routes: FastifyPluginAsync = async (app) => {
  app.get('/mine', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const rows = (await getDb()
      .prepare(`${DROP_SELECT} WHERE d.user_id = ? AND d.expires_at > ? ${ORDER}`)
      .all(me, me, me, me, me, me, Date.now())) as DropRow[];
    const ctx = await dropCtx(me, rows, apiOrigin(req));
    return { drops: rows.map((r) => serializeDrop(r, me, ctx)) };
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
    // The author's audience (close friends, hidden from), and nothing the viewer reported.
    const [allowed, reported] = await Promise.all([visibleAuthors(me, rows.map((r) => r.user_id)), reportedMedia(me)]);
    const byUser = new Map<string, DropRow[]>();
    for (const r of rows) {
      if (hidden.has(r.user_id) || !allowed.has(r.user_id) || reported.has(r.media_url)) continue;
      byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
    }
    const ctx = await dropCtx(me, [...byUser.values()].flat(), apiOrigin(req));
    // Most recent drop first; the client then puts unseen rings in front.
    const people = [...byUser.values()]
      .sort((a, b) => b[b.length - 1].created_at - a[a.length - 1].created_at)
      .map((drops) => serializePerson(drops, me, ctx));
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
    const reported = await reportedMedia(me);
    const byEvent = new Map<string, DropRow[]>();
    for (const r of rows) {
      if (hidden.has(r.user_id) || reported.has(r.media_url)) continue;
      byEvent.set(r.event_id!, [...(byEvent.get(r.event_id!) ?? []), r]);
    }
    const ctx = await dropCtx(me, [...byEvent.values()].flat(), apiOrigin(req));
    return { events: events.map((e) => serializeEvent(e, byEvent.get(e.id) ?? [], me, ctx)) };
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
      // iOS `meta`: mentions by user id, and a drop reshared into this photo.
      const meta = parseMeta(field(file.fields, 'meta'));
      let reshare: StoredReshare | null = null;
      if (meta.reshare) {
        // The same rule as `canReshare` on GET /drops/:id, checked again here.
        if (!(await canReshareDrop(meta.reshare.dropId, me))) throw Forbidden('This drop can no longer be added to yours.');
        const original = (await getDb().prepare('SELECT user_id FROM drops WHERE id = ?').get(meta.reshare.dropId)) as { user_id: string };
        reshare = { ...meta.reshare, authorId: original.user_id };
      }
      const mentions = await allowedMentions(me, meta.mentions);
      const mentionsJson = mentions.length > 0 ? JSON.stringify(mentions) : null;
      const reshareJson = reshare ? JSON.stringify(reshare) : null;
      const upload = await storeMedia(file, DROP_MAX_BYTES);
      const color = colorField(field(file.fields, 'color'));
      const posterUrl = upload.kind === 'video' ? await storePoster(field(file.fields, 'poster')) : null;

      // Bounded, never rejected (same rule as /uploads): a missing or absurd
      // length degrades to "one window, play to the end" (a photo: 0–0).
      const d = Number(field(file.fields, 'duration'));
      const duration = Number.isFinite(d) && d > 0 ? Math.min(d, 86_400) : null;
      const windows = upload.kind === 'video' ? splitSegments(duration) : [photoWindow(duration)];

      const now = Date.now();
      const expiresAt = event ? event.expires_at : now + DROP_TTL_MS;
      const ids = windows.map(() => makeId('drp'));
      const db = getDb();
      // Asked before the insert, or it would always answer "no".
      const hadDropped = await db.prepare('SELECT 1 AS x FROM drops WHERE user_id = ? LIMIT 1').get(me);
      await db.transaction(async () => {
        for (const [i, w] of windows.entries()) {
          await db
            .prepare(
              `INSERT INTO drops (id, user_id, event_id, media_url, kind, start_sec, end_sec, created_at, expires_at,
                                  stickers_json, replies_off, mentions_json, reshare_json, color, poster_url)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              ids[i],
              me,
              event?.id ?? null,
              upload.url,
              upload.kind,
              w.start,
              w.end,
              now,
              expiresAt,
              stickers,
              repliesOff,
              mentionsJson,
              reshareJson,
              color,
              posterUrl,
            );
        }
      })();
      if (reshare) {
        trackServer('drop_reshared', me, { drop_id: ids[0], original_drop_id: reshare.dropId, original_author_id: reshare.authorId }, req);
      }
      const ph = ids.map(() => '?').join(',');
      const rows = (await db
        .prepare(`${DROP_SELECT} WHERE d.id IN (${ph}) ${ORDER}`)
        .all(me, me, me, me, me, ...ids)) as DropRow[];
      await notifyMentions(
        me,
        { id: ids[0], kind: upload.kind, mediaUrl: upload.url, eventId: event?.id ?? null, eventName: event?.name ?? null },
        stickers,
        mentions.map((m) => m.userId),
        apiOrigin(req),
        req.log,
      );
      /**
       * Section 7.4. Drops shipped without any tracking at all, which is why
       * the admin portal's "Drops posted" card reads "Not live yet" while the
       * Drops pages themselves show real numbers — `lib/adminSummaries.ts`
       * works around the gap by reading the `drops` tables directly.
       *
       * One event per POST, not per segment: a 30-second video is one drop to
       * the person who posted it and several `drops` rows to the database.
       * `segment_count` carries the difference.
       */
      trackServer(
        'drop_posted',
        me,
        {
          drop_ids: ids.slice(0, 50),
          kind: upload.kind,
          segment_count: ids.length,
          duration_sec: duration ?? 0,
          size_mb: Math.round((upload.bytes / MB) * 100) / 100,
          drop_event_id: event?.id ?? null,
          is_first_drop: !hadDropped,
        },
        req,
      );

      const ctx = await dropCtx(me, rows, apiOrigin(req));
      reply.code(201);
      return { drops: rows.map((r) => serializeDrop(r, me, ctx)) };
    },
  );

  // People to mention: those the viewer follows (most recent first), or a
  // search. Only accounts the viewer may mention (lib/dropRules.ts), never
  // themselves. Avatars are absolute: the app loads them as given.
  app.get('/mention-suggestions', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const query = parseQuery(req, SuggestQuery);
    const q = (query.q ?? '').trim().replace(/^@/, '');
    const db = getDb();
    const cols = 'u.id, u.name, u.username, u.avatar_url';
    const active = `u.id <> ? AND u.deleted_at IS NULL AND ${activeUserSql('u')}`;
    type Row = { id: string; name: string; username: string; avatar_url: string | null };
    let rows: Row[];
    if (q.length > 0) {
      const like = q.replace(/[\\%_]/g, (c) => `\\${c}`);
      rows = (await db
        .prepare(
          `SELECT ${cols} FROM users u
            WHERE ${active} AND (u.username ILIKE ? OR u.name ILIKE ?)
            ORDER BY (u.username ILIKE ?) DESC, u.is_verified DESC, u.username
            LIMIT 40 OFFSET ?`,
        )
        .all(me, `${like}%`, `%${like}%`, `${like}%`, query.offset)) as Row[];
    } else {
      rows = (await db
        .prepare(
          `SELECT ${cols} FROM follows f JOIN users u ON u.id = f.followed_id
            WHERE f.follower_id = ? AND ${active}
            ORDER BY f.created_at DESC
            LIMIT 40 OFFSET ?`,
        )
        .all(me, me, query.offset)) as Row[];
    }
    const hidden = await hiddenUserIds(me);
    const origin = apiOrigin(req);
    const people: { id: string; name: string; handle: string; avatarUrl?: string }[] = [];
    let used = 0;
    for (const r of rows) {
      if (people.length >= 20) break;
      used++;
      if (hidden.has(r.id) || !(await mentionAllowed(me, r.id))) continue;
      const avatar = absUrl(r.avatar_url, origin);
      people.push({ id: r.id, name: r.name || r.username, handle: r.username, ...(avatar ? { avatarUrl: avatar } : {}) });
    }
    // Up to 40 rows are read and filtered above; `nextOffset` resumes right after the
    // last one used, and is absent once the list is exhausted.
    const more = used < rows.length || rows.length === 40;
    return { people, ...(more ? { nextOffset: query.offset + used } : {}) };
  });

  // GIPHY stickers for the composer's GIF tab: trending, or a search. The key
  // stays on the server (lib/giphy.ts). Without one the answer is
  // `enabled: false`; GIPHY failing is a 503. The apps show the GIFs they
  // bundle in both cases. The 503 is sent, not thrown: the API's error handler
  // turns every thrown 5xx into a generic 500.
  app.get(
    '/gifs',
    { preHandler: requireUser, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { q, offset } = parseQuery(req, GifQuery);
      try {
        return await searchGiphy(q ?? '', offset ?? 0);
      } catch (e) {
        if (!(e instanceof GiphyUnavailable)) throw e;
        return reply.code(503).send({
          statusCode: 503,
          code: 'GifsUnavailable',
          error: 'Service Unavailable',
          message: "GIFs aren't available right now.",
        });
      }
    },
  );

  // One account's live drops, for the ring on their profile. The same rule as
  // their `dropsRing`: nothing to show is a 404 and the app removes the ring.
  app.get('/people/:userId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { userId } = parseParams(req, UserIdParam);
    if (!(await canSeeAuthorDrops(me, userId))) throw NotFound('No drops to show.');
    const reported = userId === me ? new Set<string>() : await reportedMedia(me);
    const rows = ((await getDb()
      .prepare(`${DROP_SELECT} WHERE d.user_id = ? AND d.event_id IS NULL AND d.expires_at > ? AND ${authorActiveSql('d')} ${ORDER}`)
      .all(me, me, me, me, me, userId, Date.now())) as DropRow[]).filter((r) => !reported.has(r.media_url));
    if (rows.length === 0) throw NotFound('No drops to show.');
    return { person: serializePerson(rows, me, await dropCtx(me, rows, apiOrigin(req))) };
  });

  /**
   * One drop with its context — a `drop_mention` notification, the chat card,
   * and the reshare composer open it. `person` holds the author's live drops
   * the viewer may see (only the mentioning post's own windows when the viewer
   * is there by mention alone); `event` holds the event's. An expired drop
   * answers `available: false`; one the viewer may not see is a 404.
   */
  app.get('/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const base = (await db
      .prepare(
        `SELECT d.user_id, d.event_id, d.media_url, d.expires_at, d.mentions_json, d.stickers_json,
                (u.deleted_at IS NULL AND ${activeUserSql('u')}) AS author_active
           FROM drops d JOIN users u ON u.id = d.user_id WHERE d.id = ?`,
      )
      .get(id)) as
      | {
          user_id: string;
          event_id: string | null;
          media_url: string;
          expires_at: number;
          mentions_json: string | null;
          stickers_json: string | null;
          author_active: boolean;
        }
      | undefined;
    const gone = () => NotFound('This drop is no longer available.');
    if (!base || !base.author_active) throw gone();
    const mine = base.user_id === me;
    let seesAuthor = mine;
    if (!mine) {
      if (await isBlockedEitherWay(me, base.user_id)) throw gone();
      if ((await reportedMedia(me)).has(base.media_url)) throw gone();
      if (!base.event_id) {
        seesAuthor = await canSeeAuthorDrops(me, base.user_id);
        if (!seesAuthor && !(await isMentioned(base, me))) throw gone();
      }
    }
    const now = Date.now();
    const one = (await db.prepare(`${DROP_SELECT} WHERE d.id = ?`).all(me, me, me, me, me, id)) as DropRow[];
    if (Number(base.expires_at) <= now) {
      return { drop: serializeDrop(one[0], me, await dropCtx(me, one, apiOrigin(req))), available: false, canReshare: false };
    }

    if (base.event_id) {
      const event = (await db
        .prepare(`SELECT * FROM drop_events e WHERE e.id = ? AND e.expires_at > ? AND ${authorActiveSql('e')}`)
        .get(base.event_id, now)) as EventRow | undefined;
      if (!event || (!mine && (await isBlockedEitherWay(me, event.user_id)))) {
        return { drop: serializeDrop(one[0], me, await dropCtx(me, one, apiOrigin(req))), available: false, canReshare: false };
      }
      const [hidden, reported] = await Promise.all([hiddenUserIds(me), reportedMedia(me)]);
      const rows = ((await db
        .prepare(`${DROP_SELECT} WHERE d.event_id = ? AND d.expires_at > ? AND ${authorActiveSql('d')} ${ORDER}`)
        .all(me, me, me, me, me, event.id, now)) as DropRow[]).filter((r) => !hidden.has(r.user_id) && !reported.has(r.media_url));
      const ctx = await dropCtx(me, [...one, ...rows], apiOrigin(req));
      return { drop: serializeDrop(one[0], me, ctx), event: serializeEvent(event, rows, me, ctx), available: true, canReshare: false };
    }

    const reported = mine ? new Set<string>() : await reportedMedia(me);
    const rows = ((await db
      .prepare(
        `${DROP_SELECT} WHERE d.user_id = ? AND d.event_id IS NULL AND d.expires_at > ? ${seesAuthor ? '' : 'AND d.media_url = ?'} ${ORDER}`,
      )
      .all(me, me, me, me, me, base.user_id, now, ...(seesAuthor ? [] : [base.media_url]))) as DropRow[]).filter(
      (r) => !reported.has(r.media_url),
    );
    const ctx = await dropCtx(me, rows, apiOrigin(req));
    return {
      drop: serializeDrop(one[0], me, ctx),
      person: serializePerson(rows, me, ctx),
      available: true,
      canReshare: mine ? false : await canReshareDrop(id, me),
    };
  });

  /**
   * Report a drop. A retry with the same `clientReportId` answers the first
   * result again, and a drop is only ever counted once per reporter. Every
   * window of the reported drop is hidden from the reporter from now on.
   */
  app.post(
    '/:id/reports',
    { preHandler: requireUser, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const me = currentUserId(req);
      const { id } = parseParams(req, IdParam);
      const body = parseBody(req, ReportBody);
      const db = getDb();
      const segmentsOf = async (authorId: string | null, mediaUrl: string) =>
        ((await db.prepare('SELECT id FROM drops WHERE user_id = ? AND media_url = ? ORDER BY start_sec').all(authorId, mediaUrl)) as {
          id: string;
        }[]).map((r) => r.id);

      const prior = (await db
        .prepare('SELECT author_id, media_url, drop_id FROM drop_reports WHERE reporter_id = ? AND client_report_id = ?')
        .get(me, body.clientReportId)) as { author_id: string | null; media_url: string; drop_id: string } | undefined;
      if (prior) {
        const ids = await segmentsOf(prior.author_id, prior.media_url);
        return { alreadyReported: false, hiddenSegmentIds: ids.length > 0 ? ids : [prior.drop_id] };
      }

      const drop = (await db.prepare('SELECT user_id, media_url, event_id FROM drops WHERE id = ?').get(id)) as
        | { user_id: string; media_url: string; event_id: string | null }
        | undefined;
      if (!drop) throw NotFound('This drop is no longer available.');
      if (drop.user_id === me) throw BadRequest("You can't report your own drop.");

      // Trimmed, at most 500 characters (the app's own limit); "Other" needs a reason.
      const trimmed = (body.details ?? '').trim();
      const details = [...trimmed].slice(0, 500).join('') || null;
      if (body.reason === 'other' && (details ?? '').replace(/\s/g, '').length < 10) {
        throw BadRequest('Tell us a little more (at least 10 characters).');
      }
      const ids = await segmentsOf(drop.user_id, drop.media_url);
      const hiddenSegmentIds = ids.length > 0 ? ids : [id];
      const already = await db.prepare('SELECT 1 FROM drop_reports WHERE reporter_id = ? AND media_url = ?').get(me, drop.media_url);
      if (already) {
        trackServer('drop_reported', me, { drop_id: id, reason: body.reason, has_details: !!details, in_event: !!(body.eventId ?? drop.event_id), already_reported: true }, req);
        return { alreadyReported: true, hiddenSegmentIds };
      }

      const reportId = makeId('drpt');
      try {
        await db
          .prepare(
            `INSERT INTO drop_reports (id, reporter_id, drop_id, author_id, media_url, client_report_id, reason, details,
                                       event_id, reasons_version, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            reportId,
            me,
            id,
            drop.user_id,
            drop.media_url,
            body.clientReportId,
            body.reason,
            details,
            body.eventId ?? drop.event_id,
            body.reasonsVersion,
            Date.now(),
          );
      } catch (err) {
        // Two reports of this drop at once: a retry of this same report
        // answers like a retry, a second report like "already reported".
        if ((err as { code?: string })?.code !== '23505') throw err;
        const same = await db
          .prepare('SELECT 1 FROM drop_reports WHERE reporter_id = ? AND client_report_id = ?')
          .get(me, body.clientReportId);
        return { alreadyReported: !same, hiddenSegmentIds };
      }
      trackServer('drop_reported', me, { drop_id: id, reason: body.reason, has_details: !!details, in_event: !!(body.eventId ?? drop.event_id), already_reported: false }, req);
      // No moderation queue reads drop reports yet, so a person is told.
      void emailProvider()
        .send({
          to: MODERATION_INBOX,
          subject: `[drop report] ${body.reason} · ${reportId}`,
          text: [
            `Reason: ${body.reason}`,
            details ? `Details: ${details}` : null,
            `Drop: ${id} (author ${drop.user_id})`,
            `Media: ${absUrl(drop.media_url, apiOrigin(req))}`,
            `Reporter: ${me}`,
          ]
            .filter(Boolean)
            .join('\n'),
        })
        .catch((err: unknown) => req.log.error({ err }, 'drop report email failed'));
      reply.code(201);
      return { alreadyReported: false, hiddenSegmentIds };
    },
  );

  app.delete('/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const row = (await getDb()
      .prepare('SELECT user_id, event_id, created_at FROM drops WHERE id = ?')
      .get(id)) as { user_id: string; event_id: string | null; created_at: number | string } | undefined;
    if (!row) throw NotFound('This drop is no longer available.');
    if (row.user_id !== me) throw Forbidden('Only the person who dropped it can delete it.');
    await getDb().prepare('DELETE FROM drops WHERE id = ?').run(id);
    // `age_min` says whether deletes are second thoughts or housekeeping.
    // `created_at` is a bigint, which pg hands back as a string.
    trackServer(
      'drop_deleted',
      me,
      {
        drop_id: id,
        drop_event_id: row.event_id ?? null,
        age_min: Math.max(0, Math.round((Date.now() - Number(row.created_at)) / 60_000)),
      },
      req,
    );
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
    // `drop_unliked` carries no event id: the catalogue does not declare one.
    if (liked) {
      trackServer(
        'drop_liked',
        me,
        { drop_id: id, author_id: drop.user_id, drop_event_id: drop.event_id ?? null },
        req,
      );
    } else {
      trackServer('drop_unliked', me, { drop_id: id, author_id: drop.user_id }, req);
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
      // The author's Settings: drops.replies (everyone | following | off).
      if (!(await authorAllowsReply(drop.user_id, me))) throw Forbidden('Replies are off for this drop.');

      const replyId = makeId('drr');
      const now = Date.now();
      await db
        .prepare('INSERT INTO drop_replies (id, drop_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(replyId, id, me, text, now);
      const author = (await db.prepare('SELECT name, username FROM users WHERE id = ?').get(me)) as {
        name: string;
        username: string;
      };
      // `reply_len` and never the text — section 5 forbids any property that
      // could carry what someone wrote.
      trackServer(
        'drop_reply_sent',
        me,
        {
          drop_id: id,
          author_id: drop.user_id,
          drop_event_id: drop.event_id ?? null,
          reply_len: text.length,
        },
        req,
      );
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
        `SELECT u.id, u.name, u.username, u.avatar_url, u.is_verified, u.subscription_tier, MAX(x.created_at) AS seen_at, BOOL_OR(x.liked) AS liked
           FROM (SELECT user_id, created_at, false AS liked FROM drop_views WHERE drop_id = ?
                 UNION ALL
                 SELECT user_id, created_at, true AS liked FROM drop_likes WHERE drop_id = ?) x
           JOIN users u ON u.id = x.user_id
          WHERE ${activeUserSql('u')}
          GROUP BY u.id, u.name, u.username, u.avatar_url, u.is_verified, u.subscription_tier
          ORDER BY seen_at DESC`,
      )
      .all(id, id)) as { id: string; name: string; username: string; avatar_url: string | null; is_verified: number; subscription_tier: string | null; seen_at: number; liked: boolean }[];
    return {
      viewers: rows
        .filter((r) => !hidden.has(r.id))
        .map((r) => ({ id: r.id, name: r.name || r.username, handle: r.username, avatar: r.avatar_url, isVerified: r.is_verified === 1, plan: r.subscription_tier ?? 'free', liked: r.liked, viewedAt: r.seen_at })),
    };
  });

  // Marks every live drop in one ring as viewed — a person's own drops, or an
  // event's. Own drops and blocked authors are skipped, so they never count.
  app.post('/seen', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { ring } = parseBody(req, SeenBody);
    const eventId = ring.startsWith('event:') ? ring.slice('event:'.length) : null;
    const now = Date.now();
    // Someone outside the author's audience only ever opened the drops they're
    // mentioned in, so only those count as seen.
    if (!eventId && ring !== me && !(await canSeeAuthorDrops(me, ring))) {
      const candidates = (await getDb()
        .prepare('SELECT id, mentions_json, stickers_json FROM drops WHERE user_id = ? AND event_id IS NULL AND expires_at > ?')
        .all(ring, now)) as { id: string; mentions_json: string | null; stickers_json: string | null }[];
      for (const d of candidates) {
        if (!(await isMentioned(d, me)) || (await isBlockedEitherWay(me, ring))) continue;
        await getDb()
          .prepare('INSERT INTO drop_views (drop_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
          .run(d.id, me, now);
      }
      return { ok: true };
    }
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
      // Lengths, never the name or the place someone typed (section 5).
      trackServer(
        'drop_event_created',
        me,
        {
          drop_event_id: id,
          hours: event.hours,
          name_len: event.name.length,
          location_len: (event.location ?? '').length,
        },
        req,
      );
      reply.code(201);
      return { event: serializeEvent(event, [], me, await dropCtx(me, [], apiOrigin(req))) };
    },
  );

  app.delete('/events/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const row = (await getDb()
      .prepare('SELECT user_id, created_at FROM drop_events WHERE id = ?')
      .get(id)) as { user_id: string; created_at: number | string } | undefined;
    if (!row) throw NotFound('This event has ended.');
    if (row.user_id !== me) throw Forbidden('Only the person who created the event can delete it.');
    // Counted BEFORE the delete: the cascade takes the drops with it.
    const drops = (await getDb()
      .prepare('SELECT COUNT(*)::int AS n FROM drops WHERE event_id = ?')
      .get(id)) as { n: number } | undefined;
    // Its drops go with it (ON DELETE CASCADE), and their likes, views and replies.
    await getDb().prepare('DELETE FROM drop_events WHERE id = ?').run(id);
    trackServer(
      'drop_event_deleted',
      me,
      {
        drop_event_id: id,
        drop_count: drops?.n ?? 0,
        age_hours: Math.max(0, Math.round(((Date.now() - Number(row.created_at)) / 3_600_000) * 10) / 10),
      },
      req,
    );
    return { ok: true };
  });
};

export default routes;
