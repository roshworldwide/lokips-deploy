import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  allKnownPaths,
  APP_ONLY_ROUTES,
  matchAppOnlyRoute,
  matchPublicRoute,
  PUBLIC_ROUTES,
} from './routes';
import { ROUTE_PATHS } from '@/lib/index';

describe('public route matching', () => {
  it('matches the home page', () => {
    expect(matchPublicRoute('/')?.route.kind).toBe('home');
  });

  it('matches a real handle', () => {
    const hit = matchPublicRoute('/profile/bapu');
    expect(hit?.route.kind).toBe('profile');
    expect(hit?.m[1]).toBe('bapu');
  });

  it('rejects handles the app could never create', () => {
    // The rule is /^[a-z][a-z0-9_]{2,19}$/ — these must 404 at the edge rather
    // than cost an SEO API call.
    for (const bad of [
      '/profile/ab', // too short
      '/profile/john.doe', // dot
      '/profile/1bapu', // leading digit
      '/profile/' + 'a'.repeat(21), // too long
      '/profile/bapu/', // trailing slash
      '/profile/bapu/extra',
    ]) {
      expect(matchPublicRoute(bad), bad).toBeNull();
    }
  });

  it('matches a mixed-case handle so the API can 301 it', () => {
    // Handles are stored lowercase, so /profile/Bapu is NOT canonical - but it
    // is shared in the wild. A lowercase-only pattern meant the route did not
    // match at all, the renderer answered 404, and the SEO API's
    // casing-canonicalisation never ran. Matching it is what lets the API
    // redirect to /profile/bapu.
    const hit = matchPublicRoute('/profile/Bapu');
    expect(hit?.route.kind).toBe('profile');
    expect(hit?.m[1]).toBe('Bapu');
  });

  it('matches a hashtag, including a Devanagari one', () => {
    // linkify points every #tag at this route, so it has to resolve or the
    // whole site emits dead internal links.
    expect(matchPublicRoute('/hashtag/cricket')?.route.kind).toBe('hashtag');
    expect(matchPublicRoute(`/hashtag/${'भारत'}`)?.route.kind).toBe('hashtag');
    // Not a tag: a slash or a space ends the segment.
    expect(matchPublicRoute('/hashtag/a/b')).toBeNull();
    expect(matchPublicRoute('/hashtag/')).toBeNull();
  });

  it('matches a post and builds its API path', () => {
    const hit = matchPublicRoute('/post/abc123');
    expect(hit?.route.kind).toBe('post');
    expect(hit?.route.api?.(hit!.m)).toBe('/api/v1/seo/post/abc123');
  });

  it('percent-encodes the API path parameter', () => {
    // Defence in depth: the regex already excludes these, but the builder must
    // not be the weak link if a pattern is ever widened.
    const hit = matchPublicRoute('/profile/bapu');
    expect(hit?.route.api?.(['', 'a/b'] as unknown as RegExpMatchArray)).toBe(
      '/api/v1/seo/profile/a%2Fb',
    );
  });

  it('does not match a reply thread as a post', () => {
    expect(matchPublicRoute('/post/abc/thread/def')).toBeNull();
  });

  it('matches an Opinions topic by slug alone', () => {
    const hit = matchPublicRoute('/opinions/cricket');
    expect(hit?.route.kind).toBe('opinionsTopic');
    expect(hit?.m[1]).toBe('cricket');
  });

  it('does not treat the Opinions sub-screens as topics', () => {
    // Slugs are letters and digits only, so a hyphenated name cannot collide.
    expect(matchPublicRoute('/opinions/my-opinions')).toBeNull();
    expect(matchPublicRoute('/opinions/new-topic')).toBeNull();
  });

  it('uses the app paths, not the spec sketch paths', () => {
    expect(matchPublicRoute('/ai-network')?.route.kind).toBe('networkHome');
    expect(matchPublicRoute('/tool/abc')?.route.kind).toBe('tool');
    // The spec's illustrative URLs do not exist here.
    expect(matchPublicRoute('/web-network')).toBeNull();
    expect(matchPublicRoute('/tools/some-slug')).toBeNull();
  });

  it('has no route that is public and app-only at once', () => {
    for (const r of PUBLIC_ROUTES) {
      const sample = r.path
        .replace(':username', 'bapu')
        .replace(':handle', 'bapu')
        .replace(':postId', 'abc123')
        .replace(':id', 'abc123')
        .replace(':slug', 'cricket');
      if (!sample.includes(':')) {
        expect(matchAppOnlyRoute(sample), sample).toBeNull();
      }
    }
  });
});

