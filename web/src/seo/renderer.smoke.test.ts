import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * End-to-end smoke test for the renderer.
 *
 * It imports the real Netlify Function, which reads `dist/index.html` at load
 * time, so it only runs after a build — otherwise there is no template and the
 * module throws by design. `npm run build` produces one; CI runs the build
 * before the tests.
 *
 * No SEO API is stubbed here on purpose. These cases are the fallback paths,
 * which are the ones that decide whether an outage costs us the index:
 *  - a page the API cannot answer must NOT become `noindex`
 *  - the homepage must still serve its real copy
 *  - a malformed path must 404 without reaching the API at all
 */

const built = existsSync(join(process.cwd(), 'dist', 'index.html'));
const maybe = built ? describe : describe.skip;

maybe('renderer (needs dist/index.html — run npm run build first)', () => {
  let render: (p: string) => Promise<{ status: number; headers: Record<string, string>; body: string }>;

  beforeAll(async () => {
    // No SEO_API_URL: every data fetch fails, exercising the fallbacks.
    delete process.env.SEO_API_URL;
    ({ render } = await import('../../netlify/functions/render.mts'));
  });

  it('serves the homepage with its real head and landing copy', async () => {
    const res = await render('/');
    expect(res.status).toBe(200);
    expect(res.body).toContain('<title>Microblogging, Clips &amp; AI Tools in India | Lokips</title>');
    // The landing copy survives, so the homepage is never blank.
    expect(res.body).toContain('A microblogging and AI platform');
    // With the API down there is no canonical, but there is no WRONG one either.
    expect(res.body).not.toContain('rel="canonical"');
    expect(res.body).not.toContain('noindex');
  });

  it('answers 503, not noindex, when a page cannot be fetched', async () => {
    const res = await render('/profile/bapu');
    // A temporary failure must never tell Google the page should be dropped.
    expect(res.status).toBe(503);
    expect(res.headers['Retry-After']).toBe('120');
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(res.body).not.toContain('rel="canonical"');
  });

  it('404s a malformed path without calling the API', async () => {
    for (const bad of ['/a/../b', '/a%2Fb', '/%zz', '/' + 'x'.repeat(400)]) {
      const res = await render(bad);
      expect(res.status, bad).toBe(404);
      expect(res.headers['X-Robots-Tag'], bad).toContain('noindex');
      // The requested path must never be echoed back into the page.
      expect(res.body, bad).not.toContain('..');
    }
  });

  it('301s a trailing slash to the canonical path', async () => {
    const res = await render('/profile/bapu/');
    expect(res.status).toBe(301);
    expect(res.headers.Location).toBe('https://lokips.com/profile/bapu');
  });

  it('301s /index.html to the root', async () => {
    const res = await render('/index.html');
    expect(res.status).toBe(301);
    expect(res.headers.Location).toBe('https://lokips.com/');
  });

  it('serves an app-only route with noindex and no canonical', async () => {
    const res = await render('/messages');
    expect(res.status).toBe(200);
    expect(res.headers['X-Robots-Tag']).toContain('noindex');
    expect(res.body).toContain('name="robots"');
    expect(res.body).not.toContain('rel="canonical"');
    // It must not repeat the homepage landing copy.
    expect(res.body).not.toContain('A microblogging and AI platform:');
  });

  it('404s an unknown path', async () => {
    const res = await render('/not-a-real-page-xyz');
    expect(res.status).toBe(404);
  });

  it('keeps the app bootable on every response', async () => {
    // If the script tag or the root div is lost, the page is dead HTML.
    for (const p of ['/', '/messages', '/not-a-real-page-xyz']) {
      const res = await render(p);
      expect(res.body, p).toContain('id="root"');
      expect(res.body, p).toMatch(/<script[^>]+src="\/assets\//);
    }
  });
});
