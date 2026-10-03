# Web app — `web/`

**Last verified:** 2026-09-27 · React 18 + Vite 5 + TypeScript + Tailwind v4 + shadcn/ui

The primary Lokips client. A single-page app, ~277 files / ~76k lines, deployed
to Vercel. Talks only to `/api/v1`; it has no server of its own (but see
[edge.md](edge.md) for the edge layer that wraps it).

Everything web lives under `web/` — `package.json`, Vite/TS/ESLint config,
`index.html`, `public/`, `src/`, and the Vercel edge files. It sat at the repo
root until 2026-09-30. **Paths in this file are relative to `web/`.**

## Run it

```bash
cd web
npm install
npm run dev          # Vite on :8080
npm run typecheck    # tsc -p tsconfig.app.json
npm test             # Vitest
npm run build        # typecheck + build → dist/ (CI asserts <15 MB excl. fonts)
```

Set `VITE_API_URL` (must include `/api/v1`). A production build without it fails
loudly rather than silently calling localhost.

## Layout

| Path | Contents |
|---|---|
| `src/App.tsx` | Router, provider stack, auth guards — the whole app's spine |
| `src/pages/` | 42 page components |
| `src/components/` | ~103 components; subdirs `ui/` (shadcn), `composer/`, `feed/` |
| `src/contexts/` | 9 React contexts — the real state layer |
| `src/lib/api/` | 21 typed API modules, one per backend area |
| `src/lib/` | `apiClient.ts` + ~50 helpers |
| `src/hooks/` | 19 hooks |
| `src/data/` | Static taxonomies (countries, industries, companies) |

## Routing

`BrowserRouter` — **not** HashRouter, whatever the root `README.md` says
(`src/App.tsx:249`). Real paths, so the server must rewrite all routes to
`index.html`; `vercel.json` handles that.

Every route is `React.lazy`-loaded **except** `Social`, which is eager because
it's the landing page. Guards, all in `App.tsx`:

- `AuthGuard` (`:86`) — redirects anonymous users to `/auth`, stashing the
  intended path in `sessionStorage['lokips_redirect_after_login']`
- `ProtectedRoute` (`:112`) — requires a session
- `SubscriberRoute` (`:125`) — tier gate (Portfolio/Bureaucrat) on `/dashboard`
  and `/revenue-analytics`

**Opinions** took Saved's slot in the nav; Saved moved under **More**. It is
one route, `/opinions/*` → `pages/Opinions.tsx`, whose screens are picked from
the path: `/opinions`, `/opinions/my-opinions`, `/opinions/new-topic`,
`/opinions/:slug[/:opinionId]`. Slugs are letters and digits only, so the
hyphenated names can't collide with a topic. Behaviour is ported from an
external prototype (`OpinionsApp.tsx` from a Grok workspace); since 2026-10-01
the look is the app's own — shadcn tokens and `ui/button`, no private palette —
laid out for laptop widths only (there is no phone layout). Each screen opens
with a sticky `ScreenBar`; home and My Opinions share one with Social-style pill
tabs, the viewer's opinion ID and "New topic". Topics are bento cards in a
two-column grid; a thread is the opinions list beside a sticky 18rem topic rail
that holds "Write opinion". Every Opinions root
carries `.op-root`, which sets the sticky-offset tokens `--op-top`/`--op-bar`
and opts the subtree out of the legacy element CSS (see Gotchas). Its state lives in
a **zustand** store (`components/opinions/store.ts`) — the one place the app
uses zustand — keyed by id so a vote, save or view updates every screen.
Every screen has explicit states: a spinner while loading, an empty state with
a call to action, and an `ErrorState` with "Try again" when the first load
fails. A thread shows "topic is gone" only for a 404. A failed refresh over
already-loaded data, or a failed "Show more" (`LoadMore`), toasts instead and
keeps what is on screen. Home's infinite scroll falls back to a "Show more"
button after a failed page. The compose dialog and Create Topic show a failed
submit inline and keep the draft; the store's `postOpinion` throws rather than
toasting.
Nav icons: Clips (the former Videos; the route is still `/videos`) `PlayCircle`, Messages `MessageCircle`, and Opinions
`components/icons/OpinionsIcon.ts` (a custom lucide icon, arrows in a circle)
match the Android nav. Web has no bottom bar; that bar is Android-only.
Anything that means "reply" (action bars, reply counts and threads, reply
notifications, who-can-reply) uses `components/icons/ReplyIcon.ts`, the same
path as Android's `LokipsIcons.Reply` — not lucide `MessageSquare`/`MessageCircle`.
`TopicCard` (`components/opinions/OpinionsUI.tsx`) is shared by the Opinions
home, the profile's "L.Topics" tab, and Saved.
A thread is ranked by the server's order (score, then upvotes, then newest),
and the store re-ranks `threads[id].ids` only on server-confirmed counts — a
page load or a vote response, never the optimistic click. Re-ranking on the
click slid the card out from under the pointer, so the vote looked like it had
landed on the card below and a second click really did hit another opinion
(bug report 2026-10-01). The voted card briefly highlights (`flashId`) and is
scrolled into view if it moved. **Saved** (`pages/Saved.tsx`) has three tabs,
Posts | Tools | Opinions; Opinions (`SavedOpinions` in `OpinionsUI.tsx`, from
`GET /opinions/saved`) lists saved L.Topics, then saved opinions with their
topic and score, all through the Opinions store so unsaving anywhere drops
them at once. A thread opened from Saved goes back to Saved. Clubs was removed
from the web app on 2026-09-30 (the backend keeps serving it for iOS); the
inert `clubId` fields on posts remain.

