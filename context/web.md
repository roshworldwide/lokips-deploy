# Web app — `web/`

**Last verified:** 2026-10-07 · React 18 + Vite 5 + TypeScript + Tailwind v4 + shadcn/ui

The primary Lokips client. A single-page app, ~277 files / ~76k lines, deployed
to Netlify (`netlify.toml`; see [deploy.md](deploy.md)). Talks only to `/api/v1`; it has no server of its own (but see
[edge.md](edge.md) for the edge layer that wraps it).

Everything web lives under `web/` — `package.json`, Vite/TS/ESLint config,
`index.html`, `public/`, `src/`, and the (now dormant) Vercel edge files. It sat at the repo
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

Set `VITE_API_URL` (must include `/api/v1`; production value is committed in `netlify.toml`). A production build without it fails
loudly rather than silently calling localhost.

## Layout

| Path | Contents |
|---|---|
| `src/App.tsx` | Router, provider stack, auth guards — the whole app's spine |
| `src/pages/` | 42 page components |
| `src/components/` | ~103 components; subdirs `ui/` (shadcn), `composer/`, `feed/` |
| `src/contexts/` | 10 React contexts — the real state layer |
| `src/lib/api/` | 21 typed API modules, one per backend area |
| `src/lib/` | `apiClient.ts` + ~50 helpers |
| `src/hooks/` | 19 hooks |
| `src/data/` | Static taxonomies (countries, industries, companies) |

## SEO: the page renderer

**Since 2026-10-20 the SPA fallback is gone.** `public/_redirects` sends every
request to `netlify/functions/render.mts`, which fetches the page's public data
from the backend `/v1/seo/*` API, fills the head and a readable copy of the
content into the built `index.html`, and returns it with the right status. React
then boots and replaces `#root` exactly as before.

Before this, `/* -> /index.html 200` returned the homepage HTML for every path,
canonical included, so Google folded every URL into the homepage and link-preview
bots saw nothing. Full write-up and the route/template table: [../docs/seo.md](../docs/seo.md).

- `src/routes.ts` is the ONE route list. `routes.test.ts` fails if `App.tsx`
  routes a path it does not know, because the renderer 404s anything unlisted.
- **Two NEW public pages**, both hub pages whose job is outbound links:
  `pages/HashtagPage.tsx` (`/hashtag/:tag`) and `pages/TrendingPage.tsx`
  (`/trending`). The hashtag one was not optional — `linkify` points every
  `#tag` in every post, bio and tool description at `/hashtag/<tag>`, so
  without the route the renderer 404'd all of them and the site emitted dead
  internal links at scale. Do not confuse `HashtagPage` with
  `pages/HashtagSearch.tsx`, which is mounted at `/search`, built on
  `demoPosts` fixtures, and noindex.
- **Feed links must stay real `<a href>`.** `PostCard`'s author name, avatar,
  `@handle` and timestamp are `<Link>`s; they were `onClick` buttons and bare
  `<span>`s, which left a crawler with no path from the feed to any post or
  profile. Each carries `.lk-reset` because the legacy CSS gives every `a` a
  44px min-height AND min-width, which would break the single-line header, and
  `stopPropagation` because the whole card is clickable.
  `Cards.crawlable.test.ts` asserts all of that.
- `seo/landing.ts` fires `web_landing` once per session. It sends a coarse
  referrer CATEGORY only — never the referrer URL or query string, which can
  carry someone's search terms.
- `src/seo/` is shared by the renderer and the app: `escape.ts` (escaping,
  grapheme truncation, linkify), `meta.ts` (per-page meta + `headHtml`),
  `home.ts` (the constants `index.html` and `homeMeta()` both build from).
- `index.html` carries five markers the renderer slices on. `npm run build`
  runs `scripts/check-seo-template.mjs`, which fails the build if one is
  missing, if a hard-coded `canonical`/`og:url`/`robots` creeps back in, or if
  the home title drifts from `src/seo/home.ts`.
- `npm run typecheck` now runs two projects: `tsconfig.app.json` (src) and
  `tsconfig.netlify.json` (the renderer). The app config only includes `src/`,
  so without the second the function would never be typechecked.
