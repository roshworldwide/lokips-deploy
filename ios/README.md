# Lokips iOS App

Native iOS client for Lokips, built on **SwiftUI + Swift 5.10 + iOS 17**.

This directory contains the **source files** for the app. The Xcode project
itself (`.xcodeproj`) is not committed — you create it once locally and add
these source files to the target. Reasons:

1. `.pbxproj` files are merge-conflict magnets when committed.
2. The source tree is the source of truth; an Xcode project is a thin shell
   around it.
3. Provisioning profiles + signing certs are per-developer and shouldn't
   live in git.

## First-time setup

Prerequisites:
- macOS 14+ (Sonoma) with **Xcode 15.4** or later
- Apple Developer Program account (free is fine for development; paid required for TestFlight + APNs)
- Backend running locally on `:4000` (see [../backend/README.md](../backend/README.md))

### Create the Xcode project

1. Open Xcode → **File → New → Project → iOS App**.
2. Fill in:
   - **Product Name**: `LokipsiOS`
   - **Team**: your Apple Developer team
   - **Organization Identifier**: `com.lokips`
   - **Bundle Identifier**: `com.lokips.ios`
   - **Interface**: SwiftUI
   - **Language**: Swift
   - **Storage**: None
3. Choose **save location**: `ios/` (this folder). When prompted, **don't**
   let Xcode create a fresh directory — point it at the existing
   `LokipsiOS/` folder so it adopts the source tree.
4. After the project opens, in the Finder navigator delete the auto-generated
   `LokipsiOSApp.swift` and `ContentView.swift` (these conflict with our
   `App/LokipsApp.swift` and `App/RootView.swift`).
5. Right-click the project root → **Add Files to "LokipsiOS"...** → select
   every subfolder under `LokipsiOS/` (App, Networking, Models, Services,
   Stores, Features, Components, Utilities, Resources, Config). Check
   **Create groups** (not folder references). Check **Add to target:
   LokipsiOS**.
6. In project settings → **Build Settings** → search for "Info.plist file"
   and point it at `LokipsiOS/Resources/Info.plist`.
7. In project settings → **Signing & Capabilities** → enable:
   - **Push Notifications** capability
   - **Background Modes** → check "Remote notifications"

### Add Swift Package dependencies

In Xcode → **File → Add Package Dependencies**:

| Package | URL | Version |
|---|---|---|
| Nuke | `https://github.com/kean/Nuke` | from 12.0.0 |
| KeychainAccess | `https://github.com/kishikawakatsumi/KeychainAccess` | from 4.2.0 |
| swift-collections | `https://github.com/apple/swift-collections` | from 1.0.0 |

### Set the API base URL

`LokipsiOS/Config/BuildConfig.swift` reads the API base URL from the
`API_BASE_URL` build setting. By default:
- **Debug** build → `http://localhost:4000/api/v1`
- **Release** build → `https://api.lokips.com/api/v1` (placeholder; update before App Store submit)

To override per-developer, edit `Config/Lokips.xcconfig`.

### Run

- Select a simulator (iPhone 15+, iOS 17.4+) or a physical device.
- ⌘R to build and run.
- Sign in with any seeded user from the backend (`alex_johnson` / `Lokips@2026`).

## Push notifications (APNs)

Push works only on a **physical device**, not in the simulator. To exercise the
APNs flow:

1. In Apple Developer portal:
   - Create an **APNs Auth Key** (`.p8` file). Save it to `backend/secrets/`
     (gitignored).
   - Note the Key ID, Team ID.
2. Add to `backend/.env`:
   ```
   APNS_KEY_PATH=./secrets/AuthKey_XXXXXXXXXX.p8
   APNS_KEY_ID=XXXXXXXXXX
   APNS_TEAM_ID=YYYYYYYYYY
   APNS_BUNDLE_ID=com.lokips.ios
   ```
3. Restart the backend; the iOS app will register its device token on first
   launch after sign-in.

## Project structure

