import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { makeApp, signup, type TestUser } from './helpers.js';
import { fixMentionSearchUrl } from '../src/server.js';

/**
 * Drops v2 — what the iOS app (builds 51+) decodes and expects of the server:
 * mentions by user id with the people resolved, reshares, GET /drops/:id for
 * a mention tap, the profile ring, reports that hide a drop from the
 * reporter, and the author's Settings (audience, replies, reshare, mentions).
 */
const BASE = '/api/v1';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), Buffer.alloc(16)]);

function multipart(filename: string, content: Buffer, fields: Record<string, string> = {}) {
  const boundary = 'Lokips-' + randomUUID();
  const parts = Object.entries(fields).map(([k, v]) =>
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`),
  );
  const payload = Buffer.concat([
    ...parts,
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: image/jpeg\r\n\r\n`),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('drops v2', () => {
  let app: FastifyInstance;
  let author: TestUser; // posts the drops; public
  let friend: TestUser; // follows author, gets mentioned
  let stranger: TestUser; // follows nobody
  let fan: TestUser; // follows author

  const call = (method: string, url: string, who?: TestUser, payload?: unknown) =>
    app.inject({
      method: method as 'GET',
      url: `${BASE}${url}`,
      headers: who ? who.auth : {},
      ...(payload !== undefined ? { payload: payload as object } : {}),
    });
  const setting = (who: TestUser, changes: Record<string, unknown>) => call('PATCH', '/me/settings', who, { changes });
  const postDrop = (who: TestUser, fields: Record<string, string> = {}, file = 'drop.jpg', bytes = JPEG) => {
    const m = multipart(file, bytes, { duration: '15', ...fields });
    return app.inject({ method: 'POST', url: `${BASE}/drops`, headers: { ...who.auth, ...m.headers }, payload: m.payload });
  };
  const meta = (o: unknown) => ({ meta: JSON.stringify(o) });

  beforeAll(async () => {
    app = await makeApp();
    author = await signup(app);
    friend = await signup(app);
    stranger = await signup(app);
    fan = await signup(app);
    await call('POST', `/follows/${author.user.id}`, fan);
  });
  afterAll(async () => {
    await app.close();
  });

  it('posts mentions by user id and answers them resolved, with the new author fields', async () => {
    const res = await postDrop(
      author,
      meta({
        mentions: [
          { userId: friend.user.id, x: 0.42, y: 0.31, scale: 1.2, rotation: -0.17 },
          { userId: friend.user.id, x: 0.1, y: 0.1, scale: 1, rotation: 0 }, // duplicate: dropped
          { userId: author.user.id, x: 0.5, y: 0.5, scale: 1, rotation: 0 }, // self: dropped
          { userId: 'usr_nobody', x: 0.5, y: 0.5, scale: 1, rotation: 0 }, // unknown: dropped
          { userId: stranger.user.id, x: 7, y: -3, scale: 9, rotation: 20 }, // clamped
        ],
      }),
    );
    expect(res.statusCode).toBe(201);
    const drop = res.json().drops[0];
    expect(drop.authorIsVerified).toBe(false);
    expect(drop.authorPlan).toBe('free');
    expect(drop.mentions).toHaveLength(2);
    expect(drop.mentions[0]).toMatchObject({ userId: friend.user.id, handle: friend.user.username, isVerified: false, plan: 'free', x: 0.42, y: 0.31, scale: 1.2, rotation: -0.17 });
    const clamped = drop.mentions[1];
    expect(clamped).toMatchObject({ userId: stranger.user.id, x: 1, y: 0, scale: 2.5 });
    expect(Math.abs(clamped.rotation)).toBeLessThan(2 * Math.PI);
    expect(drop.reshare).toBeUndefined();
  });

  it('tells the mentioned person: a notification with the photo, and a card in their chat', async () => {
    const res = await postDrop(author, meta({ mentions: [{ userId: friend.user.id, x: 0.5, y: 0.5, scale: 1, rotation: 0 }] }));
    const dropId = res.json().drops[0].id;
    const notes = (await call('GET', '/notifications?limit=20', friend)).json().notifications as {
      type: string;
      payload: Record<string, unknown>;
    }[];
    const n = notes.find((x) => x.type === 'drop_mention' && x.payload.dropId === dropId);
    expect(n).toBeTruthy();
    expect(n!.payload.userIsVerified).toBe(false);
    expect(n!.payload.userPlan).toBe('free');
    expect(String(n!.payload.dropThumbnailUrl)).toMatch(/^https?:\/\//);

    const inbox = (await call('GET', '/conversations', friend)).json().conversations as {
      id: string;
      incomingRequest: boolean;
      lastMessage: { type?: string; dropMention?: { mentionedHandle: string } };
    }[];
    const chat = inbox.find((c) => c.lastMessage?.type === 'drop_mention');
    expect(chat).toBeTruthy();
    // friend doesn't follow author: the card arrives as a request.
    expect(chat!.incomingRequest).toBe(true);
    expect(chat!.lastMessage.dropMention?.mentionedHandle).toBe(friend.user.username);
    const thread = (await call('GET', `/conversations/${chat!.id}/messages?limit=50`, friend)).json();
    const card = thread.messages.find((m: { type?: string }) => m.type === 'drop_mention');
    expect(card.dropMention).toMatchObject({ authorId: author.user.id, mentionedUserId: friend.user.id, kind: 'photo', available: true, canReshare: true });
  });

  it('opens a drop for a mentioned person who could not otherwise see it, and nobody else', async () => {
    const res = await postDrop(author, meta({ mentions: [{ userId: friend.user.id, x: 0.5, y: 0.5, scale: 1, rotation: 0 }] }));
    const dropId = res.json().drops[0].id;
    const look = await call('GET', `/drops/${dropId}`, friend);
    expect(look.statusCode).toBe(200);
    const body = look.json();
    expect(body.available).toBe(true);
    expect(body.canReshare).toBe(true);
    expect(body.drop.id).toBe(dropId);
    expect(body.event).toBeUndefined();
    // By mention alone: only this post's own windows, not the author's other drops.
    expect(body.person.segments.map((s: { id: string }) => s.id)).toEqual([dropId]);
    expect(typeof body.person.isVerified).toBe('boolean');

    expect((await call('GET', `/drops/${dropId}`, stranger)).statusCode).toBe(404);
    // A follower sees every live drop of the author.
    const asFan = (await call('GET', `/drops/${dropId}`, fan)).json();
    expect(asFan.person.segments.length).toBeGreaterThan(1);
    expect(asFan.canReshare).toBe(false);
    // The owner opens their own.
    const mine = (await call('GET', `/drops/${dropId}`, author)).json();
    expect(mine.drop.isMine).toBe(true);
  });

  it('reshares only what the author allows, and only for the mentioned person', async () => {
    const original = (await postDrop(author, meta({ mentions: [{ userId: friend.user.id, x: 0.5, y: 0.5, scale: 1, rotation: 0 }] }))).json()
      .drops[0].id;
    const reshare = { mentions: [], reshare: { dropId: original, rect: { x: -0.2, y: 0.11, w: 1.248, h: 1.248 }, rotation: 7 } };
    expect((await postDrop(stranger, meta(reshare))).statusCode).toBe(403);
    const ok = await postDrop(friend, meta(reshare));
    expect(ok.statusCode).toBe(201);
    const r = ok.json().drops[0].reshare;
    expect(r).toMatchObject({ dropId: original, authorId: author.user.id, handle: author.user.username, isVerified: false, plan: 'free' });
    expect(r.rect).toEqual({ x: -0.2, y: 0.11, w: 1.248, h: 1.248 });

    await setting(author, { 'drops.allow_reshare': false });
    expect((await call('GET', `/drops/${original}`, friend)).json().canReshare).toBe(false);
    expect((await postDrop(friend, meta(reshare))).statusCode).toBe(403);
    await setting(author, { 'drops.allow_reshare': true });
  });

  it("respects the mentioned person's \"who can mention you\"", async () => {
    const shy = await signup(app);
    await setting(shy, { 'mentions.who': 'no_one' });
    const res = await postDrop(author, meta({ mentions: [{ userId: shy.user.id, x: 0.5, y: 0.5, scale: 1, rotation: 0 }] }));
    expect(res.json().drops[0].mentions).toEqual([]);
    const notes = (await call('GET', '/notifications?limit=20', shy)).json().notifications as { type: string }[];
    expect(notes.some((n) => n.type === 'drop_mention')).toBe(false);
  });

  it('ignores a malformed meta instead of failing the post', async () => {
    expect((await postDrop(author, { meta: '{not json' })).statusCode).toBe(201);
    expect((await postDrop(author, meta({ mentions: 'x', reshare: 5 }))).statusCode).toBe(201);
  });

  it('serves one person’s drops for the profile ring, and the ring on their profile', async () => {
    const res = await call('GET', `/drops/people/${author.user.id}`, fan);
    expect(res.statusCode).toBe(200);
    expect(res.json().person.id).toBe(author.user.id);
    expect(res.json().person.unseen).toBe(true);
    expect((await call('GET', `/drops/people/${author.user.id}`, stranger)).statusCode).toBe(404);

    const profile = (await call('GET', `/users/${author.user.username}`, fan)).json().user;
    expect(profile.dropsRing).toBe('unseen');
    await call('POST', '/drops/seen', fan, { ring: author.user.id });
    expect((await call('GET', `/users/${author.user.username}`, fan)).json().user.dropsRing).toBe('seen');
    expect((await call('GET', `/users/${author.user.username}`, stranger)).json().user.dropsRing).toBe('none');

    // Audience "everyone" opens them to anyone signed in.
    await setting(author, { 'drops.audience': 'everyone' });
    expect((await call('GET', `/drops/people/${author.user.id}`, stranger)).statusCode).toBe(200);
    expect((await call('GET', `/users/${author.user.username}`, stranger)).json().user.dropsRing).toBe('unseen');
    await setting(author, { 'drops.show_ring': false });
    expect((await call('GET', `/users/${author.user.username}`, stranger)).json().user.dropsRing).toBe('none');
    await setting(author, { 'drops.audience': 'followers', 'drops.show_ring': true });
  });

  it('limits the feed to close friends when the author chooses', async () => {
    const people = async (who: TestUser) =>
      ((await call('GET', '/drops/people', who)).json().people as { id: string }[]).map((p) => p.id);
    expect(await people(fan)).toContain(author.user.id);
    await setting(author, { 'drops.audience': 'close_friends' });
    expect(await people(fan)).not.toContain(author.user.id);
    await call('PUT', `/me/lists/close_friends/${fan.user.id}`, author);
    expect(await people(fan)).toContain(author.user.id);
    await call('DELETE', `/me/lists/close_friends/${fan.user.id}`, author);
    await setting(author, { 'drops.audience': 'followers' });
    await call('PUT', `/me/lists/drops_hidden/${fan.user.id}`, author);
    expect(await people(fan)).not.toContain(author.user.id);
    await call('DELETE', `/me/lists/drops_hidden/${fan.user.id}`, author);
  });

  it("follows the author's reply setting", async () => {
    const dropId = (await postDrop(author)).json().drops[0].id;
    expect((await call('POST', `/drops/${dropId}/replies`, fan, { text: 'nice' })).statusCode).toBe(201);
    await setting(author, { 'drops.replies': 'off' });
    expect((await call('POST', `/drops/${dropId}/replies`, fan, { text: 'nice' })).statusCode).toBe(403);
    const seg = ((await call('GET', '/drops/people', fan)).json().people as { id: string; segments: { id: string; canReply: boolean }[] }[])
      .find((p) => p.id === author.user.id)!
      .segments.find((s) => s.id === dropId)!;
    expect(seg.canReply).toBe(false);
    await setting(author, { 'drops.replies': 'following' });
    expect((await call('POST', `/drops/${dropId}/replies`, fan, { text: 'nice' })).statusCode).toBe(403);
    await call('POST', `/follows/${fan.user.id}`, author);
    expect((await call('POST', `/drops/${dropId}/replies`, fan, { text: 'nice' })).statusCode).toBe(201);
    await setting(author, { 'drops.replies': 'everyone' });
  });

  it('reports a drop once, hides every window of it from the reporter, and answers a retry the same', async () => {
    const video = await postDrop(author, { duration: '130.000' }, 'drop.mp4', MP4);
    const ids = video.json().drops.map((d: { id: string }) => d.id);
    expect(ids).toHaveLength(3);
    const clientReportId = randomUUID().toUpperCase();
    const body = { clientReportId, reason: 'spam', reasonsVersion: 1 };
    const first = await call('POST', `/drops/${ids[1]}/reports`, fan, body);
    expect(first.statusCode).toBe(201);
    expect(first.json()).toEqual({ alreadyReported: false, hiddenSegmentIds: ids });
    const retry = await call('POST', `/drops/${ids[1]}/reports`, fan, body);
    expect(retry.statusCode).toBe(200);
    expect(retry.json()).toEqual({ alreadyReported: false, hiddenSegmentIds: ids });
    const second = await call('POST', `/drops/${ids[0]}/reports`, fan, { ...body, clientReportId: randomUUID() });
    expect(second.json()).toEqual({ alreadyReported: true, hiddenSegmentIds: ids });

    const segs = ((await call('GET', '/drops/people', fan)).json().people as { id: string; segments: { id: string }[] }[])
      .flatMap((p) => p.segments.map((s) => s.id));
    for (const id of ids) expect(segs).not.toContain(id);
    expect((await call('GET', `/drops/${ids[0]}`, fan)).statusCode).toBe(404);
    // Others still see it.
    expect((await call('GET', `/drops/${ids[0]}`, author)).statusCode).toBe(200);

    const other = await call('POST', `/drops/${ids[0]}/reports`, friend, { clientReportId: randomUUID(), reason: 'other', details: 'too short' });
    expect(other.statusCode).toBe(400);
    expect((await call('POST', `/drops/drp_gone/reports`, friend, { clientReportId: randomUUID(), reason: 'spam' })).statusCode).toBe(404);
    expect((await call('POST', `/drops/${ids[0]}/reports`, author, { clientReportId: randomUUID(), reason: 'spam' })).statusCode).toBe(400);

    const mine = (await call('GET', '/me/reports', fan)).json();
    expect(mine.find((r: { target: string }) => r.target === 'drop')).toMatchObject({ status: 'in_review', reason: 'Spam' });
  });

  it('suggests people to mention, and finds them through the URL the app mangles', async () => {
    const list = (await call('GET', '/drops/mention-suggestions', fan)).json().people as { id: string; handle: string; avatarUrl?: string }[];
    expect(list.map((p) => p.id)).toContain(author.user.id);
    expect(list.map((p) => p.id)).not.toContain(fan.user.id);
    for (const p of list) if ('avatarUrl' in p) expect(p.avatarUrl).toMatch(/^https?:\/\//);

    const q = author.user.username.slice(0, 6);
    // What URL.appending(path:) sends: "?" and "%" escaped once more.
    const mangled = `${BASE}/drops/mention-suggestions%3Fq=${encodeURIComponent(encodeURIComponent(q))}`;
    const res = await app.inject({ method: 'GET', url: mangled, headers: fan.auth });
    expect(res.statusCode).toBe(200);
    expect((res.json().people as { id: string }[]).map((p) => p.id)).toContain(author.user.id);
    expect(fixMentionSearchUrl('/api/v1/drops/mention-suggestions%3Fq=riya%2520s')).toBe('/api/v1/drops/mention-suggestions?q=riya%20s');
    expect(fixMentionSearchUrl('/api/v1/drops/people')).toBe('/api/v1/drops/people');

    // Someone who allows no mentions is never offered.
    const shy = await signup(app);
    await setting(shy, { 'mentions.who': 'no_one' });
    const found = (await call('GET', `/drops/mention-suggestions?q=${shy.user.username}`, fan)).json().people as { id: string }[];
    expect(found.map((p) => p.id)).not.toContain(shy.user.id);
  });

  it('keeps Android stickers and shows their mentions to iOS', async () => {
    const stickers = JSON.stringify([
      { id: 's1', type: 'mention', handle: friend.user.username, name: 'Friend', x: 25, y: 75, scale: 1, rotation: 90 },
    ]);
    const res = await postDrop(author, { stickers });
    const drop = res.json().drops[0];
    expect(drop.stickers).toHaveLength(1);
    expect(drop.mentions).toHaveLength(1);
    expect(drop.mentions[0]).toMatchObject({ userId: friend.user.id, x: 0.25, y: 0.75 });
    expect(drop.mentions[0].rotation).toBeCloseTo(Math.PI / 2, 3);
  });

  it("never reshares a close-friends drop, or one hidden from the mentioned person", async () => {
    const original = (await postDrop(author, meta({ mentions: [{ userId: friend.user.id, x: 0.5, y: 0.5, scale: 1, rotation: 0 }] }))).json()
      .drops[0].id;
    expect((await call('GET', `/drops/${original}`, friend)).json().canReshare).toBe(true);
    await setting(author, { 'drops.audience': 'close_friends' });
    expect((await call('GET', `/drops/${original}`, friend)).json().canReshare).toBe(false);
    const reshare = { mentions: [], reshare: { dropId: original, rect: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, rotation: 0 } };
    expect((await postDrop(friend, meta(reshare))).statusCode).toBe(403);
    await setting(author, { 'drops.audience': 'followers' });
    await call('PUT', `/me/lists/drops_hidden/${friend.user.id}`, author);
    expect((await postDrop(friend, meta(reshare))).statusCode).toBe(403);
    await call('DELETE', `/me/lists/drops_hidden/${friend.user.id}`, author);
  });

  it('counts two reports of one drop sent at once only once', async () => {
    const dropId = (await postDrop(author)).json().drops[0].id;
    const both = await Promise.all(
      [randomUUID(), randomUUID()].map((clientReportId) => call('POST', `/drops/${dropId}/reports`, fan, { clientReportId, reason: 'spam' })),
    );
    expect(both.map((r) => r.json().alreadyReported).sort()).toEqual([false, true]);
  });
});
