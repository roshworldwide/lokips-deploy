/**
 * The page renderer.
 *
 * Spec: `Lokips_SEO_Implementation.md` section 5. Netlify Function, Node 20.
 *
 * For every HTML request it fetches the page's public data from the backend SEO
 * API, fills the head and a readable copy of the content into the built
 * `index.html`, and returns it with the right HTTP status. The browser then
 * loads the React app exactly as before, and React replaces `#root`.
 *
 * **It serves the same HTML to every visitor.** There is no bot detection here
 * on purpose: Google calls bot-only rendering "dynamic rendering" and treats it
 * as a workaround at best. (`detectPhone` in `lib/mobile/device.ts` does name
 * crawlers, but for the opposite reason — to stop the phone gate redirecting
 * them. The HTML is identical either way.)
 *
 * ## Why this exists
 *
 * Netlify's SPA fallback (`/* -> /index.html 200`) returns the homepage HTML
 * for every path, so `/profile/bapu` looked like a copy of the homepage to
 * anything that does not run JavaScript — every link-preview bot, and Google
 * before it gets round to rendering. This function replaces that fallback.
 *
 * ## Configuration
 *
 *   SEO_API_URL   base URL of the backend SEO API, e.g. https://api.lokips.com
 *   SEO_API_KEY   sent as `X-SEO-Key`. Server-side only — it must NEVER get a
 *                 VITE_ prefix, reach the browser bundle, or be committed.
 *
 * With either missing, the function still serves the app: pages fall back to a
 * generic head rather than 500ing. A missing key is logged once per cold start.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  genericMeta,
  hashtagMeta,
  headHtml,
  homeMeta,
  opinionsMeta,
  postMeta,
  trendingMeta,
  profileMeta,
  toolMeta,
  SEO_BODY_STYLE,
  type PageMeta,
  type SeoOk,
} from '../../src/seo/meta';
import { HOME_SEO_BODY } from '../../src/seo/home';
import { escapeHtml, safeJson, truncate } from '../../src/seo/escape';
import { matchAppOnlyRoute, matchPublicRoute, type PublicRoute } from '../../src/routes';
import { renderBody } from './render-body.mjs';

const ORIGIN = 'https://lokips.com';

/**
 * Netlify's function types, declared locally.
 *
 * `@netlify/functions` is not a dependency of this repo and adding one just
 * for two type aliases is not worth an install step: a v2 Netlify Function is
 * a plain `(Request) => Response` handler plus an exported `config`, both of
 * which are standard web types. If the package is ever added, delete these and
 * import `Config` and `Context` from it instead.
 */
type Context = { params?: Record<string, string> };
type Config = { path?: string | string[]; excludedPath?: string | string[] };

/** Cache-Control values, one per response shape (spec section 5.4). */
const CACHE = {
  /** A real page. `stale-if-error` is what keeps pages up when the API dies. */
  page: 'public, max-age=0, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400',
  /** 404 and 410. Short, so a restored page recovers quickly. */
  short: 'public, max-age=0, s-maxage=300',
  redirect: 'public, max-age=3600',
  /** Home with the API down: brief, so the real page returns soon. */
  homeFallback: 'public, max-age=0, s-maxage=60',
  /** App-only routes are per-visitor; never let a CDN hold them. */
  private: 'private, no-cache',
  sitemap: 'public, max-age=0, s-maxage=3600',
};

type Res = { status: number; headers: Record<string, string>; body: string };

// ─── Template ────────────────────────────────────────────────────────────────

const HEAD_START = '<!--seo-head:start-->';
const HEAD_END = '<!--seo-head:end-->';
const BODY_START = '<!--seo-body:start-->';
const BODY_END = '<!--seo-body:end-->';
const PRELOAD = '<!--seo-preload-->';

/**
 * The built `index.html`, read once at cold start.
 *
 * It is bundled with the function (`included_files` in `netlify.toml`) rather
 * than fetched, so a warm instance cannot serve a template that names asset
 * hashes a newer deploy has deleted (spec section 5.6).
 */
