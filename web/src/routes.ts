/**
 * The one list of app routes, shared by the page renderer and the app.
 *
 * Spec: `Lokips_SEO_Implementation.md` section 5.3.
 *
 * The renderer matches an incoming path against `PUBLIC_ROUTES` to decide
 * which SEO API call and which page template to use; anything matching
 * `APP_ONLY_ROUTES` gets a generic head with that route's robots value, and
 * anything matching neither is a 404. **A real page missing from this file
 * returns 404 to crawlers**, which is why `routes.test.ts` fails if `App.tsx`
 * has a path that isn't here.
 *
 * ## Paths are the app's, not the spec's
 *
 * Section 3.1 says to keep a path the app already has and only add new ones
 * where none exists. Three of the spec's illustrative URLs do not match this
 * app, and the app wins:
 *
 * | Spec           | This app        | Why |
 * |----------------|-----------------|-----|
 * | `/web-network` | `/ai-network`   | `ROUTE_PATHS.AI_NETWORK`; `/marketplace` already 301s to it |
 * | `/tools/:slug` | `/tool/:id`     | `ROUTE_PATHS.TOOL_DETAIL`; tools are addressed by id, and there is no slug column yet |
 * | `/clip/:id`    | `/post/:postId` | Clips ARE posts. Section 3.1 allows this: serve the clip template when the post is a clip |
 *
 * `/hashtag/:tag` and `/trending` have NO app route yet, so they are listed
 * under `PLANNED_ROUTES` rather than `PUBLIC_ROUTES`. Listing a route the app
 * cannot render would make the renderer serve good HTML that the app then
 * replaces with a 404 — worse than not being indexed.
 */

import { ROUTE_PATHS } from '@/lib/index';
import { INVITE_DESCRIPTION, INVITE_TITLE } from '@/seo/home';

const enc = encodeURIComponent;

/**
 * The real handle rule, from `usernameRegex` in
 * `backend/src/routes/auth.routes.ts`: `/^[a-z][a-z0-9_]{2,19}$/`.
 *
 * Lowercase only, must start with a letter, 3–20 characters, underscores but
 * **no dots**. The spec sketch's `[A-Za-z0-9_.]{1,30}` is wrong for this app:
 * it would accept `/profile/a`, `/profile/John.Doe` and a 30-character handle,
 * none of which can exist, so the renderer would call the SEO API for them
 * instead of answering 404 at the edge.
 *
 * Because dots are impossible, the section 5.1.1 worry about a handle like
 * `john.doe` being mistaken for a file does not apply here.
 */
const HANDLE = '[a-z][a-z0-9_]{2,19}';

/**
 * The same rule, case-insensitively, for MATCHING a request.
 *
 * Handles are stored lowercase, so `/profile/bapu` is canonical — but
 * `/profile/Bapu` is shared in the wild, and a lowercase-only pattern meant
 * the route simply did not match, so the renderer answered 404 and the SEO
 * API's casing-canonicalisation never ran. Matching both cases lets the API
 * return its 301 to the lowercase form, which is the whole point of having
 * that code.
 */
const HANDLE_ANY_CASE = '[A-Za-z][A-Za-z0-9_]{2,19}';

/** Post and tool ids as `lib/paginate.ts` makes them. */
const ID = '[A-Za-z0-9_-]{1,64}';

export type PublicRouteKind =
  | 'home'
  | 'social'
  | 'profile'
  | 'post'
  | 'videos'
  | 'networkHome'
  | 'tool'
  | 'hashtag'
  | 'trending';

export type PublicRoute = {
  kind: PublicRouteKind;
  /** The React Router pattern, for cross-checking against `App.tsx`. */
  path: string;
  re: RegExp;
  /** SEO API path for this request, or null where the API has no endpoint yet. */
  api: ((m: RegExpMatchArray) => string) | null;
};