Authenticated routes render inside `XLayout`. Vanity URLs (`/u/:username`,
`/@:username`) resolve through `src/components/HandleRedirects.tsx` — note the
comment there about React Router v6 not matching a literal `@` glued to a param,
which the edge middleware also had to work around.

## State

There is **no Redux and effectively no Zustand** — `zustand` is imported in
exactly one file, the Opinions store (`src/components/opinions/store.ts`). `@tanstack/react-query` is
configured in `App.tsx:200` (`staleTime` 5 min, `retry` 1) but the major
surfaces don't use it. **Context is the state layer.** Know this before
reaching for a new pattern.

| Context | Owns |
|---|---|
| `PostDistributionContext` | Feed posts, trending, profile. The social feed is one server-built batch of ≤20, rendered in the server's order (no load-more, no client shuffle or re-sort — see `context/backend.md` "The feed"); pull-to-refresh and "Refresh Feed" fetch the next batch. It keeps the batch's `servedAt` for the "N new posts" pill (`checkNewPosts` → `GET /feed/new`, `showNewPosts` → `GET /feed?since=`) |
| `UniversalPostActionsContext` | Like / repost / save counts + viewer flags, optimistic with revert-on-failure |
| `PostsContext` | Legacy, largely superseded by `PostDistributionContext` |
| `ReplyContext`, `ReplyNotificationContext` | Reply threads and reply notifications |
| `RefreshContext` | Pull-to-refresh + tools pagination (50/page) |
| `UserInteractionsContext`, `BlocksContext`, `ToolInteractionsContext` | Interaction tracking, block list, tool engagement |

> **Post state is split across two contexts.** `PostDistributionContext` holds
> the posts; `UniversalPostActionsContext` holds their engagement counters. Both
> reconcile server responses against optimistic local edits by applying *deltas*
> rather than overwriting. Change one and check the other, or you'll get counters
> that snap back on the next poll.

