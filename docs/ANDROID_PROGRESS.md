# Lokips Android — Progress Tracker

Native Android app mirroring the iOS app (`ios/LokipsiOS/`), which mirrors the web app (`src/`). Same backend, same design, same behavior.

**Branch:** `android-app` (off `production-hardening`) · **Module:** `android/`
**Status markers:** `[x]` done · `[~]` in progress · `[ ]` not started · `[!]` deferred (with reason)

**Tech:** Kotlin · Jetpack Compose (Material 3, fully re-themed) · Hilt · Retrofit + OkHttp + kotlinx.serialization · Coil 3 · Navigation-Compose (drawer, no bottom bar) · EncryptedSharedPreferences · FCM (guarded) · minSdk 24 / target 35 · `applicationId com.lokips.android`.

---

## Phase 0 — Scaffold ✅ (awaiting owner review)

Foundation: project, design system, network layer, models, repositories, stores, nav shell, root gate. Feature screens are stubs (land in P1–P4).

- [x] Headless toolchain installed (JDK 17 + Gradle 8.10.2 wrapper + Android SDK platform-35/build-tools 35.0.0). Build runs without Android Studio.
- [x] Gradle (Kotlin DSL) + version catalog + wrapper + `.gitignore` + `local.properties`.
- [x] `AndroidManifest.xml` (permissions incl. POST_NOTIFICATIONS 33+, media, camera, mic, vibrate), `network_security_config` (cleartext only for `10.0.2.2`/`localhost`).
- [x] Design system (`ui/theme/`) — full light+dark token port of `DesignSystem.swift`; Inter + JetBrains Mono (reused iOS TTFs); Material3 re-themed onto tokens (no purple/Roboto leak).
- [x] Reusable styles — `LokipsPillButton` (filled/outline/outlineBrand), `Modifier.lokipsCard`, `LokipsFloatingField`, `LokipsTextField`.
- [x] Shared components — `UserAvatar`, `VerifiedBadge`, `SubscriptionBadge`, `HashtagText`, `EmptyStateView`, `ToastController`/`ToastHost`, `shimmer`/`PostCardSkeleton`, `OtpBoxesField`/`EmojiCircle`, `CountryCodePickerButton`.
- [x] Network layer — Retrofit/OkHttp single client, `AuthInterceptor` (Bearer), `UnauthorizedInterceptor` (401 → clear token + broadcast), `ApiError` (10 cases, 1:1 with iOS `APIError`), `apiCall` envelope mapping, `Page`, base-URL `BuildConfig`.
- [x] `TokenStore` — EncryptedSharedPreferences behind an interface (swap-friendly), per owner direction.
- [x] Models — all 20 iOS model files → `@Serializable data class` (24 files). SerialName renames, enum raw values, `NotificationType.UNKNOWN` fallback, `InnovationAuthor` flatten, computed members (`Post.adjustingLikes` etc.).
- [x] Repositories — Retrofit `LokipsApi` (134 methods) + 22 repositories, 1:1 with iOS `Services/*`.
- [x] Stores (Hilt singletons, StateFlow) — `SessionManager` (3-phase auth gate), `FeedStore` (single-source-of-truth `postsById` + optimistic like/repost/save), `NotificationStore` (30s poll), `InboxStore` (10s poll), `PushTokenStore` (FCM, guarded), `MultiAccountStore`, `AccountBlockStore`.
- [x] DI — `AppModule` (Json, app scope), `NetworkModule` (OkHttp/Retrofit/Api), `BindingsModule` (TokenStore, Haptics).
- [x] Nav shell — `ModalNavigationDrawer` + `NavDrawer` (no bottom bar, mirrors iOS), type-safe routes (`Route`/`MoreRoute`), root auth gate (Bootstrapping→Splash, SignedOut→AuthLanding, SignedIn→emailVerified→onboarded→phone→Main), Android-12 splash, `MainActivity`, `LokipsApplication`.
- [x] FCM `LokipsFirebaseMessagingService` (guarded; token forward only — notifications/routing in P5).
- [x] Build green — `./gradlew assembleDebug` SUCCESSFUL → `app-debug.apk` (22.2 MB).
- [x] Baseline tests — `testDebugUnitTest` 21/21 passing (ApiError mapping ×9, model (de)serialization ×5, feed-cache reducer ×3, TokenStore contract ×4).
- [x] Lint — `lintDebug` 0 errors (61 warnings: 45 GradleDependency update hints + launcher-icon polish deferred to P5).
- [ ] **Owner review checkpoint.**