/**
 * Routes a crawler may index, each with the SEO API call that feeds its
 * template.
 *
 * `api: null` marks a route that is publicly reachable but has no SEO endpoint
 * built yet (section 10.3 is Part A). The renderer treats those as app-only
 * until the endpoint lands, so they get a generic head rather than a wrong one.
 */
export const PUBLIC_ROUTES: readonly PublicRoute[] = [
  { kind: 'home', path: ROUTE_PATHS.HOME, re: /^\/$/, api: () => '/api/v1/seo/home' },
  /**
   * `/social` renders the same `Social` page as `/`, which is duplicate
   * content.
   *
   * **It 301s to `/`.** `/api/v1/seo/home` answers `canonicalPath: '/'` for
   * both, and the renderer redirects whenever the requested path differs from
   * the canonical one — so a direct load of `/social` never renders, and the
   * `social` branches of `metaFor` / `renderBody` are unreachable.
   *
   * That is the better outcome and is left as is: a 301 consolidates the two
   * URLs outright, where a self-rendering page plus a cross-canonical only
   * asks Google to do the same thing and hopes it agrees. The entry stays in
   * this list so the path is recognised and redirected rather than 404ing.
   * (An earlier version of this comment claimed it rendered with a canonical
   * pointing at `/`; it never did.)
   */
  { kind: 'social', path: ROUTE_PATHS.SOCIAL, re: /^\/social$/, api: () => '/api/v1/seo/home' },
  {
    kind: 'profile',
    path: ROUTE_PATHS.PROFILE,
    re: new RegExp(`^/profile/(${HANDLE_ANY_CASE})$`),
    api: (m) => `/api/v1/seo/profile/${enc(m[1]!)}`,
  },
  {
    kind: 'post',
    path: ROUTE_PATHS.POST_DETAIL,
    re: new RegExp(`^/post/(${ID})$`),
    api: (m) => `/api/v1/seo/post/${enc(m[1]!)}`,
  },
  { kind: 'videos', path: ROUTE_PATHS.VIDEOS, re: /^\/videos$/, api: null },
  { kind: 'networkHome', path: ROUTE_PATHS.AI_NETWORK, re: /^\/ai-network$/, api: null },
  {
    kind: 'tool',
    path: ROUTE_PATHS.TOOL_DETAIL,
    re: new RegExp(`^/tool/(${ID})$`),
    api: (m) => `/api/v1/seo/tool/${enc(m[1]!)}`,
  },
  /**
   * Hashtag hub. Unicode-aware on purpose: Hindi and other scripts are
   * first-class here, so the pattern is letters/marks/digits rather than
   * `[a-z0-9]`. Lowercased and NFC-normalised by the page and the API, so one
   * visible tag is one URL.
   */
  { kind: 'trending', path: '/trending', re: /^\/trending$/, api: () => '/api/v1/seo/trending' },
  {
    kind: 'hashtag',
    path: '/hashtag/:tag',
    re: /^\/hashtag\/([\p{L}\p{M}\p{N}_]{1,100})$/u,
    api: (m) => `/api/v1/seo/hashtag/${enc(m[1]!)}`,
  },
] as const;

export type AppOnlyRoute = {
  path: string;
  re: RegExp;
  robots: string;
  /**
   * A head of this route's own, instead of the bare "Lokips" every other
   * app-only route gets. Only worth setting where the URL is one people PASTE
   * somewhere that unfurls it — today that is just `/invite/:code`.
   */
  title?: string;
  description?: string;
};

/**
 * Reachable routes that must not be indexed, with the robots value from
 * section 3.2.
 *
 * `noindex, follow` where the page is worth crawling for its links but not
 * worth listing; `noindex, nofollow` where neither applies. `/search`,
 * `/messages`, `/settings` and `/notifications` are *also* blocked in
 * `robots.txt` (section 8.1), but they are listed here too so the renderer
 * still sends `X-Robots-Tag` to a crawler that ignores robots.txt.
 */
