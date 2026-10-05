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

**Sharing a post** (share spec v2, 2026-10-03; reworked for Blank 67, 2026-10-05): every post's Share opens `components/SendPostDialog.tsx` — feed / profile / search / saved / hashtag cards and the post page through `UniversalPostActions` (it used to open a Copy-link dropdown, so media could only be sent from `PostDetailModal`), `PostDetailModal` through `UniversalShareModal` (which delegates for `itemType === 'post'`; tools and replies keep the generic sheet), and the reel Share in `pages/Videos.tsx`. `sendTargetFor()` reads any of those post shapes (media may sit in `videos`/`images`). A text-only post gets the same screen with a text preview — no black box, no photo badge (the apps keep the platform share sheet for those). One column at every width. The header — back, "Send video"/"Send post", Copy link (check mark ~1.5 s + toast; a toast when the clipboard refuses) and WhatsApp (the real mark on #25D366, `https://wa.me/?text=<url>`) — stays in every state. The preview is the media alone in a box sized to its aspect (`mediaMeta[0]`, else measured on load, clamped 9:16…16:9 — `mediaMetaAspect` in `lib/sharedPost.ts`), capped at 320px and narrowed so its edges ARE the media's; the type badge and the author's avatar + @handle (`components/ShareMediaMarks.tsx`) sit inside it, ON the media. `.lk-fill` (index.css) lets the media fill that box despite the legacy `img { height: auto }`. A tap on a clip's preview plays it WITH sound, another pauses; unmounting releases the element. While open it holds playback (`lib/playbackHold.ts`): every other playing `<video>` (feed, reel) is paused, `FeedVideo` doesn't start a clip that scrolls into view meanwhile (it did, with sound, as Share was tapped) but starts it on close if still in view, anything that starts anyway is stopped, and on close they resume. An `AbortError` from `play()` (a pause landing first) is not "autoplay blocked" in `FeedVideo` or the reel — it used to mute them. Focusing Search people is search mode (§S6, P-i) at every width: the preview leaves the layout, the one search field (never remounted, so focus and the keyboard survive) sits under the header, the list fills the space above the keyboard, and the note + Send row hides unless someone is picked (then a compact "Send to …" bar). Back, Esc, browser back (one same-URL history entry is kept while open), the field's ×, Enter and a plain blur leave search mode first; buttons inside never take focus from the field (`onMouseDown` preventDefault — the blur used to end search mode before the tap landed). Rows: avatar, name + `VerifiedBadge`, @handle, a select circle. Sending is `findOrCreate` + one `sharedPostId` message per person (5 max, client-side), each result on its own (P-b): any 403 reads exactly "This account is not accepting messages." (`shareFailureText`; "@user: …" when several were picked), offline the app's offline text, anything else the server's message; delivered people leave the selection, failed ones stay ticked and named, and only when everyone got it does the dialog close with "Sent". Closing resets everything (the dialog stays mounted under every card, and a reopen used to re-send to the last picks); responses for an older query or a closed dialog are dropped, and paging has its own in-flight flag. Built from the Radix primitives, not `ui/dialog`'s `DialogContent`: overlay and wrapper at `z-[10050]`, above XLayout's phone top bar (z-index 1000, see Gotchas) AND `PostDetailModal` (`z-[10001]`, which it used to open invisibly behind); the wrapper is sized to the VISUAL viewport (`useVisibleViewport`) and the dialog (`.lk-vv`) fills it; the wrapper stops click propagation (React bubbles portal events up the component tree — taps used to pause the reel or open the post behind).

