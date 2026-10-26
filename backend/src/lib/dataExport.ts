/**
 * "Download your data" (Settings v2, iOS builds 51+): a ZIP of JSON files plus
 * an index.html that reads in a browser, kept for 7 days, one request a day.
 *
 * Built in-process right after the request (accounts here are small), stored
 * as a private object, and announced by email. The ZIP writer is a few dozen
 * lines rather than a dependency: deflate entries, CRC-32, central directory.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getDb } from '../db.js';
import { env } from '../env.js';
import { makeId } from './paginate.js';
import { putFile, deletePrivateObject, privateRefId, signPrivateUrl } from './storage.js';
import { emailProvider } from '../providers/email.js';
import { readValues } from './settings.js';

export const EXPORT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const EXPORT_COOLDOWN_MS = 24 * 60 * 60 * 1000;

// ─── ZIP ─────────────────────────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A ZIP archive of `files` (deflated). */
export function zip(files: { name: string; data: Buffer }[], now = new Date()): Buffer {
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)) & 0xffff;
  const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const deflated = deflateRawSync(f.data);
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, deflated);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(deflated.length, 20);
    central.writeUInt32LE(f.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + deflated.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

// ─── Collecting ──────────────────────────────────────────────────────────────

const iso = (ms: unknown) => (ms == null ? null : new Date(Number(ms)).toISOString());

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

async function collect(userId: string): Promise<{ name: string; data: Buffer }[]> {
  const db = getDb();
  const u = (await db
    .prepare(
      `SELECT id, name, username, email, phone, bio, type, joined_date, created_at, website, location, tagline,
              is_private, who_can_message, language
         FROM users WHERE id = ?`,
    )
    .get(userId)) as Record<string, unknown>;
  const interests = ((await db.prepare('SELECT interest FROM user_interests WHERE user_id = ?').all(userId)) as { interest: string }[]).map(
    (r) => r.interest,
  );
  const posts = (await db
    .prepare(`SELECT id, content, media_json, created_at FROM posts WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at`)
    .all(userId)) as { id: string; content: string; media_json: string | null; created_at: number }[];
  const replies = (await db
    .prepare(`SELECT id, post_id, content, created_at FROM replies WHERE user_id = ? ORDER BY created_at`)
    .all(userId)
    .catch(() => [])) as { id: string; post_id: string; content: string; created_at: number }[];
  const messages = (await db
    .prepare(
      `SELECT id, conversation_id, body, media_url, created_at FROM messages
        WHERE sender_id = ? AND deleted_for_everyone = 0 ORDER BY created_at`,
    )
    .all(userId)) as { id: string; conversation_id: string; body: string; media_url: string | null; created_at: number }[];
  const following = ((await db
    .prepare('SELECT u.username FROM follows f JOIN users u ON u.id = f.followed_id WHERE f.follower_id = ? ORDER BY u.username')
    .all(userId)) as { username: string }[]).map((r) => r.username);
  const followers = ((await db
    .prepare('SELECT u.username FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.followed_id = ? ORDER BY u.username')
    .all(userId)) as { username: string }[]).map((r) => r.username);
  const drops = (await db
    .prepare('SELECT id, kind, media_url, created_at, expires_at FROM drops WHERE user_id = ? ORDER BY created_at')
    .all(userId)) as { id: string; kind: string; media_url: string; created_at: number; expires_at: number }[];
  const { values: settings } = await readValues(userId);

  const account = {
    id: u.id,
    name: u.name,
    username: u.username,
    email: u.email,
    phone: u.phone,
    bio: u.bio,
    type: u.type,
    joinedDate: u.joined_date,
    createdAt: iso(u.created_at),
    website: u.website,
    location: u.location,
    tagline: u.tagline,
    language: u.language,
    interests,
  };
  const json = (v: unknown) => Buffer.from(JSON.stringify(v, null, 2), 'utf8');
  const files = [
    { name: 'account.json', data: json(account) },
    { name: 'settings.json', data: json(settings) },
    {
      name: 'posts.json',
      data: json(posts.map((p) => ({ id: p.id, content: p.content, media: safeArray(p.media_json), createdAt: iso(p.created_at) }))),
    },
    { name: 'replies.json', data: json(replies.map((r) => ({ id: r.id, postId: r.post_id, content: r.content, createdAt: iso(r.created_at) }))) },
    {
      name: 'messages.json',
      data: json(
        messages.map((m) => ({ id: m.id, conversationId: m.conversation_id, body: m.body, media: m.media_url, sentAt: iso(m.created_at) })),
      ),
    },
    { name: 'following.json', data: json(following) },
    { name: 'followers.json', data: json(followers) },
    { name: 'drops.json', data: json(drops.map((d) => ({ id: d.id, kind: d.kind, media: d.media_url, postedAt: iso(d.created_at) }))) },
  ];
  const list = (title: string, items: string[]) =>
    `<h2>${escapeHtml(title)} (${items.length})</h2><ul>${items.slice(0, 500).map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Your Lokips data</title><style>body{font:16px/1.5 -apple-system,system-ui,sans-serif;max-width:720px;margin:2rem auto;padding:0 1rem;color:#122033}h1{font-size:1.6rem}h2{font-size:1.15rem;margin-top:2rem}li{margin:.2rem 0}</style></head><body>
<h1>Your Lokips data</h1><p>@${escapeHtml(String(u.username))} · exported ${escapeHtml(new Date().toUTCString())}. The JSON files in this archive hold everything below in full.</p>
<h2>Account</h2><ul><li>Name: ${escapeHtml(String(u.name ?? ''))}</li><li>Email: ${escapeHtml(String(u.email ?? ''))}</li><li>Joined: ${escapeHtml(String(u.joined_date ?? ''))}</li></ul>
${list('Posts', posts.map((p) => `${iso(p.created_at)?.slice(0, 10)} — ${p.content}`))}
${list('Messages you sent', messages.map((m) => `${iso(m.created_at)?.slice(0, 10)} — ${m.body || m.media_url || ''}`))}
${list('Following', following.map((h) => `@${h}`))}
${list('Followers', followers.map((h) => `@${h}`))}
</body></html>`;
  files.push({ name: 'index.html', data: Buffer.from(html, 'utf8') });
  return files;
}

function safeArray(s: string | null): unknown[] {
  try {
    const v = s ? JSON.parse(s) : [];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// ─── Requests ────────────────────────────────────────────────────────────────

export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const [local, domain] = email.split('@');
  if (!domain) return null;
  return `${local.slice(0, 1)}${'•'.repeat(Math.max(1, Math.min(local.length - 1, 6)))}@${domain}`;
}

/**
 * The archive is a full copy of the account, so it doesn't outlive the 7 days
 * the email promises: past `expires_at` the file is deleted and the request
 * marked expired. Run hourly (server.ts). Never throws.
 */
export async function sweepExpiredExports(now = Date.now()): Promise<number> {
  try {
    const db = getDb();
    const rows = (await db
      .prepare(`SELECT id, storage_ref FROM data_exports WHERE status = 'ready' AND expires_at <= ?`)
      .all(now)) as { id: string; storage_ref: string | null }[];
    for (const r of rows) {
      if (r.storage_ref) await deletePrivateObject(r.storage_ref).catch(() => {});
      await db.prepare(`UPDATE data_exports SET status = 'expired', storage_ref = NULL WHERE id = ?`).run(r.id);
    }
    return rows.length;
  } catch {
    return 0;
  }
}

export async function latestExport(userId: string) {
  return (await getDb()
    .prepare('SELECT * FROM data_exports WHERE user_id = ? ORDER BY requested_at DESC LIMIT 1')
    .get(userId)) as
    | { id: string; status: string; storage_ref: string | null; requested_at: number; ready_at: number | null; expires_at: number | null }
    | undefined;
}

/** Builds the archive for a request; marks it ready (and emails) or failed. Never throws. */
export async function buildExport(exportId: string, userId: string, now = Date.now()): Promise<void> {
  const db = getDb();
  try {
    const archive = zip(await collect(userId));
    // putFile, not putPrivateObject: with S3 configured and no Supabase (the
    // EC2 setup) it stores under S3 `private/`, which is exactly what
    // signPrivateUrl signs. putPrivateObject would leave it on the container's
    // disk, and the signed link would point at nothing.
    const tmp = join(tmpdir(), `lokips-export-${exportId}.zip`);
    await writeFile(tmp, archive);
    let ref: string;
    try {
      ref = await putFile(`export_${exportId}.zip`, tmp, 'application/zip', 'private');
    } finally {
      await unlink(tmp).catch(() => {});
    }
    await db
      .prepare(`UPDATE data_exports SET status = 'ready', storage_ref = ?, ready_at = ?, expires_at = ? WHERE id = ?`)
      .run(ref, now, now + EXPORT_TTL_MS, exportId);
    const u = (await db.prepare('SELECT email, name FROM users WHERE id = ?').get(userId)) as { email: string; name: string } | undefined;
    if (u?.email) {
      await emailProvider()
        .send({
          to: u.email,
          subject: 'Your Lokips data is ready',
          text: `Hi ${u.name || 'there'},\n\nThe copy of your Lokips data you asked for is ready. Open Lokips → Settings → Your data to download it. It's kept for 7 days.\n\n— Lokips`,
        } as never)
        .catch(() => {});
    }
  } catch {
    await db.prepare(`UPDATE data_exports SET status = 'failed' WHERE id = ?`).run(exportId);
  }
}

/** Starts a request (one a day). Returns false when one was made in the last day. */
export async function requestExport(userId: string, now = Date.now()): Promise<boolean> {
  const db = getDb();
  const last = await latestExport(userId);
  if (last && now - Number(last.requested_at) < EXPORT_COOLDOWN_MS && last.status !== 'failed') return false;
  // An older archive goes when a new one is asked for.
  if (last?.storage_ref) await deletePrivateObject(last.storage_ref).catch(() => {});
  const id = makeId('exp');
  await db.prepare(`INSERT INTO data_exports (id, user_id, status, requested_at) VALUES (?, ?, 'preparing', ?)`).run(id, userId, now);
  setImmediate(() => void buildExport(id, userId));
  return true;
}

// ─── Download link ───────────────────────────────────────────────────────────

const LINK_TTL_MS = 10 * 60 * 1000;

function linkKey(): Buffer {
  return createHash('sha256').update(`data-export:${env.JWT_SECRET}`, 'utf8').digest();
}
function signLink(exportId: string, exp: number): string {
  return createHmac('sha256', linkKey()).update(`${exportId}\n${exp}`).digest('hex');
}
export function verifyLink(exportId: string, exp: number, sig: string, now = Date.now()): boolean {
  if (!Number.isSafeInteger(exp) || exp < now || !/^[0-9a-f]{64}$/.test(sig)) return false;
  const a = Buffer.from(signLink(exportId, exp), 'hex');
  const b = Buffer.from(sig, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * A short-lived link that works outside the app (it opens in Safari): a
 * presigned storage URL when the store can sign one, otherwise a signed
 * download route on this API.
 */
export async function downloadLink(
  exp: { id: string; storage_ref: string | null },
  origin: string,
  now = Date.now(),
): Promise<{ url: string; expiresAt: string }> {
  const until = now + LINK_TTL_MS;
  const signed = exp.storage_ref ? await signPrivateUrl(privateRefId(exp.storage_ref), LINK_TTL_MS / 1000).catch(() => null) : null;
  const url = signed ?? `${origin}/api/v1/me/exports/download/${exp.id}?exp=${until}&sig=${signLink(exp.id, until)}`;
  return { url, expiresAt: new Date(until).toISOString() };
}