export const APP_ONLY_ROUTES: readonly AppOnlyRoute[] = [
  // Profile sub-views: thin, and their content belongs to the profile itself.
  {
    path: '/profile/:username/followers-following',
    re: new RegExp(`^/profile/${HANDLE_ANY_CASE}/followers-following$`),
    robots: 'noindex, follow',
  },
  { path: '/followers/:username', re: new RegExp(`^/followers/${HANDLE_ANY_CASE}$`), robots: 'noindex, follow' },
  // A reply opened as its own thread duplicates the parent post page.
  {
    path: '/post/:postId/thread/:replyId',
    re: new RegExp(`^/post/${ID}/thread/${ID}$`),
    robots: 'noindex, follow',
  },
  // Opinions left the web app on 2026-10-22: App.tsx redirects every old
  // /opinions URL to the home feed. Crawlable but noindex, so search drops any
  // topic page it already holds (a robots.txt block would hide the noindex).
  { path: '/opinions/*', re: /^\/opinions(?:\/.*)?$/, robots: 'noindex, follow' },

  /**
   * Drops (spec section 3.2, decision 2.7): never indexed, and `nofollow`
   * because every link out of a Drop leads to more ephemeral content.
   *
   * Listed BEFORE a web route for them exists (Drops are backend + Android
   * today, migrations 058/059). That is deliberate: without an entry here the
   * renderer would answer 404 the moment someone adds `/drops` to the web app,
   * and the person adding a page is not the person thinking about crawlers.
   */
  { path: '/drops/*', re: /^\/drops(\/.*)?$/, robots: 'noindex, nofollow' },

  /**
   * An invite link (`lokips.com/invite/CODE`, Refer & User Fest C3).
   *
   * It was in NO list, so the renderer answered 404 for it: every invite
   * pasted into WhatsApp or X previewed as nothing, which is the one place
   * these links are ever used. `noindex` because a code is not ours to
   * publish, `follow` because the links out of it are the app's own.
   *
   * Eight alphanumerics — the backend mints 8 characters over a 31-character
   * alphabet and matches them case-insensitively (`lib/refer.ts`).
   */
  {
    path: '/invite/:code',
    re: /^\/invite\/[A-Za-z0-9]{8}$/,
    robots: 'noindex, follow',
    title: INVITE_TITLE,
    description: INVITE_DESCRIPTION,
  },

  // Auth and onboarding.
  { path: '/auth', re: /^\/auth$/, robots: 'noindex, follow' },
  { path: '/login', re: /^\/login$/, robots: 'noindex, follow' },
  { path: '/signup', re: /^\/signup$/, robots: 'noindex, follow' },
  { path: '/onboarding', re: /^\/onboarding$/, robots: 'noindex, nofollow' },
  { path: '/create-company', re: /^\/create-company$/, robots: 'noindex, nofollow' },

  // Per-account pages. Nothing here is the same for two visitors.
  { path: ROUTE_PATHS.MESSAGES, re: /^\/messages$/, robots: 'noindex, nofollow' },
  { path: ROUTE_PATHS.NOTIFICATIONS, re: /^\/notifications$/, robots: 'noindex, nofollow' },
  { path: ROUTE_PATHS.SETTINGS, re: /^\/settings$/, robots: 'noindex, nofollow' },
  { path: ROUTE_PATHS.SAVED, re: /^\/saved$/, robots: 'noindex, nofollow' },
  { path: '/profile', re: /^\/profile$/, robots: 'noindex, nofollow' },
  { path: '/edit-profile', re: /^\/edit-profile$/, robots: 'noindex, nofollow' },
  { path: ROUTE_PATHS.DASHBOARD, re: /^\/dashboard$/, robots: 'noindex, nofollow' },
  { path: ROUTE_PATHS.ANALYTICS, re: /^\/analytics$/, robots: 'noindex, nofollow' },
  { path: '/revenue-analytics', re: /^\/revenue-analytics$/, robots: 'noindex, nofollow' },
  { path: ROUTE_PATHS.PUBLISH, re: /^\/publish$/, robots: 'noindex, nofollow' },
  { path: ROUTE_PATHS.MANAGE_PROJECTS, re: /^\/manage-projects$/, robots: 'noindex, nofollow' },
  { path: '/edit-tool/:id', re: new RegExp(`^/edit-tool/${ID}$`), robots: 'noindex, nofollow' },
  {
    path: ROUTE_PATHS.COLLABORATION,
    re: new RegExp(`^/project/${ID}/collaboration$`),
    robots: 'noindex, nofollow',
  },
  { path: '/ads-office', re: /^\/ads-office$/, robots: 'noindex, nofollow' },
  { path: '/mobile/create-post', re: /^\/mobile\/create-post$/, robots: 'noindex, nofollow' },

  // Search: also blocked in robots.txt. Result pages are infinite and thin.
  { path: ROUTE_PATHS.SEARCH, re: /^\/search$/, robots: 'noindex, follow' },
  { path: ROUTE_PATHS.SEARCH_RESULTS, re: /^\/search\/results$/, robots: 'noindex, follow' },

  // Marketing and support pages. Indexable in principle, but the real content
  // lives on about.lokips.com, so they stay out to avoid competing with it.
  { path: ROUTE_PATHS.PREMIUM, re: /^\/premium$/, robots: 'noindex, follow' },
  { path: ROUTE_PATHS.FINANCE_OFFICE, re: /^\/finance$/, robots: 'noindex, follow' },
  { path: ROUTE_PATHS.SERVICES, re: /^\/services$/, robots: 'noindex, follow' },
  { path: ROUTE_PATHS.HELP_CENTRE, re: /^\/help$/, robots: 'noindex, follow' },
  { path: '/contact-support', re: /^\/contact-support$/, robots: 'noindex, follow' },
  { path: '/innovation', re: /^\/innovation$/, robots: 'noindex, follow' },

  // Redirect-only routes. They 301/302 in the app; the renderer should not
  // treat them as 404.
  { path: ROUTE_PATHS.MARKETPLACE, re: /^\/marketplace$/, robots: 'noindex, follow' },
  { path: '/u/:username', re: new RegExp(`^/u/${HANDLE_ANY_CASE}$`), robots: 'noindex, follow' },
  { path: '/auth/login', re: /^\/auth\/login$/, robots: 'noindex, follow' },
  { path: '/auth/signup', re: /^\/auth\/signup$/, robots: 'noindex, follow' },
] as const;

