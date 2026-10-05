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
- **Share on a feed post with media opens `Features/Messages/SendPostView.swift`**
  (share spec §1–§2) as a sheet from `Features/Feed/PostActionsBar.swift`;
  text-only posts and the Clips player (`VideosView.swift`) still use the system
  `ShareLink`. Focusing search drops the media preview. The 5-recipient cap is
  enforced here in the client because there is no batch share endpoint: the
  screen loops `findOrCreate` + `send` per recipient. Android must match it —
  keep the two in step.
- **Messages:** inbox rows and reply chips share one label rule,
  `Utilities/MessagePreviewLabel.swift` (the same strings as web and Android);
  `Conversation.Preview` decodes the optional `mediaUrl`, `sharedPostId`,
  `sharedPostMediaType`, `deletedForEveryone`, `documentName`. New share fields
  are decoded leniently so the app works against servers with or without them.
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
