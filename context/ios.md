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

`Features/Opinions/` (since 1.0.15) is an app copy of the "LokipsOpinions"
package — the reference design the other clients' vote triangles and layout
follow — running on **sample data on the device** (`SampleOpinions` in
`OpinionsModel.swift`); there is no Opinions API client yet, unlike web and
Android. `MainTabView` owns the one `OpinionsStore`, shows `OpinionsRootView`
over the tabs (not a sixth tab), forces the window light while it's up
(`LightOnlyScreenKey`), and exposes the store as `\.opinionsStore`.
`OpinionsSaved.swift` is the app-side glue: Saved → Opinions lists saved
L.Topics and opinions, and a tap posts `.lokipsOpenOpinion` → MainTabView sets
`store.openRequest` → the root view pushes that thread. Blank 65 C here: the
votes stay SF `arrowtriangle.*`, an opinion's views sit apart from its votes,
the compose sheet shows "You'll appear as <opinion ID>" above the editor, and
the editor is outlined (blue while focused) with a placeholder and a blue caret
and takes focus when the sheet opens, so it's plain where you're typing.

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
