# iOS app — `ios/`

**Last verified:** 2026-09-27 · Native SwiftUI, iOS 17+, 197 Swift files / ~40k lines

A shipped native app — not a wrapper around the web SPA. Version `1.0.19`
(`project.yml`), bundle prefix `com.lokips`, iPhone + iPad (`TARGETED_DEVICE_FAMILY
"1,2"`), Swift 5.10 with **`SWIFT_STRICT_CONCURRENCY: complete`**.

## Build it

The `.xcodeproj` is **generated and gitignored** — never commit or hand-edit it.

```bash
cd ios
brew install xcodegen
xcodegen                    # project.yml → LokipsiOS.xcodeproj
open LokipsiOS.xcodeproj     # ⌘R
```

`DEVELOPMENT_TEAM` comes from the environment. API base URL is per-config:
Debug → `http://localhost:4000/api/v1`, Release → `https://api.lokips.com/api/v1`.
APNs environment follows the same split.

> **Pin exact dependency versions in `project.yml`.** Because the project file
> and `Package.resolved` are gitignored, a version *range* lets a fresh clone
> silently build different code. This already caused a production break:
> swift-collections 1.7.0 built under Xcode 27 strongly imports
> `_swift_initBorrow`, which only exists on iOS 27, crashing older iPhones on
> launch. The comment in `project.yml` documents it — don't undo that lesson.
> Fastlane runs `check_os_imports.py` to catch recurrences.

Dependencies are deliberately minimal: **Nuke** 12.9.0 (images) and
**KeychainAccess** 4.2.2 (token storage).

## Layout

| Path | Contents |
|---|---|
| `LokipsiOS/Features/` | 20 feature modules, one per surface |
| `LokipsiOS/Services/` | 26 service types — the API layer |
| `LokipsiOS/Stores/` | 9 observable stores — the state layer |
| `fastlane/` | `test`, `build`, `beta` (TestFlight), `release` lanes |

**Features (20):** Auth, Feed, Profile, Clubs, Messages, Notifications, Search,
Videos, Tools, Services, Companies, Ads, Analytics, Premium, Payouts,
Innovation, Saved, Settings, Support, More.

Feature parity with web is high but not total — `docs/IOS_PARITY_ROADMAP.md`
and `docs/FEATURE_PARITY_AUDIT.md` track the gaps. Check those before assuming
a web feature exists here.

## Networking & auth

`HTTPClient` is an **`actor`** — all requests serialise through it, which is how
the app satisfies complete strict concurrency. Every `*Service` type
(`AuthService`, `PostService`, `MessageService`, …) wraps it; 26 of them, roughly
mirroring the backend's route modules.

> **`client.request(_:)` — the no-return variant — never looks at the status
> code.** It only `perform`s; the 401/403/404/409 mapping lives in `decode`,
> which only `request(_:as:)` reaches. A DELETE sent through `request(_:)` that
> the server refuses "succeeds" silently. When a failure must surface, use
> `_ = try await client.request(endpoint, as: EmptyResponse.self)` (as
> `OpinionsService` does) — `EmptyResponse` decodes any JSON body.

The JWT lives in the **Keychain** (via KeychainAccess), not `UserDefaults`, and
is sent as `Authorization: Bearer`. `MultiAccountStore` supports multiple signed-in
accounts, so token handling is per-account — check it before touching auth.

**Stores:** `AuthStore`, `FeedStore`, `InboxStore`, `NotificationStore`,
`SubscriptionStore`, `MultiAccountStore`, `AccountBlockStore`, `ProfileCache`,
`PushTokenStore`.

Push is APNs, registered through `DeviceTokenService` → `POST /devices/register`.
The backend no-ops push when APNs env vars are unset, so local dev is safe.

## Follows, profiles and sign-up (Blank 67)

- **Profiles are fetched signed in.** `UserService.byUsername` and
  `FollowService.followers/following(of:)` send the token (the routes only
  soft-authenticate, so a stale token reads as anonymous, never a 401). Until
  2026-10-05 they were anonymous, so the server couldn't say whether the viewer
  follows, served a followed private account as its locked stub, and its lists
  403'd. `User` decodes the viewer-relative `isFollowing` / `isFollowRequested`
  / `followsYou` as optionals (nil = an older backend or an anonymous fetch).
