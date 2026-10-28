import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { makeApp, signup, type TestUser } from './helpers.js';

/**
 * GIPHY in the Drops sticker tray: GET /drops/gifs (lib/giphy.ts) and the
 * `giphy` sticker type. GIPHY itself is stood in for: every call to
 * api.giphy.com goes through global `fetch`.
 */

const BASE = '/api/v1';
const KEY = 'test-giphy-key-1234';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);

function multipart(fields: Record<string, string>) {
  const boundary = 'Lokips-' + randomUUID();
  const parts = Object.entries(fields).map(([k, v]) =>
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`),
  );
  const payload = Buffer.concat([
    ...parts,
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="drop.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
    JPEG,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

/** One GIPHY sticker as the API returns it. */
function item(id: string, over: Record<string, unknown> = {}) {
  return {
    type: 'sticker',
    id,
    title: `${id} Sticker by Someone`,
    images: {
      fixed_width: {
        url: `https://media2.giphy.com/media/${id}/200w.gif?cid=abc&rid=200w.gif&ct=s`,
        webp: `https://media2.giphy.com/media/${id}/200w.webp?cid=abc&rid=200w.webp&ct=s`,
        width: '200',
        height: '150',
      },
    },
    ...over,
  };
}

type Answer = { status?: number; body?: unknown; fail?: boolean };