**Verified (headless: JDK 17 + Gradle 8.10.2 + Android SDK 35, no Android Studio):**
`./gradlew assembleDebug` → BUILD SUCCESSFUL (56s), `app-debug.apk` 22.2 MB ·
`./gradlew testDebugUnitTest` → BUILD SUCCESSFUL, **21 tests, 0 failures, 0 errors** ·
`./gradlew lintDebug` → BUILD SUCCESSFUL, **0 errors, 61 warnings** (dependency-update suggestions + icon polish).

---

## Phase 1 — Auth + Feed ✅ (awaiting owner review)

All 7 auth screens + the feed (feed tab, post card, detail+replies, compose, hashtag) ported. Feed reads the SSOT `FeedStore` via CompositionLocals (iOS `@Environment` parallel). Pickers use the Android Photo Picker; share uses the system sheet; image upload mirrors iOS resize (≤2048px, JPEG 85).

**Verified (headless: JDK 17 + Gradle 8.10.2 + Android SDK 35):**
`./gradlew assembleDebug` → BUILD SUCCESSFUL, `app-debug.apk` 22.7 MB ·
`./gradlew testDebugUnitTest` → **21 tests, 0 failures** ·
`./gradlew lintDebug` → **0 errors** ·
`./gradlew recordRoborazziDebug` → **7 Compose screenshots** captured headlessly (Robolectric, no emulator) → [android/app/screenshots/phase1/](android/app/screenshots/phase1/): post card ×5 (light/dark/engaged/media/code) + auth landing ×2.

Two agents ran in parallel: one built the 7 auth screens, one (me) built the 7 feed views; integration + nav wiring done by hand.

---

## Phase 2 — People & comms ✅ (awaiting owner review)

Profile cluster (4) + Messages (3) + Notifications + Search. Profile/Search/Notifications reuse the post card via the SSOT (`LocalFeedStore.cache`). Image uploads share `ImageUpload` (≤2048px JPEG-85). Voice search uses Android `SpeechRecognizer`; pickers use the Photo Picker.

**Verified (headless):**
`./gradlew assembleDebug` → BUILD SUCCESSFUL, `app-debug.apk` 23.0 MB ·
`./gradlew testDebugUnitTest` → **30 tests, 0 failures** ·
`./gradlew lintDebug` → **0 errors** ·
`./gradlew recordRoborazziDebug` → profile-header render (light/dark) → [android/app/screenshots/phase2/](android/app/screenshots/phase2/).

Split: comms (Messages/Notifications/Search) via a parallel agent; profile cluster + nav wiring by hand.

---

## Phase 3 — Marketplace & work ✅ (awaiting owner review)

The largest phase by view count: Tools (5) + Jobs (6) + Clubs (4) + Companies (4) = 19 views, committed **per cluster** for reviewability. Each detail screen is split into a stateless `XDetailContent` composable so it renders headlessly (Roborazzi) with mock data. Built by four parallel/sequential agents; integration + nav wiring by hand.

**Per-cluster commits:** Tools `576e9f1` · Jobs `ecd21e2` · Clubs `13eb203` · Companies (this).