- **One rule for the follow button:** `Features/Profile/FollowState.swift`.
  The server's fields win; without them the session's record — the signed-in
  user's `followingList` and the follow requests sent this session — decides.
  Follower counts come from the follow response's `followers` when present,
  else move ±1 only when the follow really changed (a request is no follower).
- **Every successful follow/unfollow calls `AuthStore.setFollowing`** (profile,
  post menu, Clips pill, Who to follow, hashtag people, search people, chat menu,
  own Following list). It updates and persists the cached user's
  `followingList`/`following`, remembers pending requests, and moves the target's
  `ProfileCache` entry (`noteFollow`). A stale `followingList` is what made a
  refreshed profile say "Follow" again (B7). It changes `phase` in place, so
  `LokipsApp` skips its sign-in work when the account is the same
  (`isSameSession`) — otherwise every follow re-identified and re-registered push.
- `ProfileView` ignores the follow fields of a fetch that started before a tap
  landed or while it was in flight (`followEpoch`, bumped as the call starts
  and again as it ends), so a pull-to-refresh never downgrades a confirmed
  state; its `.refreshable` runs in its own `Task` (SwiftUI cancelled the pull's
  task, and the requests with it). A private account's locked stub has no
  counts on the wire, so a request leaves the shown follower count alone.
- `ProfileCache.warm` (search rows) only fills gaps — a search row's
  `followers` is always 0 and it has no viewer fields, and search re-runs on
  every return to it, so overwriting made a revisit open on "0 Followers".
- The Clips Follow pill (`VideosView`) mirrors the session's `followingList`
  both ways (`onChange`), so an unfollow on a profile opened from a clip shows.
- Tapping a profile photo opens `Components/AvatarViewer.swift` (B9: a large
  circle on a dim backdrop, × or a tap outside closes; only when there is a
  photo) — a full-screen cover presented without its slide
  (`AvatarViewer.present`), so it fades in over the page.
- **Sign-up keeps its email-code step.** `SignupView` holds the auth flow on
  appear (as `CreateCompanyView` always did) and shows the code as its own step
  4; Back there (and on the company wizard's step 5) calls
  `AuthStore.abandonPendingSignup()`, which drops only the parked pending phase —
  never a sign-out or account switch — so every field is kept. On that step
  the sheet can't be swiped away: a swipe down goes one step back instead
  (`Components/SheetDismissAttempt.swift` — `onSheetDismissAttempt` proxies the
  sheet's presentation-controller delegate, which SwiftUI owns, for
  `presentationControllerDidAttemptToDismiss`), and a swipe in from the left
  edge goes one step back on steps 2–4 (the steps aren't pushed, so iOS gives
  none). Closing the form unverified abandons, then releases.
  `NavDrawer`'s `AddAccountCover` ignores the nil `user` a held pending signup
  reads as. The root `EmailVerificationView` is now only reached by a signed-in
  account whose email isn't verified.
- **A pending signup holds no username** (backend migration 051). Username
  fields ask `GET /auth/username-available` (`UsernameAvailability.check`):
  exact; a failed check says "Couldn't check right now" and never "available";
  a 404 (older backend) falls back to the screen's old check (search for
  sign-up, `/auth/exists` for the company User ID). A 409 naming the username
  (`SignupConflict`) — at signup, or "username @x was just taken" at verify —
  goes back to the username step (company: step 1) with the server's words
  under the field; one naming the email goes to the email's step.
