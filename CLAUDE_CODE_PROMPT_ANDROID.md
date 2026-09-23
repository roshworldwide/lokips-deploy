# MISSION: Build the Lokips Android App — a 1:1 native mirror of the iOS app

Build a brand-new native Android app for Lokips in a new top-level `android/` directory. It must **replicate the existing native iOS app exactly** — same design, same screens, same features, same behavior — translated faithfully to idiomatic Android. The iOS app (`ios/LokipsiOS/`, native SwiftUI, ~139 files) is the **single source of truth** for design and behavior. The web app (`src/`) is the secondary reference the iOS app itself was built from; consult it when an iOS detail is ambiguous.

**Do not modify the iOS app, the web app, or the backend** (the backend is hardened, tested, and already Android-ready — the `devices` table accepts `platform='android'` and push is designed for FCM). Backend changes are out of scope; if you believe one is truly required, stop and ask.

---

## The contract: Android talks to the SAME backend as web + iOS

- Base URL: Debug `http://10.0.2.2:4000/api/v1` (Android emulator's alias for the host's `localhost:4000`), Release `https://api.lokips.com/api/v1`.
- Same REST API (`/api/v1/*`), same JWT bearer auth, same `{ error, message, details, requestId }` error envelope, same cursor pagination, same response shapes. Read `BACKEND-DOCS.md` for the endpoint catalog, and mirror the iOS `Services/*` + `Models/*` exactly — they already encode every endpoint and JSON shape the backend returns. **Do not invent fields**; match the iOS Codable structs.
- Auth token storage: Android Keystore-backed `EncryptedSharedPreferences` (the Keychain equivalent). Mirror iOS `TokenStore`.
- Push: **FCM** (the APNs equivalent). Register the FCM token to the existing `POST /devices/register` with `platform: "android"` (mirror iOS `DeviceTokenService` + `PushTokenStore`). Document the Firebase project/`google-services.json` setup as an owner step; the app must build and run without crashing if Firebase isn't configured yet (guard it).

## Tech stack (the idiomatic Android equivalents of the iOS stack)

| iOS (source) | Android (build this) |
|---|---|
| Swift 5.10 | **Kotlin** (latest stable) |
| SwiftUI | **Jetpack Compose** (Material 3 as a base, fully re-themed to Lokips tokens — NOT Material default look) |
| `@Observable` stores + `@Environment` | **ViewModels (`androidx.lifecycle`) + `StateFlow`**, provided via a DI graph (**Hilt**) |
| actor `HTTPClient` (URLSession) | **Retrofit + OkHttp + kotlinx.serialization** (or Ktor client — pick one, justify briefly), single injected client |
| `Services/*` (API wrappers) | **`data/remote` repositories**, one per resource, 1:1 with the iOS services |
| `Models/*` Codable structs | **`data/model` `@Serializable data class`es**, 1:1 with iOS models |
| Keychain `TokenStore` | **EncryptedSharedPreferences `TokenStore`** |
| Nuke (images) | **Coil** |
| NavigationStack / drawer | **Navigation-Compose**, with the web/iOS left **navigation drawer** (ModalNavigationDrawer) and NO bottom tab bar (match iOS `MainTabView` which sets `showBottomTabBar = false`) |
| APNs | **FCM** |
| Razorpay via SFSafariViewController + order polling | **Razorpay Android Checkout SDK** (or Custom Tab) + the same `GET /payments/orders/:id` polling — see App-Store/Play rule below |
| XcodeGen `project.yml` | **Gradle (Kotlin DSL) + Android Studio project** |

Architecture: **MVVM + unidirectional data flow + a single source of truth post cache** (mirror iOS `FeedStore.postsById` so an optimistic like on the feed reflects in profile + detail). Package layout suggestion: `data/{remote,local,model,repository}`, `ui/{theme,components,feature/*}`, `core/{network,auth,push,navigation,di}`. Min SDK 26 (Android 8.0) or 24 — justify; target the latest stable SDK.

## Design system — port the iOS DesignSystem EXACTLY

