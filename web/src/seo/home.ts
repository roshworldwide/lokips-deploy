/**
 * The home page's head constants and landing copy.
 *
 * Spec section 5.5: the head inside `index.html`'s `<!--seo-head-->` markers
 * and `homeMeta()` are built from the same constants here, so the static
 * template and the rendered home page can never drift apart.
 *
 * `scripts/check-seo-template.mjs` asserts at build time that the title and
 * description in `index.html` still match these values.
 */

export const SITE = 'https://lokips.com';

export const HOME_TITLE = 'Microblogging, Clips & AI tools marketplace | Lokips';

export const HOME_DESCRIPTION =
  "Lokips is a microblogging and AI platform. Post, watch clips, connect and discuss what's happening around us, plus Web Network, an AI tools marketplace. Join today.";

export const OG_IMAGE = `${SITE}/lokips-logo.jpg`;

/**
 * `/invite/:code`'s head.
 *
 * An invite link is the one URL people paste into WhatsApp, and until now the
 * path was not in `routes.ts` at all — so the renderer answered 404 and every
 * shared invite previewed as nothing. It is `noindex` (a code is not ours to
 * publish), but a crawler fetching it for a preview still needs a title and a
 * description, so they live here beside the home ones rather than falling back
 * to the bare "Lokips" every app-only route gets.
 */
export const INVITE_TITLE = HOME_TITLE;

export const INVITE_DESCRIPTION =
  "You have been invited to Lokips. Post, watch clips, connect and discuss what's happening around us, plus Web Network, an AI tools marketplace. Open the link to join.";

/** `og:locale`. Lokips is an India-first product (spec section 6). */
export const OG_LOCALE = 'en_IN';

export const APP_STORE_URL = 'https://apps.apple.com/in/app/lokips/id6795841896';
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.lokips.app';
export const ABOUT_URL = 'https://about.lokips.com/';

/**
 * `sameAs` for the Organization entity.
 *
 * Add the official X, Instagram, LinkedIn and YouTube accounts here when they
 * are confirmed (spec section 6.1 calls this `SEO_ORG_SAME_AS`). Only add
 * accounts that genuinely belong to Lokips — a wrong `sameAs` merges the
 * entity with someone else's in Google's knowledge graph.
 */
export const ORG_SAME_AS: readonly string[] = [APP_STORE_URL, PLAY_STORE_URL, ABOUT_URL];

/**
 * The official X handle for `twitter:site`, or null.
 *
 * Spec section 6: omit the tag entirely rather than guess — a wrong handle
 * attributes every shared Lokips link to someone else's account.
 */
export const TWITTER_SITE: string | null = null;

export const ORG_LEGAL_NAME = 'Lenn Chartered Private Limited';

/**
 * The homepage's readable body, for the first HTML response.
 *
 * It lives here, not in `index.html`, and that is the point. It used to be the
 * `#root` placeholder, which meant it flashed on screen on EVERY page load for
 * as long as the bundle took to parse — someone opening a profile saw a
 * product pitch first. `index.html` now holds a neutral loader, and this copy
 * is injected by the renderer for `/` ALONE, where a description of the
 * product is the right content rather than an interruption.
 *
 * Kept in sync with nothing: this IS the source. The renderer appends the
 * trending-hashtag and category links to it (`homeBody` in
 * `render-body.mjs`), so a crawler can walk from the homepage to the hubs.
 */
export const HOME_SEO_BODY = `<main class="lk-seo">
  <img src="${OG_IMAGE}" alt="Lokips" width="72" height="72" style="border-radius:50%">
  <h1>Lokips</h1>
  <p>A microblogging and AI platform: post, watch clips, connect and discuss
     what's happening around us.</p>
  <ul>
    <li><strong>Post</strong> — share your thoughts, follow creators and see what is trending in India.</li>
    <li><strong>Clips</strong> — watch short videos from creators you follow and new voices.</li>
    <li><strong>Connect &amp; discuss</strong> — talk about what is happening around us.</li>
    <li><strong>Web Network</strong> — Lokips' integrated AI platform: an AI tools marketplace to discover, review and publish AI tools.</li>
  </ul>
  <p><strong>Join Lokips today</strong> and be part of India's leading social media platform.</p>
  <p><a href="${APP_STORE_URL}">Download on the App Store</a> ·
     <a href="${PLAY_STORE_URL}">Get it on Google Play</a></p>
  <p><a href="${ABOUT_URL}">About Lokips</a> ·
     <a href="${ABOUT_URL}terms">Terms</a> ·
     <a href="${ABOUT_URL}privacy">Privacy</a></p>
</main>`;
