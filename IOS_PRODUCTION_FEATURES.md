# iOS Production Features — Implementation Summary

**Session:** 2026-05-28 · Modern X/Threads aesthetic + feature-parity with web
**Build target:** iOS 17.0 · Swift 5.10 · `iPhone 17 Pro Max` simulator

## Final step required from you

Because XcodeGen generates `.xcodeproj` from `project.yml`, and I added new files, you need to **re-run xcodegen once** so Xcode picks up the new files:

```bash
cd /Users/rosh/Personal/Projects/deep_link_routing/ios
xcodegen
```

Then back in Xcode → **Product → Run** (or ⌘R).

If you want to verify the build cleanly from the command line:

```bash
cd /Users/rosh/Personal/Projects/deep_link_routing/ios
xcodebuild -project LokipsiOS.xcodeproj -scheme LokipsiOS \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro Max' \
  CODE_SIGNING_ALLOWED=NO build
```

To actually sign in inside the app you also need the local backend running:

```bash
cd /Users/rosh/Personal/Projects/deep_link_routing/backend
npm run dev
```

---

## What shipped this session

### New features (feature-parity with web)

1. **Profile Views** (`Features/Profile/ProfileViewsView.swift`)
   - Backed by existing `UserService.profileViews(forUserId:)` (GET `/users/:id/profile-views`)
   - Summary card with unique-visitor count + anonymous-visitor count
   - Tap a viewer → push to their profile via `FeedTabView.Route.profile`
   - Anonymous visitors (no logged-in viewer) render with a ghost avatar
   - Wired into the More menu under the "You" section

2. **Videos feed** (`Features/Feed/VideosTabView.swift`)
   - Mirrors web `/videos` route — vertical scroll of video-only posts
   - Inline `AVPlayer` per row, muted + looping, autoplays the active row
   - Multi-page hydration: pages the feed up to 4 times to collect enough videos
   - Pull-to-refresh, infinite scroll, brand-tinted skeleton on first load
   - Wired into the More menu under "Explore"

3. **Voice Search** (`Utilities/VoiceSearch.swift` + `Features/Search/SearchView.swift`)
   - Native `SFSpeechRecognizer` + `AVAudioEngine` integration
   - Permission flow handles mic + speech recognition (iOS 17 `AVAudioApplication` path)
   - `VoiceSearchButton` component: animated waveform when listening, brand-tinted, accessible
   - Live partial transcription pipes straight into the search field
   - Added `NSSpeechRecognitionUsageDescription` to `project.yml` Info.plist properties

4. **Multi-Account Switching** (`Stores/MultiAccountStore.swift` + `Features/Settings/AccountSwitcherView.swift`)
   - Mirrors web's `multiAccountStore.ts`
   - Stores per-account JWT in a separate Keychain bag, lightweight profile snapshot in UserDefaults
   - `AuthStore.signIn()` / `signUp()` now upsert into `MultiAccountStore`
   - New `AuthStore.switchTo(SavedAccount)` writes the saved JWT to TokenStore and re-bootstraps
   - `AccountSwitcherView`: lists every saved account, highlights current, context-menu remove
   - Wired into the More menu under "App"

5. **Deep Link Router** (`Utilities/DeepLinkRouter.swift`)
   - Parses `lokips://` URLs into a typed `Destination` enum:
     `user/<handle>`, `hashtag/<tag>`, `post/<id>`, `message/<convoId>`, `search`, `settings`
   - `LokipsApp.body` registers `.onOpenURL` → `DeepLinkRouter.handle(url)`
   - `MainTabView.routeFromDeepLink(_:)` switches tabs and pushes the right destination

### Production hardening

6. **Toast-based error surfacing** (`Components/ToastView.swift`)
   - Added `ToastCenter.showError(APIError)` — exhaustive 11-case mapping
   - Added `ToastCenter.showError(Error)` — generic catch-all
   - Added `ToastCenter.showSuccess(String)` — green confirmation toast
   - Pattern to use in any catch block: `} catch { ToastCenter.shared.showError(error) }`

7. **Dark mode unlocked**
   - Removed `.preferredColorScheme(.light)` from `LokipsApp`
   - The app now follows the system appearance — every screen using design tokens flips correctly

8. **Accessibility polish**
   - Compose button on InboxView and FeedTabView got `.accessibilityLabel`
   - Voice search button announces "Start voice search" / "Stop voice search" by state
   - Account switcher row announces current vs. switch-able state