**Inbox share card** (`components/SharedPostCard.tsx`, rendered by `Messages.tsx`): the media alone, 240px wide and as tall as its aspect (the preview's rule), a play button only on video, the type badge upper-right and the avatar + @handle lower-right ON the media; a text-only post is a compact text card, and `sharedPost: null` reads "This post is no longer available". The sender's note is an ordinary bubble ABOVE the card (blue on the sender's side), time and ticks under it. The bubble gestures cover the whole group, so a tap on the card is decided there (`tapOn` — the bubble captures the pointer for swipe-to-reply, so the link's own click never fires): a clip opens `/videos?post=<id>`, anything else `/post/<id>`, on both sides; a long press opens the message menu (a share with no note offers "Copy link"). The Clips page plays that clip first, then the stream; a post that is gone or isn't a clip shows "This post is no longer available" (offline: "Try again") instead of silently playing other clips. The open chat lives in the URL (`/messages?c=<id>`), so back from a clip lands in the same chat. Inbox rows and reply quotes are labelled by `messagePreviewLabel` (`lib/sharedPost.ts`, the same rule on every client, P-f): the note wins; else "📹 Shared a clip", "Shared a post", "📎 <file>", "📷 Photo" or "This message was deleted", after "You: " on your own. A post is a video when `mediaType === 'video'` or, with no type, its first file ends in .mp4/.mov/.m4v/.webm/.avi, query ignored (`isVideoPost` — legacy rows). Read when present (additive, 2026-10-05): `sharedPost.mediaMeta`, `lastMessage.deletedForEveryone` / `documentName`. Android/iOS counterparts: `SendPostScreen.kt` / `SendPostView.swift`.

**Photo viewer.** `components/ImageViewer.tsx` is the one full-screen photo viewer (Radix, `z-[1100]`; X, Esc or a tap beside the photo closes it; fitted, never cropped; `round` shows a large circle on a dim backdrop, for profile pictures, the way instagram.com does). A photo can be looked at closely (2026-10-05): double-tap / double-click zooms in on that spot and back out, two fingers (or a trackpad's ctrl + wheel) pinch, a zoomed photo pans, and a swipe down on the un-zoomed photo dismisses it, the backdrop fading as it goes. A chat photo opens it on tap — detected by the bubble's gesture handlers (`tapOn` in `Messages.tsx`, which also routes share-card taps), because the bubble captures the pointer for swipe-to-reply, so a click handler on the `<img>` never fires; a long press still opens the message menu. A message with a `document` doesn't render its `mediaUrl` as a photo. The profile page's big avatar opens it `round` when the user has an avatar.

**Signup** (`pages/Auth.tsx`) is a 4-step modal (name/email/DOB → username →
password → email code) whose steps are state, not URLs. Past step 1 it keeps
one extra same-URL history entry, so browser/phone back goes ONE step back
instead of leaving `/auth` with everything typed (2026-10-04); the in-modal
arrow does the same. If the code step's confirm 409s because someone verified
the username first, `EmailVerificationStep`'s `onUsernameTaken` sends the user
to step 2 with the server's message, every other field kept. The username step
asks `checkUsernameAvailable` (`lib/api/auth.ts`) → `GET /auth/username-available`,
an exact, case-insensitive match against REGISTERED accounts (a pending signup
holds no name); a server without that route (404) falls back to an exact match
over `/users/search`. Any other failure says the name couldn't be checked, with
"Try again" — never "available" — and doesn't block Next (the server decides).

**Company sign-up** (`pages/CreateCompany.tsx`, a 5-step page: step 1 holds the
Company User ID, step 5 the email code) follows the same rules (2026-10-05): the
ID is checked live with the same call; past step 1 one extra same-URL history
entry makes browser/phone back go one step back with every field kept, and the
page's "Back" link and the step arrow do the same (only step 1 leaves for
`/auth`); a refusal mentioning the username — at signup, or a 409 at the code's
confirm because someone verified the ID first — goes back to step 1 with the
server's words under the field, everything else kept.

**Follow state** (2026-10-05). A profile's Follow button takes `isFollowing` /
`isFollowRequested` from `GET /users/:username` (additive viewer-relative fields;
absent on older servers and for anonymous viewers, when the signed-in user's
`followingList` decides) — `hooks/useProfileData.ts`. Every successful follow or
unfollow through `lib/api/follows.ts` fires `lokips-follow-changed`, and
`useAuth` patches the cached user's `followingList` / `following` and broadcasts
it; the list used to stay stale until the next (debounced) `/auth/me`, so a
refreshed profile read "Follow" for someone just followed and a tap counted the
follower twice. A private account's pending request shows "Requested" (no +1; a
tap withdraws it). The follower count is the server's `followers` from the
follow/unfollow response — a local ±1 only on a server without it. The Clips
page's Follow now calls the API too (it used to edit the localStorage user only).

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

All Vitest (`npx vitest run`, 35 files as of 2026-10-05): helpers (`apiClient`,
`api/{auth,analytics,mediaAnalysis}`, `useAuth`, `payments`, `timezone`,
`storageUtils`, `feedShuffle`, `feedOrder`, `reelList`, `mediaAspect`,
`mediaMeasure`, `multiAccountStore`, `composer/attachments`,
`usePullToRefresh`), the feed (`contexts/PostDistributionContext`,
`hooks/useFeedFreshness`, `feed/NewPostsPill`, `feed/FeedVideo`), Opinions (`opinions/store`,
`opinions/OpinionsUI`), sharing (`lib/sharedPost`, `lib/playbackHold`, `SendPostDialog`,
`UniversalPostActions`, `SharedPostCard`, `pages/Messages`, `pages/Videos`), follow state
(`hooks/useProfileData`, `hooks/useAuth.follow`), `ImageViewer` and pages
(`EnhancedDashboard`, `SearchPage` — which also covers the search results'
tabs — and `CreateCompany`). `vitest.config.ts` compiles JSX with the
automatic runtime, like the app; without it every component render failed with
"React is not defined".

Coverage is still thin relative to 42 pages and ~103 components: no
integration test for login → feed or post creation. Adding one alongside a
change in those areas is worth more than a unit test on a helper.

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
