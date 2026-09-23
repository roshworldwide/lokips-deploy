# Lokips Android — Play Store Readiness

Android mirror of `APP_STORE_READINESS.md`. Tracks what is **done in-repo** vs. what the **owner** must do on a real machine / in Play Console. As of Phase 5 the app builds, tests, lints, and assembles a minified release; the remaining items are owner-only (keystore, Firebase, Console listing).

`[x]` = done in-repo · `[ ]` = owner action required.

---

## 1. Policy compliance

### Payments — Google Play Billing vs Razorpay (mirrors iOS 3.1.1 / 3.1.5)
- **Digital goods consumed in-app** (Premium subscription, job credits, ad-campaign funding) **must use Google Play Billing — NOT Razorpay.**
- **Real-world services** (consultations, incorporation, dev work in the Services screen) **MAY** use Razorpay / external payment (App/Play 3.1.5(a)).

**v1 decision (same as iOS):** every digital-goods purchase action sits behind `BuildConfig.PURCHASES_ENABLED` (default **false**). Tiers / credits / campaigns render **read-only** with a "manage on the web" note; entitlements bought on the web still display + work. Real-world Service booking is NOT gated.
- [x] `PURCHASES_ENABLED = false` wired in `BuildConfig` (debug + release). Gates Premium subscribe, ad-campaign funding, job-credits buy.
- [x] Service booking left ungated (real-world service).
- [ ] Google Play Billing integration for premium/credits — **deferred fast-follow** (documented; tracked in ANDROID_PROGRESS.md). Until then the v1 store build ships with digital purchases read-only.

### In-app account deletion (Play requirement; mirrors iOS 5.1.1(v))
- [x] Settings → Account → **Deactivate your account** → confirm → `DELETE /users/me` → sign-out. Backend soft-deletes + revokes sessions.

### UGC moderation (Play requirement)
- [x] **Block / mute** on posts (PostCardView menu) + **Blocked** management in Settings (`AccountBlockStore`). **Report** on posts (in-club) and tools. Profiles match iOS (no block/report surface there on either platform).

### Email-verification gate
- [x] Root auth gate blocks unverified accounts before the app shell mounts.

---

## 2. Build configuration
- [x] `applicationId = com.lokips.android`, versionCode 1, versionName 1.0.0.
- [x] minSdk 24, target/compileSdk 35.
- [x] Base URL: Debug `http://10.0.2.2:4000/api/v1`, Release `https://api.lokips.com/api/v1` (`buildConfigField`).
- [x] `network_security_config` — cleartext **only** for `10.0.2.2` / `localhost` / `127.0.0.1`; forbidden everywhere else (release is HTTPS-only).
- [x] R8/ProGuard rules keep kotlinx.serialization serializers + `@SerialName` enums + Retrofit/OkHttp/Coil intact under `isMinifyEnabled = true` + `isShrinkResources = true`. **Proven** by `./gradlew assembleRelease` (see §7).
- [x] Adaptive launcher icon from the real Lokips brand mark (white **L** on brand blue) — `mipmap-anydpi-v26` (background `@color/ic_launcher_background` + foreground) with a legacy `ic_launcher.png` fallback; the mark sits inside the adaptive safe zone. Not a generated monogram.
- [x] Android 12 SplashScreen API (`core-splashscreen`) — `windowSplashScreenAnimatedIcon = @drawable/lokips_logo`, brand-blue background.
- [x] Release build proof: `assembleRelease` → unsigned APK (see §7).

## 3. Permissions
The app requests **exactly one** runtime permission, because every media flow uses the permissionless Android Photo Picker (Google's recommended `ActivityResultContracts.PickVisualMedia`) — matching iOS, whose media flow is the equally permissionless SwiftUI `PhotosPicker`.
- [x] `INTERNET`, `ACCESS_NETWORK_STATE` — networking (install-time).
- [x] `POST_NOTIFICATIONS` (33+) — push. **Runtime request with an in-context rationale dialog** (`NotificationPermissionEffect`, shown on the signed-in surface): explains *why* before the system dialog, per Play guidance.
- [x] `VIBRATE` — haptics (install-time, no prompt).
- [x] **No** `CAMERA` / `RECORD_AUDIO` / `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO` / `READ_EXTERNAL_STORAGE` declared. The app has no camera-capture or voice/mic feature, and the Photo Picker needs no storage permission. Declaring them would only create unnecessary Data-Safety obligations + review friction. (iOS declares `NSCamera/Microphone` usage strings but likewise backs them with no feature — Android omits them rather than declare dead permissions.)
  - If camera-capture parity is ever wanted, add `CAMERA` + an `ActivityResultContracts.TakePicture` flow + a rationale string (the permission helper generalizes to it).

## 4. Push (FCM)
- [x] `LokipsFirebaseMessagingService` + `PushTokenStore` → `POST /devices/register` with `platform:"android"` on sign-in; `unregister` on sign-out. **Guarded**: the app builds/runs with **no** `google-services.json` (every Firebase call is wrapped; the service simply never starts without it).
- [x] **Notification display**: `onMessageReceived` → `NotificationPublisher` builds a `NotificationCompat` on the `lokips_default` channel (created in `LokipsApplication`), monochrome status-bar icon `ic_stat_notify`, brand accent.
- [x] **Post-tap deep-link routing**: tap → `MainActivity` (singleTop) with the `PushPayload` as extras → `DeepLinkBus` → MainScaffold routes (DM → Messages + conversation; everything else → Activity), mirroring iOS `routeFromPush`.
- [ ] Provide `google-services.json` (owner, §6) to activate real delivery.

## 5. Data safety form (derive from iOS `PrivacyInfo.xcprivacy`)
Collected & linked to identity: account info, user content, contact info, identifiers. **Not** used for tracking. Encrypted in transit (HTTPS-only in release). Account deletion offered in-app.
- [ ] Complete the Play Console **Data Safety** form from the above (owner).

---

## 6. Owner-only steps (need a real machine / Play account / keystore)
- [ ] **Keystore**: generate an upload keystore; add a release `signingConfig` reading from a gitignored `keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`). Then `assembleRelease`/`bundleRelease` produces a signed artifact. (CI builds debug only; release signing stays off-CI.)
- [ ] **Firebase**: create the project, add the Android app (`com.lokips.android`), download `google-services.json` → `android/app/`. The google-services plugin auto-applies only when the file is present (see `app/build.gradle.kts`).
- [ ] **Play Console**: create the app; reserve `com.lokips.android`; set title, short/full description, category, content rating questionnaire, contact + privacy-policy URL.
- [ ] **Store listing assets**: phone screenshots (min 2; 1080×1920+), feature graphic, hi-res icon (512×512), optional 7"/10" tablet shots.
- [ ] **Demo account** for review (pre-onboarded + email-verified), mirroring the iOS `appreview` account.
- [ ] **Data Safety + Ads declarations**; run the pre-launch report; roll out to internal testing first.
- [ ] **App Bundle**: ship `bundleRelease` (`.aab`) to Play, not the APK (the APK here is only build proof).

---

## 7. In-repo verification (headless, every phase)
`JAVA_HOME=<jdk17> android/gradlew -p android <task>`:
- `assembleDebug` — SUCCESSFUL · `testDebugUnitTest` — all green · `lintDebug` — 0 errors · `recordRoborazziDebug` — screenshot renders.
- `assembleRelease` — SUCCESSFUL (R8 + resource shrink; unsigned APK at `app/build/outputs/apk/release/`).
- CI: `.github/workflows/android.yml` runs assemble + test + lint on every `android/**` change and uploads reports.
