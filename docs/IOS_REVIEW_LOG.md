# iOS Review Log

The running artifact of the iOS finalization + live review loop (Mission 3).
**Part 1** (autonomous: clean build, launch, self-QA) is complete. **Part 2** (owner
manual review → fix → repeat) rows get appended as issues are reported.

---

## How to run the app for review

```bash
# 1. Backend (port 4000, dev mode) + seed
cd backend && npm install && npm run dev      # leave running
npm run seed                                  # 51 users / 240 posts / 5 clubs / jobs / 12 tools / 8 ideas / notifs

# 2. iOS app
cd ios && brew bundle && xcodegen
#  NOTE: this environment forces git `safe.bareRepository=explicit` via GIT_CONFIG_* env
#  vars, which makes SwiftPM hang on every fetch. Strip them for xcodebuild:
env -u GIT_CONFIG_COUNT -u GIT_CONFIG_KEY_0 -u GIT_CONFIG_VALUE_0 \
  xcodebuild -resolvePackageDependencies -project LokipsiOS.xcodeproj -scheme LokipsiOS
SIM="iPhone 17 Pro"
env -u GIT_CONFIG_COUNT -u GIT_CONFIG_KEY_0 -u GIT_CONFIG_VALUE_0 \
  xcodebuild -project LokipsiOS.xcodeproj -scheme LokipsiOS \
  -destination "platform=iOS Simulator,name=$SIM" -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO build
xcrun simctl boot "$SIM"; open -a Simulator
xcrun simctl install booted "$(find build -name Lokips.app -path '*iphonesimulator*' | head -1)"
xcrun simctl launch booted com.lokips.ios
```

**Review login (primary):** `qa_reviewer` / `Lokips@2026` — lands straight on the feed
(no phone-verify gate; onboarded). Any other seeded user works too but, being >24h old
with no verified phone, hits the phone-verify gate — enter any number + dev OTP `000000`.

**Dev-mode notes for the reviewer:** phone/email OTP accepts `000000`; payments
auto-settle (`PAYMENTS_ENABLED=false`) so Premium / Work-credits / Ads complete without
real Razorpay. Three sample usernames: `adolphus_anderson`, `amaya_herzog69`, `asa_hartmann`.

---

## Part 1 — clean build + verification

| Check | Result |
|---|---|
| `xcodebuild clean build` (iPhone 17 Pro sim) | **0 errors** (`** BUILD SUCCEEDED **`) |
| Unit tests (APIError, FeedStore, ModelDecoding) | **17/17 pass** |
| Live decode integration test (`LiveDecodeTests`, all flows vs seeded backend) | **pass** — every flow decodes |
| App install + cold launch | **clean** — renders the landing screen, no crash |
| Warnings | 115, all Swift-6 strict-concurrency forward-compat (see "Known warnings") |

### Self-QA: data-layer verification of all 11 flows
The app's networking was never exercised against the real backend before this pass, so I
built `LokipsiOSTests/LiveDecodeTests.swift` — it logs in as `qa_reviewer` and decodes the
**real** seeded response for every flow with the **actual iOS models** (same plain
`JSONDecoder` the app uses). All green:

| Flow | Endpoint | Decodes |
|---|---|---|
| 1. Feed | `GET /feed` | ✅ |
| 2. Profile (me) + my posts | `GET /auth/me`, `/posts/by-user/:id` | ✅ |
| 3. Search | `GET /search` | ✅ (incl. snake_case tool/club rows) |
| 4. Notifications | `GET /notifications` | ✅ (incl. an unmodeled `tool_version` row) |
| 5. Messages | `GET /conversations` | ✅ |
| 6. Clubs (list/detail/posts) | `GET /clubs`, `/clubs/:id`, `/clubs/:id/posts` | ✅ |
| 7. Jobs (list/detail) | `GET /jobs`, `/jobs/:id` | ✅ |
| 8. Tools (list/detail) | `GET /tools`, `/tools/:id` | ✅ |
| 9. Premium / Job credits | `GET /premium/me`, `/me/job-credits` | ✅ |
| 10. Innovation | `GET /innovation/ideas` | ✅ (nested `author`) |
| 11. Ads | `GET /ads/campaigns` | ✅ |