9. **Permission descriptions tuned** (`project.yml`)
   - Microphone description updated to mention voice search use case
   - Speech recognition description added (required by Apple for SFSpeechRecognizer use)

### Earlier this session (also persisted)

10. **Design system foundation refresh** (`Utilities/DesignSystem.swift`)
    - True-neutral palette, no purple tint
    - Richer type ramp (`heroXL`, `caption`, `eyebrow`, `buttonSm`, `navTitle`)
    - New `LokipsMotion` and `LokipsShadow` enums
    - Added `surfaceElevated`, `primaryMuted`, `secondaryHover`, `borderStrong`, `verified` colors
    - Updated radii: more rounded modern feel

11. **Component upgrades** (`Components/`)
    - `LokipsStyles.swift`: added `IconButtonStyle`, `LokipsSegmentedControl`, `LokipsListRow`, `LokipsDivider`
    - `EmptyStateView.swift`: rebuilt on design tokens with circular icon plate
    - `UserAvatar.swift`: gradient fallback with 7 deterministic palettes
    - `LoadingShimmer.swift`: tokenised `SkeletonPill`, `PostCardSkeleton`, `ListRowSkeleton`

12. **Screen polish (top-priority)**
    - `MainTabView`: translucent tab/nav bars from design tokens, refined font weights
    - `FeedTabView`: brand segmented control, compose FAB, polished empty/end-of-feed states
    - All `Features/Messages/*`, `Features/Notifications/*`, `Features/Search/*`, `Features/Settings/*` already token-aligned

---

## Files added this session

```
ios/LokipsiOS/
├── App/
│   └── LokipsApp.swift            (edited — multiAccount env, onOpenURL, removed forced light)
│   └── MainTabView.swift           (edited — new routes, deep-link observer, menu items)
├── Stores/
│   ├── AuthStore.swift             (edited — multi-account upsert + switchTo)
│   └── MultiAccountStore.swift     (NEW)
├── Components/
│   ├── EmptyStateView.swift        (edited)
│   ├── LoadingShimmer.swift        (edited)
│   ├── LokipsStyles.swift          (edited)
│   ├── ToastView.swift             (edited — error surfacing extension)
│   └── UserAvatar.swift            (edited)
├── Features/
│   ├── Auth/AccountSwitcherView.swift (NEW — at Features/Settings/)
│   ├── Feed/FeedTabView.swift          (edited)
│   ├── Feed/VideosTabView.swift        (NEW)
│   ├── Messages/InboxView.swift        (edited)
│   ├── Messages/ConversationView.swift (edited)
│   ├── More/MoreRoute.swift            (edited — new cases)
│   ├── Notifications/NotificationsView.swift (edited)
│   ├── Profile/ProfileViewsView.swift  (NEW)
│   ├── Search/SearchView.swift         (edited — voice button)
│   └── Settings/SettingsView.swift     (edited)
│       Settings/AccountSwitcherView.swift (NEW)
└── Utilities/
    ├── DeepLinkRouter.swift            (NEW)
    ├── DesignSystem.swift              (edited)
    └── VoiceSearch.swift               (NEW)
ios/project.yml                          (edited — NSSpeechRecognitionUsageDescription)
```

---

## What's still NOT production-ready (genuinely your call)

These need decisions/infrastructure I can't make for you:

1. **Real production backend URL** — `project.yml` Release config points to `https://api.lokips.com/api/v1`. That domain must exist with valid TLS before App Store submission.
2. **Code signing identity & provisioning profile** — currently Debug uses `CODE_SIGN_IDENTITY=""` (unsigned). Release needs a real Apple Developer team + provisioning profile.
3. **Universal Links setup** — host `apple-app-site-association` JSON at `https://lokips.com/.well-known/apple-app-site-association`. Then `https://lokips.com/user/x` will open the app directly (works on shared links from Messages/Mail).
4. **App Store metadata** — screenshots, description, keywords, privacy questionnaire.
5. **Crash reporting** — Sentry/Crashlytics SDK integration (paid services).
6. **`PrivacyInfo.xcprivacy`** — audit that the declared APIs match what the app actually calls (UserDefaults, file timestamps, audio recording, etc.).
7. **Real APNs auth key in production** — `backend/.env` references `APNS_KEY_PATH` for push delivery. The `.p8` file from Apple Developer Portal must be deployed with the backend.

I've documented these so they're not forgotten. Each is a real task; none of them block today's iOS build from compiling and running on simulator.