- Netlify env vars, server-side only, never `VITE_`-prefixed: `SEO_API_URL`,
  `SEO_API_KEY`.

**`components/SEO.tsx` must not run on the first page load.** It is a wrapper
over `seo/usePageMeta.ts`, which deliberately no-ops on the landing page
because the renderer already set the head there, and never invents a canonical
from `window.location`. It used to do both, which silently undid the renderer —
see docs/seo.md section 5 for the four other places that were overwriting the
server's head. `seo/preload.ts` reads the renderer's `#lokips-preload` payload
so a page can render without refetching.

**The phone gate must never fire for a crawler.** `detectPhone`
(`lib/mobile/device.ts`) redirects phone UAs to the app stores, and Googlebot's
smartphone UA contains both `Android` and `Mobile`, so it was being redirected
to Google Play — which alone made the whole site unindexable. `isCrawler` now
exempts crawlers. Don't remove that without reading docs/seo.md section 4.

## Routing

`BrowserRouter` — **not** HashRouter, whatever the root `README.md` says
(`src/App.tsx:266`). Real paths, so the server must rewrite all routes to
`index.html`; `netlify.toml` handles that.

Every route is `React.lazy`-loaded **except** `Social`, which is eager because
it's the landing page. Guards, all in `App.tsx`:

- `AuthGuard` — stashes the intended path in
  `sessionStorage['lokips_redirect_after_login']`. It does **not** redirect
  (it used to); see below.
- `ProtectedRoute` — needs a session *unless* the path is public
- `SubscriberRoute` — tier gate (Portfolio/Bureaucrat) on `/dashboard`
  and `/revenue-analytics`

**Most of the app is public (2026-10-11; the feed since 2026-10-07).** A
signed-out visitor can read the feed, Clips, Web Network, a tool page, search
and its results, a post and its replies, Executive Room, Services and Help.
**Profiles (`/profile/*`, `/followers/*`, `/u/*`) and Opinions (`/opinions*`)
were opened up on 2026-10-11 and closed again on 2026-10-12** — they need a
session; a signed-out visit goes through `AuthGuard` to sign-in. What else stays
behind a session is what is *about* an account: Messages, Notifications, Settings, Saved,
Publish, Manage Projects, Ads Office, the dashboards, Edit Profile.

> **`src/lib/publicRoutes.ts` is the single source of truth.** `isPublicPath`
> is called by `ProtectedRoute` *and* by the nav-click gates in `XLayout.tsx`
> and `LogoDropdownMenu.tsx`, so opening a page up is a one-line edit there and
> the route JSX never changes. This replaced two hand-maintained lists
> (`PUBLIC_PATHS` in `App.tsx` + `isPublicNavPath` in `XLayout.tsx`) that had to
> agree and didn't.

> **Opening a route is still only half the job.** The page must survive without
> a `user`: audit it for composers, follow buttons and per-account reads that
> would 401, and route each action through `requireAuth`. `/opinions/*` is one
> route covering four screens, so its per-account screens (My Opinions, New
> Topic) are gated *inside* `pages/Opinions.tsx` — a whole-path list can't
> express that.

**A gated page prompts in place; it does not redirect.** `ProtectedRoute`
renders `components/AuthRequiredPanel.tsx`, which opens the usual dialog and
**keeps the URL**, so signing in returns the visitor to the page they asked
for. The old `<Navigate to="/auth">` threw the destination away and dropped
them on a bare form. `AuthGuard` therefore no longer navigates either — two
things redirecting would race.

**A 401 while signed out no longer fires `lokips-unauthorized`.** `apiClient`
checks for a token first (`toApiError`). Without that, any stray per-account
call from a public page would make `useAuth` clear a cached user and strip the
saved account row for a visitor who had neither.

