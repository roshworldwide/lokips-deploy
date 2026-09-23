import { next } from '@vercel/functions';
import { isBot } from './lib/og/bots.js';
import { fetchProfile, fetchPost, fetchTool, fetchClub, type OgEntity } from './lib/og/api.js';
import { renderMetaHtml } from './lib/og/meta-html.js';
import {
  detectPhone,
  phoneDestination,
  FORCE_DESKTOP_PARAM,
  FORCE_DESKTOP_KEY,
} from './lib/mobile/device.js';

/**
 * Serves real per-page metadata to link-preview crawlers (WhatsApp, iMessage
 * via Facebook's crawler infra, Twitter/X, LinkedIn, Slack, Discord, …) for
 * every shareable Lokips URL, so a pasted profile/post/tool/club link shows
 * that entity's name/description/image instead of the generic static
 * "Lokips - Web Network Social Platform" card from index.html.
 *
 * Runs at the edge, before the SPA is served. Real browsers are untouched —
 * only requests whose User-Agent matches a known crawler get the
 * server-rendered meta document; see lib/og/bots.ts for why this has to be
 * UA-based rather than routing on the URL alone (the app is a HashRouter,
 * so it can't render per-URL server-side).
 */
// No `matcher` here on purpose. path-to-regexp (what Vercel's matcher config
// compiles through) reliably supports a static prefix glued directly to a
// dynamic segment for things like "/profile/:rest*", but "/@:rest*" glues
// the literal "@" onto the param with no "/" between them at all — the same
// shape that silently doesn't work in React Router v6's matcher (see
// src/components/HandleRedirects.tsx), and it isn't worth shipping unverified
// against production traffic. isBot() below is a synchronous, no-I/O check
// that returns immediately for the ~99.9% of requests from real browsers, so
// running on every request costs effectively nothing.
export const config = { runtime: 'edge' };

type Resolved = { entity: OgEntity | null; imagePath: string };

async function resolve(pathname: string): Promise<Resolved | null> {
  let m: RegExpMatchArray | null;

  if ((m = pathname.match(/^\/@([^/]+)\/?$/))) {
    const username = decodeURIComponent(m[1]);
    return { entity: await fetchProfile(username), imagePath: `/api/og/profile?u=${encodeURIComponent(username)}` };
  }
  if ((m = pathname.match(/^\/profile\/([^/]+)\/?$/)) || (m = pathname.match(/^\/u\/([^/]+)\/?$/))) {
    const username = decodeURIComponent(m[1]);
    return { entity: await fetchProfile(username), imagePath: `/api/og/profile?u=${encodeURIComponent(username)}` };
  }
  if ((m = pathname.match(/^\/post\/([^/]+)\/?$/))) {
    const id = decodeURIComponent(m[1]);
    return { entity: await fetchPost(id), imagePath: `/api/og/post?id=${encodeURIComponent(id)}` };
  }
  if ((m = pathname.match(/^\/tool\/([^/]+)\/?$/))) {
    const id = decodeURIComponent(m[1]);
    return { entity: await fetchTool(id), imagePath: `/api/og/tool?id=${encodeURIComponent(id)}` };
  }
  if ((m = pathname.match(/^\/club\/([^/]+)\/?$/))) {
    const id = decodeURIComponent(m[1]);
    return { entity: await fetchClub(id), imagePath: `/api/og/club?id=${encodeURIComponent(id)}` };
  }
  return null;
}

const NOT_FOUND_FALLBACK: OgEntity = {
  kind: 'profile',
  title: 'Lokips',
  description: 'The web network for builders — discover people, tools, and projects.',
  image: null,
};

/**
 * Phones don't get the web app — they get the native app instead (Android →
 * download.lokips.com, iOS → App Store). Only top-level document requests
 * are redirected: API calls, assets and sub-resources must pass through
 * untouched, and crawlers are handled before this runs so link previews keep
 * working when someone shares a Lokips URL in a mobile chat app.
 */
function phoneRedirect(request: Request, url: URL): Response | null {
  if (url.pathname.startsWith('/api/')) return null;

  const dest = request.headers.get('sec-fetch-dest');
  const isDocument = dest
    ? dest === 'document'
    : (request.headers.get('accept') || '').includes('text/html');
  if (!isDocument) return null;

  // Escape hatch: `?desktop=1` once, remembered by cookie thereafter.
  if (url.searchParams.get(FORCE_DESKTOP_PARAM) === '1') {
    const response = next();
    response.headers.append(
      'set-cookie',
      `${FORCE_DESKTOP_KEY}=1; Path=/; Max-Age=31536000; SameSite=Lax; Secure`,
    );
    return response;
  }
  if ((request.headers.get('cookie') || '').includes(`${FORCE_DESKTOP_KEY}=1`)) return null;

  const platform = detectPhone(request.headers.get('user-agent'));
  if (!platform) return null;

  return new Response(null, {
    status: 302,
    headers: {
      location: phoneDestination(platform),
      // Per-UA decision — never let a CDN or browser cache it for everyone.
      'cache-control': 'no-store',
      vary: 'user-agent',
    },
  });
}

export default async function middleware(request: Request) {
  const url = new URL(request.url);

  if (!isBot(request.headers.get('user-agent'))) {
    return phoneRedirect(request, url) ?? next();
  }

  const resolved = await resolve(url.pathname);
  if (!resolved) return next();

  const canonicalUrl = `${url.origin}${url.pathname}`;
  const imageUrl = `${url.origin}${resolved.imagePath}`;
  const html = renderMetaHtml(resolved.entity ?? NOT_FOUND_FALLBACK, canonicalUrl, imageUrl);

  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=300, s-maxage=3600',
    },
  });
}