describe('app-only routes', () => {
  it('marks the per-account pages noindex', () => {
    for (const p of ['/messages', '/notifications', '/settings', '/saved', '/dashboard']) {
      expect(matchAppOnlyRoute(p)?.robots, p).toContain('noindex');
    }
  });

  it('marks a reply-as-thread noindex so it cannot duplicate the post page', () => {
    expect(matchAppOnlyRoute('/post/abc/thread/def')?.robots).toBe('noindex, follow');
  });

  it('gives every entry a robots value containing noindex', () => {
    for (const r of APP_ONLY_ROUTES) {
      expect(r.robots, r.path).toMatch(/^noindex, (follow|nofollow)$/);
    }
  });
});

/**
 * The cross-check the spec asks for (section 5.3): a route in the app that is
 * missing from `routes.ts` would be answered 404 by the renderer, so this test
 * fails rather than letting a real page go unservable to crawlers.
 *
 * It reads `App.tsx` as text because the route table is JSX inside a lazily
 * loaded component tree — importing it would pull in the whole app.
 */
describe('routes.ts covers App.tsx', () => {
  const appSource = readFileSync(join(__dirname, 'App.tsx'), 'utf8');

  /** Resolve a `ROUTE_PATHS.X` reference to its literal path. */
  const resolve = (raw: string): string | null => {
    const konst = raw.match(/^ROUTE_PATHS\.([A-Z_]+)$/);
    if (konst) return (ROUTE_PATHS as Record<string, string>)[konst[1]!] ?? null;
    const tmpl = raw.match(/^`\$\{ROUTE_PATHS\.([A-Z_]+)\}(.*)`$/);
    if (tmpl) {
      const base = (ROUTE_PATHS as Record<string, string>)[tmpl[1]!];
      return base ? base + tmpl[2] : null;
    }
    const lit = raw.match(/^"(.*)"$/) ?? raw.match(/^'(.*)'$/);
    return lit ? lit[1]! : null;
  };

  const routerPaths = [...appSource.matchAll(/<Route\s+path=(?:\{([^}]+)\}|("[^"]*"))/g)]
    .map((m) => resolve((m[1] ?? m[2] ?? '').trim()))
    .filter((p): p is string => !!p)
    // `*` is the 404 catch-all and `/:handle` is the @handle redirect, which is
    // a dynamic single segment that cannot be enumerated.
    .filter((p) => p !== '*' && p !== '/:handle')
    // Opinions is one route with four screens (`/opinions/*`); its individual
    // screens are listed separately in routes.ts.
    .filter((p) => p !== `${ROUTE_PATHS.OPINIONS}/*`);

  it('found the route table', () => {
    expect(routerPaths.length).toBeGreaterThan(20);
  });

  it('lists every path App.tsx routes', () => {
    const known = new Set(allKnownPaths());
    // routes.ts uses the real param names; App.tsx sometimes differs
    // (`:username` vs `:handle`), so compare on a normalised shape.
    const norm = (p: string) => p.replace(/:[A-Za-z]+/g, ':p');
    const knownNorm = new Set([...known].map(norm));
    const missing = routerPaths.filter((p) => !known.has(p) && !knownNorm.has(norm(p)));
    expect(missing, `add these to src/routes.ts: ${missing.join(', ')}`).toEqual([]);
  });
});
