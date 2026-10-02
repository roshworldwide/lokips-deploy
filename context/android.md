# Android app — `android/`

**Last verified:** 2026-09-27 · Kotlin + Jetpack Compose + Hilt, 278 Kotlin files

A shipped native app. Largest sub-project by file count (454 tracked files
including resources), with the most tests of any client — **66 test files**.

| Setting | Value | Source |
|---|---|---|
| `applicationId` | `com.lokips.app` | `app/build.gradle.kts:47` |
| `namespace` | `com.lokips.android` | `:32` |
| `versionName` | `2.0.28` | `:51` |
| `compileSdk` / `targetSdk` | 36 | `:33`, `:49` |
| `minSdk` | 24 (Android 7.0) | `:48` |

> `applicationId` and `namespace` **differ** (`com.lokips.app` vs
> `com.lokips.android`). That's deliberate — the Play listing identity is
> `com.lokips.app`. Don't "fix" either to match the other.

> **`versionCode` is generated, not literal.** It's read from
> `app/version.properties` and auto-incremented by `bundleRelease`
> (`build.gradle.kts:199-202`), so a release bundle can never reuse a code Play
> has already seen. Don't hand-edit it, and don't be surprised when
> `version.properties` shows up dirty after a release build.

`minSdk 24` requires **core library desugaring** for `java.time` (`:85`). Keep
that in mind before using newer JDK APIs.

## Build it

```bash
cd android
./gradlew assembleDebug        # APK
./gradlew testDebugUnitTest    # 66 test files
./gradlew lintDebug
./gradlew bundleRelease        # AAB; bumps versionCode
```

## Layout

All under `app/src/main/java/com/lokips/android/`:

| Path | Contents |
|---|---|
| `core/` | `auth`, `common`, `di` (Hilt modules), `navigation`, `network`, `payments`, `push` |
| `data/` | `model`, `remote` (Retrofit services), `repository` |
| `store/` | 12 in-memory/persisted stores — the state layer |
| `ui/` | `app`, `components`, `feature` (screens), `theme` |
| `LokipsApplication.kt`, `MainActivity.kt` | Entry points |

**Stack:** Compose (BOM) + Material 3 + Navigation Compose, Hilt with KSP for
DI, Retrofit with the kotlinx-serialization converter.

**Stores (12):** `SessionManager`, `MultiAccountStore`, `AccountScopedCache`,
`AccountBlockStore`, `FeedStore`, `InboxStore`, `NotificationStore`,
`ProfileCache`, `SearchCache`, `ReplyThreadCounts`, `PushTokenStore`,
`CompanyWizardDraftStore`.

Note `AccountScopedCache` + `MultiAccountStore`: like iOS, this app supports
multiple signed-in accounts, and **caches are scoped per account**. Any new
cache must be account-scoped too, or data leaks across account switches.

## Auth & networking

JWT in `core/auth/TokenStore.kt`, attached as `Authorization: Bearer` by an
OkHttp interceptor. There's an auth event bus so a 401 anywhere propagates to a
single sign-out path. `core/network` wraps responses in `ApiResult`/`ApiError`
with retry logic — use it rather than calling Retrofit services raw.

Push is **FCM HTTP v1**. Backend side needs `FCM_PROJECT_ID`,
`FCM_CLIENT_EMAIL`, and `FCM_PRIVATE_KEY_B64` (the service-account
`private_key`, base64-encoded, because hosting providers store secret *values*,
not files). Push no-ops when unset.

## CI

`.github/workflows/android.yml` runs on pushes to `main` / `android-app` and PRs
touching `android/**`: assemble debug, unit tests, lint, and uploads reports as
artifacts.

## Gotchas

- **The Android app is ahead of iOS** (`2.0.28` vs `1.0.14`) and the downloads
  page advertises `1.0.19`. Three independent version lines — see
  [downloads.md](downloads.md) when shipping an APK.
- **Response-shape changes break shipped installs.** Same constraint as iOS:
  additive changes only. See [monorepo.md](monorepo.md).
- The marketplace catalogue is served from `GET /tools`, so a catalogue import
  lands on Android with **no rebuild and no store release** — that's an explicit
  design goal of `backend/scripts/import-tools.ts`.
- **`ui/feature/messages/SendPostScreen.kt` is §1 only and not yet reachable.**
  It implements the default Send video screen from the share spec, but nothing
  navigates to it — `VideosScreen.kt` still fires an `Intent.ACTION_SEND`. §2
  (hiding the preview when search takes focus) is unbuilt. The 5-recipient cap
  is client-side because there is no batch share endpoint: the ViewModel loops
  `findOrCreate` + `send` per recipient. It must stay identical to iOS
  `SendPostView.swift` — the spec requires the two to match.
- **`core/common/MediaAspect.kt` is one of three copies** of the Fit-don't-crop
  rule (web and iOS hold the others) — see [monorepo.md](monorepo.md).
  `RESIZE_MODE_ZOOM` is reachable only for a vertical clip in the reels player;
  everywhere else is `RESIZE_MODE_FIT` / `ContentScale.Fit`. In `VideosScreen.kt`
  the resize mode is set in `AndroidView`'s `update`, not `factory`, because the
  factory runs once and the shape is only known after `onVideoSizeChanged`.
- `docs/ANDROID_PROGRESS.md` tracks parity against web/iOS. Check it before
  assuming a feature exists.
- No Fastlane equivalent here; releases are manual via `bundleRelease` + Play
  Console.