Read `ios/LokipsiOS/Theme/DesignSystem.swift` (247 lines) and replicate it as a Compose theme (`ui/theme/`). The tokens (already web-matched) are non-negotiable:
- Brand blue `#1D9BF0` (disabled `#8ECDF8` light / `#0F4C75` dark); ink `#0F1419`/`#E7E9EA`; muted `#536471`/`#71767B`; background `#FFFFFF`/`#000000`; surface `#FFFFFF`/`#16181C`; border `#CFD9DE`/`#2F3336`; hover `#EFF3F4`/`#16181C`; error `#F4212E`; success `#00BA7C`; like `#F91880`. Full light+dark.
- Fonts: **Inter** (sans) and **JetBrains Mono** (mono) bundled as Android font resources — same family the iOS app loads. Mirror the iOS type scale/weights.
- Reusable styles: pill button (filled / outline / outline-brand, Capsule shape), card (16dp corners, border, surface), text field + floating-label field — port `LokipsPillButtonStyle`, `LokipsCardModifier`, `LokipsTextFieldStyle`, `LokipsFloatingField` as Composables/modifiers.
- Port the shared components in `ios/LokipsiOS/Components/` 1:1: UserAvatar (initials fallback), VerifiedBadge, SubscriptionBadge, HashtagText (tappable #tags/@mentions in brand blue), EmptyStateView, ToastView/ToastCenter, LoadingShimmer, OTP boxes field, CountryCodePicker.

**Design freeze:** the Android app must look like the iOS app, which looks like the web. No Material-default styling leaking through (no purple, no default ripple chrome that conflicts), no invented screens, no reordered nav, no new copy. Where a platform convention differs (back gesture, system share sheet, status bar), use the Android-native equivalent but keep the visual design identical.

## Screens — replicate every iOS feature view

Mirror all 19 feature areas / 63 views from `ios/LokipsiOS/Features/`. For each, open the iOS view (and its web source) and reproduce layout, copy, states (loading/empty/populated/error/post-action), and interactions:

- **Auth** (7): AuthLanding, Login, Signup, ForgotPassword (email→code→reset), EmailVerification, PhoneVerify (OTP boxes), Onboarding (interests + follow ≥3). Plus the 4-state root gate (bootstrapping→signedOut→signedIn, then emailVerified → onboarded → phoneVerify → main).
- **Feed** (7): FeedTabView (Social | Web Network inline pill tabs, compose FAB, drawer button), PostCardView (avatar, name/badge/handle/relative-time, Show-more, mentions/hashtags, media grid, action bar: reply/repost/like/share/views/bookmark with exact order + colors + counts), PostDetail + threaded replies, PostActionsBar, ComposePost (toolbar: media/code snippet/emoji etc. per iOS), PostMediaGallery (pinch-zoom viewer), HashtagFeed.
- **Messages** (3): Inbox (unread badges, date separators, search), Conversation (bubbles, reply, media/doc), NewMessage.
- **Notifications** (1), **Search** (1: recent searches idle state, tabs, results, voice search → Android SpeechRecognizer), **Profile** (4: Profile, EditProfile, FollowersFollowing, ProfileViews).
- **Tools** (5): ToolsList (Web Network grid matching AIToolCard), ToolDetail (Overview/Libraries-code/Comments/Collaborators tabs), PublishTool, CollaborationRequest, ManageProjects.
- **Jobs** (6): JobsList, JobDetail, PostJob, ApplyJob, JobApplications, JobCredits.
- **Clubs** (4), **Companies** (3), **Ads** (3: AdsOffice, CampaignWizard, CampaignAnalytics), **Analytics** (RevenueAnalytics), **Payouts** (2: Payouts, BankingDetails — masked display), **Premium** (tier table Individual/Company), **Services** (2), **Innovation** (1), **Videos** (1: ExoPlayer, tap-to-pause, follow), **Saved** (1), **Support** (3), **More/NavDrawer** (the drawer + MoreRoute router).

Use the same seeded backend (`cd backend && npm run dev && npm run seed`; password `Lokips@2026`, dev OTP `000000`, `PAYMENTS_ENABLED=false` auto-settles) so Android and iOS can be compared screen-for-screen with identical data.

## Payments & Play Store compliance (do this right from the start)

Google Play Billing rules mirror Apple's: **digital goods consumed in-app (Premium subscription, job credits, ad-campaign funding) must use Google Play Billing, NOT Razorpay** — Razorpay for those = Play rejection. **Real-world services** (consultations, incorporation, dev work in the Services screen) MAY use Razorpay/external payment. Mirror the decision already recorded for iOS in `APP_STORE_READINESS.md`:
- Put all digital-goods purchase actions behind a single `PurchasesEnabled` flag; for v1 default them **disabled/read-only** on Android (entitlements bought on web still display and work), exactly as iOS does. Razorpay stays wired for physical-world services only.
- Document "Google Play Billing for premium/credits" as a deferred fast-follow in `ANDROID_PROGRESS.md`.

## Play Store production readiness (build toward it)

Mirror `APP_STORE_READINESS.md` into `PLAY_STORE_READINESS.md`:
- Release `applicationId = com.lokips.android` (or `com.lokips.app` — pick, document), versionCode 1 / versionName 1.0.0, Release points at `https://api.lokips.com/api/v1`, no cleartext traffic in Release except the documented dev exception (use a `network_security_config` that allows cleartext only for `10.0.2.2`/`localhost` in Debug).
- **In-app account deletion** (Play requirement, mirror iOS Settings → delete → `DELETE /users/me`), report/block flows present (UGC requirement), runtime permissions (camera/photos/mic/notifications POST_NOTIFICATIONS on 33+) with rationale strings, no dev-only affordances in Release, ProGuard/R8 rules so serialization survives minification.
- Adaptive launcher icon from the Lokips brand (use the same logo asset, not a generated monogram), splash via the Android 12 SplashScreen API.
- Provide the exact owner steps that need a real device/Play account/keystore (signing config, `google-services.json`, Play Console listing, screenshots sizes, data-safety form derived from the iOS privacy manifest).

## Build, verify, and prove it compiles

- The project must build with Gradle: `cd android && ./gradlew assembleDebug` succeeds; provide the command output. Run `./gradlew test` (unit) and `./gradlew lint`.
- Add baseline tests mirroring the iOS test set: API error mapping, model (de)serialization against real backend JSON, token store, and feed-cache reducer. Wire a GitHub Actions workflow `.github/workflows/android.yml` (assemble + test + lint).
- If the environment cannot run an emulator, say so and provide exact local commands for the owner to launch it; never claim a screen "works" without either a build+screenshot or an explicit "owner must verify" note.

## Execution plan — phase it, commit per phase, keep a tracker

Work on a new branch `android-app` off `production-hardening`. Maintain `ANDROID_PROGRESS.md` (mirror of `HARDENING_PROGRESS.md`) — a checklist of every iOS view → Android status, plus deferred items with reasons. **Stop for owner review at each phase boundary.**

- **Phase 0 — Scaffold:** Gradle/Compose/Hilt project, theme + design system + fonts + shared components, network layer (client, token store, error mapping, base-URL config), models + repositories skeleton, navigation shell with the drawer (no tab bar), splash + root auth-gate. Build green. → review.
- **Phase 1 — Auth + Feed:** all 7 auth screens + root gate; feed + post card + detail + replies + compose. The post card must match pixel-for-pixel — it's the most-seen surface. → review (side-by-side iOS vs Android screenshots).
- **Phase 2 — People & comms:** Profile/Edit/Followers/ProfileViews, Messages (inbox+conversation+new), Notifications, Search. → review.
- **Phase 3 — Marketplace & work:** Tools (list/detail/publish/manage/collab/versions), Jobs (all 6), Clubs (4), Companies (3). → review.
- **Phase 4 — Money & misc:** Premium, Ads (3), RevenueAnalytics, Payouts/Banking, Services (2), Innovation, Videos, Saved, Support (3), full Settings (all tabs incl. account deletion + report/block). → review.
- **Phase 5 — Play readiness:** payments gating, FCM, permissions, network security config, R8, icon/splash, `PLAY_STORE_READINESS.md`, CI, release-build proof. → review.

Standing rules: design = iOS (= web), exactly; never invent UI or copy; match the iOS Codable shapes; backend untouched; one source-of-truth post cache; commit per phase; mark anything genuinely platform-incompatible as N/A-platform with a one-line reason rather than improvising.

Begin with Phase 0. Before writing code, read `ios/LokipsiOS/Theme/DesignSystem.swift`, `ios/LokipsiOS/Networking/*`, `ios/LokipsiOS/Models/*`, `ios/LokipsiOS/Services/*`, and `ios/LokipsiOS/App/*`, and produce the Phase-0 package/architecture plan for my acknowledgement before scaffolding.
