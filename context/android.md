# Android app — `android/`

**Last verified:** 2026-10-05 · Kotlin + Jetpack Compose + Hilt, 225 Kotlin files

A shipped native app. Largest sub-project by file count (519 tracked files
including resources and 175 committed screenshots), with the most tests of any
client — **84 test files**.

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
./gradlew testDebugUnitTest    # 84 test files
./gradlew lintDebug
./gradlew bundleRelease        # AAB; bumps versionCode
```

Screenshot tests (Roborazzi on Robolectric, SDK 35 — `src/test/resources/
robolectric.properties`) write `app/screenshots/**` **only** under
`./gradlew recordRoborazziDebug` (add `--tests` to re-record one class).
Plain `testDebugUnitTest` runs them and asserts but writes nothing, so a
committed PNG is whatever was last recorded — several `phase*/` ones predate
later UI changes. `lintDebug` fails on one pre-existing error
(`NotificationPublisher.kt` NewApi, `getImportance` below API 26).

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

Clips opened on a post (`VideosRoute(startPostId)` — a shared clip, a feed
video, a Search tile) fetches that clip and the first page **together**; if
the clip can't be had (deleted, author gone, block, not a video) the screen
says "This post is no longer available" (`UiState.startUnavailable`) instead
of quietly starting the stream on another clip; offline or a server error is
said as such (`startError`), still with nothing else playing. "Is this a video?" is ONE rule
everywhere — `core/common/MediaKind.kt` / `Post.isVideo`: `mediaType` video,
or no type and a `.mp4/.mov/.m4v/.webm/.avi` URL (query ignored), the same as
the server's `VIDEO_SQL`.

## Navigation notes

The Social screen, and only that screen, has a bottom bar (`SocialBottomBar`
in `FeedScreen.kt`): Home, Clips, Opinions, Messages. Home is always
highlighted and opens the drawer. Its icons and the drawer's Clips /
Messages / Opinions icons are `ui/components/LokipsIcons.kt`: lucide-style
outline vectors, because the design's icons have no Material equivalent. Web
uses the same lucide shapes. `LokipsIcons.Reply` (a rounded-rectangle bubble)
is the reply icon everywhere — post and reply action bars, reels, reply
notifications, DM "Replying to" — matching web's `ReplyIcon`.

The drawer (`ui/app/NavDrawer.kt`) is the primary nav. Its "More" dropdown
uses the drawer rows' type (Inter 20 Medium, 24dp icons), and every
`DropdownMenu` in the app is white/dark-surface because `LokipsTheme` sets
`surfaceContainer = colors.surface` — unset, Material paints menus its baseline
lavender (fixed 2026-10-04).

**Opinions** (`ui/feature/opinions/`) took Saved's row; Saved moved into the
More dropdown. Its behaviour and copy come from the Opinions prototype
(`OpinionsApp.tsx`, a Grok workspace); since 2026-10-04 its **look is the iOS
reference's** (`ios/LokipsiOS/Features/Opinions/OpinionsViews.swift`),
replacing the 2026-10-03 "app's own look". It is **light-only** like iOS: each
screen body wraps itself in `OpinionsLight` (`LokipsTheme(darkTheme = false)`);
`TopicCard` and `OpinionCard` don't, so on the profile and in Saved they follow
the page (the status/nav-bar strips are MainScaffold's and still follow the
system). Home (`OpinionsScreen`), the thread (`LTopicDetailScreen`, routed by
slug via `LTopicRoute`), `MyOpinionsScreen` and `CreateTopicScreen` use
`OpinionsBar`, an iOS inline bar (leading item, centred title, trailing items,
`line` hairline): drawer avatar + "My Opinions" capsule on home, blue "‹ Back"
elsewhere. `LTopicCard.kt` mirrors the Swift pieces — `TopicMark`, `BtMark`
(FNV-1a over iOS's 5 colours, since Swift's `hashValue` isn't stable),
`BlackPill`, `OutlinePill` — and SwiftUI styles map to Inter sp (.headline 17
semibold, .body 17, .subheadline 15, .caption 12). Blank 65 C holds: votes are
**outline triangles** (`VoteIcons`, SF Symbols' `arrowtriangle.*`; the thread
bar's decorative pair is filled), 12dp apart with the views 24dp after; the
compose sheet pins topic, "Writing in …" and `OpinionIdentityLine` (the draft's
`BtMark`, "You'll appear as <opinion ID>" / "Anonymous to others, always.", the
session's `opinionId` standing in until `GET /opinions/me` answers) above the
outlined editor, which takes focus on open.
**Deleting** (2026-10-04): an opinion's ⋯ is the feed post card's menu —
"Delete opinion" (confirmed; `DELETE /opinions/:id`) on your own, "Report
opinion" otherwise; a topic's creator (`LTopic.isMine`, default false) gets a ⋯
in the thread bar with "Delete topic" (confirmed;
`DELETE /opinions/topics/:idOrSlug`, takes its opinions with it), which pops
back to the Opinions home or wherever the thread was opened from. Home, My
Opinions and Saved reload on return; the profile's once-loaded L.Topics tab
hides the card via `deletedTopicIds`.
Thread, My Opinions and the compose sheet have stateless `*Content` /
`ComposeOpinionSheet` bodies for the screenshot and `Blank65InteractionTest`
tests. `TopicCard` is also the profile "L.Topics" tab's card. Screens hold
their own ViewModels rather than a shared store, because a singleton would
carry one account's opinion ID across an account switch.
`LTopicDetailViewModel` keeps the thread ranked (`ThreadOrder`: score,
upvotes, newest) and re-ranks only on the vote's server response, not the
optimistic tap; votes go by opinion id read from current state, and rows
`animateItem()` to their new rank (`LTopicDetailViewModelTest` covers this and
topic delete). **Saved** has Posts | Tools | Opinions tabs (Ideas is hidden);
Opinions lists saved L.Topics and saved opinions from `GET /opinions/saved`,
and a row opens the topic, or the opinion focused inside it. Share copies the `ShareLinks.opinion*` URL to the clipboard,
matching web; it doesn't open the share sheet. Topic logos are `data:` URLs,
decoded inline rather than through Coil.
The Clubs feature was removed on 2026-09-30. `AdCampaignType.CLUBS` stays so
existing campaigns still decode, but the wizard no longer offers it.
`clubId` on Post and Notification is inert.

## Messages

Inbox rows and reply chips share ONE label rule, `messagePreviewLabel` in
`data/model/Message.kt` — Blank 67 P-f, the same strings on web and iOS:
"This message was deleted" for a tombstone, else the note, else "📹 Shared a
clip" / "Shared a post" → "📎 <file name>" → "📷 Photo"; the inbox adds its
"You: " prefix. `Conversation.Preview` reads the additive `lastMessage`
fields from `GET /conversations` — `mediaUrl`, `sharedPostId`,
`sharedPostMediaType` (normalized by the server, so a legacy clip says
"video"), `deletedForEveryone`, `documentName` (all defaulted; an older
server still yields "📷 Photo"). Tapping a shared card opens a clip in Clips
at that clip (`VideosRoute(startPostId)`) and any other post in
`PostDetailRoute`; `ConversationScreen`'s `onOpenPost` / `onOpenClip` are
deliberately non-defaulted — a `= {}` default is how the card shipped dead.

The share card (`SharedPostCard`, pieces in `SharedMedia.kt` shared with the
Send screen) is 240dp wide and exactly the media's shape: the aspect comes
from `sharedPost.mediaMeta[0]` (additive, lenient `MediaDimensions`) or is
measured once the still loads, clamped 9:16…16:9 (`MediaAspect.feedCardAspect`).
A clip's still is a frame from `ClipFrames` — never the .mp4 through Coil,
whose video decoder downloads the whole file. Author pill lower-right, type
badge upper-right, play button on video only. The sender's note is a normal
bubble ABOVE the card with the time/ticks UNDER the card (`MessageMetaRow(
inBubble = false)` uses muted colours — white text off the blue bubble was
invisible). A text-only post is a compact text card; `sharedPost == null`
is "This post is no longer available" and opens nothing. Photos and share
cards use ONE `combinedClickable` (tap opens, long-press opens the action
sheet) — a child `clickable` swallowed the bubble's long-press.
`ui/components/ImageViewer.kt` is the app's only full-screen image viewer (a
`Dialog`, back closes): a DM photo is black with pinch / double-tap zoom, pan
while zoomed, swipe down or ✕ to close; the profile avatar uses its
`circular` variant (only when there is a photo) — a big round photo on a dim
backdrop, closed by tapping the backdrop or ✕.

## Auth & networking

**Signup → email code.** `SignupScreen` (3 steps) hands over to the root
gate's `EmailVerificationScreen` once signup is accepted, which tears the
wizard down. So the typed fields live in `SignupDraft` (in memory, never
persisted — it holds the password): back (button or system) on a pending
signup's code screen sets `resumeStep = 3`, cancels the pending phase, and
whichever host returns — `AuthFlow` signed out, or MainScaffold's add-account
sheet — reopens the wizard on the password step with every field kept; a 409
"username … was just taken" (pending signups don't hold usernames, backend
migration 051) reopens it on step 2 with the server's message under the field.
System back inside the wizard steps back (`BackHandler`), and
`SignupViewModel.clearOutcome` runs first because the sheet's VM is
Activity-scoped and outlives it.
The code screen's ViewModel is keyed per signup ATTEMPT
(`AuthPhase.PendingEmailVerification.attempt`), not just the email: keyed by
email, the retry after a 409 got the old instance, stuck on "Verifying…".
The live username check (both signups, `lookUpUsername`) is
`GET /auth/username-available` — exact, registered accounts only — falling
back to the old check (user search / `auth/exists`) only on a 404; a failed
check is `UsernameStatus.UNKNOWN` ("couldn't check", never "available", Next
still allowed). A username 409 from signup itself also returns to that step.
The company wizard (`CreateCompanyScreen`) does the same on step 1 ("Company
User ID", `UiState.usernameError`), and system back on any step past the
first is the top-left arrow (`BackHandler`) — on the code step it used to pop
the whole wizard and wipe the draft.

**Follow state (Blank 67 B7).** `FollowRepository.follow/unfollow` return
`FollowResponse { isFollowing, pending, followers }` and record every success
in `SessionManager.setFollowing` (the session user's `followingList`) and
`ProfileCache.applyFollow` before returning, so no screen can forget — a
profile re-opened after a follow used to say "Follow" and count it again.
`GET /users/:username` may carry viewer-relative `isFollowing` /
`isFollowRequested` / `followsYou` (`User`, nullable = not sent); when present
they win over `followingList`. A private account's request shows "Requested"
(profile button, Clips pill, and the people lists — Who to follow, a
hashtag's People, Search → People) with no +1, and tapping it withdraws
(DELETE). Those lists settle on the response, not their optimistic guess, and
Search's rows fall back to the session's `followingList` until toggled (they
used to offer "Follow" for people already followed). Counts come from the
server's response. The profile has pull-to-refresh
(`ProfileViewModel.refresh`).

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
- **Share opens `ui/feature/messages/SendPostScreen.kt`** (share spec v2,
  `SendPostRoute`) for every post WITH media — Clips, and every post card's
  Share (feed, post page, profile, search, saved, hashtag) through
  `LocalSendPost`, which MainScaffold provides around its NavHost and
  `PostActionsBar` reads (`sendPostRoute(post)`; null outside the shell, as in
  screenshot tests). A photo post opens it as "Send post". Text-only posts
  keep the OS chooser. Header: back, title, Copy link (a check for ~1.5s + a
  toast) and the real WhatsApp mark on #25D366 (`LokipsIcons.WhatsApp`;
  `ShareLinks.whatsApp` starts WhatsApp, then WhatsApp Business, then
  `https://wa.me/?text=…` — no chooser). The preview is the media only, full
  width at the media's aspect (route `mediaWidth/mediaHeight` from
  `mediaMeta`, else measured), capped at 320dp tall — a taller media narrows
  — so the pill and badge sit ON the media; a clip's still is a `ClipFrames`
  frame. Search mode (`SendPostContent`): focusing "Search people" removes the
  preview, the field sits under the header, the composer is gone unless
  someone is picked (then a compact "To @…" send bar — no text field); back
  (system or the header arrow), ✕, the keyboard's Search key, or the keyboard
  closing with nothing typed leave it, and the list scrolls to the top — LazyList
  keeps the anchored field in place, so without that the restored preview sat
  off-screen. There is ONE search field — a keyed `stickyHeader("search")` —
  and the preview is a keyed item; never compose a second field on focus (the
  focus change would delete the focused field mid-tap). The screen pads
  `WindowInsets.ime.union(WindowInsets.navigationBars)` itself: `MainActivity`
  is `enableEdgeToEdge()`, which makes the manifest's `adjustResize` a no-op,
  so any screen with a text field must pad for the IME (as `ConversationScreen`
  / `PostDetailScreen` do). A video preview is tap-to-play/pause WITH sound via
  the feed's `rememberFeedVideoPlayer`, released when the preview leaves
  composition and paused (not resumed) when the app comes back from WhatsApp,
  as on iOS; `SendPostRoute.videoUrl` carries the clip because `mediaUrl`
  may be a poster. Search results are guarded by a generation counter, so a
  slow page for an old query never lands. The 5-recipient cap is client-side
  because there is no batch share endpoint: the ViewModel loops
  `findOrCreate` + `send` per recipient and keeps each result (Blank 67 P-b):
  all delivered → "Sent" toast and close; otherwise the failed stay selected,
  named when several were picked ("@x: …"), the delivered drop out, the note
  stays. Any 403 reads exactly "This account is not accepting messages."
  (`shareFailureText`); offline is the app's offline line; else the server's
  message. It must stay identical to iOS `SendPostView.swift` — the spec
  requires the two to match. Web's `SendPostDialog.tsx` is the same screen
  (side-by-side on desktop).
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
