/**
 * Which routes a signed-out visitor may open.
 *
 * **This is the single source of truth.** Both consumers call `isPublicPath`:
 *
 *   - `ProtectedRoute` in `App.tsx` renders its children instead of gating
 *     when the current path is public, so the route JSX never has to be
 *     edited to open a page up.
 *   - `XLayout.tsx` uses it to decide whether a nav click needs intercepting.
 *
 * It used to be two lists that had to agree by hand, and they drifted. Add a
 * path here and both follow.
 *
 * Opening a route is only half the job: the page still has to survive without
 * a `user`. Audit it for composers, follow buttons, per-account reads
 * (anything that would 401) and route each action through `requireAuth` from
 * `contexts/AuthGateContext`. The backend side is already mostly in place —
 * feed, posts, replies, search, tools, profiles, followers and the clips feed
 * all run on `optionalUser` (see `context/monorepo.md`).
 */

import { ROUTE_PATHS } from '@/lib/index';

/**
 * Public when the path matches exactly.
 *
 * `/profile` is deliberately absent: it's `ProfileRedirect`, which resolves
 * "my own profile" and therefore needs a session. `/profile/:username` is
 * public via the prefix list below.
 */
const PUBLIC_EXACT: ReadonlySet<string> = new Set<string>([
  ROUTE_PATHS.HOME,
  ROUTE_PATHS.SOCIAL,
  ROUTE_PATHS.VIDEOS,
  ROUTE_PATHS.AI_NETWORK,
  ROUTE_PATHS.MARKETPLACE,
  ROUTE_PATHS.SEARCH,
  ROUTE_PATHS.SEARCH_RESULTS,
  ROUTE_PATHS.PREMIUM,
  ROUTE_PATHS.FINANCE_OFFICE,
  ROUTE_PATHS.SERVICES,
  ROUTE_PATHS.HELP_CENTRE,
  ROUTE_PATHS.CONTACT_SUPPORT,
  '/innovation',
]);

/**
 * Public when the path starts with one of these.
 *
 * Each keeps its trailing slash so a prefix can't swallow a sibling route —
 * `/tool/` must not match a future `/tools-admin`.
 */
const PUBLIC_PREFIXES: readonly string[] = [
  '/opinions', // one route, four screens — /opinions, /opinions/:slug, …
  '/tool/', // tool detail
  '/post/', // post detail + /post/:id/thread/:replyId
  '/profile/', // a profile and its followers-following tab
  '/followers/', // the /followers/:username alias
  '/u/', // short share link → profile
  '/search/', // search results and any future sub-view
];

/**
 * True when `pathname` may be rendered without a session.
 *
 * Pass `location.pathname` only — a query string or hash would break the
 * exact matches.
 */
export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname)) return true;
  // `/opinions` has no trailing slash in the prefix list so that the bare
  // path matches too; guard against it matching `/opinionsomething`.
  return PUBLIC_PREFIXES.some(
    (prefix) =>
      pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`),
  );
}

/**
 * Routes that exist only for signing in or getting set up. `AuthGuard` must
 * not stash these as a post-login destination, or login would bounce back to
 * itself.
 */
export function isAuthPath(pathname: string): boolean {
  return (
    pathname.includes('/auth') ||
    pathname.includes('/onboarding') ||
    pathname.includes('/create-company') ||
    pathname.includes('/login') ||
    pathname.includes('/signup')
  );
}