- UI tour: `LokipsiOSUITests/ProfileAuthTour` (seed `tools/seed_navbar_tour.sh`
  then `tools/seed_profile_auth_tour.sh`: a private @meeraprivate and
  @kavyaphoto with a photo uploaded to the backend's own `/uploads`). Run it
  against a Blank 67 backend (NODE_ENV=development, so the code 000000 works):
  it covers follow/refresh/revisit, a request to a private account, a follow
  from a post's ⋯ menu (`post-menu`), the avatar viewer, the sign-up Back and
  swipe paths, the username races (individual and company) and the add-account
  cover. Unit tests: `LokipsiOSTests/ProfileAuthTests`. After re-creating the
  tour database, clear the app's saved sessions (`lokips_accounts`, see the
  tour's header) — a log out falls back to the oldest saved session, and one
  from a dropped database 401s and leaves the app signed out.

## CI & release

`.github/workflows/ios.yml` builds and unit-tests on **Xcode 27 (public
preview)** on `ios/**` changes, and runs `stress-test.sh` against a live seeded
backend. It does **not** upload to the App Store — Fastlane's `beta`/`release`
lanes do that manually.

## Opinions

`Features/Opinions/` (since 1.0.15) keeps the "LokipsOpinions" package's
screens and look — the reference design the other clients' vote triangles and
layout follow — and since Blank 67 (2026-10-05) runs on the **Opinions API**
(`backend/src/routes/opinions.routes.ts`, the one web and Android use) through
`Services/OpinionsService.swift`. The package's `SampleOpinions` and its fixed
viewer (@bapu / `opnion7X9K2M`) are gone.

- `OpinionsStore` (`OpinionsModel.swift`) is `@MainActor @Observable`: topics
  and opinions live once each, by id (`topicsById` / `opinionsById`), and the
  lists — home, each thread, My Opinions, Saved — keep ids, so a vote, save,
  view or delete shows on every screen at once (web's `store.ts` works the
  same way). Home is every topic newest first (the server has no "featured"
  flag), keyset-paged; re-shown, it merges a fresh first page in. Threads are
  offset-paged (30 a page) in the server's order (score, upvotes, newest)
  with `?focus=`.
- **Every paged list is a `LazyVStack`** with `OpinionsMore` at its end: a
  spinner, one view per cursor, whose `.task` asks for the next page when it
  scrolls into view (or the page's error with Try again —
  `homeMoreError` / `mineMoreError` / a thread's `moreError`). The store runs
  each page load in a task of its own, one per list and cursor, so a spinner
  scrolling away doesn't cancel it and two can't fetch it twice. Don't turn a
  thread or My Opinions back into a plain `VStack`: it builds every row and the
  spinner up front — views counted for rows nobody saw, and paging stopped at
  60 (Blank 67 review P0). A thread opened at an opinion (`focusId`: Saved, My
  Opinions) centres it only when it isn't already wholly on screen: centring
  one of the first rows asks for an offset above the top, which the lazy list
  didn't always clamp (opened from Saved on the dark theme, as the window turns
  light, it left a ~100 pt blank band over the topic).
- The viewer's opinion ID comes from `GET /opinions/me` (compose sheet, "My
  ID"). Ownership is the server's `isMine` (topics and opinions).
- **The server's vote counts already include your vote** — a vote moves the
  counts by the difference at once, settles on the answer (re-ranking only
  then) and rolls back with a toast on failure; a per-item generation keeps a
  late answer from undoing a later tap. Saves work the same way; `isSaved`
  comes from the server.
- Views are batched: `noteTopicSeen` / `noteOpinionSeen` → one `POST
  /opinions/views` 1.5 s later (≤50 topics / 100 opinions per request), each
  id at most once an hour from the client; the server counts once an hour too.
  A row notes its view when it's actually on screen (`onShown`: iOS 18's
  `onScrollVisibilityChange`, 10% of an opinion / 35% of a topic card, as web's
  IntersectionObserver); on iOS 17 it falls back to the lazy stack's
  `onAppear`, which also fires for a row or two built below the edge.
- The "bt" mark's colour is Android's rule (`btColor`, `LTopicCard.kt`):
  32-bit FNV-1a over the seed's UTF-16 units, modulo the package's five
  colours (`BtMark.paletteIndex`). Never `hashValue` — Swift seeds it per
  process. Web's `avatarBackground` (`components/opinions/store.ts`) is a
  different rule (seven colours, gradients), so web's marks don't match.
