import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { isGiphyMediaUrl } from '../src/lib/messageGifs.js';

/**
 * Message GIFs. GIPHY is proxied (the key never ships in an app) and a `gif`
 * message may only point at GIPHY's own media CDN. GIPHY itself is stubbed:
 * these tests never touch the network.
 */
const BASE = '/api/v1';
const GIF = 'https://media2.giphy.com/media/abc123/giphy.gif';

describe('isGiphyMediaUrl', () => {
  it('accepts https on GIPHY media hosts only', () => {
    expect(isGiphyMediaUrl(GIF)).toBe(true);
    expect(isGiphyMediaUrl('https://media.giphy.com/media/x/giphy.gif')).toBe(true);
    expect(isGiphyMediaUrl('https://i.giphy.com/x.gif')).toBe(true);
    expect(isGiphyMediaUrl('http://media.giphy.com/media/x/giphy.gif')).toBe(false);
    expect(isGiphyMediaUrl('https://giphy.com/gifs/x')).toBe(false);
    expect(isGiphyMediaUrl('https://media.giphy.com.evil.test/x.gif')).toBe(false);
    expect(isGiphyMediaUrl('https://evil.test/media.giphy.com/x.gif')).toBe(false);
    expect(isGiphyMediaUrl('not a url')).toBe(false);
  });
});

describe('GIFs', () => {
  let app: FastifyInstance;
  let a: TestUser;
  let b: TestUser;
  let conversationId: string;
  /** The key the environment had, put back afterwards (a local .env carries the real one). */
  let savedKey: string | undefined;

  const call = (method: string, url: string, who?: TestUser, payload?: unknown) =>
    app.inject({
      method: method as 'GET',
      url: `${BASE}${url}`,
      headers: who ? who.auth : {},
      ...(payload !== undefined ? { payload: payload as object } : {}),
    });

  beforeAll(async () => {
    // Set here, not in vitest.config.ts: test/drops-giphy.test.ts expects no key by default.
    const { env } = await import('../src/env.js');
    savedKey = env.GIPHY_API_KEY;
    Object.assign(env, { GIPHY_API_KEY: 'test-giphy-key' });
    app = await makeApp();
    a = await signup(app);
    b = await signup(app);
    // Following each other, so the chat is not a message request (which locks GIFs).
    await call('POST', `/follows/${b.user.id}`, a);
    await call('POST', `/follows/${a.user.id}`, b);
    const res = await call('POST', '/conversations', a, { targetUserId: b.user.id });
    conversationId = res.json().conversationId;
  });
  afterAll(async () => {
    const { env } = await import('../src/env.js');
    Object.assign(env, { GIPHY_API_KEY: savedKey });
    await app.close();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends a GIF as a gif message the recipient reads back', async () => {
    const send = await call('POST', `/conversations/${conversationId}/messages`, a, { type: 'gif', mediaUrl: GIF });
    expect(send.statusCode).toBeLessThan(300);
    const sent = send.json().message;
    expect(sent.type).toBe('gif');
    expect(sent.mediaUrl).toBe(GIF);

    const list = await call('GET', `/conversations/${conversationId}/messages`, b);
    const got = list.json().messages.find((m: { id: string }) => m.id === sent.id);
    expect(got.type).toBe('gif');
    expect(got.mediaUrl).toBe(GIF);
  });

  it('refuses a GIF that is not from GIPHY, or has no URL', async () => {
    const elsewhere = await call('POST', `/conversations/${conversationId}/messages`, a, {
      type: 'gif',
      mediaUrl: 'https://evil.test/x.gif',
    });
    expect(elsewhere.statusCode).toBe(400);
    const none = await call('POST', `/conversations/${conversationId}/messages`, a, { type: 'gif' });
    expect(none.statusCode).toBe(400);
  });

  it('answers the picker with slim items and a next offset', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            data: [
              {
                id: 'g1',
                title: 'wave',
                images: {
                  downsized: { url: GIF, width: '480', height: '270' },
                  fixed_width_downsampled: { url: 'https://media2.giphy.com/media/abc123/200w_d.gif', width: '200', height: '113' },
                },
              },
              // Not from GIPHY's CDN: dropped rather than offered.
              { id: 'g2', title: 'bad', images: { downsized: { url: 'https://evil.test/x.gif', width: '1', height: '1' } } },
            ],
            pagination: { total_count: 100, count: 2, offset: 0 },
          }),
        ),
      ),
    );
    const res = await call('GET', '/gifs/search?q=wave-unique-query', a);
    expect(res.statusCode).toBe(200);
    const page = res.json();
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ id: 'g1', url: GIF, width: 480, height: 270, previewWidth: 200 });
    expect(page.nextOffset).toBe(2);
  });

  it('needs a signed-in user', async () => {
    const res = await call('GET', '/gifs/trending');
    expect(res.statusCode).toBe(401);
  });
});