**One free use each on Web Network** (`src/lib/anonTrial.ts`). A signed-out
visitor gets ONE search and ONE tool opened *from the search results*; the
second attempt prompts. `requireAuthAfterTrial(key, reason)` on `AuthGateContext`
spends the allowance — it has a side effect, so call it once per attempt and
never in a render path. Tool cards take `anonOpen`: `'trial'` is passed only by
the search-results renders in `Marketplace.tsx`; every other listing (the browse
grid, a profile's tools, Saved) keeps the default `'gated'` and prompts at once.
It is a **conversion nudge, not access control** — it lives in `localStorage`
and the backend serves `GET /tools` and `/tools/:id` anonymously regardless.

**Gating signed-out actions** — `contexts/AuthGateContext.tsx`. `requireAuth(reason?)`
returns `true` when there's a session and `false` after opening
`components/AuthPromptDialog.tsx` when there isn't, so it reads as a guard
clause: `if (!requireAuth('like posts')) return;`. The `reason` completes "You
need an account to …".

Gated so far: the sidebar/bottom nav and "More" rows (via `isPublicPath`, so
public destinations pass through), the create FAB, the inline composer's
expand, Follow (in `hooks/useProfileData.ts`, `XLayout` and
`SearchResultsPage`), like/repost/save via
`UniversalPostActionsContext.requireUser`, tool like/save via
`ToolInteractionsContext`, a tool's share / collaborate / version upload,
Clips' like / repost / share / follow, and every Opinions write plus
`openCompose` (in `components/opinions/store.ts`).
**Not** gated any more, because their pages are public: opening a post from the
feed (including a `?post=<id>` deep link), the right-sidebar
search box, and opening the drawer or the "More" menu.

The mobile drawer opens signed out **on purpose** — the web app has no bottom
bar, so on a phone that drawer *is* the navigation, and gating it left a
visitor unable to reach Web Network, Opinions or search at all. Its rows gate
themselves instead.

Two plain modules (`opinions/store.ts`, `ToolInteractionsContext`) check
`getAuthToken()` rather than a `user` object. That's deliberate: the token is
exactly what `apiClient` attaches, so the check can't disagree with whether the
request would be authenticated, and unlike `user` it isn't null while
`/auth/me` is still hydrating — which would prompt someone who *is* signed in.
`AuthGateProvider` sits **inside** `BrowserRouter` because its dialog
navigates, which puts it *below* the context stack — so the contexts above it
cannot use the hook and call the exported `requestAuthPrompt(reason)` instead,
which dispatches a `lokips-auth-required` window event the provider listens for
(same trick as `lokips-unauthorized`). The dialog is built from Radix
primitives at `z-[1010]`/`z-[1011]`, not `ui/dialog`'s `DialogContent` — see
Gotchas for why, and note its class names deliberately avoid the `overlay`,
`modal` and `dialog` substrings the legacy CSS rewrites.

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
Votes are OUTLINE triangles (`VoteTriangle`, like the apps' SF Symbols
`arrowtriangle.up/down`), never filled: a cast vote shows only in the colour —
`#1D9BF0` up, `#F4212E` down, muted otherwise — with the count beside each;
up and down sit 12px apart and the views (eye + count) 24px after them
(2026-10-03). The compose sheet shows "You'll appear as <opinionId>. Anonymous
to others, always." with the draft's "bt" mark in a row under its title, above
the text box (`ComposeIdentity`; the ID from `GET /opinions/me` via the store's
deduplicated `ensureViewer`, with loading and fallback + Retry lines). On phones
the sheet sits in an overlay sized to the VISUAL viewport, so the keyboard
never covers that line or the buttons. The store is bound to the signed-in
account (`bindAccount`, called by `OpinionsAccountGate` and Saved): the "add
account" flow signs in without a page reload, and the store used to keep the
first account's opinion ID, My Opinions, votes and saves.
**Deleting** (2026-10-04): an opinion's ⋯ (`OpinionMenu`) has "Delete opinion"
for its author, "Report opinion" for everyone else, as before; the thread's
topic rail has a ⋯ (`TopicMenu`) with "Delete topic" only when the topic's
`isMine` — it confirms (an `AlertDialog`), then `removeTopic` drops the topic
and its opinions from every list and the thread goes to `/opinions`. (A
2026-10-04 restyle to the iOS look was reverted on the user's call the same
day — web keeps this look; Android uses the iOS one.)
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
them at once. Saved's tab lives in the URL (`/saved?tab=opinions`), and a
thread opened from Saved goes back to that tab. Clubs was removed
from the web app on 2026-09-30 (the backend keeps serving it for iOS); the
inert `clubId` fields on posts remain.

**Sharing a post** (2026-10-03, share spec v2): a post's share opens `components/SendPostDialog.tsx` — `UniversalShareModal` delegates to it for `itemType === 'post'` (tools/replies keep the generic sheet), and the reel Share button in `pages/Videos.tsx` opens it too. It lists `GET /share-recipients`, sends one `sharedPostId` message per person (5 max, client-side), and Copy link / WhatsApp skip the list. On phones the preview hides while a text field (search or the note) has focus (spec §2); from `md` up it sits beside the list instead, since there is no keyboard. A video preview plays/pauses on tap (muted — the reel behind keeps its sound). Since 2026-10-04 it is built from the Radix primitives, not `ui/dialog`'s `DialogContent`: the overlay and a wrapper sit at `z-[1010]`, above XLayout's phone top bar (z-index 1000, see Gotchas), the wrapper is sized to the VISUAL viewport (`useVisibleViewport`) and the dialog (`.lk-vv`) fills it — before, with search focused the search box slid under the top bar, and the dialog's `<header>` was pinned `fixed`. The wrapper stops click propagation (React bubbles portal events up the component tree; taps used to pause/unmute the reel behind), and buttons in the list/send row don't take focus from the text fields (the preview coming back mid-tap used to swallow the pick). Inbox cards render via `components/SharedPostCard.tsx` from `Messages.tsx` (`sharedPost` on `ApiMessage`): a clip opens `/videos?post=<id>` (the Clips player), any other post `/post/<id>`; the card's media is `pointer-events-none` so the tap is always the link's (a bare `<video>` doesn't reliably hand taps to an enclosing link on phones — same as `ClipGrid`). The inbox list labels a body-less last message from `GET /conversations`' additive `lastMessage.mediaUrl` / `sharedPostId` / `sharedPostMediaType` — "Shared a clip", "Shared a post", "Photo" (`lastMessageLabel` in `Messages.tsx`, the rule Android's `messagePreviewLabel` uses). Android/iOS counterparts: `SendPostScreen.kt` / `SendPostView.swift`.