const template = (() => {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const p of [
    join(here, 'template.html'),
    join(here, '../../dist/index.html'),
    join(here, '../../index.html'),
  ]) {
    try {
      const html = readFileSync(p, 'utf8');
      for (const m of [HEAD_START, HEAD_END, BODY_START, BODY_END, PRELOAD]) {
        if (!html.includes(m)) throw new Error(`template at ${p} is missing ${m}`);
      }
      return html;
    } catch (err) {
      if (String(err).includes('is missing')) throw err; // a real contract break
    }
  }
  throw new Error('render: no index.html template found');
})();

/**
 * The homepage's readable body.
 *
 * From `seo/home.ts`, NOT from the template. The template's `#root` is a
 * neutral loader, because the marketing copy that used to live there flashed
 * on screen on every page load until React mounted. Injected here for `/`
 * only, so no other URL repeats the homepage text.
 */
const HOME_BODY = HOME_SEO_BODY;

const NOT_AVAILABLE_BODY = `${SEO_BODY_STYLE}
<main class="lk-seo">
  <h1>This page isn't available</h1>
  <p>The link may be broken, or the post or account may have been removed.</p>
  <p><a href="/">Go to Lokips</a></p>
</main>`;

/**
 * Build a response by slicing the template at its markers.
 *
 * `indexOf` + `slice`, never `String.replace` with a string replacement: user
 * text containing `$'`, `` $` `` or `$$` would be expanded by the replacement
 * and corrupt the page (spec section 5.2).
 */
function page(
  status: number,
  meta: PageMeta,
  bodyHtml: string,
  preload: unknown | null,
  cache: string,
): Res {
  let html = template;

  const hs = html.indexOf(HEAD_START);
  const he = html.indexOf(HEAD_END);
  html = html.slice(0, hs + HEAD_START.length) + '\n    ' + headHtml(meta) + '\n    ' + html.slice(he);

  const bs = html.indexOf(BODY_START);
  const be = html.indexOf(BODY_END);
  html = html.slice(0, bs + BODY_START.length) + bodyHtml + html.slice(be);

  if (preload !== null) {
    const script = `<script id="lokips-preload" type="application/json">${safeJson(preload)}</script>`;
    const pi = html.indexOf(PRELOAD);
    html = html.slice(0, pi) + script + html.slice(pi + PRELOAD.length);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': cache,
  };
  // Belt and braces: a crawler that ignores the meta tag still sees the header.
  if (meta.robots && /noindex/i.test(meta.robots)) headers['X-Robots-Tag'] = meta.robots;
  return { status, headers, body: html };
}

// ─── Path handling ───────────────────────────────────────────────────────────

/**
 * Decode and validate a raw path, or null if it is malformed (spec 3.3).
 *
 * These checks run on the RAW path, before decoding, because the point is to
 * reject the encodings used to smuggle traversal past a later check.
 */
export function safeDecodePath(raw: string): string | null {
  if (raw.length > 300 || raw.includes('//') || raw.includes('\\')) return null;
  // Encoded slash, backslash or dot, any case: %2F %5C %2E.
  if (/%(2f|5c|2e)/i.test(raw)) return null;
  let p: string;
  try {
    p = decodeURIComponent(raw);
  } catch {
    return null; // invalid percent-encoding
  }
  if (/[\u0000-\u001F\u007F]/.test(p)) return null;
  if (p.split('/').some((seg) => seg === '.' || seg === '..')) return null;
  return p.normalize('NFC');
}

/**
 * The edge redirects from spec 3.4, done here because Netlify's own rules
 * cannot express all of them cleanly.
 *
 * Returns the target path, or null when the path is already canonical.
 * `www` → bare domain and http → https are handled by Netlify's domain
 * settings, not here.
 */
export function edgeRedirect(path: string): string | null {
  if (path === '/index.html') return '/';
  if (path.length > 1 && path.endsWith('/')) return path.replace(/\/+$/, '') || '/';
  return null;
}

/**
 * 301 to an internal path.
 *
 * The target must start with a single `/` and match a public route, or this
 * answers 404 instead. That is what stops an open redirect: the SEO API's
 * `location` is data from another service, and a compromised or buggy one must
 * not be able to bounce visitors off-site.
 *
 * `Location` is absolute via `new URL`, which also percent-encodes Hindi and
 * other non-ASCII characters — a raw non-ASCII header value throws in Node.
 * Redirects never carry the query string (the CDN cache key ignores it).
 */
