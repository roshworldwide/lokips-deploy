# iOS app — `ios/`

**Last verified:** 2026-09-27 · Native SwiftUI, iOS 17+, 197 Swift files / ~40k lines

A shipped native app — not a wrapper around the web SPA. Version `1.0.16`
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
  cover. Unit tests: `LokipsiOSTests/ProfileAuthTests`.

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
- Version `1.0.16` here vs Android `2.0.28` — the two clients version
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