- A topic logo is sent as a `data:image/jpeg;base64,…` URL of a 160 px square
  (`OpinionsLogo.encode`: centre crop, flattened onto white, quality stepped
  down to fit the API's 200,000-character cap) — any image UIKit reads, HEIC
  included. Create a Topic checks the name live (`/opinions/slug-available`)
  and shows a 409 under the name; posting an opinion shows a spinner and keeps
  the draft with an inline error on failure. Requests outlive their screens:
  a create that returns after Back keeps the topic (on home) but leaves the
  stack alone (`ScreenPresence` + `OpinionsStore.closeCreate`, which only pops
  `.create` off the top); Cancel is disabled while an opinion posts.
- The ⋯ (the feed post card's menu): on every opinion — your own → "Delete
  opinion" (confirmed), anyone else's → "Report opinion" (toast); in a thread's
  bar for the topic's creator → "Delete L.x?" (confirmed). The navigation
  stack lives in the store (`path`), so a deleted topic's thread pops to the
  Opinions home; topic cards in lists have no ⋯ (as on Android).

`MainTabView` owns the one store — RootView's `.id(user.id)` makes a new one
per account — shows `OpinionsRootView` over the tabs (not a sixth tab), forces
the window light while it's up (`LightOnlyScreenKey`), and exposes the store as
`\.opinionsStore`. `OpinionsSaved.swift` is the app-side glue: Saved →
Opinions loads `GET /opinions/saved` each time it shows — a white list in the
light scheme even on the dark theme (its rows use `LokipsColor`'s fixed light
colours; on Saved's black page they were unreadable) — and a tap posts
`.lokipsOpenOpinion` → MainTabView sets `store.openRequest` → the root view
pushes that thread (which loads the topic itself if it isn't cached). Blank 65 C
here: the votes stay SF `arrowtriangle.*`, an opinion's views sit apart from
its votes, the compose sheet shows "You'll appear as <opinion ID>" above the
editor, and the editor is outlined (blue while focused) with a placeholder and
a blue caret and takes focus when the sheet opens.

Tests: `OpinionsStoreTests` drive the store through a stubbed `URLSession`;
`LokipsiOSUITests/OpinionsServerTour` runs the screens against a local backend
seeded by `tools/seed_navbar_tour.sh` then `tools/seed_opinions_tour.sh`
(re-run the latter before each tour — it wipes the Opinions tables).
`test_opinionsServerTour` walks the flows (and relaunches in the dark theme to
check Saved → Opinions by screenshot luminance);
`test_longThreadPagesAsYouScroll` scrolls the seed's 95-opinion L.Longthread
to its end and checks against the server that only on-screen rows were
counted.

## Search — admin cards (Admin Dev Handoff §9, FrostGlass, 2026-10-11)

Before a query Search is still Trending | News | Clips (Blank 65 — the
handoff's design shows People; Clips stays). The two first tabs carry the
cards admins publish from the Lokips Admin panel (`curated_hero_cards`):

- **Trending** loads `GET /trending` (`SearchService.trending()`): the hero
  (if any), then "Rising in India" — `"{rank} · {category}"`, `#Tag` (as
  people write it, from the server), "N posts on Lokips" (`CompactNumber`)
  and the row's 7-day `spark` as a sparkline. If the route fails it falls
  back to `/trending/topics` (no hero; rows read "· Trending", no sparkline),
  so an older server still shows the list.
- **News** loads `GET /news` (`newsCards()`) alongside `/posts/news`: the two
  heroes → "More stories" (the three article rows) → the #news posts,
  unchanged. Either request can fail alone.
- Both bodies are **snake_case** (they mirror the admin panel's contract,
  unlike the rest of /api/v1) — `HeroCard`, `TrendingRow`, `SearchTrending`,
  `SearchNewsCards` in `Models/SearchResults.swift` decode with CodingKeys,
  leniently (unknown `badge_color` → blue, missing chips → [], no `spark` → nil).
- **The look is the handoff's "Lokips FrostGlass PhoneFormat" mock** in light
  mode (user, 2026-10-11 — web and Android went the same way on 2026-10-10,
  reversing the earlier "blend into the app" call), the same numbers as web
  `SearchHeroCards.tsx` / Android `HeroCards.kt`:
  `Features/Search/SearchHeroCards.swift` — `HeroBand` (the #E0F2FE sky wash
  under the tabs, fading into the page), `SearchHeroCard` (18pt corners, 1.5pt
  #7DD3FC border, blue shadow; badge pill #0284C7 / #0C4A6E / #DC2626 with a
  white dot that pulses for "live"/"breaking"; 18pt bold headline, 2 lines;
  `cardTags` chips — the admin's `chips`, or the card's hashtags when it has
  none (web/Android put the hashtags first; the mock shows chips alone), as
  many WHOLE ones as fit beside the #1D9BF0 CTA), `SearchTrendRow` / `SearchFeatureRow`
  (12pt uppercase kickers with 0.1em tracking, #EFF3F4 full-bleed hairlines,
  48×24 sparkline), `SearchSectionHeader`. Search bar (40pt pill, "Search
  people, topics, AI tools") and text-only tabs (17pt, ink when selected, a
  60×3 underline) follow the mock in `SearchView` and `SearchResultsScreen`.
  Dark mode keeps the theme and dims the sky (Android's values).
- **The lower nav bar shows on Search too** (the mock draws it; 1.0.19):
  `LowerNavBar(page: .search)` — Home current (Search is part of Home) and
  going to Social, Clips on Search's own stack, Opinions/Messages via
  MainTabView. Mounted on Search's root with `safeAreaInset`, so anything
  pushed (a hashtag's results, a post, a profile) replaces it, and hidden
  while the field has the keyboard. `NavBarVerifyTour` step 04 checks it.
- **The mock's CSS px are used as points.** Its HTML is laid out about 460px
  wide, so a phone screenshot of it shows everything at ~80–88%; on a 6.1–6.3"
  iPhone the app is that much larger and a long headline wraps sooner. A
  denser look would need scaling the sections, not changing the numbers.
- A tap (`SearchView.openCard`): `topic_broadcast` → the hashtag results for
  the WHOLE `hashtag` ("#Delhi #JantarMantar" finds either — `SearchService`
  keeps the query's #s; until 2026-10-11 it dropped the first one, so only the
  last tag was searched); `external_article` → `SFSafariViewController` via
  `Utilities/InAppBrowser` (also the Razorpay checkout's presenter), **only**
  for an http(s) URL — `HeroCard.safeArticleURL` re-checks what the server
  already enforced. `SearchSessionCache` keeps both responses for its 30 s.
- Tests: `LokipsiOSTests/SearchHeroCardTests` (decoding, `cardTags`,
  `sparkPoints`, URLs); `NavBarVerifyTour.test_searchAdminCards` against a
  local backend seeded with `tools/seed_search_cards.sh` (the mock's own
  content; `TEST_RUNNER_NAVTOUR_THEME=dark` for dark).

## Gotchas

- Regenerate with `xcodegen` after any `project.yml` change; stale generated
  projects produce confusing build errors.
- **Response-shape changes in the backend break this app in the field.** It's a
  binary on user devices; you cannot redeploy it alongside the web app. Add
  fields, don't rename or remove them. See [monorepo.md](monorepo.md).
- Version `1.0.19` here vs Android `2.0.29` — the two clients version
  independently and have diverged. Don't infer one from the other.
- `docs/APP_STORE_READINESS.md`, `docs/IOS_REVIEW_LOG.md`, and
  `docs/IOS_STRESS_TEST_REPORT.md` carry submission history and known review
  friction. Read `IOS_REVIEW_LOG.md` before a resubmission.
- **Share on any post with media opens `Features/Messages/SendPostView.swift`**
  (share spec v2 + Blank 67) — from every `PostActionsBar` (feed, profile,
  search, saved and hashtag cards, the post page) and from the Clips player's
  Share (`VideosView.swift`). Text-only posts keep the system `ShareLink`.
  **Present it only through `SendPostPresenter.shared.present(...)`**:
  `MainTabView` owns the one `.sheet(item:)`. A sheet on a card died with it —
  coming back from WhatsApp brings a new Social feed (`FeedStore.newFeedDue` →
  `.id(feedRound)` rebuilds every row), which closed the screen with everything
  picked. While it's up `VideoOverlay` (`FeedVideoAutoplay.swift`) pauses every
  other video — `FeedVideoPlayerController`s (feed, post hero, profile) and the
  Clips reel — and plays them on after; the preview's own player is created
  with `ownsOverlay: true` so the overlay doesn't hold it.
  The screen has ONE "Search people" field (a pinned section header with a
  stable identity — two fields, one per state, tore the keyboard down on the
  focusing tap): focusing it removes the preview (search mode); back, ×, the
  keyboard's Search key or any unfocus leave it, and a swipe down on the sheet
  leaves it instead of closing (`interactiveDismissDisabled` +
  `SheetDismissAttemptReader`, which wraps — never replaces — SwiftUI's
  presentation-controller delegate). The 5-recipient cap is client-side (no
  batch endpoint): the screen loops `findOrCreate` + `MessageService.share` per
  person; on a partial failure it stays open with the failed people still
  picked and named (`ShareSendFailure`: any 403 → "This account is not
  accepting messages."); when everyone got it, it closes and the presenter
  shows "Sent" once the sheet is gone (`confirmOnClose` — a toast shown from
  the sheet slid away with it). The sheet's `onDismiss` lands after its slide
  away, and would clear a request made meanwhile, so `present` ignores a
  Share tapped while the last sheet is still closing (`didShow` sets
  `shownId`, only `didDismiss`/`reset` clear it). The server re-checks every share, even in an existing
  thread (403 `NotAcceptingMessages`; 404 `PostUnavailable` shows the server's
  "This post is no longer available."). `postShared` is tracked on an actual send /
  Copy link / WhatsApp, never on opening. Android and web must match it — keep
  them in step. UI tour: `LokipsiOSUITests/ShareInboxTour` on a local backend
  seeded by `tools/seed_navbar_tour.sh` then `tools/seed_share_tour.sh`, with
  `tools/serve_clips.py` serving the directory `tools/make_share_media.sh`
  builds (the clips plus the tour's photos and 16:9 clip; export
  `TEST_RUNNER_API_ORIGIN`, `TEST_RUNNER_CLIP_BASE`, `TEST_RUNNER_SHOT_DIR`).
- **Shared-post media is sized to the media** (`Utilities/ShareMedia.swift`,
  `Features/Messages/SharedPostMedia.swift`): the chat card is 240 wide, the
  Send preview full width but at most 320 tall, each with the media's aspect
  (`mediaMeta` when the server sends it, else measured on load) clamped to
  9:16…16:9, so the type badge and @handle pill are ON the media. A clip's still
  is a frame of the video (`PosterFrameCache`) — never `CachedImage` on an .mp4,
  which Nuke can't decode (NukeVideo isn't linked) and drew a grey box.
- **Messages:** inbox rows and reply chips share one label rule,
  `Utilities/MessagePreviewLabel.swift` (the same strings as web and Android);
  `Conversation.Preview` decodes the optional `mediaUrl`, `sharedPostId`,
  `sharedPostMediaType`, `deletedForEveryone`, `documentName`. A share renders
  the note as a normal bubble ABOVE its card, time and ticks under the card; a
  card's tap opens the Clips player at that clip (`.lokipsOpenVideos` +
  `MoreRoute.videos`) or the post page, on both sides, and a post the viewer
  can no longer open says so instead of opening something else. **`VideosView`
  never inserts the start clip in front of reels already on screen**: the
  paging scroll view keeps its place, so the reel that was showing played
  instead (a clip outside the first page — a legacy type-less one, an older
  one — opened on the wrong reel). `load()` settles the start clip before the
  pager first draws; a player already showing reels puts it after the current
  one and scrolls to it. A chat photo
  opens `Components/ImageViewer.swift` (full screen, pinch/double-tap zoom,
  swipe down to close). New share fields are decoded leniently so the app works
  against servers with or without them.
- **`HTTPClient.request(_:)` (no result type) never checks the HTTP status** —
  only `request(_:as:)` turns a 4xx/5xx into an `APIError`. Use
  `request(_:as: EmptyResponse.self)` when a failure must be seen. A 403's
  `APIError.forbidden(code:)` comes from the body's `code` (`Blocked`,
  `NotAcceptingMessages`, …); on `/api/v1` `error` is only the status text.
  `APIError.serverMessage` is the server's sentence as sent (`errorDescription`
  decorates a 404 as "… not found.").
- **`Utilities/MediaAspect.swift` is one of three copies** of the Fit-don't-crop
  rule (web and Android hold the others) — see [monorepo.md](monorepo.md). The
  video gravity in `Features/Videos/VideosView.swift` and
  `Features/Feed/FeedVideoAutoplay.swift` must never go back to
  `.resizeAspectFill` unconditionally; that cropped faces. Note the reels
  observer hops to main *then* calls `MainActor.assumeIsolated`, because KVO
  doesn't promise a thread and this target builds with strict concurrency.
- Apple IAP receipts are **not** signature-verified server-side
  (`backend/src/routes/premium.routes.ts:95`) — the backend trusts device-side
  StoreKit validation. Relevant if you touch purchase flows.