function redirectTo(target: string): Res {
  // Any KNOWN route, public or app-only — not public only. Accepting only
  // public routes meant `/messages/` (a trailing slash on an app-only path)
  // was answered with a hard 404 instead of a 301 to `/messages`, because the
  // redirect target could not be validated. The open-redirect guard is the
  // "starts with a single /" check plus "matches a route we actually serve";
  // app-only routes satisfy both.
  const known = !!matchPublicRoute(target) || !!matchAppOnlyRoute(target);
  if (!target.startsWith('/') || target.startsWith('//') || !known) {
    console.warn('seo_bad_redirect', JSON.stringify({ target }));
    return notFound();
  }
  return {
    status: 301,
    headers: { Location: new URL(target, ORIGIN).href, 'Cache-Control': CACHE.redirect },
    body: '',
  };
}

const notFound = (): Res =>
  page(404, genericMeta('noindex'), NOT_AVAILABLE_BODY, null, CACHE.short);

const gone = (): Res => page(410, genericMeta('noindex'), NOT_AVAILABLE_BODY, null, CACHE.short);

/**
 * The API is down and this page is not in the CDN cache.
 *
 * 503 with `Retry-After` tells Google to come back, which costs nothing. The
 * alternative — a 200 with a generic head — would teach Google that the page
 * has no content. A temporary failure must never produce `noindex`.
 */
const unavailable: () => Res = () => ({
  status: 503,
  headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Retry-After': '120',
  },
  body: page(200, genericMeta(null), '', null, CACHE.private).body,
});

// ─── SEO API ─────────────────────────────────────────────────────────────────

type SeoResult =
  | SeoOk<unknown>
  | { status: 301; location: string }
  | { status: 404 }
  | { status: 410 };

/**
 * The SEO API is absent or rejecting us: serve the app, never a 503.
 *
 * Declared above `seoApi` rather than below it. A class is hoisted but sits
 * in the temporal dead zone, so a reference that ran during module
 * evaluation would throw ReferenceError; it only worked because `seoApi` is
 * called per request. Not worth leaving as a trap.
 */
class NotWiredUp extends Error {}

let warnedNoKey = false;

async function seoApi(apiPath: string, timeoutMs = 1500): Promise<SeoResult> {
  const base = process.env.SEO_API_URL;
  const key = process.env.SEO_API_KEY;
  /**
   * NOT a plain Error — that falls through to `unavailable()` and 503s every
   * profile, post, hashtag and tool page.
   *
   * An unset `SEO_API_URL` is the MOST likely real-world state: deploy this
   * function to Netlify before adding the environment variable and every
   * data-backed page starts answering 503 to real people. Caught locally by
   * running `netlify dev` with no env at all, which is exactly that scenario.
   * It is a deployment state, not an outage, so it serves the app.
   */
  if (!base) throw new NotWiredUp('SEO_API_URL is not set');
  if (!key && !warnedNoKey) {
    warnedNoKey = true;
    console.warn('seo_no_api_key: SEO_API_KEY is not set; the SEO API will reject these calls');
  }

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(new URL(apiPath, base).href, {
      headers: { Accept: 'application/json', ...(key ? { 'X-SEO-Key': key } : {}) },
      signal: ac.signal,
    });
    /**
     * 401/403/404 mean the SEO API is NOT WIRED UP — a missing key, or the
     * backend half not deployed yet (its route simply does not exist, so
     * Fastify answers 404; a genuinely missing profile comes back as HTTP 200
     * with `{status: 404}` in the body).
     *
     * That is a deployment state, not an outage, and it must NOT become a 503.
     * Deploying this renderer before the backend would otherwise return 503
     * to real people on every profile, post, hashtag and tool page — the
     * renderer taking the site down for the pages it exists to improve.
     * `NotWiredUp` is handled by serving the app instead.
     */
    if (res.status === 401 || res.status === 403 || res.status === 404) {
      throw new NotWiredUp(`seo api ${res.status}`);
    }
    // Anything else — a 5xx, a timeout — is a real, temporary failure, and
    // those DO deserve a 503 so Google comes back rather than indexing an
    // empty page.
    if (!res.ok) throw new Error(`seo api ${res.status}`);
    return (await res.json()) as SeoResult;
  } finally {
    clearTimeout(timer);
  }
}