**Photo viewer.** `components/ImageViewer.tsx` is the one full-screen photo viewer (Radix, `z-[1100]`; X, Esc or a tap beside the photo closes it; fitted, never cropped; `round` shows a large circle, for profile pictures). A chat photo opens it on tap — detected by the bubble's gesture handlers (`photoTap` in `Messages.tsx`), because the bubble captures the pointer for swipe-to-reply, so a click handler on the `<img>` never fires. A message with a `document` doesn't render its `mediaUrl` as a photo. The profile page's big avatar opens it `round` when the user has an avatar.

**Signup** (`pages/Auth.tsx`) is a 4-step modal (name/email/DOB → username →
password → email code) whose steps are state, not URLs. Past step 1 it keeps
one extra same-URL history entry, so browser/phone back goes ONE step back
instead of leaving `/auth` with everything typed (2026-10-04); the in-modal
arrow does the same. If the code step's confirm 409s because someone verified
the username first, `EmailVerificationStep`'s `onUsernameTaken` sends the user
to step 2 with the server's message, every other field kept.

Authenticated routes render inside `XLayout`. Vanity URLs (`/u/:username`,
`/@:username`) resolve through `src/components/HandleRedirects.tsx` — note the
comment there about React Router v6 not matching a literal `@` glued to a param,
which the edge middleware also had to work around.

## State

There is **no Redux and effectively no Zustand** — `zustand` is imported in
exactly one file, the Opinions store (`src/components/opinions/store.ts`). `@tanstack/react-query` is
configured in `App.tsx:216` (`staleTime` 5 min, `retry` 1) but the major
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
| `AuthGateContext` | The signed-out gate: `requireAuth` + the sign-in prompt (see Routing) |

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