**Screenshots** in `ios/qa/` (gitignored): `01-launch`/`01-landing` (cold launch → landing,
renders cleanly) and `02-login-form` (login sheet, fields reachable, `qa_reviewer` entered).
A `ScreenshotTests` XCUITest (`LokipsiOSUITests`) drives landing → login → feed → tabs, but
XCUITest can't reliably type into the SwiftUI `SecureField` (`.password` content type), so
the automated walk stops at the login form. The **logged-in flows are verified at the data
layer** by `LiveDecodeTests` (all 11 flows decode real seeded data); the logged-in *visual*
walkthrough is the owner's Part 2 manual review.

---

## Issues found + fixed in Part 1

| # | Issue | Root cause | Fix | Status |
|---|---|---|---|---|
| P1-1 | `xcodebuild test` → "Could not find test host" | App `PRODUCT_NAME` is `Lokips` (≠ target `LokipsiOS`); XcodeGen generated `TEST_HOST=.../LokipsiOS.app/LokipsiOS` (wrong path) | Point `TEST_HOST`/`BUNDLE_LOADER` at `Lokips.app/Lokips` in `project.yml` | ✅ VERIFIED |
| P1-2 | "Multiple commands produce Lokips.swiftmodule" | Project-level `PRODUCT_NAME: Lokips` leaks into the test target → both emit `Lokips.swiftmodule`; app module name also became `Lokips` (tests do `@testable import LokipsiOS`) | App `PRODUCT_MODULE_NAME: LokipsiOS`; test target own `PRODUCT_NAME`/`PRODUCT_MODULE_NAME` | ✅ VERIFIED |
| P1-3 | SwiftPM hangs forever on "Resolve Package Graph" | Env forces `GIT_CONFIG_*` → `safe.bareRepository=explicit`; git refuses the SPM cache repos → endless network re-fetch | Run xcodebuild with `env -u GIT_CONFIG_COUNT -u GIT_CONFIG_KEY_0 -u GIT_CONFIG_VALUE_0` | ✅ VERIFIED |
| P1-4 | `test_decodingUser` failed | Test asserted `mustVerifyPhone == false` on a 2023-dated, phone-unverified fixture — but the 24h grace makes it correctly `true` (the test had never compiled, so it was never caught) | Assert `mustVerifyPhone == true` (app logic is correct) | ✅ VERIFIED |
| P1-5 | **Tools screen would fail to decode** | `decorateTool` sends `sellerId`/`imageUrl`/`likesCount`/`savesCount`; iOS `Tool` required `ownerId`/`image`/`likes`/`saves` (non-optional) | `CodingKeys` mapping in `Tool.swift` | ✅ VERIFIED (live) |
| P1-6 | **Notifications list would crash on an unmodeled type** | Backend sends `type: "tool_version"`; iOS `NotificationType` enum had no such case → `JSONDecoder` throws → whole list fails | Add `.unknown` fallback case + custom `init(from:)`; handle it in all 4 switches | ✅ VERIFIED (live, seeded a `tool_version` row) |
| P1-7 | **Innovation screen would fail to decode** | Backend nests `author: {id,name,username,avatar}`; iOS `InnovationIdea` required flat `userId`/`authorName`/`authorHandle` | Custom `init(from:)` flattening the nested `author` | ✅ VERIFIED (live) |
| P1-8 | **Ads screen would fail to decode** | Backend sends `ownerId`; iOS `AdCampaign` required `userId` | `CodingKeys` (`userId = "ownerId"`) | ✅ VERIFIED |
| P1-9 | Club "Join" button showed wrong state | Backend sends `isJoined`; iOS `Club` read `isMember` → always nil | `CodingKeys` (`isMember = "isJoined"`) | ✅ VERIFIED (live) |
| P1-10 | Search tool/club images + price never showed | `/search` returns raw snake_case rows (`image_url`/`price_inr`/`avatar_url`); iOS used camelCase | `CodingKeys` on `SearchTool`/`SearchClub` | ✅ VERIFIED (live) |

P1-5…P1-10 were surfaced by a 16-way parallel iOS-model ↔ backend-serializer contract
audit, then confirmed against live seeded responses by the integration test. These are the
"blank screen / silent failure" class — the app had never run against the real backend.

