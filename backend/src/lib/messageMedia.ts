/**
 * Message media — the iOS composer's upload flow (builds 51+):
 *
 *   1. POST /messages/uploads {conversationId, kind, contentType, sizeBytes, name?}
 *      → {mediaId, upload: {method: 'PUT', url, headers}}
 *   2. PUT <url> with the raw bytes (no Authorization header — the URL is
 *      signed), Content-Type and Content-Length exactly as declared.
 *   3. POST /conversations/:id/messages {clientId, type, mediaIds: [mediaId], …}
 *
 * The client always takes the single `upload` (never multipart), even for a
 * 200 MB video, and treats any 404 from step 1 as "route missing" and falls
 * back to the unchecked legacy /uploads — so refusals here are 403/422, never
 * 404.
 *
 * Photos and videos are stored as public media (unguessable ids, the same
 * model as every DM photo before this) because the chat draws them with the
 * plain image loader. Voice notes and files are private objects, streamed
 * back only to the conversation's participants.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import { getDb } from '../db.js';
import { env } from '../env.js';
import { AppError, BadRequest, Forbidden } from './errors.js';
import { sanitizeFilename } from './filenames.js';
import { makeId } from './paginate.js';
import { deleteObject, deletePrivateObject, isPrivateRef, putFile } from './storage.js';

export type MediaKind = 'image' | 'video' | 'voice' | 'file';

const MB = 1024 * 1024;
export const MAX_BYTES: Record<MediaKind, number> = {
  image: 25 * MB,
  video: 200 * MB,
  voice: 25 * MB,
  file: 100 * MB,
};

/** The file types the composer offers (MessagesConstants.swift). */
export const FILE_EXTENSIONS = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'txt', 'csv', 'md',
  'zip', 'jpg', 'jpeg', 'png', 'heic', 'webp', 'mp3', 'm4a', 'wav', 'mp4', 'mov',
]);

const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
};
const VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/x-m4v']);
// Only what is stored and checked as M4A (iOS always sends audio/mp4): an MP3
// or raw AAC would upload in full and then fail the content check.
const VOICE_TYPES = new Set(['audio/mp4', 'audio/m4a', 'audio/x-m4a']);

/** Pending tickets, and their bytes, are dropped after this. */
const TICKET_TTL_MS = 24 * 60 * 60 * 1000;
/** How long the signed PUT URL is good for (big videos on a slow link). */
const PUT_URL_TTL_MS = 2 * 60 * 60 * 1000;

const isIsoBmff = (b: Buffer) =>
  b.length > 12 && ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(b.subarray(4, 8).toString('latin1'));
