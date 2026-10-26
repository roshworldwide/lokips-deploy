import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import { splitSegments } from '../src/routes/drops.routes.js';
import { runMigrations } from '../src/migrations/index.js';

const BASE = '/api/v1';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), Buffer.alloc(16)]);

/** Text fields first, then the file — the order the clients send. */
function multipart(filename: string, content: Buffer, fields: Record<string, string> = {}) {
  const boundary = '----lokipsDropsBoundary';
  const parts = Object.entries(fields).map(([k, v]) =>
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`),
  );
  const payload = Buffer.concat([
    ...parts,
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('drops', () => {
  let app: FastifyInstance;
  let a: TestUser;
  let b: TestUser;

  const get = (url: string, who: TestUser) => app.inject({ method: 'GET', url: `${BASE}${url}`, headers: who.auth });
  const post = (url: string, who: TestUser, payload?: object) =>
    app.inject({ method: 'POST', url: `${BASE}${url}`, headers: who.auth, ...(payload ? { payload } : {}) });
  const del = (url: string, who: TestUser) => app.inject({ method: 'DELETE', url: `${BASE}${url}`, headers: who.auth });
  const upload = (url: string, who: TestUser, filename: string, content: Buffer, fields?: Record<string, string>) => {
    const m = multipart(filename, content, fields);
    return app.inject({ method: 'POST', url: `${BASE}${url}`, headers: { ...who.auth, ...m.headers }, payload: m.payload });
  };

  beforeAll(async () => {
    app = await makeApp();
    a = await signup(app);
    b = await signup(app);
    expect((await post(`/follows/${a.user.id}`, b)).statusCode).toBeLessThan(300);
  });
  afterAll(async () => {
    await app.close();
  });

  it('splits video into 59-second windows', () => {
    expect(splitSegments(30)).toEqual([{ start: 0, end: 30 }]);
    expect(splitSegments(59)).toEqual([{ start: 0, end: 59 }]);
    expect(splitSegments(130)).toEqual([
      { start: 0, end: 59 },
      { start: 59, end: 118 },
      { start: 118, end: 130 },
    ]);
    expect(splitSegments(null)).toEqual([{ start: 0, end: 59 }]);
  });

  it('keeps how long a photo stays up, 0–0 when the client sends no length', async () => {
    const c = await signup(app); // its own drops, so the other cases' "mine" lists stay theirs
    const window = async (fields?: Record<string, string>) => {
      const res = await upload('/drops', c, 'p.jpg', JPEG, fields);
      expect(res.statusCode).toBe(201);
      const [drop] = res.json().drops;
      return [drop.startSec, drop.endSec];
    };
    expect(await window({ duration: '30' })).toEqual([0, 30]);
    expect(await window({ duration: '600' })).toEqual([0, 60]);
    expect(await window()).toEqual([0, 0]);
    expect(await window({ duration: 'soon' })).toEqual([0, 0]);
  });

  it('shows a drop to followers with a ring that turns seen, counts only to the owner', async () => {
    const posted = await upload('/drops', a, 'p.jpg', JPEG);
    expect(posted.statusCode).toBe(201);
    const [drop] = posted.json().drops;
    expect(drop).toMatchObject({ kind: 'photo', authorId: a.user.id, isMine: true, likeCount: 0, viewCount: 0 });

    const people = (await get('/drops/people', b)).json().people;
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ id: a.user.id, handle: a.user.username, unseen: true });
    expect(people[0].segments[0]).toMatchObject({ isMine: false, likeCount: null, viewCount: null });

    expect((await post('/drops/seen', b, { ring: a.user.id })).statusCode).toBe(200);
    expect((await post(`/drops/${drop.id}/like`, b, { liked: true })).json()).toEqual({ ok: true, liked: true });
    expect((await get('/drops/people', b)).json().people[0]).toMatchObject({ unseen: false });

    const mine = (await get('/drops/mine', a)).json().drops;
    expect(mine[0]).toMatchObject({ id: drop.id, likeCount: 1, viewCount: 1 });
    // Someone who doesn't follow A sees nothing in People.
    expect((await get('/drops/people', a)).json().people).toEqual([]);
  });

  it('refuses likes and replies from the owner, and replies to private accounts from non-followers', async () => {
    const [drop] = (await upload('/drops', a, 'p.jpg', JPEG)).json().drops;
    expect((await post(`/drops/${drop.id}/like`, a, { liked: true })).statusCode).toBe(403);
    expect((await post(`/drops/${drop.id}/replies`, a, { text: 'me' })).statusCode).toBe(403);

    const replied = await post(`/drops/${drop.id}/replies`, b, { text: ' nice ' });
    expect(replied.statusCode).toBe(201);
    expect(replied.json().reply).toMatchObject({ segmentId: drop.id, text: 'nice' });
    expect((await get(`/drops/${drop.id}/replies`, a)).json().replies).toHaveLength(1);
    expect((await get(`/drops/${drop.id}/replies`, b)).statusCode).toBe(403);

    await getDb().prepare('UPDATE users SET is_private = 1 WHERE id = ?').run(b.user.id);
    const [privateDrop] = (await upload('/drops', b, 'p.jpg', JPEG)).json().drops;
    // Outside the author's audience (Drops v2: drops.audience) the drop isn't
    // visible at all, so it is "no longer available" rather than a refusal.
    expect((await post(`/drops/${privateDrop.id}/replies`, a, { text: 'hi' })).statusCode).toBe(404);
    // Someone it mentions can open it, but a private account still takes
    // replies only from followers.
    const meta = JSON.stringify({ mentions: [{ userId: a.user.id, x: 0.5, y: 0.5, scale: 1, rotation: 0 }] });
    const [mentioning] = (await upload('/drops', b, 'p.jpg', JPEG, { meta })).json().drops;
    expect((await post(`/drops/${mentioning.id}/replies`, a, { text: 'hi' })).statusCode).toBe(403);
    expect(drop.canReply).toBe(false); // own drop
    expect((await get('/drops/people', b)).json().people[0].segments[0].canReply).toBe(true);
    await getDb().prepare('UPDATE users SET is_private = 0 WHERE id = ?').run(b.user.id);
  });

  it('splits a long video, rejects bytes that lie about their type', async () => {
    const res = await upload('/drops', a, 'v.mp4', MP4, { duration: '130' });
    expect(res.statusCode).toBe(201);
    const drops = res.json().drops;
    expect(drops.map((d: { startSec: number; endSec: number }) => [d.startSec, d.endSec])).toEqual([
      [0, 59],
      [59, 118],
      [118, 130],
    ]);
    expect(new Set(drops.map((d: { mediaUrl: string }) => d.mediaUrl)).size).toBe(1);
    expect((await upload('/drops', a, 'v.mp4', JPEG)).statusCode).toBe(400);
    expect((await upload('/drops', a, 'x.gif', JPEG)).statusCode).toBe(400);
  });

  it('runs events: create, drop in, only the creator deletes, drops go with it', async () => {
    const created = await upload('/drops/events', a, 'c.jpg', JPEG, { name: 'Diwali Mela', location: 'Pune', hours: '24' });
    expect(created.statusCode).toBe(201);
    const event = created.json().event;
    expect(event).toMatchObject({ name: 'Diwali Mela', hours: 24, ownerId: a.user.id, segments: [], unseen: false });
    expect(
      (await upload('/drops/events', a, 'c.jpg', JPEG, { name: 'X', location: 'Pune', hours: '24' })).statusCode,
    ).toBe(400);
    expect(
      (await upload('/drops/events', a, 'c.jpg', JPEG, { name: 'Long', location: 'Pune', hours: '5' })).statusCode,
    ).toBe(400);

    const dropped = await upload('/drops', b, 'p.jpg', JPEG, { eventId: event.id });
    expect(dropped.statusCode).toBe(201);
    expect(dropped.json().drops[0].eventId).toBe(event.id);

    const listed = (await get('/drops/events', a)).json().events.find((e: { id: string }) => e.id === event.id);
    expect(listed).toMatchObject({ unseen: true });
    expect(listed.segments).toHaveLength(1);
    await post('/drops/seen', a, { ring: `event:${event.id}` });
    expect((await get('/drops/events', a)).json().events.find((e: { id: string }) => e.id === event.id).unseen).toBe(false);
    // Event drops show in the author's own drops, not in their People ring.
    expect((await get('/drops/mine', b)).json().drops.some((d: { eventId: string }) => d.eventId === event.id)).toBe(true);

    expect((await del(`/drops/events/${event.id}`, b)).statusCode).toBe(403);
    expect((await del(`/drops/events/${event.id}`, a)).statusCode).toBe(200);
    expect((await get('/drops/mine', b)).json().drops.some((d: { eventId: string }) => d.eventId === event.id)).toBe(false);
    expect((await upload('/drops', b, 'p.jpg', JPEG, { eventId: event.id })).statusCode).toBe(404);
  });

  // Production ran drops as 055 (main 5a51080) before it moved to 058. The next
  // boot must free 55 for the real 055 (now 055_seo_search_visibility), and a
  // lower number that arrives after a higher one must still run.
  it('runs a missing migration below the newest, and frees 55 from the old drops number', async () => {
    const db = getDb();
    const above = async () =>
      ((await db.prepare('SELECT version FROM schema_version WHERE version > 54 ORDER BY version').all()) as {
        version: number;
      }[]).map((r) => r.version);
    // That database: 55 is the old drops row (not the SEO migration), and 58 never ran.
    await db.prepare('DELETE FROM schema_version WHERE version IN (55, 58)').run();
    await db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (55, 0), (99, 0)').run();
    await runMigrations(db);
    expect(await above()).toEqual([58, 59, 99]);
    await db.prepare('DELETE FROM schema_version WHERE version = 99').run();
  });

  it('keeps the composer stickers and the reply switch with every window of the drop', async () => {
    const stickers = [
      { id: 's1', x: 50, y: 40, scale: 1.2, rotation: -8, type: 'hashtag', tag: 'mumbai' },
      { id: 's3', x: 20, y: 20, scale: 1, rotation: 0, type: 'image', src: 'bhai_kya_scene_hai' },
      { id: 's2', x: 30, y: 70, scale: 1, rotation: 0, type: 'text', text: 'hi', font: 'signature', color: 'paper',
        align: 'center', ground: 'ink', outline: false, shadow: true, glow: false, motion: 'pop', size: 32 },
    ];
    const res = await upload('/drops', a, 'v.mp4', MP4, { duration: '70', stickers: JSON.stringify(stickers), repliesOff: 'true' });
    expect(res.statusCode).toBe(201);
    const drops = res.json().drops;
    expect(drops).toHaveLength(2);
    for (const drop of drops) expect(drop).toMatchObject({ stickers, repliesOff: true, canReply: false });

    const seen = (await get('/drops/people', b)).json().people[0].segments.find((s: { id: string }) => s.id === drops[0].id);
    expect(seen).toMatchObject({ stickers, canReply: false });
    expect((await post(`/drops/${drops[0].id}/replies`, b, { text: 'hi' })).statusCode).toBe(403);

    // A plain drop still says "no stickers" and takes replies.
    const [plain] = (await upload('/drops', a, 'p.jpg', JPEG)).json().drops;
    expect(plain).toMatchObject({ stickers: [], repliesOff: false });
    expect((await post(`/drops/${plain.id}/replies`, b, { text: 'hi' })).statusCode).toBe(201);

    expect((await upload('/drops', a, 'p.jpg', JPEG, { stickers: 'nope' })).statusCode).toBe(400);
    const script = [{ id: 'x', x: 1, y: 1, scale: 1, rotation: 0, type: 'script' }];
    expect((await upload('/drops', a, 'p.jpg', JPEG, { stickers: JSON.stringify(script) })).statusCode).toBe(400);
    // A GIF is a bundled id, never a URL other viewers' apps would fetch.
    const remote = [{ id: 'g', x: 1, y: 1, scale: 1, rotation: 0, type: 'gif', src: 'https://tracker.example/x.gif', title: 'x' }];
    expect((await upload('/drops', a, 'p.jpg', JPEG, { stickers: JSON.stringify(remote) })).statusCode).toBe(400);
    // Same for a pack sticker.
    const remoteArt = [{ id: 'i', x: 1, y: 1, scale: 1, rotation: 0, type: 'image', src: 'https://tracker.example/x.png' }];
    expect((await upload('/drops', a, 'p.jpg', JPEG, { stickers: JSON.stringify(remoteArt) })).statusCode).toBe(400);
  });

  it('lists who viewed and liked a drop, to its owner only', async () => {
    const [drop] = (await upload('/drops', a, 'p.jpg', JPEG)).json().drops;
    expect((await get(`/drops/${drop.id}/viewers`, a)).json().viewers).toEqual([]);
    await post('/drops/seen', b, { ring: a.user.id });
    await post(`/drops/${drop.id}/like`, b, { liked: true });
    expect((await get(`/drops/${drop.id}/viewers`, a)).json().viewers).toEqual([
      expect.objectContaining({ id: b.user.id, handle: b.user.username, liked: true }),
    ]);
    expect((await get(`/drops/${drop.id}/viewers`, b)).statusCode).toBe(403);
  });

  it('notifies the account a Mention sticker names, once, and never the author', async () => {
    const mention = (handle: string, id: string) => ({ id, x: 50, y: 50, scale: 1, rotation: 0, type: 'mention', handle, name: '' });
    const stickers = [mention(b.user.username.toUpperCase(), 'm1'), mention(`@${b.user.username}`, 'm2'), mention(a.user.username, 'm3')];
    const res = await upload('/drops', a, 'v.mp4', MP4, { duration: '70', stickers: JSON.stringify(stickers) });
    expect(res.statusCode).toBe(201);
    // a's mentions only (an earlier test has b mention a).
    const rows = (await getDb()
      .prepare(`SELECT user_id, actor_id, payload_json FROM notifications WHERE type = 'drop_mention' AND actor_id = ?`)
      .all(a.user.id)) as { user_id: string; actor_id: string; payload_json: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: b.user.id, actor_id: a.user.id });
    expect(JSON.parse(rows[0].payload_json).dropId).toBe(res.json().drops[0].id);
    // It lands under the Mentions tab.
    const listed = (await get('/notifications?filter=comments', b)).json().notifications;
    expect(listed.some((n: { type: string }) => n.type === 'drop_mention')).toBe(true);
  });

  it('lets only the author delete a drop', async () => {
    const [drop] = (await upload('/drops', a, 'p.jpg', JPEG)).json().drops;
    expect((await del(`/drops/${drop.id}`, b)).statusCode).toBe(403);
    expect((await del(`/drops/${drop.id}`, a)).statusCode).toBe(200);
    expect((await post(`/drops/${drop.id}/like`, b, { liked: true })).statusCode).toBe(404);
  });
});
