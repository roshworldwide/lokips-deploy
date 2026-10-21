import { usePageMeta } from '@/seo/usePageMeta';

interface SEOProps {
  /** Page name. " | Lokips" is appended, as the existing call sites expect. */
  title: string;
  description: string;
  /**
   * Ignored. Kept so the 16 existing call sites still compile.
   *
   * `<meta name="keywords">` has had no effect on Google since 2009 and is a
   * mild negative signal on some engines. Removing the prop from every caller
   * would be churn for nothing, so it is accepted and dropped here.
   */
  keywords?: string;
  /** Absolute https URL. A relative path is ignored — see below. */
  ogImage?: string;
  /** Absolute canonical URL. Omit it and no canonical is written. */
  canonical?: string;
}

/**
 * Per-page head for in-app navigation.
 *
 * **This used to fight the renderer.** The previous implementation ran on
 * mount — including the first page load — and:
 *
 *  - overwrote the server's correct per-page title and description with a
 *    generic one, which any crawler rendering the DOM would then read;
 *  - wrote `<link rel="canonical">` defaulting to
 *    `window.location.origin + pathname`, which put a self-canonical on
 *    app-only routes and 404s where the renderer deliberately emits none, and
 *    on non-canonical casings such as `/profile/Bapu`. That is the same class
 *    of bug as the hard-coded homepage canonical this project started by
 *    deleting;
 *  - rewrote `document.title` three times through `setTimeout` and called
 *    `history.replaceState` for no reason.
 *
 * It is now a thin wrapper over `usePageMeta`, which does nothing on the first
 * page load and never invents a canonical. The props are unchanged so no call
 * site needed editing.
 *
 * For a new public page, prefer `usePageMeta` directly with the builders in
 * `seo/meta.ts`, so the client and the renderer produce identical values.
 */
export function SEO({ title, description, ogImage, canonical }: SEOProps): null {
  usePageMeta({
    title: `${title} | Lokips`,
    description,
    canonical: canonical ?? null,
    // A relative og:image is useless to a crawler — it resolves against the
    // crawler's own base, not ours — so only absolute https URLs are passed on.
    image: ogImage && /^https:\/\//.test(ogImage) ? ogImage : null,
  });
  return null;
}