**Search's curated cards** (admin handoff, 2026-10-09). Trending reads
`GET /trending` (falls back to `/trending/topics` against an older server): the
admin-published hero card, then "Rising in India" rows labelled
`{rank} · {category}`. News reads `GET /news` — up to 2 hero cards, then up to
3 "More stories" article rows — above the unchanged `/posts/news` feed. Cards
and rows are `components/SearchHeroCards.tsx`, drawn to the handoff's "Lokips
FrostGlass PhoneFormat" mock **pixel for pixel in light mode** (user,
2026-10-10, reversing the same day's "follow the app's look"): the sky band
gradient (`#E0F2FE` → page), 1.5px `#7DD3FC` card border, badges `#0284C7` /
`#0C4A6E` / `#DC2626` (uppercase, 0.1em tracking), sky chips, a `#1D9BF0` CTA,
uppercase kickers, a 7-day sparkline per Trending row (`spark` from
`GET /trending`, `sparkPoints`), full-bleed `#EFF3F4` hairlines. The search bar
("Search people, topics, AI tools", 40px) and the tab bar (17px labels, no
icons, a fixed 60px underline) follow the same mock; Search's content now runs
edge to edge (no `p-4` wrapper). A card's chip row is `cardTags`: its hashtag field's tags first, then the
admin's chips, de-duped ignoring case, max 4 (admins often fill only the
hashtag). The mock's hex values are literal on purpose,
with `dark:` fallbacks; Android `HeroCards.kt` uses the same numbers. The mock's
"People" tab stays Clips. The JSON is snake_case on purpose (the
admin panel's contract, see [admin.md](admin.md)). A topic card opens
`/search/results?q=%23tag`; an article opens with
`window.open(url, '_blank', 'noopener,noreferrer')` only after an http(s)
re-check (`isSafeHttpUrl`).

**Search and Clips.** Search before a query has Trending | News | Clips; the
Clips tab is an Instagram-style grid (`components/feed/ClipGrid.tsx`, 3 × 9:16
tiles) of a NEW `GET /feed?contentType=video&limit=21` set each time the tab
opens. Search results have Posts | People | Tools | Clips, the last from its own
`GET /search?type=clips`. A tile opens `/videos?post=<id>`: the Clips page
fetches that clip itself and plays it first, then the stream. The stream laps
(it repeats once everything has played), so list slots are keyed per
occurrence (`lib/reelList.ts`), never by post id — the post id still drives
likes and impressions — and only slots near the one on screen mount a `<video>`.
A slot whose `<video>` errors (anything but an expired `blob:` preview) is
dropped (`failedKeys`), so the next clip slides into place; the scroll-anchor
effect keeps the viewer on their clip when a slot above goes. There is no
"Video failed to load" state any more (2026-10-16).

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

All Vitest (`npx vitest run`, 24 files / 134 tests as of 2026-10-07): helpers (`apiClient`,
`api/{auth,analytics,mediaAnalysis}`, `useAuth`, `payments`, `timezone`,
`storageUtils`, `feedShuffle`, `feedOrder`, `reelList`, `mediaAspect`,
`mediaMeasure`, `multiAccountStore`, `composer/attachments`,
`usePullToRefresh`), the feed (`contexts/PostDistributionContext`,
`hooks/useFeedFreshness`, `feed/NewPostsPill`), the signed-out gate
(`contexts/AuthGateContext` — pass-through when signed in, prompt when not, the
no-op while auth hydrates, the stashed redirect, and `requestAuthPrompt`),
Opinions (`opinions/store`,
`opinions/OpinionsUI`) and pages (`EnhancedDashboard`, `SearchPage` — which
also covers the search results' tabs). `vitest.config.ts` compiles JSX with the
automatic runtime, like the app; without it every component render failed with
"React is not defined".

Coverage is still thin relative to 42 pages and ~103 components: no
integration test for login → feed or post creation. Adding one alongside a
change in those areas is worth more than a unit test on a helper.

## Profile

`pages/Profile.tsx` is one 640px bordered column (2026-10-10, X-style): a solid
sticky header (back, name, post count — the old 80%-opaque blur let content
ghost through), a 3:1 banner, a round avatar, equal-width text tabs with a
blue underline, and posts edge to edge divided by hairlines. Fenced
```lang blocks in any post render as a code block (`lib/postText.ts`
`splitFences` → `CodeSnippetBlock`, in `Cards.tsx`).

## Notifications

`pages/Notifications.tsx` + `components/NotificationItem.tsx`, X-style
(2026-10-10, from the user's X screenshot): one 640px column like Profile, a
solid sticky header with the title and a settings gear
(`/settings?section=notifications`), **All | Mentions** tabs (Mentions = the
`comments` filter), and rows of type icon · "**Name** and N others liked your
post · Oct 6" (`shortTime`) · muted 2-line preview · the post's photo on the
right (`payload.postImage`, from the backend). `groupNotifications` (`lib/notifications.ts`, tested) folds
likes/reposts on one post, follows, and one chat's messages into a row when
they're within a day of the row's newest; opening or scrolling past a row marks
every id in it read. A message row opens that chat (`/messages?user=<actor>`).
Push-only nudge types are hidden and retired (`PUSH_ONLY`). The collaboration
/ copyright branches at the top of `NotificationItem` are legacy
localStorage rows, left as they were.

## Theme

Dark mode is the `dark` class on `<html>`, chosen by
`localStorage.lokips_settings.theme` (light / dark / auto) and applied in
`main.tsx` before first paint. Settings → Display has the select;
`components/ThemeToggle.tsx` is the one-tap switch (desktop sidebar under
Publish, and the tablet top bar), open to signed-out visitors too. Picking
there writes the same key, replacing "auto". Many older pages still hardcode
light hex colours, so dark mode is uneven outside the token-based screens.

## SEO

`/` and `/social` are the **public feed** (PUBLIC_PATHS, merged from
feat/public-feed-anon-browsing 2026-10-10), so what Google renders for
`lokips.com/` is real posts. `Social.tsx` carries the homepage SEO (title,
description, `canonical="https://lokips.com/"`). `Auth.tsx` (`/auth`) has
its own sign-up title, the brand as its `h1` (tags changed level only — the
classes keep the look), one line of product copy and real `<a href>` footer
links (About / Terms / Privacy → `about.lokips.com`, App Store, Google Play). The positioning line (2026-10-13) is "a microblogging and AI platform … Web Network, an AI tools marketplace"; it is repeated in `index.html`, `Social.tsx`, `Auth.tsx` and `lib/og/meta-html.ts`, so change them together. `index.html` has the keyword title/description,
Organization (+ `sameAs` stores) / WebSite / MobileApplication JSON-LD, and
**static crawlable text inside `#root`** for crawlers that don't run JS —
`createRoot` replaces it on mount; keep it true to the product. Profiles, posts
and tools reach crawlers through the edge meta documents ([edge.md](edge.md)).
`public/sitemap.xml` lists `/` only (no entity sitemap yet). Sign-in/up is only
`/auth` (`?action=login|signup`); `/login`, `/signup`, `/auth/login` and
`/auth/signup` redirect there (2026-10-10 — the separate Login/Signup pages
were deleted).

## Multilingual

Seven languages: English plus Hindi, Marathi, Bengali, Tamil, Telugu and Kannada.
English is both the source language and the fallback.

| Piece | Where |
|---|---|
| Catalogue (all 7 dictionaries) | `lib/translations.ts` |
| Provider + `t()` | `contexts/LanguageContext.tsx` |
| Parity guard | `lib/translations.test.ts` |
| Picker | `pages/Settings.tsx` |
| Column | `users.language`, migration 054 |

`t(key, englishDefault?)` resolves chosen language -> English -> the inline
default -> a humanized key. **It never returns the raw key**: the spec forbids
showing one, so the last resort renders `nav.help_centre` as "Help centre" and
warns in dev.

> **`translations.test.ts` is the thing that keeps this honest.** Because
> English is the fallback, a key missing from one of the six is invisible in
> testing -- that label just renders English and nobody notices. The test
> asserts all seven dictionaries hold identical key sets, no blank values,
> matching `{placeholders}`, and that bare product names stay untranslated. Add
> a key to English without the other six and it fails.

- **The account owns the language**, not the browser. `setLanguage` writes
  localStorage *and* PATCHes `/users/me`; `useAuth.writeCachedUser` broadcasts
  `lokips-account-language` on every profile load so signing in on a new device
  adopts the account's choice. A local pick outranks an incoming account value
  for 8 s, so a refetch carrying the pre-change value cannot yank the UI back.
- **Web Network stays English** -- all of it, deliberately, per the spec: tool
  search, filters, results, insight, guidance, tool cards, tool pages, project
  upload, collaboration, library. Only the Developer Help booking flow inside
  `Services.tsx` is translated (`devhelp.*`). Product names -- Lokips, Web
  Network, Developer Help, Clips, Opinions, Portfolio, Bureaucrat -- are never
  translated anywhere.
- **Layout rule: never shrink the font to fit a translation.** Let a row grow.
  Verified in-browser: nav font stays 20px across en/hi/kn/ta while the drawer
  row grows 44px -> 68px (Kannada) -> 92px (Tamil), with nothing clipped.
- **Coverage is partial.** 31 of ~153 components read from the catalogue; the
  rest still hold English literals and simply render English. Run the audit in
  this file's history or grep for hardcoded JSX text to find the remainder.

## Gotchas

- **The "More" menu is written twice** — desktop `XLayout.tsx` and mobile
  `LogoDropdownMenu.tsx` — and neither reads `navigationConfig.ts`. Change both.
  Its items use the sidebar rows' classes (`gap-4 font-medium`, `w-6` icon,
  `text-xl`) so the dropdown reads as part of the sidebar.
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
  `img` gets `height: auto`. ≤768px: `header` — and any element whose class
  contains `header` (a CSS variable name in a class counts) — → `position: fixed` + white,
  `main` → 52px padding + `transform`, any class containing `topic` is painted
  white, `cover` (so `object-cover`) forced 120px tall, `.grid` → one column,
  `button:focus` loses its background, and a header with exactly
  `sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border`
  is pinned 80px down (Notifications, FollowersFollowing… still match; Saved
  steps out with `backdrop-blur`). Plain `top-0` is already right on phones:
  sticky offsets start inside the scroll container's 52px top padding, so a
  `top: 52px` lands 104px down (as Opinions' `--op-top` does on phones — its
  layout is laptop-only). ≤640px: buttons get `10px 16px`
  padding + 14px text; h1/h2 fixed sizes; every `[role="dialog"]` (and class
  containing `dialog`/`modal`) becomes a sheet `fixed` to the bottom of the
  LAYOUT viewport — under the on-screen keyboard. Touch screens: `button:hover`
  loses its background. Dozens more class SUBSTRINGS have rules (`tabs` →
  `overflow-x: auto`, which clips a zero-height layer's content to nothing;
  `feed` → full width, no margins; the exact `.ml-6` → 16px + 10px padding…):
  grep `class*=` in the three live CSS files before naming a class, and count
  CSS-variable names inside arbitrary-value classes. A page that needs its own look should do what Opinions
  does — a scoped `revert-layer !important` block (`.op-root` in `index.css`;
  `.lk-reset` is the same opt-out for any subtree, used by the new-posts pill
  and the Clips grid) plus avoiding those tags and substrings — rather than
  editing the global rules, which other pages depend on.
  That `header` rule also sets `z-index: 1000`, so XLayout's phone top bar
  covers anything lower: `ui/dialog`'s `DialogContent` (z-50, its built-in
  overlay can't be re-z'd) renders under it at ≤768px — overlays that must
  cover it use `z-[1010]`+. A dialog that must escape the ≤640px bottom-sheet
  pin can carry `.lk-vv` (in `index.css`, beside `.op-compose`) inside a
  wrapper that positions it.
- **Tailwind v4 has no config file.** Theme tokens are declared in
  `@theme inline` inside `src/index.css` (oklch colour space, indigo hue 260).
  Creating a `tailwind.config.ts` is wrong here. Fonts are self-hosted via
  `@fontsource` — no external font requests.
- **Web Network tool card logo** (`AIToolCard` in `Cards.tsx`): catalogue tools
  use a small favicon; it fills the banner (`!h-full object-contain p-2`) — the
  `!` is needed because legacy CSS forces `img { height: auto !important }`.
  Post text collapses at 260 characters (same on Android/iOS).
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