/**
 * Real head content for the public pages that have no SEO endpoint.
 *
 * These are fixed pages rather than data-backed ones, so this IS their final
 * meta, not a placeholder. Each gets its own title, description and
 * self-canonical — without which they served the homepage's title and no
 * canonical at all, which is the duplicate-content problem the renderer was
 * built to fix.
 */
const STATIC_PAGE_META: Partial<Record<PublicRoute['kind'], (path: string) => PageMeta>> = {
  videos: () =>
    staticMeta(
      '/videos',
      'Clips — short videos from Indian creators | Lokips',
      'Watch Clips on Lokips: short vertical videos from creators across India. Follow the voices you like and discover new ones.',
    ),
  networkHome: () =>
    staticMeta(
      '/ai-network',
      'Web Network — the AI tools marketplace | Lokips',
      'Web Network is the AI tools marketplace on Lokips. Discover, review and publish AI tools, APIs and services, and find the right one for your project.',
    ),
  opinionsHome: () =>
    staticMeta(
      '/opinions',
      'Opinions — anonymous discussion on L.Topics | Lokips',
      'Opinions on Lokips: say what you think on any L.Topic, anonymously. Every opinion is pseudonymous and never tied to your account.',
    ),
};

/** A `PageMeta` for a fixed page: own title, own description, self-canonical. */
function staticMeta(path: string, title: string, description: string): PageMeta {
  const m = genericMeta('index, follow, max-image-preview:large');
  m.title = title;
  m.description = description;
  m.canonical = `${ORIGIN}${path}`;
  m.og = { ...m.og, 'og:title': title, 'og:description': description, 'og:url': m.canonical };
  m.twitter = { ...m.twitter, 'twitter:title': title, 'twitter:description': description };
  return m;
}

/** Pick the meta builder for a route kind. */
function metaFor(route: PublicRoute, r: SeoOk<unknown>): PageMeta {
  switch (route.kind) {
    case 'home':
    case 'social':
      return homeMeta(r);
    case 'profile':
      return profileMeta(r as SeoOk<never>);
    case 'post':
      return postMeta(r as SeoOk<never>);
    case 'tool':
      return toolMeta(r as SeoOk<never>);
    case 'opinionsTopic':
      return opinionsMeta(r as SeoOk<never>);
    case 'hashtag':
      return hashtagMeta(r as SeoOk<never>);
    case 'trending':
      return trendingMeta(r as SeoOk<never>);
    default:
      return genericMeta(r.robots);
  }
}

// ─── Sitemaps ────────────────────────────────────────────────────────────────

const isSitemapPath = (p: string) => p === '/sitemap.xml' || /^\/sitemaps\/[a-z0-9-]{1,40}\.xml$/.test(p);

/**
 * Proxy a sitemap request to the backend. Never returns HTML for these paths —
 * HTML in a sitemap slot makes Search Console reject the whole submission.
 */
async function sitemap(path: string): Promise<Res> {
  const apiPath =
    path === '/sitemap.xml'
      ? '/api/v1/seo/sitemaps/index.xml'
      : `/api/v1/seo/sitemaps/${path.slice('/sitemaps/'.length)}`;
  const base = process.env.SEO_API_URL;
  const key = process.env.SEO_API_KEY;
  const fail: Res = {
    status: 503,
    headers: { 'Cache-Control': 'no-store', 'Retry-After': '300' },
    body: '',
  };
  if (!base) return fail;

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 10_000); // sitemaps are generated on request
  try {
    const res = await fetch(new URL(apiPath, base).href, {
      headers: key ? { 'X-SEO-Key': key } : {},
      signal: ac.signal,
    });
    if (res.status === 404) {
      return { status: 404, headers: { 'Cache-Control': CACHE.short }, body: '' };
    }
    if (!res.ok) return fail;
    // Today's posts file changes all day, so it gets a shorter CDN life.
    const cache = /posts-\d{4}-\d{2}-\d{2}/.test(path)
      ? 'public, max-age=0, s-maxage=900'
      : CACHE.sitemap;
    return {
      status: 200,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': cache },
      body: await res.text(),
    };
  } catch {
    return fail;
  } finally {
    clearTimeout(timer);
  }
}

// ─── Entry point ─────────────────────────────────────────────────────────────