**Verified (headless, each cluster's own green build):**
`assembleDebug` SUCCESSFUL · `testDebugUnitTest` **0 failures** (grew 30→42 with screenshot tests) · `lintDebug` **0 errors** · `recordRoborazziDebug` → key renders in [android/app/screenshots/phase3/](android/app/screenshots/phase3/): tool / job / club / company detail (light + dark).

Backend/Play gaps flagged above (not worked around) — the job-credits gating is the one true Play-compliance item, deferred to Phase 5.

---

## Feature views — iOS → Android parity (63 views / 19 areas)

### Auth (7) — Phase 1 ✅
- [x] AuthLanding · [x] Login (2-step) · [x] Signup (3-step wizard) · [x] ForgotPassword (email→code→reset) · [x] EmailVerification · [x] PhoneVerify (OTP) · [x] Onboarding (interests + follow ≥3)
- [x] Root 4-state gate (bootstrapping→signedOut→signedIn → emailVerified→onboarded→phoneVerify→main).

### Feed (7) — Phase 1 ✅
- [x] FeedScreen (Social | Web Network pills, compose FAB, drawer/logo/bell header) · [x] PostCardView (pixel-parity — Roborazzi-verified) · [x] PostDetail + threaded replies + composer · [x] PostActionsBar · [x] ComposePost (toolbar: media/emoji/code/reply-perm/char-count) · [x] PostMediaGallery (single/carousel/video) · [x] HashtagFeed
- [x] `FeedStore` single-source-of-truth cache + optimistic engagement (provided to feed via CompositionLocals).
- [!] Full-screen **pinch-zoom media viewer** deferred (inline gallery done). Web Network tab → Phase 3.

### People & comms — Phase 2 ✅
- [x] Profile (header + Posts/Projects/Reposts/Clubs tabs, follow/message/verify) · [x] EditProfile (pickers + fields + toggles) · [x] FollowersFollowing (segmented) · [x] ProfileViews
- [x] Messages: Inbox (poll, unread badge, search) · Conversation (bubbles, reply, image attach, mark-read) · NewMessage (debounced user search → findOrCreate)
- [x] Notifications (filter tabs, paginate, mark-read/all, follow-request accept/decline) · [x] Search (debounced, scope tabs, recents, voice → SpeechRecognizer)
- [!] Profile Projects/Clubs tabs list + navigate to Tool/Club detail (those screens land Phase 3); Notification message/collab taps deferred (parity with iOS).

### Marketplace & work — Phase 3 ✅
- [x] Tools: ToolsList · ToolDetail (Overview/Libraries/Comments/Collaborators) · PublishTool · CollaborationRequest · ManageProjects
- [x] Jobs (6): JobsList · JobDetail · PostJob · ApplyJob · JobApplications · JobCredits
- [x] Clubs (4): ClubsList · ClubDetail · CreateClub · ClubAdmin
- [x] Companies (4): CompaniesList · CompanyProfile · CreateCompany · EditCompany

**Phase-3 backend/Play flags (carried forward):**
- [!] Job-credits purchase (digital good) is currently ungated → must sit behind `PURCHASES_ENABLED` (=false v1). **Phase 5 payments gating.**
- [!] In-club "Post" CTA omitted — ComposePost has no `clubId` param yet (no per-club post endpoint). Wire when the club-post flow lands.
- [!] PublishTool is a web CTA (iOS parity), not a native form; no `WEB_BASE_URL` build field (derived from API host).
- [!] CreateCompany ports only the signed-in 3-step path (the unauthenticated company-signup/email-verify branch is out of scope here).
- [!] ToolDetail publisher follower/tool-count stats + in-tool DM deferred (needed cross-repo wiring beyond the cluster).

### Money & misc — Phase 4 ✅ (awaiting owner review)
- [x] **Money** (c2156c5): Premium (tier table) · Ads (AdsOffice · CampaignWizard · CampaignAnalytics) · RevenueAnalytics · Payouts · BankingDetails (masked).
- [x] **Payments gating** — Premium subscribe + Ad funding + JobCredits buy behind `BuildConfig.PURCHASES_ENABLED` (=false v1, read-only + "manage on web"; web-bought entitlements still display). Payouts/Banking/Revenue NOT gated (earnings/money-out). Real-world Service booking NOT gated (App/Play 3.1.5(a)).
- [x] **Misc** (498a92a): Services (ServicesList · ServiceDetail + booking) · Innovation · Videos (real Media3 **ExoPlayer**, active-page playback) · Saved (Posts/Tools/Ideas) · Support (Support · FileTicket · RequestCallback).
- [x] **NavDrawer** rewritten to iOS parity — 10 web-order items + "More" popup (Clubs/Ads/Innovation/Dashboard/Help Centre) + Settings & Privacy + Log out.
- [x] **In-club composer** (e6cb396): "+ Post in this club" reuses ComposePost with `clubId` (POST /posts).
- [x] **Settings** (Account/Privacy/Notifications/Content/Blocked/About + in-app account **deletion** via `DELETE /users/me`, Apple 5.1.1). Change-password + phone-verify reuse existing flows; muted-words reuse `core.common.MutedWords`; Blocked tab uses `AccountBlockStore`. Profile block/report parity confirmed (iOS `ProfileView` has none either; posts already wired).
- Backend gaps found across Phase 4: **none** (every Money/Misc/Settings endpoint verified present). Only dep gap was Media3 → added to the catalog.
- [!] **THEME-NOTE**: Settings persists a `lokips_theme` override (iOS `@AppStorage` parity) but the app still follows the system theme — applying a manual override needs theme-infra work, deferred to Phase 5.

### Play readiness — Phase 5 ✅ (awaiting owner review)
- [x] **FCM finalized**: token register on sign-in (`platform:"android"`, guarded) + `onMessageReceived` → `NotificationPublisher` (channel + `ic_stat_notify`) + tap deep-link routing via `DeepLinkBus` (DM→Messages+conversation, else→Activity; mirrors iOS `routeFromPush`).
- [x] **Runtime permissions**: only `POST_NOTIFICATIONS` (33+) requested, with an in-context rationale dialog (`NotificationPermissionEffect`). Camera/mic/media permissions **removed** — the app uses the permissionless Photo Picker (matches iOS `PhotosPicker`); declaring them would be a Data-Safety liability.
- [x] **R8/ProGuard** verified by `assembleRelease` → unsigned APK (4.4 MB after shrink), serialization + Retrofit keeps intact, mapping.txt generated.
- [x] **Icon/splash**: adaptive launcher icon + Android-12 splash both from the real Lokips brand mark (white L on blue), mark inside the adaptive safe zone — not a monogram.
- [x] **network_security_config**: cleartext only for `10.0.2.2`/`localhost`/`127.0.0.1`; HTTPS-only in release.
- [x] `PLAY_STORE_READINESS.md` rewritten (policy/build/permissions/push/data-safety + explicit owner-only list); CI `.github/workflows/android.yml` runs assemble+test+lint+artifacts.
- Owner-only (documented): keystore + release signingConfig, `google-services.json`, Play Console listing + screenshots, Data-Safety form, demo account, ship `.aab`.

### Web-parity reconciliation — Phase 6 ✅ (awaiting owner review)
Full audit of every Android screen vs its **web** page (35 pairs, compare → adversarial verify → synthesize) found **319 confirmed structural/behavioral gaps** (7 P0, 46 P1, 141 P2, 125 P3). Closed in 4 package-scoped batches (build + commit each):
- **Batch 1** (`6d655a3`+`dab7888`) — tools/analytics/jobs/support: the 5 new screens PublishTool (full form), EditTool, Collaboration, ManageWork, AnalyticsPro (+ Company variant), HelpCentre FAQ.
- **Batch 2** (`49bcabc`) — clubs (7-tab admin, 4-step create, join/manage), profile (Work tab, follow Requests), services (AI-for-Everyone), ads.
- **Batch 3** (`884f371`) — feed (error/caught-up states, PostCard menu parity, reply composer, hashtag tabs, PostDetail 404/threads, ComposePost threads), premium (individual/company), search tabs, payouts, innovation, companies signup steps.
- **Batch 4** (`b99f5cf`) — messages, notifications, videos, saved, settings (About in-app links; **Theme selector removed → closes the THEME-NOTE**), auth, NavDrawer account-switcher.
- **Backend-honest**: fields the web collects but its own API doesn't persist (schedule/location, pin, fact-check, club rules, resume upload, etc.) render for parity but are flagged, not faked. No endpoints invented.
- Verified each batch (headless): assembleDebug + testDebugUnitTest 44/44 + lintDebug 0 errors; final assembleRelease (R8) clean.

---

## Deferred / platform notes
- [!] `PhoneCountry` full ~200-country list — starter set of 20 in Phase 0; full list ports with PhoneVerify (Phase 1).
- [!] `SubscriptionBadge` crown glyph uses Material `WorkspacePremium` (no exact crown in Material icons) — true crown vector in Phase 5.
- [x] Launcher icon: the brand mark (white L on blue) sits within the adaptive safe zone — verified in Phase 5, no mask clipping; background = brand blue, foreground = mark.
- [!] `UploadRepository.uploadImage` (bitmap resize) + `PaymentsRepository` Custom-Tab presentation — data/polling done in Phase 0; UI bridges in their feature phases.
- [N/A-platform] iOS `SFSafariViewController` Razorpay → Android **Chrome Custom Tabs** on the same hosted checkout + same `GET /payments/orders/:id` poll (faithful 1:1; not the native Razorpay SDK).
- [N/A-platform] APNs → **FCM**; Keychain → **EncryptedSharedPreferences**; Nuke → **Coil 3**; `@Observable`/`@Environment` → **Hilt singletons + StateFlow**.