/**
 * Public pages the spec wants that this app cannot render yet (section 3.1
 * "Add new paths only where none exist").
 *
 * Kept separate from `PUBLIC_ROUTES` on purpose: the renderer must not serve
 * HTML for a path React Router will answer with a 404. Each needs an app page
 * and an SEO endpoint before it moves up.
 */
export const PLANNED_ROUTES: readonly { path: string; note: string }[] = [


  {
    path: '/tools/category/:slug',
    note: 'P1. Web Network filters by category in page state, not by URL.',
  },
] as const;

/** Match a path against the indexable routes. */
export function matchPublicRoute(path: string): { route: PublicRoute; m: RegExpMatchArray } | null {
  for (const route of PUBLIC_ROUTES) {
    const m = path.match(route.re);
    if (m) return { route, m };
  }
  return null;
}

/** Match a path against the reachable-but-not-indexable routes. */
export function matchAppOnlyRoute(path: string): AppOnlyRoute | null {
  return APP_ONLY_ROUTES.find((r) => r.re.test(path)) ?? null;
}

/**
 * Every route pattern this file knows about, for the `App.tsx` cross-check.
 *
 * `PLANNED_ROUTES` is excluded: those deliberately have no router entry.
 */
export function allKnownPaths(): string[] {
  return [...PUBLIC_ROUTES.map((r) => r.path), ...APP_ONLY_ROUTES.map((r) => r.path)];
}
