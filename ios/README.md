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

## Testing

Unit tests live in `LokipsiOSTests/`. Run via Xcode's Test navigator (⌘U).