```
LokipsiOS/
├── App/             ← @main, RootView, SplashView, AppDelegate
├── Networking/      ← HTTPClient, APIError, Endpoint, Pagination
├── Models/          ← Codable structs (User, Post, Reply, ...)
├── Services/        ← One per resource (AuthService, PostService, ...)
├── Stores/          ← @Observable global state (AuthStore, FeedStore, ...)
├── Features/        ← One folder per screen group (Auth, Feed, Profile, ...)
├── Components/      ← Reusable views (UserAvatar, VerifiedBadge, ...)
├── Utilities/       ← Helpers (DateFormatting, Hashtag, ImagePicker, ...)
├── Resources/       ← Info.plist, Assets.xcassets, Localizable.strings
└── Config/          ← BuildConfig.swift, Lokips.xcconfig
```

See `/Users/rosh/.claude/plans/swift-moseying-nebula.md` for the full
architecture plan.

## Feature parity (v1 complete)

Every web feature is implemented on iOS. The five bottom tabs
(Social / Search / Messages / Activity / Profile) cover the daily-driver
flows; everything else hangs off the Profile tab's "More" menu.

| Surface | Status |
|---|---|
| Auth — signup / login / forgot password / email + phone verify / onboarding | ✅ |
| Social feed — For You / Following / Trending, infinite scroll, optimistic engagement | ✅ |
| Post detail with threaded replies | ✅ |
| Profile — view, edit, follow, message, followers/following list | ✅ |
| Search — debounced 300 ms across People / Posts / Tags / Tools / Clubs / Jobs | ✅ |
| Messages — inbox + conversation with image attachments + reply-to | ✅ |
| Notifications — filter chips, infinite scroll, mark-read, badge | ✅ |
| Clubs — list, detail, create, join, post inside, admin (approve, promote) | ✅ |
| Work / Jobs — list with Hot filter, apply, post job, applications inbox, credits | ✅ |
| Tools / Services — list, detail, publish, like/save/comment/report, collaborate | ✅ |
| Companies — list (mine), profile, create, edit | ✅ |
| Innovation — list, create, save toggle | ✅ |
| Ads — list, 4-step wizard, analytics (impressions/clicks/CTR) | ✅ |
| Premium — three tiers + subscribe/cancel | ✅ |
| Revenue & Analytics — dashboard with overview, top posts, estimated revenue | ✅ |
| Payouts + Banking | ✅ |
| Saved — Posts / Tools / Ideas tabbed bookmarks | ✅ |
| Settings — Account / Privacy / Notifications / Content / Blocked / About | ✅ |
| Help & Support — tickets + callback | ✅ |
| APNs push notifications (follow / like / repost / reply / message / collab) | ✅ |

### Deferred (clearly enumerated)

- **Private accounts** — backend Phase-4 item. iOS Settings has the toggle
  parked & disabled until the API supports it.
- **Per-type notification persistence** — UI toggles store to `@AppStorage`;
  no backend column yet for server-side per-type prefs.
- **Block / mute users** — backend has no block endpoints; iOS Settings
  shows an empty "Blocked" section as a placeholder.
- **Group DMs (>2 participants)** — backend models support them, iOS shows
  the first non-self participant. UI for groups is a v1.1 follow-up.
- **Read receipts in bubbles** — `readAt` is set server-side on
  `POST /:id/read`; iOS doesn't render "Read at 3:42 PM" yet.
- **Real payment integration** — Premium subscribe + Ad payment are mock
  per backend. StoreKit2 / server-side checkout is post-v1.

## Testing

Unit tests live in `LokipsiOSTests/`. Run via Xcode's Test navigator (⌘U).

## File count

| Layer | Files |
|---|---|
| Models | 16 |
| Services | 18 |
| Stores | 5 |
| Components | 7 |
| Utilities | 5 |
| Features (Auth + Feed + Profile + Search + Messages + Notifications + Clubs + Jobs + Tools + Companies + Innovation + Ads + Premium + Analytics + Payouts + Saved + Settings + Support + More) | 40+ |
| App shell (LokipsApp, AppDelegate, RootView, SplashView, MainTabView) | 5 |
| **Total Swift files** | **~115** |