/** Testable core: path in, response out. */
export async function render(rawPath: string): Promise<Res> {
  const path = safeDecodePath(rawPath);
  if (path === null) return notFound();

  const edge = edgeRedirect(path);
  if (edge) return redirectTo(edge);

  if (isSitemapPath(path)) return sitemap(path);

  const appOnly = matchAppOnlyRoute(path);
  const hit = matchPublicRoute(path);

  // App-only wins, as the comment always claimed. The old condition was
  // `appOnly && !hit`, which did the OPPOSITE — a path in both lists fell
  // through to the public branch. App-only is the deliberate "do not index"
  // decision, so it has to take precedence over an accidental public match.
  if (appOnly) {
    return page(200, genericMeta(appOnly.robots), '', null, CACHE.private);
  }
  if (!hit) return notFound();

  const { route, m } = hit;

  /**
   * A public route whose SEO endpoint is not built yet.
   *
   * This used to serve `genericMeta(null)` with an EMPTY body — the literal
   * title "Lokips", the homepage description, no canonical and no content. And
   * because `usePageMeta` deliberately no-ops on the first page load, the
   * client never corrected it. So `/videos`, `/ai-network` and `/opinions`
   * were homepage look-alikes: precisely the problem this renderer exists to
   * remove, reintroduced three pages at a time.
   *
   * Static per-page meta is not a stopgap for these three — they are fixed
   * pages, not data-backed ones, so a hand-written title, description and
   * self-canonical is the CORRECT final answer for them. Only their body
   * content needs an endpoint later.
   */
  if (!route.api) {
    const fixed = STATIC_PAGE_META[route.kind];
    if (fixed) {
      return page(200, fixed(path), '', null, CACHE.page);
    }
    return page(200, genericMeta(null), '', null, CACHE.private);
  }

  let r: SeoResult;
  try {
    r = await seoApi(route.api(m));
  } catch (err) {
    console.warn('seo_render_fallback', JSON.stringify({ kind: route.kind, err: String(err) }));
    // The homepage has real copy in the template, so it can still be useful.
    if (route.kind === 'home' || route.kind === 'social') {
      return page(200, homeMeta(null), HOME_BODY, null, CACHE.homeFallback);
    }
    /**
     * Not wired up yet: serve the working app with a generic head and NO
     * canonical, exactly as the site behaved before this renderer existed —
     * minus the wrong homepage canonical, which is an improvement, not a
     * regression. A 503 here would be the renderer taking the site down.
     *
     * `private, no-cache` so the first real page is served the moment the
     * backend appears, instead of a CDN holding this for five minutes.
     */
    if (err instanceof NotWiredUp) {
      return page(200, genericMeta(null), '', null, CACHE.private);
    }
    return unavailable();
  }

  if (r.status === 301) return redirectTo(r.location);
  if (r.status === 404) return notFound();
  if (r.status === 410) return gone();

  if (r.canonicalPath.normalize('NFC') !== path) return redirectTo(r.canonicalPath);

  const meta = metaFor(route, r);
  const body = renderBody(route.kind, r, { HOME_BODY });
  // Only on a real 200: the app must not try to render from a 404 or a 503.
  const preload = { robots: r.robots, canonicalPath: r.canonicalPath, data: r.data };
  return page(200, meta, body, preload, CACHE.page);
}

export default async function handler(req: Request, _context: Context): Promise<Response> {
  const url = new URL(req.url);
  let res: Res;
  try {
    res = await render(url.pathname);
  } catch (err) {
    // Never 500 a page request: that drops it from the index. Serve the app.
    console.error('seo_render_error', JSON.stringify({ path: url.pathname, err: String(err) }));
    res = {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: template,
    };
  }
  return new Response(res.body, { status: res.status, headers: res.headers });
}

/**
 * Everything except real files and the app's own asset paths.
 *
 * `excludedPath` keeps `/assets/*`, `/.well-known/*` and dotted files on the
 * static origin, so a missing asset 404s honestly instead of being answered
 * with HTML (spec section 5.3).
 */
export const config: Config = {
  path: '/*',
  excludedPath: [
    '/assets/*',
    '/.well-known/*',
    '/robots.txt',
    '/favicon.ico',
    '/favicon-new.jpg',
    '/lokips-logo.jpg',
    '/placeholder.svg',
    '/manifest.json',
    '/demo/*',
  ],
};

/** Exported for tests. */
export const __test = { CACHE, HOME_BODY, NOT_AVAILABLE_BODY, isSitemapPath, escapeHtml, truncate };
