import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { clearActivity } from '../src/lib/messageView.js';
import { makeReceipt } from '../src/lib/deliveryReceipt.js';
import { getDb } from '../src/db.js';

/**
 * Messages v2 — the contract the iOS app (builds 51+) decodes, taken from its
 * Swift source: required keys, real JSON booleans, epoch-ms numbers, 200 (not
 * 204) bodies, and 403/422 (never 404) refusals on the upload ticket.
 */
const BASE = '/api/v1';
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 7)]);
const M4A = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypM4A '), Buffer.alloc(40, 1)]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(40, 2)]);

describe('messages v2', () => {
  let app: FastifyInstance;
  let a: TestUser;
  let b: TestUser;
  let c: TestUser;

  const call = (method: string, url: string, who?: TestUser, payload?: unknown) =>
    app.inject({
      method: method as 'GET',
      url: `${BASE}${url}`,
      headers: who ? who.auth : {},
      ...(payload !== undefined ? { payload: payload as object } : {}),
    });

  async function conversation(x: TestUser, y: TestUser): Promise<string> {
    const res = await call('POST', '/conversations', x, { targetUserId: y.user.id });
    expect(res.statusCode).toBeLessThan(300);
    return res.json().conversationId;
  }

  /** ticket → signed PUT → mediaId */
  async function upload(who: TestUser, conversationId: string, kind: string, contentType: string, bytes: Buffer, name?: string) {
    const t = await call('POST', '/messages/uploads', who, { conversationId, kind, contentType, sizeBytes: bytes.length, ...(name ? { name } : {}) });
    expect(t.statusCode).toBe(200);
    const ticket = t.json();
    expect(ticket.upload.method).toBe('PUT');
    const url = new URL(ticket.upload.url);
    const put = await app.inject({
      method: 'PUT',
      url: url.pathname + url.search,
      headers: { 'content-type': contentType, 'content-length': String(bytes.length) },
      payload: bytes,
    });
    expect(put.statusCode).toBe(200);
    return ticket.mediaId as string;
  }

  beforeAll(async () => {
    app = await makeApp();
    a = await signup(app);
    b = await signup(app);
    c = await signup(app);
    // a and b follow each other: their chats are not requests.
    await call('POST', `/follows/${b.user.id}`, a);
    await call('POST', `/follows/${a.user.id}`, b);
  });
  afterAll(async () => {
    await app.close();
  });

  it('lists share recipients with the plan key the app requires', async () => {
    const res = await call('GET', '/share-recipients?limit=30', a);
    expect(res.statusCode).toBe(200);
    const rows = res.json().recipients;
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r).toHaveProperty('plan');
      expect(typeof r.isVerified).toBe('boolean');
      expect(typeof r.followsMe).toBe('boolean');
    }
  });

  it('keeps legacy text sends working, without a type', async () => {
    const cid = await conversation(a, b);
    const res = await call('POST', `/conversations/${cid}/messages`, a, { body: 'hello' });
    expect(res.statusCode).toBe(201);
    const m = res.json().message;
    expect(m.body).toBe('hello');
    expect(m.type).toBeUndefined();
    expect(m.reactions).toEqual([]);
    expect(typeof m.createdAt).toBe('number');
    expect(m.document).toBeNull();
  });

  it('sends a poll, votes, lists voters, and only the sender ends it', async () => {
    const cid = await conversation(a, b);
    const send = await call('POST', `/conversations/${cid}/messages`, a, {
      clientId: 'C0FFEE00-0000-4000-8000-000000000001',
      type: 'poll',
      text: '',
      mediaIds: [],
      poll: { question: ' Which day? ', options: ['Saturday', 'Sunday', 'sunday '], multiple: false },
      body: '',
    });
    expect(send.statusCode).toBe(201);
    const msg = send.json().message;
    expect(msg.type).toBe('poll');
    expect(msg.clientId).toBe('C0FFEE00-0000-4000-8000-000000000001');
    expect(msg.poll.question).toBe('Which day?');
    expect(msg.poll.options.map((o: { text: string }) => o.text)).toEqual(['Saturday', 'Sunday']);
    expect(msg.poll.multiple).toBe(false);
    const [sat, sun] = msg.poll.options;

    // Single choice: two ids is a 400.
    expect((await call('POST', `/conversations/${cid}/messages/${msg.id}/poll/votes`, b, { optionIds: [sat.id, sun.id] })).statusCode).toBe(400);
    const vote = await call('POST', `/conversations/${cid}/messages/${msg.id}/poll/votes`, b, { optionIds: [sun.id] });
    expect(vote.statusCode).toBe(200);
    const after = vote.json().poll;
    expect(after.totalVoters).toBe(1);
    expect(after.options[1]).toMatchObject({ votes: 1, mine: true });
    expect(after.options[1].voters[0]).toMatchObject({ id: b.user.id, handle: b.user.username });
    // A changed mind replaces, [] withdraws.
    await call('POST', `/conversations/${cid}/messages/${msg.id}/poll/votes`, b, { optionIds: [sat.id] });
    const voters = await call('GET', `/conversations/${cid}/messages/${msg.id}/poll/votes?optionId=${sat.id}`, a);
    expect(voters.statusCode).toBe(200);
    expect(voters.json().items[0].user.id).toBe(b.user.id);
    expect(typeof voters.json().items[0].votedAt).toBe('string');
    expect(voters.json().nextCursor).toBeNull();

    expect((await call('POST', `/conversations/${cid}/messages/${msg.id}/poll/close`, b, {})).statusCode).toBe(403);
    const close = await call('POST', `/conversations/${cid}/messages/${msg.id}/poll/close`, a, {});
    expect(close.statusCode).toBe(200);
    expect(close.json().poll.closed).toBe(true);
    expect((await call('POST', `/conversations/${cid}/messages/${msg.id}/poll/votes`, b, { optionIds: [] })).statusCode).toBe(409);

    // The thread carries the live poll for each viewer.
    const thread = await call('GET', `/conversations/${cid}/messages?limit=50`, b);
    const p = thread.json().messages.find((m: { id: string }) => m.id === msg.id).poll;
    expect(p.closed).toBe(true);
    expect(p.options[0].mine).toBe(true);
  });

  it('answers a repeated clientId with the first message, not a second one', async () => {
    const cid = await conversation(a, b);
    const body = { clientId: 'DUP-1', type: 'poll', text: '', mediaIds: [], poll: { question: 'q', options: ['x', 'y'] }, body: '' };
    const first = await call('POST', `/conversations/${cid}/messages`, a, body);
    const again = await call('POST', `/conversations/${cid}/messages`, a, body);
    expect(first.statusCode).toBe(201);
    expect(again.statusCode).toBe(200);
    expect(again.json().message.id).toBe(first.json().message.id);
    const count = await getDb().prepare('SELECT COUNT(*) AS n FROM messages WHERE client_id = ?').get<{ n: number }>('DUP-1');
    expect(Number(count!.n)).toBe(1);
  });

  it('uploads and sends a voice note, then streams it back to a participant only', async () => {
    const cid = await conversation(a, b);
    const mediaId = await upload(a, cid, 'voice', 'audio/mp4', M4A);
    const send = await call('POST', `/conversations/${cid}/messages`, a, {
      clientId: 'VOICE-1',
      type: 'voice',
      text: '',
      mediaIds: [mediaId],
      voice: { durationSec: 7.43, waveform: Array.from({ length: 64 }, (_, i) => i * 2) },
      body: '',
    });
    expect(send.statusCode).toBe(201);
    const m = send.json().message;
    expect(m.type).toBe('voice');
    expect(m.voice).toMatchObject({ mediaId, status: 'ready', durationSec: 7.43 });
    expect(m.voice.waveform).toHaveLength(64);
    expect(m.voice.url).toMatch(/^https?:\/\/.+\/api\/v1\/conversations\/.+\/voice$/);
    expect(m.mediaUrl).toBeNull();

    const path = new URL(m.voice.url).pathname;
    const got = await app.inject({ method: 'GET', url: path, headers: b.auth });
    expect(got.statusCode).toBe(200);
    expect(got.rawPayload.equals(M4A)).toBe(true);
    expect((await app.inject({ method: 'GET', url: path, headers: c.auth })).statusCode).toBe(403);

    // The same media can't be attached twice.
    const again = await call('POST', `/conversations/${cid}/messages`, a, { clientId: 'VOICE-2', type: 'voice', text: '', mediaIds: [mediaId], body: '' });
    expect(again.statusCode).toBe(409);

    // Inbox preview fields.
    const inbox = await call('GET', '/conversations', b);
    const row = inbox.json().conversations.find((x: { id: string }) => x.id === cid);
    expect(row.lastMessage).toMatchObject({ type: 'voice', voiceDurationSec: 7.43 });
    expect(row.pendingRequest).toBe(false);
    expect(row.incomingRequest).toBe(false);
  });

  it('uploads a file and a photo; the file downloads, the photo has an absolute URL', async () => {
    const cid = await conversation(a, b);
    const fileId = await upload(a, cid, 'file', 'application/pdf', PDF, '../../etc/Physics notes unit 3.pdf');
    const sendFile = await call('POST', `/conversations/${cid}/messages`, a, { clientId: 'FILE-1', type: 'file', text: 'notes', mediaIds: [fileId], body: 'notes' });
    expect(sendFile.statusCode).toBe(201);
    const f = sendFile.json().message;
    expect(f.file).toMatchObject({ mediaId: fileId, ext: 'pdf', scanStatus: 'clean', sizeBytes: PDF.length });
    expect(f.file.name).not.toContain('/');
    expect(f.body).toBe('notes');
    const dl = await call('GET', `/conversations/${cid}/messages/${f.id}/file`, b);
    expect(dl.statusCode).toBe(200);
    expect(dl.rawPayload.equals(PDF)).toBe(true);

    const imgId = await upload(a, cid, 'image', 'image/jpeg', JPEG);
    const sendImg = await call('POST', `/conversations/${cid}/messages`, a, { clientId: 'IMG-1', type: 'image', text: '', mediaIds: [imgId], body: '' });
    expect(sendImg.statusCode).toBe(201);
    expect(sendImg.json().message.mediaUrl).toMatch(/^https?:\/\//);
  });

  it('refuses bad uploads with 422/403, never 404', async () => {
    const cid = await conversation(a, b);
    // Not a participant → 403 (a 404 would send the app to the unchecked fallback).
    expect((await call('POST', '/messages/uploads', c, { conversationId: cid, kind: 'image', contentType: 'image/jpeg', sizeBytes: 10 })).statusCode).toBe(403);
    expect((await call('POST', '/messages/uploads', a, { conversationId: cid, kind: 'video', contentType: 'video/mp4', sizeBytes: 300 * 1024 * 1024 })).statusCode).toBe(422);
    expect((await call('POST', '/messages/uploads', a, { conversationId: cid, kind: 'file', contentType: 'application/x-msdownload', sizeBytes: 10, name: 'run.exe' })).statusCode).toBe(422);

    // A body that isn't the declared size, or isn't what it claims, is refused.
    const t = (await call('POST', '/messages/uploads', a, { conversationId: cid, kind: 'image', contentType: 'image/jpeg', sizeBytes: JPEG.length })).json();
    const url = new URL(t.upload.url);
    const short = await app.inject({ method: 'PUT', url: url.pathname + url.search, headers: { 'content-type': 'image/jpeg' }, payload: JPEG.subarray(0, 10) });
    expect(short.statusCode).toBe(422);
    const t2 = (await call('POST', '/messages/uploads', a, { conversationId: cid, kind: 'image', contentType: 'image/jpeg', sizeBytes: PDF.length })).json();
    const url2 = new URL(t2.upload.url);
    const fake = await app.inject({ method: 'PUT', url: url2.pathname + url2.search, headers: { 'content-type': 'image/jpeg' }, payload: PDF });
    expect(fake.statusCode).toBe(422);
    // A tampered signature.
    const bad = await app.inject({ method: 'PUT', url: url2.pathname + url2.search.replace(/sig=../, 'sig=00'), headers: { 'content-type': 'image/jpeg' }, payload: JPEG });
    expect(bad.statusCode).toBe(403);
  });

  it('runs message requests: text only, accept, decline hides until they write again, follow-back ends it', async () => {
    // c doesn't follow a: a's first message to c is a request.
    const cid = await conversation(a, c);
    await call('POST', `/conversations/${cid}/messages`, a, { body: 'hi, can we talk?' });
    const aSide = (await call('GET', `/conversations/${cid}/messages?limit=50`, a)).json();
    const cSide = (await call('GET', `/conversations/${cid}/messages?limit=50`, c)).json();
    expect(aSide.pendingRequest).toBe(true);
    expect(cSide.incomingRequest).toBe(true);
    expect((await call('POST', '/messages/uploads', a, { conversationId: cid, kind: 'image', contentType: 'image/jpeg', sizeBytes: 10 })).statusCode).toBe(403);
    const pollTry = await call('POST', `/conversations/${cid}/messages`, a, { clientId: 'REQ-P', type: 'poll', text: '', mediaIds: [], poll: { question: 'q', options: ['1', '2'] }, body: '' });
    expect(pollTry.statusCode).toBe(403);
    expect(pollTry.json().code).toBe('RequestPending');
    // Reading a request doesn't send a "seen" tick.
    await call('POST', `/conversations/${cid}/read`, c);
    expect((await call('GET', `/conversations/${cid}/messages?limit=50`, a)).json().messages[0].readAt).toBeNull();

    // Decline: gone from c's inbox; a sees no change.
    expect((await call('POST', `/conversations/${cid}/request/decline`, c)).statusCode).toBe(200);
    expect((await call('GET', '/conversations', c)).json().conversations.some((x: { id: string }) => x.id === cid)).toBe(false);
    expect((await call('GET', `/conversations/${cid}/messages?limit=50`, a)).json().pendingRequest).toBe(true);
    // a writes again → back for c, as a request.
    await call('POST', `/conversations/${cid}/messages`, a, { body: 'one more try' });
    const back = (await call('GET', '/conversations', c)).json().conversations.find((x: { id: string }) => x.id === cid);
    expect(back.incomingRequest).toBe(true);

    expect((await call('POST', `/conversations/${cid}/request/accept`, c)).statusCode).toBe(200);
    expect((await call('GET', `/conversations/${cid}/messages?limit=50`, a)).json().pendingRequest).toBe(false);
    expect((await call('POST', `/conversations/${cid}/request/accept`, c)).statusCode).toBe(409);

    // Another request, ended by a follow-back.
    const d = await signup(app);
    const cid2 = await conversation(d, a);
    await call('POST', `/conversations/${cid2}/messages`, d, { body: 'hello a' });
    expect((await call('GET', '/conversations', a)).json().conversations.find((x: { id: string }) => x.id === cid2).incomingRequest).toBe(true);
    await call('POST', `/follows/${d.user.id}`, a);
    expect((await call('GET', '/conversations', a)).json().conversations.find((x: { id: string }) => x.id === cid2).incomingRequest).toBe(false);
  });

  it('reacts once per person, returns the list on PUT and DELETE, stores the red heart', async () => {
    const cid = await conversation(a, b);
    const m = (await call('POST', `/conversations/${cid}/messages`, a, { body: 'react to me' })).json().message;
    const put = await call('PUT', `/conversations/${cid}/messages/${m.id}/reaction`, b, { emoji: '❤' });
    expect(put.statusCode).toBe(200);
    expect(put.json().reactions).toEqual([{ emoji: '❤️', count: 1, mine: true }]);
    await call('PUT', `/conversations/${cid}/messages/${m.id}/reaction`, a, { emoji: '👍' });
    const replaced = await call('PUT', `/conversations/${cid}/messages/${m.id}/reaction`, b, { emoji: '👍' });
    expect(replaced.json().reactions).toEqual([{ emoji: '👍', count: 2, mine: true }]);
    const del = await call('DELETE', `/conversations/${cid}/messages/${m.id}/reaction`, b);
    expect(del.statusCode).toBe(200);
    expect(del.json().reactions).toEqual([{ emoji: '👍', count: 1, mine: false }]);

    // Delete for everyone takes the reactions with it.
    await call('POST', `/conversations/${cid}/messages/${m.id}/delete`, a, { scope: 'everyone' });
    const thread = (await call('GET', `/conversations/${cid}/messages?limit=50`, b)).json();
    const tomb = thread.messages.find((x: { id: string }) => x.id === m.id);
    expect(tomb).toMatchObject({ deletedForEveryone: true, body: '', reactions: [] });
  });

  it('shows typing to the other person only, and not when they turned it off', async () => {
    clearActivity();
    const cid = await conversation(a, b);
    await call('POST', `/conversations/${cid}/messages`, a, { body: 'x' });
    await call('POST', `/conversations/${cid}/activity`, a, { state: 'typing' });
    expect((await call('GET', `/conversations/${cid}/messages?limit=50`, b)).json().activity).toEqual([{ userId: a.user.id, state: 'typing' }]);
    expect((await call('GET', `/conversations/${cid}/messages?limit=50`, a)).json().activity).toEqual([]);
    await call('POST', `/conversations/${cid}/activity`, a, { state: 'idle' });
    expect((await call('GET', `/conversations/${cid}/messages?limit=50`, b)).json().activity).toEqual([]);

    await call('PATCH', '/me/settings', b, { changes: { 'messages.typing_indicator': false } });
    await call('POST', `/conversations/${cid}/activity`, a, { state: 'recording' });
    expect((await call('GET', `/conversations/${cid}/messages?limit=50`, b)).json().activity).toEqual([]);
    await call('PATCH', '/me/settings', b, { changes: { 'messages.typing_indicator': true } });
  });

  it('withholds read ticks when the reader turned read receipts off', async () => {
    const cid = await conversation(a, b);
    await call('POST', `/conversations/${cid}/messages`, a, { body: 'did you read this?' });
    await call('PATCH', '/me/settings', b, { changes: { 'messages.read_receipts': false } });
    await call('POST', `/conversations/${cid}/read`, b);
    expect((await call('GET', `/conversations/${cid}/messages?limit=50`, a)).json().messages.at(-1).readAt).toBeNull();
    await call('PATCH', '/me/settings', b, { changes: { 'messages.read_receipts': true } });
    await call('POST', `/conversations/${cid}/read`, b);
    expect(typeof (await call('GET', `/conversations/${cid}/messages?limit=50`, a)).json().messages.at(-1).readAt).toBe('number');
  });

  it('accepts a signed delivery receipt without a session, monotonically', async () => {
    const cid = await conversation(a, b);
    const t = Date.now();
    const r = makeReceipt(cid, b.user.id, t);
    const ok = await app.inject({ method: 'POST', url: `${BASE}/conversations/${cid}/delivered?u=${r.u}&exp=${r.exp}&sig=${r.sig}` });
    expect(ok.statusCode).toBe(204);
    const old = makeReceipt(cid, b.user.id, t - 60_000);
    await app.inject({ method: 'POST', url: `${BASE}/conversations/${cid}/delivered?u=${old.u}&exp=${old.exp}&sig=${old.sig}` });
    const row = await getDb()
      .prepare('SELECT last_delivered_at FROM conversation_participants WHERE conversation_id = ? AND user_id = ?')
      .get<{ last_delivered_at: number }>(cid, b.user.id);
    expect(Number(row!.last_delivered_at)).toBeGreaterThanOrEqual(t);
    // For someone else, or tampered → 403.
    expect((await app.inject({ method: 'POST', url: `${BASE}/conversations/${cid}/delivered?u=${a.user.id}&exp=${r.exp}&sig=${r.sig}` })).statusCode).toBe(403);
  });

  it('refuses a voice type it cannot store at the ticket, not after the upload', async () => {
    const cid = await conversation(a, b);
    const t = await call('POST', '/messages/uploads', a, { conversationId: cid, kind: 'voice', contentType: 'audio/mpeg', sizeBytes: 100 });
    expect(t.statusCode).toBe(422);
  });

  it('attaches one upload to one message, even when two sends race', async () => {
    const cid = await conversation(a, b);
    const mediaId = await upload(a, cid, 'image', 'image/jpeg', JPEG);
    const sends = await Promise.all(
      ['r1', 'r2'].map((k) => call('POST', `/conversations/${cid}/messages`, a, { clientId: `race-${k}-${Date.now()}`, type: 'image', mediaIds: [mediaId] })),
    );
    expect(sends.map((r) => r.statusCode).sort()).toEqual([201, 409]);
  });
});
