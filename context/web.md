# Web app — `src/`

**Last verified:** 2026-09-27 · React 18 + Vite 5 + TypeScript + Tailwind v4 + shadcn/ui

The primary Lokips client. A single-page app, ~277 files / ~76k lines, deployed
to Vercel. Talks only to `/api/v1`; it has no server of its own (but see
[edge.md](edge.md) for the edge layer that wraps it).

## Run it

```bash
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
| `src/pages/` | 38 page components |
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

**Clubs was removed from the web app (2026-09-27)** and replaced by the Opinions
section. `/clubs`, `/clubs/create` and `/club/:id` now redirect to `/opinions`
rather than 404, because shared links and bookmarks are still out there; the
Profile tab `?tab=clubs` maps to `?tab=topics` for the same reason
(`Profile.tsx:67`). **Clubs is still live on iOS and Android**, and the backend
club routes and tables are untouched — do not delete them.

Authenticated routes render inside `XLayout`. Vanity URLs (`/u/:username`,
`/@:username`) resolve through `src/components/HandleRedirects.tsx` — note the
comment there about React Router v6 not matching a literal `@` glued to a param,
which the edge middleware also had to work around.

## State

There is **no Redux and effectively no Zustand** — `zustand` is a declared
dependency but imported in exactly one file
(`src/components/LibraryUploadSection.tsx`). `@tanstack/react-query` is
configured in `App.tsx:200` (`staleTime` 5 min, `retry` 1) but the major
surfaces don't use it. **Context is the state layer.** Know this before
reaching for a new pattern.

| Context | Owns |
|---|---|
| `PostDistributionContext` | Feed posts, cursor pagination, trending, profile. Polls for new posts every 45s and buffers them behind a "new posts" pill rather than injecting them |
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

## Opinions / L.Topics

Two surfaces, one shared card, opposite privacy models:

| Surface | Shows |
|---|---|
| `pages/Opinions.tsx` | Tab 1 — the L.Topics feed. Tab 2 — "My Opinions" |
| `pages/TopicDetail.tsx` | One topic (attributed) + its opinions (anonymous) |
| Profile → L.Topics tab | That user's topics, via `GET /topics?creator=<handle>` |

- **`components/TopicCard.tsx` is the only L.Topic card.** The Opinions feed and
  the profile tab both render it — that's what keeps them identical, rather than
  two copies that drift. The profile passes `hideCreator`.
- **The layout is the product prototype's**, not shadcn defaults: square letter
  mark, name in primary, "N opinions · Created X ago", description, creator
  handle pinned top-right, then Write opinion / View opinion thread. Labels come
  from `lib/opinionsFormat.ts` — `formatAgo`, `topicCreatedLabel`,
  `topicDisplayName`, `avatarBackground`. Put new Opinions copy helpers there,
  not in a component, or the feed and the profile will word things differently.
- **Topic names are `L.` + an alphanumeric slug** (`L.diwali2026`). The create
  form enforces `TOPIC_SLUG_RE`; `topics.title` stores the bare slug and
  `topicDisplayName()` adds the prefix at render. Topics created before this
  convention hold free-form sentences, which that helper leaves alone.
- Two URL contracts on `/topic/:id` — `?compose=1` opens the composer on arrival
  (what `TopicCard`'s Write opinion uses, so there is one posting path), and
  `#opinion-<id>` scrolls to and highlights one opinion.
- **Opinions are anonymous to other users but not unlinkable.** Each renders the
  author's Opinion ID (`opinion` + 6 alphanumerics, stable per account), so two
  opinions with the same ID came from one person — nobody can say *which*
  person. Product copy says "anonymous" (`Opinions.tsx`, the composer); it is
  accurate about what readers can learn, and the composer names the exact ID
  that will be published rather than leaving it vague.
- **Never render an Opinion ID next to a username.** `ApiOpinion` carries no
  account, and `User.opinionId` is populated *only* for the signed-in user
  (`publicUser` omits it server-side, so it is undefined on every other
  profile). Pairing the two attributes every opinion that account has written.
  `components/OpinionCard.tsx` has no avatar/name prop by design — its coloured
  mark is seeded from the Opinion ID itself, never from anything account-derived.
- **Opinions never render on a profile**, and the backend exposes no per-user
  opinion listing. "My Opinions" (`GET /opinions/mine`) is the only list of one
  person's opinions and is gated to that person. See `lib/api/opinions.ts`.
- `useMyOpinions(enabled)` only fetches once its tab is opened, so the private
  request never fires for someone just browsing topics.

## Gotchas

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
