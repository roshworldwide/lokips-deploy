/**
 * Reads the data the renderer embedded in the page.
 *
 * Spec: `Lokips_SEO_Implementation.md` section 5.8.
 *
 * The renderer already fetched this page's public data from the SEO API to
 * build the head and body. Rather than have the app fetch the same thing again
 * a moment later, it writes it into
 * `<script id="lokips-preload" type="application/json">`. The app reads it
 * once, renders the first screen from it, and removes the element.
 *
 * Only present on a real 200 page: never on a 404, 410, 503 or an app-only
 * route, so `readPreload()` returning null is the normal case for most of the
 * app and for every client-side navigation.
 */

export type Preload<T = unknown> = {
  robots: string;
  canonicalPath: string;
  data: T;
};

/** The element id the renderer writes. */
const EL_ID = 'lokips-preload';

/**
 * Consumed once per page load.
 *
 * Cached rather than re-read because the element is removed on first read: a
 * second caller would otherwise see null and refetch, which is the thing this
 * exists to avoid.
 */
let cached: Preload | null | undefined;

/**
 * The renderer's payload for the page that was loaded, or null.
 *
 * Returns null — never throws — for every failure mode: no element (a
 * client-side navigation, or a 404 page), malformed JSON, or a payload that is
 * not the expected shape. A bad preload must degrade to a normal fetch, never
 * break the page.
 */
export function readPreload<T = unknown>(): Preload<T> | null {
  if (cached !== undefined) return cached as Preload<T> | null;
  cached = null;

  if (typeof document === 'undefined') return null;
  const el = document.getElementById(EL_ID);
  if (!el) return null;

  try {
    const parsed: unknown = JSON.parse(el.textContent ?? '');
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as Preload).canonicalPath === 'string' &&
      'data' in parsed
    ) {
      cached = parsed as Preload;
    }
  } catch {
    // Malformed: fall through to null and let the app fetch normally.
  } finally {
    // Remove it either way. It is a one-shot handoff, and leaving a blob of
    // JSON in the DOM means every later reader has to wonder if it is stale.
    el.remove();
  }

  return cached as Preload<T> | null;
}

/**
 * The preload for a specific path, or null.
 *
 * Guards against a page reading a payload meant for a different URL — which
 * would happen if a component mounted after an in-app navigation and the
 * element had not been consumed yet. Compare NFC-normalised, because the
 * renderer normalises its `canonicalPath` and a Devanagari path can arrive
 * decomposed.
 */
export function readPreloadFor<T = unknown>(pathname: string): Preload<T> | null {
  const p = readPreload<T>();
  if (!p) return null;
  return p.canonicalPath.normalize('NFC') === pathname.normalize('NFC') ? p : null;
}

/** Reset between tests. */
export function __resetPreload(): void {
  cached = undefined;
}