### Backend / seed changes (dev-data only — `npm test` still 22/22)
- Added a deterministic `qa_reviewer` account (created `NOW` → no phone-verify gate).
- Seeded **12 tools** (+tags+likes), **8 innovation ideas**, **10 notifications** to
  `qa_reviewer` (incl. a `tool_version` row to exercise the enum fallback).

---

## Known warnings (not fixed — forward-compat only)

115 build warnings, **all** Swift-6 strict-concurrency forward-compat ("…this is an error
in the Swift 6 language mode"). The project builds + runs clean in Swift 5 mode (0 errors).
Breakdown: ~90 `AttributedString` key-path Sendability (SwiftUI/Foundation framework
interaction, e.g. `HashtagText`), ~15 main-actor isolation in `PhotosPicker` label closures
(`EditProfileView`/`PublishToolView`), ~10 `EnvironmentKey`/`@MainActor` store-conformance +
`RelativeDateTimeFormatter` static. Fixing them is a future Swift-6-migration task (touches
store infrastructure + AttributedString styling); deferred under the design freeze.

---

## Part 2 — owner review loop

_(Append one row per reported issue: issue → reproduced? → root cause → fix → commit → status.)_

| # | Issue (owner's words) | Reproduced | Root cause | Fix | Commit | Status |
|---|---|---|---|---|---|---|
| P2-1 | "I have created the account, but I can't log in" | ✅ account `roshan123` was created on the backend (`/auth/signup` OK), but sign-in never sticks | The dev simulator build is **unsigned / ad-hoc** (`CODE_SIGNING_ALLOWED=NO`) so it carries **no** `application-identifier` / `keychain-access-groups` entitlement → `TokenStore`'s Keychain calls fail with `errSecMissingEntitlement (-34018)` → the JWT is never saved → the next authed request 401s → user bounced back to the login screen. Pre-existing infra issue (Keychain was never exercised in-app before). | `TokenStore` falls back to `UserDefaults` when the Keychain is denied; signed/production builds still use the Keychain and never touch the fallback. Added `TokenStoreTests` (round-trips without Keychain) + `test_loginReachesFeed` (E2E: sign in as `qa_reviewer` → reaches the feed) + an a11y label on `LokipsFloatingField`. | _pending_ | ✅ VERIFIED (unit + E2E pass) |

---

## Mission 5 — Part 2: UI/UX defect sweep

### Dark mode (defect → fixed)
- **Found:** the app forced `.preferredColorScheme(.light)` in `LokipsApp`, so dark mode never rendered even though the `lokipsAdaptive(light:dark:)` tokens already carry full dark variants (X-style: #000 bg, dim ink/muted/border).
- **Web behaviour:** `main.tsx` reads a `theme` setting — `light` (default) / `dark` / `auto` (follows system).
- **Fix:** added **Settings → Appearance** picker (Light / Dark / System) writing `@AppStorage("lokips_theme")`; `LokipsApp` maps it to `preferredColorScheme` (light/.dark/nil). Default stays **Light** (matches web). Verified the feed + tokens render true-black in Dark (`qa/parity/ios-dark/feed-dark3.png`). All token-based screens (incl. the new Finance Office / Services) adapt automatically.

### New screens (Finance Office, Services, Videos) — verified
- Colors are all semantic tokens (`lokipsBackground/Ink/Muted/Border/Hover`) → dark-safe; the only literal `.white` are on coloured fills (selected chip, FAB) — correct in both modes.
- Empty + loading states present (FinanceOfficeView empty/`ProgressView`; FundListingDetail load spinner). Services is a static list (no load).
- Tap targets: primary CTAs use `LokipsPillButtonStyle(height: 44)` (≥44pt). Videos rail buttons are 48pt wide.
- Videos: `ignoresSafeArea` + explicit top inset (56pt) for the back/counter; intentional always-dark canvas (white controls over video).
- Keyboard: create/booking forms use native `Form` (built-in keyboard avoidance); numeric fields set `.keyboardType`.

### Deferred (full per-screen dark QA)
Every legacy screen uses the same adaptive tokens, but a screen-by-screen dark capture pass (all ~50 views) + Dynamic-Type-one-size-up sweep remains a tracked follow-up.
