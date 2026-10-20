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

export const HOME_TITLE = 'Microblogging, Clips & AI Tools in India | Lokips';

export const HOME_DESCRIPTION =
  "Lokips is a microblogging and AI platform. Post, watch clips, connect and discuss what's happening around us, plus Web Network, an AI tools marketplace. Join today.";

export const OG_IMAGE = `${SITE}/lokips-logo.jpg`;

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
