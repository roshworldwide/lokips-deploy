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

## Feed and Videos

For You is one server-built batch of ≤20 (see `context/backend.md` "The
feed"): `FeedStore` keeps its order (no `FeedShuffle` for FOR_YOU), there's no
45s poll, and "Refresh" / pull-to-refresh fetches the next batch. Videos is a
continuous stream (`VideosViewModel.loadMoreIfNeeded`). Its progress bar is
scrubbable (`ReelScrubber` → `VideoSurface(seekTo)`). Impressions are what the
server treats as "seen": `PostCardView` logs one when a card composes, and
`LazyColumn` pre-composes slightly ahead of the screen.

## Navigation notes

The Social screen, and only that screen, has a bottom bar (`SocialBottomBar`
in `FeedScreen.kt`): Home, Clips, Opinions, Messages. Home is always
highlighted and opens the drawer. Its icons and the drawer's Clips /
Messages / Opinions icons are `ui/components/LokipsIcons.kt`: lucide-style
outline vectors, because the design's icons have no Material equivalent. Web
uses the same lucide shapes. `LokipsIcons.Reply` (a rounded-rectangle bubble)
is the reply icon everywhere — post and reply action bars, reels, reply
notifications, DM "Replying to" — matching web's `ReplyIcon`.

The drawer (`ui/app/NavDrawer.kt`) is the primary nav. **Opinions**
(`ui/feature/opinions/`) took Saved's row; Saved moved into the More dropdown.
Its behaviour and copy come from the Opinions prototype (`OpinionsApp.tsx`, a
Grok workspace); since 2026-10-03 its **look is the app's own** (as web did on
2026-10-01), light and dark: home (`OpinionsScreen`), a thread
(`LTopicDetailScreen`, routed by slug via `LTopicRoute`), `MyOpinionsScreen`
and `CreateTopicScreen` use Material `TopAppBar`s (drawer avatar on home, back
or close elsewhere), topics and opinions are feed-post rows split by
`colors.border` hairlines, actions reuse the feed's `Action` atom
(`ui/feature/feed/PostActionsBar.kt`), buttons are `LokipsPillButton` /
Follow-sized `OpinionPill`s, and "Write your opinion" / "Create a topic" put
their submit pill in the top bar like the post composer. Blank 65 C holds
within that look: votes are the reference's **outline triangles**
(`VoteIcons`, SF Symbols' `arrowtriangle.*`; the thread bar's decorative pair
is filled), the two ~12dp apart and the views ~24dp after them; the compose
sheet pins "You'll appear as <opinion ID>" under its title, outside the
scroll (`OpinionIdentityLine`, with the session's `opinionId` standing in
until `GET /opinions/me` answers). Thread, My Opinions and the compose sheet
have stateless `*Content` / `ComposeOpinionSheet` bodies for the screenshot
and `Blank65InteractionTest` tests. Shared pieces live in `LTopicCard.kt`;
`TopicCard` there is also the profile "L.Topics" tab's card. Screens hold their own ViewModels rather than a shared
store, because a singleton would carry one account's opinion ID across an
account switch. `LTopicDetailViewModel` keeps the thread ranked (`ThreadOrder`:
score, upvotes, newest) and re-ranks only on the vote's server response, not
the optimistic tap; votes go by opinion id read from current state, and rows
`animateItem()` to their new rank (covered by `LTopicDetailViewModelTest`).
**Saved** has Posts | Tools | Opinions tabs (Ideas is hidden); Opinions lists
saved L.Topics and saved opinions from `GET /opinions/saved`, and a row opens
the topic, or the opinion focused inside it. Share copies the `ShareLinks.opinion*` URL to the clipboard,
matching web; it doesn't open the share sheet. Topic logos are `data:` URLs,
decoded inline rather than through Coil.
The Clubs feature was removed on 2026-09-30. `AdCampaignType.CLUBS` stays so
existing campaigns still decode, but the wizard no longer offers it.
`clubId` on Post and Notification is inert.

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
- **Share in Clips opens `ui/feature/messages/SendPostScreen.kt`** (share spec
  §1–§2, `SendPostRoute`), not the OS chooser — Copy link and WhatsApp sit in its
  header. Focusing search drops the media preview; back, clear or dismissing the
  keyboard restores it. The feed's post share still uses the chooser. The
  5-recipient cap is client-side because there is no batch share endpoint: the
  ViewModel loops `findOrCreate` + `send` per recipient. It must stay identical
  to iOS `SendPostView.swift` — the spec requires the two to match. Web's
  `SendPostDialog.tsx` is the same screen (side-by-side on desktop).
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
