# iOS app — `ios/`

**Last verified:** 2026-09-27 · Native SwiftUI, iOS 17+, 197 Swift files / ~40k lines

A shipped native app — not a wrapper around the web SPA. Version `1.0.14`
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
  offset-paged in the server's order (score, upvotes, newest) with `?focus=`.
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
- A topic logo is sent as a `data:image/jpeg;base64,…` URL of a 160 px square
  (`OpinionsLogo.encode`: centre crop, flattened onto white, quality stepped
  down to fit the API's 200,000-character cap) — any image UIKit reads, HEIC
  included. Create a Topic checks the name live (`/opinions/slug-available`)
  and shows a 409 under the name; posting an opinion shows a spinner and keeps
  the draft with an inline error on failure.
- The ⋯ (the feed post card's menu): on every opinion — your own → "Delete
  opinion" (confirmed), anyone else's → "Report opinion" (toast); in a thread's
  bar for the topic's creator → "Delete L.x?" (confirmed). The navigation
  stack lives in the store (`path`), so a deleted topic's thread pops to the
  Opinions home; topic cards in lists have no ⋯ (as on Android).

`MainTabView` owns the one store — RootView's `.id(user.id)` makes a new one
per account — shows `OpinionsRootView` over the tabs (not a sixth tab), forces
the window light while it's up (`LightOnlyScreenKey`), and exposes the store as
`\.opinionsStore`. `OpinionsSaved.swift` is the app-side glue: Saved →
Opinions loads `GET /opinions/saved` each time it shows, and a tap posts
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

## Gotchas

- Regenerate with `xcodegen` after any `project.yml` change; stale generated
  projects produce confusing build errors.
- **Response-shape changes in the backend break this app in the field.** It's a
  binary on user devices; you cannot redeploy it alongside the web app. Add
  fields, don't rename or remove them. See [monorepo.md](monorepo.md).
- Version `1.0.14` here vs Android `2.0.28` — the two clients version
  independently and have diverged. Don't infer one from the other.
- `docs/APP_STORE_READINESS.md`, `docs/IOS_REVIEW_LOG.md`, and
  `docs/IOS_STRESS_TEST_REPORT.md` carry submission history and known review
  friction. Read `IOS_REVIEW_LOG.md` before a resubmission.
- **Share on a feed post with media opens `Features/Messages/SendPostView.swift`**
  (share spec §1–§2) as a sheet from `Features/Feed/PostActionsBar.swift`;
  text-only posts and the Clips player (`VideosView.swift`) still use the system
  `ShareLink`. Focusing search drops the media preview. The 5-recipient cap is
  enforced here in the client because there is no batch share endpoint: the
  screen loops `findOrCreate` + `send` per recipient. Android must match it —
  keep the two in step.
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