const MAGIC: Record<string, (b: Buffer) => boolean> = {
  '.jpg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.jpeg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.png': (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  '.webp': (b) => b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  '.heic': isIsoBmff,
  '.mp4': isIsoBmff,
  '.mov': isIsoBmff,
  '.m4a': isIsoBmff,
  '.pdf': (b) => b.length > 5 && b.subarray(0, 5).toString('latin1') === '%PDF-',
  // Office Open XML and OpenDocument files are zip archives.
  '.zip': (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b,
  '.docx': (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b,
  '.xlsx': (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b,
  '.pptx': (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b,
  '.odt': (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b,
  '.ods': (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b,
  '.odp': (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b,
};

export const refuse = (message: string) => new AppError(422, 'UploadRefused', message);

export interface TicketInput {
  conversationId: string;
  kind: MediaKind;
  contentType: string;
  sizeBytes: number;
  name?: string;
}

/** A file name kept to 200 characters with its extension intact, path characters removed. */
export function cleanFileName(raw: string): string {
  const safe = sanitizeFilename(raw.replace(/[\\/]/g, '_'), 'file').trim() || 'file';
  if (safe.length <= 200) return safe;
  const ext = extname(safe);
  return `${safe.slice(0, 200 - ext.length)}${ext}`;
}

/** Validates a ticket request; returns the cleaned name and the extension to store under. */
export function checkTicket(input: TicketInput): { name: string | null; ext: string } {
  const type = input.contentType.toLowerCase().split(';')[0].trim();
  if (!Number.isSafeInteger(input.sizeBytes) || input.sizeBytes <= 0) throw refuse('The file is empty.');
  if (input.sizeBytes > MAX_BYTES[input.kind]) {
    throw refuse(`That ${input.kind === 'file' ? 'file' : input.kind} is too large (limit ${MAX_BYTES[input.kind] / MB} MB).`);
  }
  switch (input.kind) {
    case 'image': {
      const ext = IMAGE_TYPES[type];
      if (!ext) throw refuse('Photos must be JPEG, PNG, WebP or HEIC.');
      return { name: null, ext };
    }
    case 'video':
      if (!VIDEO_TYPES.has(type)) throw refuse('Videos must be MP4 or MOV.');
      return { name: null, ext: type === 'video/quicktime' ? '.mov' : '.mp4' };
    case 'voice':
      if (!VOICE_TYPES.has(type)) throw refuse('Voice messages must be M4A audio.');
      return { name: null, ext: '.m4a' };
    case 'file': {
      if (!input.name || !input.name.trim()) throw refuse('A file needs a name.');
      const name = cleanFileName(input.name);
      const ext = extname(name).toLowerCase().replace(/^\./, '');
      if (!FILE_EXTENSIONS.has(ext)) throw refuse(`.${ext || '(none)'} files can't be sent.`);
      return { name, ext: `.${ext}` };
    }
  }
}

// ─── Signed PUT URL ──────────────────────────────────────────────────────────

function signingKey(): Buffer {
  return createHash('sha256').update(`message-upload:${env.JWT_SECRET}`, 'utf8').digest();
}

function signUpload(mediaId: string, exp: number): string {
  return createHmac('sha256', signingKey()).update(`${mediaId}\n${exp}`).digest('hex');
}

export function verifyUploadSignature(mediaId: string, exp: number, sig: string, now = Date.now()): boolean {
  if (!Number.isSafeInteger(exp) || exp < now || !/^[0-9a-f]{64}$/.test(sig)) return false;
  const a = Buffer.from(signUpload(mediaId, exp), 'hex');
  const b = Buffer.from(sig, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function createTicket(
  userId: string,
  input: TicketInput,
  origin: string,
  now = Date.now(),
): Promise<{ mediaId: string; upload: { method: 'PUT'; url: string; headers: Record<string, string> } }> {
  const { name } = checkTicket(input);
  await sweepExpiredMedia(now);
  const mediaId = makeId('med');
  await getDb()
    .prepare(
      `INSERT INTO message_media (id, user_id, conversation_id, kind, content_type, size_bytes, name, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    )
    .run(mediaId, userId, input.conversationId, input.kind, input.contentType, input.sizeBytes, name, now, now + TICKET_TTL_MS);
  const exp = now + PUT_URL_TTL_MS;
  const url = `${origin}/api/v1/messages/uploads/${mediaId}/content?exp=${exp}&sig=${signUpload(mediaId, exp)}`;
  return { mediaId, upload: { method: 'PUT', url, headers: {} } };
}

// ─── Receiving the bytes ─────────────────────────────────────────────────────

interface MediaRow {
  id: string;
  user_id: string;
  conversation_id: string;
  kind: MediaKind;
  content_type: string;
  size_bytes: number;
  name: string | null;
  storage_ref: string | null;
  status: 'pending' | 'uploaded' | 'attached';
  scan_status: 'pending' | 'clean' | 'removed';
  message_id: string | null;
}

export async function mediaRow(id: string): Promise<MediaRow | undefined> {
  return (await getDb().prepare('SELECT * FROM message_media WHERE id = ?').get(id)) as MediaRow | undefined;
}

/**
 * Spool the PUT body to a temp file (counting as it goes, so a body larger than
 * declared is cut off rather than read whole), check it against the ticket,
 * store it, and mark the ticket uploaded.
 */
export async function receiveUpload(mediaId: string, body: Readable, declaredType: string | undefined): Promise<void> {
  const row = await mediaRow(mediaId);
  if (!row) throw new AppError(404, 'NotFound', 'Upload not found.');
  if (row.status !== 'pending') throw new AppError(409, 'Conflict', 'This upload has already been received.');
  const type = (declaredType ?? '').toLowerCase().split(';')[0].trim();
  if (type && type !== row.content_type.toLowerCase().split(';')[0].trim()) {
    throw refuse('The upload does not match its ticket.');
  }

  const dir = await mkdtemp(join(tmpdir(), 'lokips-msg-'));
  const path = join(dir, 'body');
  try {
    let received = 0;
    const limit = Number(row.size_bytes);
    const counter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        received += chunk.length;
        if (received > limit) cb(refuse('The upload is larger than its ticket.'));
        else cb(null, chunk);
      },
    });
    await pipeline(body, counter, createWriteStream(path));
    if (received !== limit) throw refuse('The upload is not the size its ticket declared.');

    const head = Buffer.alloc(16);
    const fh = await open(path, 'r');
    try {
      await fh.read(head, 0, 16, 0);
    } finally {
      await fh.close();
    }
    const { ext } = checkTicket({
      conversationId: row.conversation_id,
      kind: row.kind,
      contentType: row.content_type,
      sizeBytes: limit,
      name: row.name ?? undefined,
    });
    const check = MAGIC[ext];
    if (check && !check(head)) throw refuse(`The file's content doesn't match its type.`);

    // QuickTime bytes labelled video/mp4 (the picker does this) are stored as
    // .mov so they are served with a type players accept.
    const storeExt = row.kind === 'video' && head.subarray(8, 12).toString('latin1') === 'qt  ' ? '.mov' : ext;
    const storeType =
      row.kind === 'video' ? (storeExt === '.mov' ? 'video/quicktime' : 'video/mp4') : row.kind === 'voice' ? 'audio/mp4' : row.content_type;
    const objectId = `${mediaId}_${randomBytes(6).toString('hex')}${storeExt}`;
    const visibility = row.kind === 'image' || row.kind === 'video' ? 'public' : 'private';
    const ref = await putFile(objectId, path, row.kind === 'file' ? 'application/octet-stream' : storeType, visibility);
    const updated = await getDb()
      .prepare(`UPDATE message_media SET status = 'uploaded', storage_ref = ? WHERE id = ? AND status = 'pending'`)
      .run(ref, mediaId);
    if ((updated as { changes?: number }).changes === 0) {
      await dropObject(ref);
      throw new AppError(409, 'Conflict', 'This upload has already been received.');
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function dropObject(ref: string | null): Promise<void> {
  if (!ref) return;
  try {
    if (isPrivateRef(ref)) await deletePrivateObject(ref);
    else await deleteObject(ref);
  } catch {
    /* best effort */
  }
}

/** Tickets never used (or bytes never attached) are removed after a day. */
export async function sweepExpiredMedia(now = Date.now()): Promise<void> {
  const rows = (await getDb()
    .prepare(`SELECT id, storage_ref FROM message_media WHERE status <> 'attached' AND expires_at < ? LIMIT 100`)
    .all(now)) as { id: string; storage_ref: string | null }[];
  for (const r of rows) {
    await dropObject(r.storage_ref);
    await getDb().prepare('DELETE FROM message_media WHERE id = ?').run(r.id);
  }
}

// ─── Attaching at send time ──────────────────────────────────────────────────

/**
 * The uploaded media a send may attach: the sender's own, for this
 * conversation, of the kind the message claims, uploaded and not yet used.
 */
export async function mediaForSend(
  mediaId: string,
  senderId: string,
  conversationId: string,
  kind: MediaKind,
): Promise<MediaRow> {
  const row = await mediaRow(mediaId);
  if (!row || row.user_id !== senderId || row.conversation_id !== conversationId) {
    throw BadRequest('That attachment was not found. Send it again.');
  }
  if (row.kind !== kind) throw BadRequest('The attachment does not match the message type.');
  if (row.status === 'pending') throw new AppError(409, 'UploadIncomplete', 'The attachment has not finished uploading.');
  if (row.status === 'attached') throw new AppError(409, 'Conflict', 'That attachment was already sent.');
  return row;
}

export function forbidDuringRequest(): AppError {
  return new AppError(
    403,
    'RequestPending',
    'You can send photos, videos, voice messages, files and polls once they accept your request.',
  );
}

export { Forbidden };