describe('drops: GIPHY stickers', () => {
  let app: FastifyInstance;
  let me: TestUser;
  const realFetch = globalThis.fetch;
  const calls: URL[] = [];
  let answer: Answer = {};
  let saved: Record<string, unknown> = {};

  const gifs = (query = '', who: TestUser | null = me) =>
    app.inject({ method: 'GET', url: `${BASE}/drops/gifs${query}`, headers: who ? who.auth : {} });

  const setKey = async (key: string | undefined) => {
    const { env } = await import('../src/env.js');
    Object.assign(env, { GIPHY_API_KEY: key });
    const { resetGiphyCache } = await import('../src/lib/giphy.js');
    resetGiphyCache();
  };

  beforeAll(async () => {
    const { env } = await import('../src/env.js');
    saved = { GIPHY_API_KEY: env.GIPHY_API_KEY, GIPHY_RATING: env.GIPHY_RATING };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.hostname !== 'api.giphy.com') return realFetch(input, init);
      calls.push(url);
      if (answer.fail) throw new TypeError('fetch failed');
      return new Response(JSON.stringify(answer.body ?? {}), {
        status: answer.status ?? 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    app = await makeApp();
    me = await signup(app);
  });

  afterEach(async () => {
    calls.length = 0;
    answer = {};
    await setKey(undefined);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const { env } = await import('../src/env.js');
    Object.assign(env, saved);
    await app?.close();
  });

  it('is off without a key, and asks GIPHY nothing', async () => {
    const res = await gifs('?q=happy');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ enabled: false, gifs: [], next: null });
    expect(calls).toHaveLength(0);
  });

  it('needs a signed-in account', async () => {
    await setKey(KEY);
    const res = await gifs('', null);
    expect(res.statusCode).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("shows GIPHY's trending stickers, and only what checks out", async () => {
    await setKey(KEY);
    answer = {
      body: {
        data: [
          item('abc123XYZ'),
          item('abc123XYZ'), // a repeat
          item('bad id!'),
          item('elsewhere', { images: { fixed_width: { url: 'https://evil.example/x.gif', width: '200', height: '200' } } }),
          item('plainhttp', { images: { fixed_width: { url: 'http://media.giphy.com/media/plainhttp/200w.gif', width: '200', height: '200' } } }),
          item('nosize', { images: { fixed_width: { webp: 'https://media.giphy.com/media/nosize/200w.webp' } } }),
          item('gifonly', { images: { fixed_width: { url: 'https://i.giphy.com/media/gifonly/200w.gif', width: '200', height: '200' } } }),
        ],
        pagination: { total_count: 500, count: 24, offset: 0 },
      },
    };
    const res = await gifs();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      enabled: true,
      gifs: [
        { id: 'abc123XYZ', title: 'abc123XYZ Sticker by Someone', url: 'https://media2.giphy.com/media/abc123XYZ/200w.webp', width: 200, height: 150 },
        { id: 'gifonly', title: 'gifonly Sticker by Someone', url: 'https://i.giphy.com/media/gifonly/200w.gif', width: 200, height: 200 },
      ],
      next: 24,
    });
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.pathname).toBe('/v1/stickers/trending');
    expect(call.searchParams.get('api_key')).toBe(KEY);
    expect(call.searchParams.get('rating')).toBe('pg-13');
    expect(call.searchParams.get('limit')).toBe('24');
    expect(call.searchParams.get('offset')).toBe('0');
    expect(call.searchParams.has('q')).toBe(false);
    expect(res.body).not.toContain(KEY);
  });

  it('searches, pages, and answers a repeat from its cache', async () => {
    await setKey(KEY);
    answer = { body: { data: [item('one1')], pagination: { total_count: 30, count: 24, offset: 24 } } };
    const first = await gifs('?q=%20%20happy%20%20%20birthday%20&offset=24');
    expect(first.statusCode).toBe(200);
    expect(first.json().next).toBeNull(); // 24 + 24 passes the 30 there are
    expect(calls).toHaveLength(1);
    expect(calls[0]!.pathname).toBe('/v1/stickers/search');
    expect(calls[0]!.searchParams.get('q')).toBe('happy birthday');
    expect(calls[0]!.searchParams.get('offset')).toBe('24');

    const again = await gifs('?q=Happy%20Birthday&offset=24');
    expect(again.json()).toEqual(first.json());
    expect(calls).toHaveLength(1);

    await gifs('?q=happy%20birthday&offset=0');
    expect(calls).toHaveLength(2);
  });

  it("is a 503 when GIPHY says no, and doesn't remember the failure", async () => {
    await setKey(KEY);
    answer = { status: 429, body: { meta: { status: 429, msg: 'API rate limit exceeded' } } };
    const limited = await gifs('?q=cat');
    expect(limited.statusCode).toBe(503);
    expect(limited.json().code).toBe('GifsUnavailable');
    expect(limited.body).not.toContain(KEY);

    answer = { fail: true };
    expect((await gifs('?q=dog')).statusCode).toBe(503);

    answer = { body: { data: [item('cat1')], pagination: { total_count: 1, count: 1, offset: 0 } } };
    const back = await gifs('?q=cat');
    expect(back.statusCode).toBe(200);
    expect(back.json().gifs.map((g: { id: string }) => g.id)).toEqual(['cat1']);
  });

  it('turns away a bad offset', async () => {
    await setKey(KEY);
    expect((await gifs('?offset=-1')).statusCode).toBe(400);
    expect((await gifs('?offset=5000')).statusCode).toBe(400);
    expect((await gifs('?offset=abc')).statusCode).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('keeps a GIPHY sticker on a drop, and refuses anything that is not a GIPHY id', async () => {
    const post = (stickers: unknown[]) => {
      const m = multipart({ duration: '15', stickers: JSON.stringify(stickers) });
      return app.inject({ method: 'POST', url: `${BASE}/drops`, headers: { ...me.auth, ...m.headers }, payload: m.payload });
    };
    const geom = { id: 's1', x: 40, y: 60, scale: 1.2, rotation: -10 };
    const sticker = { ...geom, type: 'giphy', src: 'zVs0a5PC2tioxlmqgJ', title: 'Hello Sticker', ratio: 1.33 };
    const ok = await post([sticker]);
    expect(ok.statusCode).toBe(201);
    expect(ok.json().drops[0].stickers).toEqual([sticker]);

    for (const bad of [
      { ...sticker, src: 'https://evil.example/x.gif' },
      { ...sticker, src: 'has-dash' },
      { ...sticker, src: '' },
      { ...sticker, ratio: 9 },
      { ...sticker, ratio: undefined },
      { ...sticker, url: 'https://media.giphy.com/media/x/giphy.webp' },
      { ...sticker, title: 'x'.repeat(81) },
    ]) {
      const res = await post([bad]);
      expect(res.statusCode, JSON.stringify(bad)).toBe(400);
    }
  });
});
