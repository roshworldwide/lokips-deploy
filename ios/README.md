# Lokips iOS App

Native iOS client for Lokips, built on **SwiftUI + Swift 5.10 + iOS 17**.

The source tree, project spec, build automation, and tests are all
committed. The `.xcodeproj` itself is **generated** from `project.yml`
via [XcodeGen](https://github.com/yonaskolb/XcodeGen) — no pbxproj merge
conflicts, no per-dev manual setup.

## First-time bootstrap

```bash
# Prerequisites (one-time, per machine)
xcode-select --install              # Xcode CLI tools
brew install xcodegen fastlane      # or `cd ios && brew bundle`

# Generate the project + open in Xcode
cd ios
xcodegen
open LokipsiOS.xcodeproj
```

That's it. SPM packages (Nuke, KeychainAccess) resolve on first open, at the
exact versions pinned in `project.yml`. Needs Xcode 27; ⌘R runs on any iPhone
simulator (iOS 17+).

The Debug scheme targets `http://localhost:4000/api/v1`. Make sure the
backend is running locally (`cd backend && npm run dev`) before signing
in.

## Build & test from the command line

```bash
cd ios

# Build (no signing required — for CI)
xcodebuild -project LokipsiOS.xcodeproj -scheme LokipsiOS \
  -destination 'generic/platform=iOS Simulator' \
  CODE_SIGNING_ALLOWED=NO build

# Run unit tests (UI tests need the stub backend, see LokipsiOSUITests)
xcodebuild -project LokipsiOS.xcodeproj -scheme LokipsiOS \
  -destination 'platform=iOS Simulator,name=iPhone 17' \
  -only-testing:LokipsiOSTests CODE_SIGNING_ALLOWED=NO test

# Check the app can load on the oldest installed iOS simulator runtime, i.e.
# it imports no OS symbol newer than that (fastlane build/beta run this). Keep
# an iOS 26.x runtime installed; see the script header for what it can't cover.
python3 tools/check_os_imports.py path/to/Lokips.app

# Or via fastlane
bundle exec fastlane test
```

## Ship to TestFlight

```bash
# One-time
gem install fastlane                # or bundle install

# Set in your shell (or 1Password CLI):
#   APP_STORE_CONNECT_API_KEY_PATH=/path/to/AuthKey_XXXXXXXXXX.p8
#   APP_STORE_CONNECT_API_KEY_ID=XXXXXXXXXX
#   APP_STORE_CONNECT_API_ISSUER_ID=YYYYY-YYYY-...

# Build + upload
bundle exec fastlane beta
```

## Push notifications (APNs)

Push works only on a **physical device** — APNs is unreachable in the
simulator. To exercise the live flow:

1. Apple Developer Portal → Keys → APNs Auth Key (`.p8`). Save into
   `backend/secrets/` (gitignored).
2. Set in `backend/.env`:
   ```
   APNS_KEY_PATH=./secrets/AuthKey_XXXXXXXXXX.p8
   APNS_KEY_ID=XXXXXXXXXX
   APNS_TEAM_ID=YYYYYYYYYY
   APNS_BUNDLE_ID=com.lokips.ios
   ```
3. Restart the backend; the iOS app registers its device token on first
   launch after sign-in.

Without those env vars, the backend's `pushNotify` no-ops cleanly and
in-app polling keeps badges fresh.

## Project structure

```
ios/
├── project.yml                ← XcodeGen spec (single source of truth)
├── Brewfile / Gemfile          ← Toolchain pinning
├── fastlane/Fastfile + Appfile ← Build + TestFlight pipeline
├── tools/make-icons.swift       ← Regenerate placeholder app icons
├── LokipsiOS/
│   ├── App/             ← @main, RootView, SplashView, AppDelegate, MainTabView
│   ├── Networking/      ← HTTPClient, APIError, Endpoint, Pagination, TokenStore
│   ├── Models/          ← Codable structs (18 files)
│   ├── Services/        ← One per resource (20 files, ~116 methods)
│   ├── Stores/          ← @Observable global state (5 files)
│   ├── Features/        ← One folder per screen group (52 files, 19 features)
│   ├── Components/      ← Reusable views (7 files)
│   ├── Utilities/       ← Helpers (4 files)
│   ├── Resources/       ← Info.plist, entitlements, Assets, PrivacyInfo
│   └── Config/          ← BuildConfig.swift, Lokips.xcconfig
└── LokipsiOSTests/      ← XCTest smoke tests (decoding, error envelope, store)
```

## Feature parity (v1 complete)

Every web feature is implemented on iOS except Clubs, which was removed from
iOS. Navigation runs through the sidebar (the avatar at top left, or an
edge swipe). The Social landing page also shows a lower nav bar —
Home · Videos · Opinions · Messages — where Home opens the sidebar (Search is
the header's magnifying glass, Profile is in the sidebar); every other screen
hides it.

| Surface | Status |
|---|---|
| Auth — signup / login / forgot password / email + phone verify / onboarding | ✅ |
| Social feed — For You / Following / Trending, infinite scroll, optimistic engagement | ✅ |
| Post detail with threaded replies | ✅ |
| Profile — view, edit, follow, message, followers/following list | ✅ |
| Search — debounced 300 ms across People / Posts / Tags / Tools | ✅ |
| Messages — inbox + conversation with image attachments + reply-to | ✅ |
| Notifications — filter chips, infinite scroll, mark-read, badge | ✅ |
| Clubs — removed from iOS (29 Sep 2026); the backend API is unchanged | — |
| Opinions — L.Topics, anonymous opinions, votes, My Opinions, create topic (the LokipsOpinions package, `Features/Opinions`) | ✅ sample data |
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

- **Private accounts** — backend Phase-4 item. iOS Settings has the toggle parked & disabled.
- **Per-type notification persistence** — UI toggles store to `@AppStorage`; no backend column yet.
- **Block / mute users** — backend has no endpoints; "Blocked" section in Settings is a placeholder.
- **Group DMs (>2 participants)** — backend models support them; iOS shows the first non-self participant.
- **Read receipts in bubbles** — `readAt` is set server-side; UI doesn't render the timestamp yet.
- **Real payment integration** — Premium subscribe + Ad payment are mock per backend.
- **Opinions on the real API** — the backend's Opinions API (`backend/src/routes/opinions.routes.ts`, used by web and Android) isn't wired into iOS yet: the tab runs on the LokipsOpinions package's built-in sample topics and a fixed viewer (@bapu, `opnion7X9K2M`); new topics, opinions, votes and saves last until the app quits or the account changes. Replace `OpinionsStore` / `SampleOpinions` with calls to that API.

## App Store submission checklist

Use this as a pre-submission gate. Each item is reachable from this repo.

### Code & assets (done)
- [x] All MoreRoute cases route to real views (no ComingSoonView paths)
- [x] PrivacyInfo.xcprivacy declared (data types + required-reason APIs)
- [x] 1024×1024 AppIcon committed (placeholder — replace before submission)
- [x] Bundle ID set to `com.lokips.ios` in `project.yml`
- [x] Marketing version + build number in `project.yml`
- [x] All NSUsageDescription strings in `project.yml` (camera, photo lib, mic, contacts)
- [x] ATS exception scoped to `localhost` (Debug); Release is HTTPS-only
- [x] Push entitlement `aps-environment=development` (Xcode auto-flips to `production` on distribution)

### Backend (done where applicable)
- [x] Production API hostname set in `project.yml` (currently `https://api.lokips.com/api/v1` — change to actual prod host)
- [x] APNs `.p8` key, KEY_ID, TEAM_ID, BUNDLE_ID slot in backend `.env.example`
- [x] `pushNotify` no-ops cleanly if env vars missing (verified)

### Quality gates (done)
- [x] `xcodebuild test` passes (`bundle exec fastlane test`)
- [x] `npx tsc --noEmit` clean on backend
- [x] `bash stress-test.sh` reports 59/59 passed
- [x] No force-unwraps on dynamic input (audited; only hardcoded URLs + a static array lookup)
- [x] GitHub Actions iOS + backend stress runs green

### Before pressing "Submit for Review" in App Store Connect (manual)
- [ ] **Replace placeholder app icon** with final branding (`AppIcon.appiconset/`)
- [ ] **Replace placeholder logo** (`Assets.xcassets/LokipsLogo.imageset/`)
- [ ] **Production API URL** — update `project.yml` → `API_BASE_URL.Release` to real prod host
- [ ] **Privacy nutrition labels** in App Store Connect — must match `PrivacyInfo.xcprivacy`
- [ ] **Screenshots** — 6.7", 6.5", 5.5" iPhone + iPad sizes (the `ScreenshotTour` UI test writes PNGs to `/tmp/store-shots`)
- [ ] **Description, keywords, category** in App Store Connect
- [ ] **TestFlight smoke run** — sign up fresh user, complete onboarding, post, like, send DM
- [ ] **Real device push verification** — actual `.p8` key in backend; verify on lock screen
- [ ] **Apple Developer Program enrollment** — needed for code signing + TestFlight

## Testing

```bash
cd ios
bundle exec fastlane test
```

Tests live in `LokipsiOSTests/`:
- `ModelDecodingTests` — round-trips every Codable model through JSONDecoder fixtures. Catches backend payload-shape regressions.
- `APIErrorTests` — validates the Fastify error envelope and `APIError` user-facing messages.
- `FeedStoreTests` — exercises optimistic engagement helpers and the store's prepend/remove/cache semantics.

## File count

| Layer | Files |
|---|---|
| Models | 18 |
| Services | 20 |
| Stores | 5 |
| Components | 7 |
| Utilities | 4 |
| Features | 52 |
| App shell | 5 |
| Networking | 5 |
| Tests | 3 |
| Config | 1 |
| **Total Swift** | **120** |