**Feed freshness** (`hooks/useFeedFreshness.ts`, client spec 2026-10-03).
While the Social feed is on screen (the page open, no post covering it, the
tab visible) it asks `GET /feed/new?since=<servedAt>` at once and every 2
minutes; a count shows the Twitter-style pill (`components/feed/NewPostsPill.tsx`:
up to three authors' avatars + "N new posts", 99+), and a tap loads
`GET /feed?since=` — the new posts first — and goes back to the top. A tab that
comes back from the background is the web's "app reopen": the old feed stays
up, ~0.5 s later a "Refreshing…" chip shows at the top for at least 0.8 s
while a plain new batch loads, then the feed starts from the top. (iOS waits
for more than 2 minutes away before a reopen refreshes; the web refreshes on
every return — `useFeedFreshness` is the one place to add a threshold.)
Pull-to-refresh (`usePullToRefresh`) starts only when XLayout's scroll
container is at the top; it used to check `window.scrollY`, which never moves
in the app shell, so any downward swipe mid-feed refreshed instead of scrolling.

**Search and Clips.** Search before a query has Trending | News | Clips; the
Clips tab is an Instagram-style grid (`components/feed/ClipGrid.tsx`, 3 × 9:16
tiles) of a NEW `GET /feed?contentType=video&limit=21` set each time the tab
opens. Search results have Posts | People | Tools | Clips, the last from its own
`GET /search?type=clips`. A tile opens `/videos?post=<id>`: the Clips page
fetches that clip itself and plays it first, then the stream. The stream laps
(it repeats once everything has played), so list slots are keyed per
occurrence (`lib/reelList.ts`), never by post id — the post id still drives
likes and impressions — and only slots near the one on screen mount a `<video>`.

## API layer

`src/lib/apiClient.ts` — Axios with an interceptor that attaches
`Authorization: Bearer <localStorage['lokips_token']>`.

- Errors normalise into an `ApiError` class (`status`, `code`, `message`,
  `details`, `requestId`); network failures surface as `status: 0`.
- A 401 clears the session and fires a `lokips-unauthorized` window event —
  **except** on credential endpoints (`/auth/login|signup|email-verify|forgot|reset`),
  where a 401 is an expected answer and must not log the user out.
- `getAuthToken()` swallows `localStorage` exceptions so private-browsing mode
  degrades instead of crashing.

## Tests

12 test files, all Vitest: `apiClient`, `api/{auth,analytics,mediaAnalysis}`,
`useAuth`, `payments`, `timezone`, `storageUtils`, `feedShuffle`,
`multiAccountStore`, `composer/attachments`, `pages/EnhancedDashboard`.

Coverage is thin relative to 42 pages and ~103 components: no tests on the
contexts, and no integration test for login → feed or post creation. Adding one
alongside a change in those areas is worth more than a unit test on a helper.

## Gotchas

- **The "More" menu is written twice** — desktop `XLayout.tsx` and mobile
  `LogoDropdownMenu.tsx` — and neither reads `navigationConfig.ts`. Change both.
- **`@testing-library/dom` is not in `package.json`**: `@testing-library/react`
  16 needs it as a peer, which `npm install` (npm 7+) adds on its own.
  `tsconfig.app.json` excludes `*.test.ts(x)`, so `npm run typecheck`/`build`
  never see the tests. (The EnhancedDashboard tests that failed with "React is
  not defined" pass since `vitest.config.ts` got `esbuild.jsx = 'automatic'`,
  2026-10-03.)
- **`object-cover` on post media is a bug, not a default.** `lib/mediaAspect.ts`
  owns the Fit rule ([monorepo.md](monorepo.md) has the rule and the iOS/Android
  copies). `pages/Videos.tsx` is the only surface allowed to cover, and only for
  a vertical file. `components/feed/{FeedVideo,FeedImage}.tsx` are the feed's
  only media components — don't inline a styled `<img>`/`<video>` in
  `Cards.tsx`. Multi-image mosaics (2–4 up) still crop on purpose: equal cells
  can't honour per-file ratios. Single media never crops.

- **`src/pages/Services.tsx` is 3,302 lines** — roughly twice the next largest
  file. Then `ToolDetail.tsx` (1,732), `EnhancedDashboard.tsx` (1,592),
  `components/Cards.tsx` (1,577), `AdsOffice.tsx` (1,439). Budget accordingly;
  prefer extracting a section to editing in place.
- **Two dead CSS files.** `src/mobile-responsive.css` (407 lines) and
  `src/mobile-critical-fixes.css` (302) are never imported. The live ones are
  `index.css` (4,167 lines), which imports `mobile-responsive-fix.css` at the top
  and `mobile-fixes.css` near the bottom — so **import order decides which mobile
  rule wins.** Editing the wrong one of the four is a silent no-op.
- **The legacy CSS restyles bare elements and class substrings with
  `!important`, and it beats Tailwind** (utilities are layered; these rules
  aren't). All widths: every `button`/`a` gets a 44px min-height/min-width and
  `img` gets `height: auto`. ≤768px: `header` → `position: fixed` + white,
  `main` → 52px padding + `transform`, any class containing `topic` is painted
  white, `cover` (so `object-cover`) forced 120px tall, `.grid` → one column,
  `button:focus` loses its background. ≤640px: buttons get `10px 16px` padding
  + 14px text; h1/h2 fixed sizes. Touch screens: `button:hover` loses its
  background. A page that needs its own look should do what Opinions does —
  a scoped `revert-layer !important` block (`.op-root` in `index.css`) plus
  avoiding those tags and substrings — rather than editing the global rules,
  which other pages depend on.
- **Tailwind v4 has no config file.** Theme tokens are declared in
  `@theme inline` inside `src/index.css` (oklch colour space, indigo hue 260).
  Creating a `tailwind.config.ts` is wrong here. Fonts are self-hosted via
  `@fontsource` — no external font requests.
- **`strict: false`** in `tsconfig.app.json`. Null-safety is not enforced, so
  the compiler will not catch what it would in a strict project.
- **The 15 MB build ceiling is enforced in CI** (`ci.yml`, fonts excluded).
  A careless dependency can fail the build.
- 4 open `TODO`s: `Cards.tsx` (thread creation), `ShareModal.tsx` (DM sharing),
  `ThreadedCommentSystem.tsx` (per-comment thread view),
  `UserRecommendationCard.tsx` (follow not wired to the API).

## Related

[monorepo.md](monorepo.md) for the shared API contract · [backend.md](backend.md)
for what these endpoints do · [edge.md](edge.md) for link previews and the phone
redirect that sits in front of this app.
