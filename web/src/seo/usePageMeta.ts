import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { escapeHtml } from './escape';

/**
 * Keeps the document head right during in-app navigation.
 *
 * Spec: `Lokips_SEO_Implementation.md` sections 9.4 and 9.5.
 *
 * ## The one rule that matters: the first page load changes nothing
 *
 * The renderer already put the correct title, description, canonical and robots
 * in the first HTML response. Overwriting them from the client would, at best,
 * churn; at worst it would replace a correct per-page head with a generic one
 * for any crawler that reads the rendered DOM — which Google does.
 *
 * So this hook sits out the landing page and only acts once the visitor has
 * navigated inside the app, where there is no server response to respect.
 *
 * ## What it will not do
 *
 *  - **It never invents a canonical.** The previous implementation defaulted to
 *    `window.location.origin + pathname`, which is the exact bug this whole
 *    project exists to fix: it writes a self-canonical onto pages the renderer
 *    deliberately gave none (app-only routes, 404s), and onto non-canonical
 *    casings like `/profile/Bapu`. A canonical is set only when the caller
 *    passes one.
 *  - **It never touches the robots tag**, except `markNotFound()` below. The
 *    renderer decides indexability; a client-side guess that disagrees is worse
 *    than silence.
 *  - **It does not add a head library.** There isn't one in this app and the
 *    spec says not to introduce one.
 */

/**
 * The path the server rendered. Captured at module load, before React mounts,
 * so it is the real landing path even after the app starts navigating.
 */
const INITIAL_PATH = typeof window === 'undefined' ? '' : window.location.pathname;

/**
 * Whether the server's head is still the one in the document.
 *
 * Flipped the first time any page would have applied meta. After that every
 * call applies, including a later return to the landing path — by then the head
 * belongs to whatever page the visitor navigated through.
 */
let serverHeadIntact = true;

/** Reset between tests. */
export function __resetPageMeta(): void {
  serverHeadIntact = true;
}

export type PageMetaInput = {
  /** Full `<title>`. Passed through as-is — no " | Lokips" is appended. */
  title?: string;
  description?: string;
  /**
   * Absolute canonical URL, or null/undefined to leave the existing tag alone.
   * Never derived from the current URL — see the note above.
   */
  canonical?: string | null;
  /** Absolute https image for og/twitter. */
  image?: string | null;
};

function setMeta(selector: string, attr: 'name' | 'property', key: string, content: string): void {
  let el = document.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(href: string): void {
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

/** Apply a head update immediately, outside React. Exported for tests. */
export function applyPageMeta(m: PageMetaInput): void {
  if (m.title) document.title = m.title;
  if (m.description) {
    setMeta('meta[name="description"]', 'name', 'description', m.description);
    setMeta('meta[property="og:description"]', 'property', 'og:description', m.description);
    setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', m.description);
  }
  if (m.title) {
    setMeta('meta[property="og:title"]', 'property', 'og:title', m.title);
    setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', m.title);
  }
  // Only when given. og:url must equal the canonical, so they move together or
  // not at all.
  if (m.canonical) {
    setCanonical(m.canonical);
    setMeta('meta[property="og:url"]', 'property', 'og:url', m.canonical);
  }
  if (m.image) {
    setMeta('meta[property="og:image"]', 'property', 'og:image', m.image);
    setMeta('meta[name="twitter:image"]', 'name', 'twitter:image', m.image);
  }
}

/**
 * Add `noindex` for a "this isn't available" view reached by in-app
 * navigation (section 9.5).
 *
 * The server already answers 404 or 410 for a direct load; this covers the
 * case where the app discovers the same thing after a client-side navigation,
 * so a crawler rendering the app does not index an error page. It also drops a
 * stale canonical, which would otherwise still point at the page that failed
 * to load.
 */
export function markNotFound(): void {
  setMeta('meta[name="robots"]', 'name', 'robots', 'noindex');
  document.querySelector('link[rel="canonical"]')?.remove();
  document.querySelector('meta[property="og:url"]')?.remove();
}

/**
 * Remove a `noindex` this module added, when a page recovers.
 *
 * Only safe because the renderer never emits `noindex` on a 200 page that the
 * app can navigate to and succeed on; if that changes, this must learn to tell
 * its own tag from the server's.
 */
export function clearNotFound(): void {
  const el = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
  if (el?.getAttribute('content') === 'noindex') el.remove();
}

/**
 * Call from a public page with its own title and description.
 *
 * Does nothing on the first page load. Pass `null`/`undefined` for anything
 * not yet loaded and it is skipped, so a page can call this once with
 * whatever it has.
 */
export function usePageMeta(input: PageMetaInput): void {
  const location = useLocation();
  const { title, description, canonical, image } = input;

  useEffect(() => {
    // The landing page's head is the server's. Leave it exactly as it is.
    if (serverHeadIntact && location.pathname === INITIAL_PATH) {
      serverHeadIntact = false;
      return;
    }
    serverHeadIntact = false;
    applyPageMeta({ title, description, canonical, image });
  }, [location.pathname, title, description, canonical, image]);
}

/**
 * Build a plain-text title the same way everywhere.
 *
 * Kept here rather than in `meta.ts` because it takes already-escaped display
 * strings from components, whereas `meta.ts` builds from API payloads. The
 * escaping is a safety net: `document.title` is text, not HTML, so it cannot
 * execute — but a component may pass this into an attribute.
 */
export function titleOf(parts: (string | null | undefined)[], suffix = 'Lokips'): string {
  const head = parts.filter((p) => p && p.trim()).join(' ');
  return head ? `${head} · ${suffix}` : suffix;
}

/** Escape a value a component wants to put in a meta attribute. */
export const metaSafe = escapeHtml;
