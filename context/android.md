# Android app — `android/`

**Last verified:** 2026-09-27 · Kotlin + Jetpack Compose + Hilt, 278 Kotlin files

A shipped native app. Largest sub-project by file count (454 tracked files
including resources), with the most tests of any client — **66 test files**.

| Setting | Value | Source |
|---|---|---|
| `applicationId` | `com.lokips.app` | `app/build.gradle.kts:47` |
| `namespace` | `com.lokips.android` | `:32` |
| `versionName` | `2.0.30` | `:51` |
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
scrubbable (`ReelScrubber` → `VideoSurface(seekTo)`). A reel whose ExoPlayer
reports `onPlayerError` is removed (`VideosViewModel.dropReel`) and the next
clip takes the page — no error overlay (2026-10-16). Impressions are what the
server treats as "seen": `PostCardView` logs one when a card composes, and
`LazyColumn` pre-composes slightly ahead of the screen.

## Navigation notes

The Social screen, and only that screen, has a bottom bar (`SocialBottomBar`
in `FeedScreen.kt`): Home, Clips, Opinions, Messages — plus **Drops in the
middle** (`LokipsIcons.Drops`, a drop with a plus in a broken ring) when the
build has `BuildConfig.DROPS_ENABLED`; see "Drops" below. Home is always
highlighted and opens the drawer. Its icons and the drawer's Clips /
Messages / Opinions icons are `ui/components/LokipsIcons.kt`: lucide-style
outline vectors, because the design's icons have no Material equivalent. Web
uses the same lucide shapes. `LokipsIcons.Reply` (a rounded-rectangle bubble)
is the reply icon everywhere — post and reply action bars, reels, reply
notifications, DM "Replying to" — matching web's `ReplyIcon`.

Since 2026-10-06 `SocialBottomBar` (now `internal`, with a `SocialTab`
`selected`) also sits under the **Inbox** and the **Opinions home**, wired by
`WithSocialBar` in `MainScaffold`: Home pops back to Social, the other tabs
`popUpTo<SocialRoute>` so sections don't stack. Icons are all `LokipsIcons`:
`Share` (box + up arrow), `Repost` (two chasing arrows) and `Megaphone` (Ads
Office) replaced Material `Share`/`Repeat`/`WorkspacePremium`/`Campaign`; the
clip badge uses `CirclePlay` (the nav's Clips icon; Search's tabs have no icons since 2026-10-10), not
the old `Clapperboard`. Post bodies collapse behind "Show more" past **260**
characters (was 140; web `Cards.tsx` and iOS `PostCardView.swift` match).

The drawer (`ui/app/NavDrawer.kt`) is the primary nav. Its "More" dropdown
uses the drawer rows' type (Inter 20 Medium, 24dp icons), and every
`DropdownMenu` in the app is white/dark-surface because `LokipsTheme` sets
`surfaceContainer = colors.surface` — unset, Material paints menus its baseline
lavender (fixed 2026-10-04).

**Opinions** (`ui/feature/opinions/`) took Saved's row; Saved moved into the
More dropdown. Its behaviour and copy come from the Opinions prototype
(`OpinionsApp.tsx`, a Grok workspace). Its **cards are the iOS reference's**
(`ios/LokipsiOS/Features/Opinions/OpinionsViews.swift`, 2026-10-04) but its
**chrome is the Android app's** (also 2026-10-04): it follows the system theme
like every other screen — the light-only `OpinionsLight` wrapper is gone, and
`line` is `hover` in light, `border` in dark (dark `hover` is invisible on
black). Home (`OpinionsScreen`), the thread (`LTopicDetailScreen`, routed by
slug via `LTopicRoute`), `MyOpinionsScreen` and `CreateTopicScreen` use
`OpinionsBar`, the app's 48dp centred bar (leading item, centred 17sp title,
trailing items, `border` hairline): drawer avatar + "My Opinions" capsule on
home, the app's ink `ArrowBack` `IconButton` elsewhere. Share is the feed's
`Icons.Outlined.Share`. `CreateTopicScreen` pads for the IME itself (see the
edge-to-edge gotcha below). `LTopicCard.kt` mirrors the Swift pieces — `TopicMark`, `BtMark`
(FNV-1a over iOS's 5 colours, since Swift's `hashValue` isn't stable),
`BlackPill`, `OutlinePill` — and SwiftUI styles map to Inter sp (.headline 17
semibold, .body 17, .subheadline 15, .caption 12). Blank 65 C holds: votes are
**outline triangles** (`VoteIcons`, SF Symbols' `arrowtriangle.*`; the thread
bar's decorative pair is filled), 12dp apart with the views 24dp after; the
compose sheet (a `surface` card; its bar is ComposePostScreen's — ✕, title,
blue "Post" pill, `blueDisabled` until there's text) pins topic, "Writing in …" and `OpinionIdentityLine` (the draft's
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

**2026-10-07 fixes:** `ConversationScreen`'s `LazyListState` is born at the last item (no visible scroll-down on open); the Inbox's loading/empty states are `weight(1f)` so the bar stays pinned; `TopicCard` shrinks long names (up to 3 lines) and shows a small `@handle`; the feed's `PostMediaGallery` keeps the poster under the live `PlayerView` (transparent shutter) so scrolling never shows black.

## Drops (experimental, 2026-10-17)

`ui/feature/drops/` started as the Drops handoff module (`Lokips_Drops_Android`,
package renamed from `com.lokips.drops`; its `PRODUCT.md` is the behaviour
contract). Gated by `BuildConfig.DROPS_ENABLED` —
**on in debug and release** (`app/build.gradle.kts`); the backend's
`DROPS_ENABLED` (default on) must be on too, or every load 404s into an empty screen.

- `DropsViewModel` holds one `DropsStore` per account: MainScaffold asks for it
  with `hiltViewModel(key = "drops-${user.id}")` outside the NavHost
  (Activity-scoped), so an upload survives leaving the tab and an account
  switch gets a fresh store. `DropsRoute` sits under `WithSocialBar(SocialTab.Drops)`.
- `ApiDropsRepository` (same file) is the only network boundary: `/drops/*`
  in `LokipsApi`, DTOs in `data/model/Drop.kt`. Uploads **stream** from the
  `ContentResolver` (never a 200 MB `ByteArray`), text parts before the file,
  with a 300 s read timeout (`X-Read-Timeout`); a video's `duration` comes from
  `MediaMetadataRetriever`. Relative media URLs (dev server on local disk) are
  resolved against `API_BASE_URL`.
- **The UI is the Grok "Lokips Drops" web prototype** (`drops-page.tsx`,
  `viewer.tsx`, `upload-sheet.tsx`, `event-sheets.tsx`, `text-editor.tsx`,
  `sticker-*.tsx`; its `LOCKED.md` is the copy contract), rebuilt 2026-10-19
  over the iOS-style handoff screens. Android tweaks: the home screen's
  paper/ink/muted follow the app theme (dark mode); Material icons except the
  lucide paths in `DropsIcons`; Inter instead of Plus Jakarta Sans and the
  system cursive face for "New event!"; delete asks for confirmation; video
  plays with sound (toggle in the viewer); the composer closes as soon as you
  drop and the banner carries the upload; no Share item (there is no drop URL).
- Files: `DropsScreen` (home), `DropViewer` (pager over a ring queue: tap
  zones 30/70 %, swipe sideways between people, down to close, keyboard lift),
  `DropsComposer` (Your media + access card + camera + multi drop + tool
  rail), `DropsStickers` (sticker model/JSON, `StickerStage` gestures, faces,
  text looks), `DropsStickerSheets`, `DropsTextEditor`, `DropsEvents` (create /
  drop in event), `DropsMedia` (ring, avatar, `SegmentVideo`, `UploadBanner`,
  `DropsDialog`). Full-screen layers are `DropsDialog`s built on feed's
  `FullScreenDialogWindow`; their `BackHandler`s must sit **inside** the
  dialog content or the dialog just closes.
- **Stickers and "Disable reply" are stored server-side** (backend migration
  059): `stickers` (JSON, `encodeStickers`) and `repliesOff` go up as text
  parts of `POST /drops`; each drop comes back with them. `DropDto.stickers`
  stays a raw `JsonArray` and `decodeStickers` skips any sticker it can't read,
  so a new sticker type on the server never breaks the list. Keep the Kotlin
  sticker model and the backend's `Stickers` Zod schema in step. GIFs are the
  18 bundled in `assets/drops/gifs/` (animated from API 28), sent by id. (A
  GIF search was asked for on Tenor, but Google shut the Tenor API down on
  30 June 2026; GIPHY or KLIPY would need a key and a backend proxy.)
- A **Mention sticker notifies** the account it names (`drop_mention`, see
  backend.md "Drops"): `NotificationType.DROP_MENTION`, "mentioned you in their
  drop", in the Mentions tab; a tap opens Drops (`onOpenDrops`).
- Locked rules kept: photos last **15 s** (`DropRules.PHOTO_SECONDS`; the
  server stores photos as 0–0), "`1 results for “x”`" keeps its plural, no
  sample content, your own events only in the top row.
- Kept from the handoff integration: `onOpenProfile` gets the author's
  **handle**; own drops show the server's like/view counts (heart + eye);
  `canReply = false` leaves only the heart, with "Replies are off" / "Only
  followers can reply"; `readJpeg` rotates by EXIF below API 28;
  `UploadBanner` also shows over other screens, from MainScaffold.
- **The heart is the store's `DropSegment.isLiked`** (2026-10-20):
  `DropsStore.setLiked` patches the segment in `people`/`events` (undone if the
  call fails). It used to live in a set the viewer built on open, so a like
  vanished the next time the drop was opened and could be sent again.
- **Your drop's viewers** (2026-10-20): tap the heart/eye counts, or swipe up,
  on your own drop → `ViewersSheet` (`GET /drops/:id/viewers`): who opened
  it, newest first, a blue heart by who liked it; a row opens the profile.
- **The viewer is a page, not a pop-up** (2026-10-20): it opens in place with
  a short fade (the prototype's slide-up read as a sheet over Drops). Video is
  **ExoPlayer on a TextureView** (`res/layout/drops_player.xml`) — it was a
  platform `VideoView`, a SurfaceView, which punches a hole through the dialog
  window: until the first frame, the Drops page and the bottom bar showed
  through the drop. Don't swap it back to a SurfaceView inside `DropsDialog`.
- **Media is shaped by `MediaAspect`** like the feed and Clips: `DropPhoto` /
  `SegmentVideo` fill only a vertical file, and fit anything wider — in the
  viewer and in the composer's preview, so a drop looks the same before and
  after upload. Thumbnails (rings, the media grid) still crop.
- Media comes from the system photo picker, or the system camera app through
  the `${applicationId}.drops` FileProvider — still no storage or CAMERA
  permission (declaring CAMERA would make the camera intent throw). The
  access card is **asked once per account** (`DropsStore.mediaAccess`, prefs
  `lokips_drops`); "Don't allow" leaves the media page empty with Allow /
  Select buttons. **"Your media" persists** (`DropsStore.library`, newest 60):
  picker URIs are taken with `takePersistableUriPermission` (released when
  evicted) and unreadable ones are pruned on open. Without
  `READ_MEDIA_IMAGES/VIDEO` there is no whole-gallery view — "Allow full
  access" still opens the picker; adding those needs a Play declaration.
- Ring colour: people use the server's `unseen`; an event is blue while it has
  an unwatched drop by someone else, or (with none yet) until opened this
  session (`DropsStore.eventFresh`). **"Your drop" is blue while you have a
  drop newer than the last one you watched yourself** (`mineSeenAt`, server
  time, persisted per account) — someone else viewing it never changes it. It
  used to be an in-memory flag, false after every restart.
- Not built: Music (disabled, as in the prototype), cover from a chosen frame,
  GIF search (see above).
- Tests: `DropsLogicTest` (search, locked copy, sticker JSON); the viewers and
  mention endpoints are covered in backend `test/drops.test.ts`.

## Search

Browse tabs stay Trending | News | Clips (`ui/feature/search/SearchScreen.kt`).
Since 2026-10-10 the first two carry the **admin-curated cards** published from
the Lokips Admin panel (composables in `HeroCards.kt`). They are drawn to the
handoff's "Lokips FrostGlass PhoneFormat" mock **pixel for pixel in light
mode** (user, 2026-10-10 — reversing the same day's "blend into the current
UI"), with the same numbers as web `SearchHeroCards.tsx`: the sky band, the
mock's badge/sky hexes, uppercase kickers (`cssText` sets CSS-style line
heights), a 7-day sparkline per Trending row (`TrendingTopic.spark`, drawn by
`sparkPoints` — `HeroCardsTest` pins it to web's cases), `#EFF3F4` hairlines
(`LokipsColors.hairline`). The search field ("Search people, topics, AI
tools", 40dp) and `TabBar` (17sp labels, no icons, a fixed 60dp underline)
follow the mock too. Dark mode keeps the theme tokens and dims the sky.

- **Trending** reads `GET /trending` → `{ hero, list }`: the hero card (if one
  is live), then "Rising in India" — `/trending/topics`'
  ranking with a category per row ("1 · Politics"). `SearchRepository.trending`
  falls back to `/trending/topics` on any `ApiError` (an older server: no hero,
  rows read "1 · Trending").
- **News** reads `GET /news` → `{ heroes, features }`: hero cards, then "More
  stories" rows, then the unchanged `posts/news` feed.
- These two payloads are **snake_case** (`HeroCard` has `@SerialName`s) — they
  share the admin panel's contract, unlike the rest of /api/v1. `chips`,
  `badge_color` etc. all default, so a partial card still decodes.
- Tap (`openHeroCard`): `topic_broadcast` → the hashtag's results, like a
  Trending row; `external_article` → a Custom Tab (`androidx.browser`, already
  a dependency), only if `HeroCard.webUrl` — the article URL re-checked for
  http(s), as defence in depth — is non-null.
- A card's chips are `cardTags` (its hashtags, then `chips`; de-duped, max 4)
  — same rule as web.
- `SearchCache` holds the curated cards for **60 s** (`CARDS_TTL_MS`, the
  server's own cache) rather than the 5-minute section TTL, so a published or
  taken-down card shows within a minute; switching to Trending / News re-checks.
  The badge dot pulses for "live" / "breaking", except under
  `LocalInspectionMode` (screenshots).

## Notifications

`NotificationType` models every type the backend writes (same set as iOS, plus
`DROP_MENTION`, which iOS — no Drops — reads as `unknown` and hides);
`persistsInApp` hides the push-only nudges and `UNKNOWN` from the list, and the
ViewModel marks hidden unread rows seen (`retireTransient`) so the bell clears.
Before 2026-10-10 only 9 types were modelled and the rest rendered as "You have
a new notification". A `reply` row's preview is `payload.commentText`.

Looks like web/X since 2026-10-10 (`NotificationsScreen.kt`): header with the
drawer avatar, title and a settings gear (`SettingsRoute(section =
"notifications")`), **All | Mentions** tabs (Mentions = `COMMENTS`), rows of
type icon · "**Name** and N others … · Oct 6" · 2-line muted preview · the
post's photo (`payload.postImage`, from the backend). `groupNotifications` /
`shortTime` mirror web `lib/notifications.ts` (`GroupNotificationsTest`); a tap
or seen-on-view marks every id in the group (bulk `/read`, batches of 100).

## Post text, profile, chat (web parity, 2026-10-10)

- `core/common/PostText.kt` `splitFences` mirrors web `lib/postText.ts`
  (`PostTextTest`); `HashtagText` renders ```lang blocks as code blocks, so
  feed cards and post detail both get them. `PostCardView.BodyText` cuts at
  260 chars like web (an unclosed fence stays text).
- `ProfileScreen.kt`: name + post count in the top bar (`postCountLabel`,
  tested), 3:1 banner, round 80dp avatar over it, equal-width text tabs with a
  blue bar (`TabStrip`), hairline dividers.
- `ConversationScreen.kt`: runs (same sender < 5 min, same day — `sameRun` /
  `runEdges` / `dayLabel`, `ConversationRunsTest`): one tail, one meta line,
  avatar once; reply quote inside the bubble; Today/Yesterday separators; the
  composer in a rounded `hover` container.
- **Tappable icons use `Modifier.iconClickable`** (`ui/components/IconClickable.kt`):
  a circular unbounded ripple centred on the icon, no layout change. Don't put
  `.clickable { }` (square ripple) or `indication = null` on a bare `Icon`.

## Theme

`LokipsTheme(darkTheme = ThemeMode.dark ?: isSystemInDarkTheme())` in
`MainActivity`: the nav drawer's "Dark mode / Light mode" row
(`ui/theme/ThemeMode`, SharedPreferences `lokips_ui`) overrides the system
once used (2026-10-10); `MainActivity` re-applies `enableEdgeToEdge` with a
matching status-bar style so the icons stay readable. Opinions screens are
light-only by design and ignore it.

## Messages

Inbox rows and reply chips share ONE label rule, `messagePreviewLabel` in
`data/model/Message.kt` (the note → "📹 Shared a clip" / "Shared a post" →
"📎 doc" → "📷 Photo"). `Conversation.Preview` reads the additive
`lastMessage.mediaUrl` / `sharedPostId` / `sharedPostMediaType` from
`GET /conversations` (all default null; an older server still yields
"📷 Photo"). Tapping a shared card opens a clip in Clips at that clip
(`VideosRoute(startPostId)`, same as a Search clip tile) and any other post in
`PostDetailRoute`; `ConversationScreen`'s `onOpenPost` / `onOpenClip` are
deliberately non-defaulted — a `= {}` default is how the card shipped dead.
`ui/components/ImageViewer.kt` is the app's only full-screen image viewer (a
`Dialog`; back or tap closes; no pinch-zoom): DM photos use it, and the profile
avatar uses its `circular` variant (only when there is a photo).

`ConversationScreen` polls every 6s. Its auto-scroll must target the LAST LIST
ITEM (messages + date separators + "load older"), not `messages.size - 1` — that
stopped short, so a polled-in message sat below the fold until you left and
returned (fixed 2026-10-06).

## Auth & networking

**Signup → email code.** `SignupScreen` (3 steps) hands over to the root
gate's `EmailVerificationScreen` once signup is accepted, which tears the
wizard down. So the typed fields live in `SignupDraft` (in memory, never
persisted — it holds the password): back (button or system) on a pending
signup's code screen sets `resumeStep = 3`, cancels the pending phase, and
whichever host returns — `AuthFlow` signed out, or MainScaffold's add-account
sheet — reopens the wizard on the password step with every field kept; a 409
"username … was just taken" (pending signups don't hold usernames, backend
migration 051) reopens it on step 2 with that message. System back inside the
wizard steps back (`BackHandler`), and `SignupViewModel.clearOutcome` runs
first because the sheet's VM is Activity-scoped and outlives it.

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

- **The Android app is ahead of iOS** (`2.0.30` vs `1.0.14`) and the downloads
  page advertises `1.0.19`. Three independent version lines — see
  [downloads.md](downloads.md) when shipping an APK.
- **Response-shape changes break shipped installs.** Same constraint as iOS:
  additive changes only. See [monorepo.md](monorepo.md).
- The marketplace catalogue is served from `GET /tools`, so a catalogue import
  lands on Android with **no rebuild and no store release** — that's an explicit
  design goal of `backend/scripts/import-tools.ts`.
- **Share in Clips opens `ui/feature/messages/SendPostScreen.kt`** (share spec
  §1–§2, `SendPostRoute`), not the OS chooser — Copy link and WhatsApp sit in its
  header. Focusing search drops the media preview; back or clear restores it. There
  is ONE search field — a keyed `stickyHeader("search")` — and the preview is
  a keyed item removed while searching; never compose a second field on focus
  (the focus change would delete the focused field mid-tap). The screen pads
  `WindowInsets.ime.union(WindowInsets.navigationBars)` itself: `MainActivity`
  is `enableEdgeToEdge()`, which makes the manifest's `adjustResize` a no-op,
  so any screen with a text field must pad for the IME (as `ConversationScreen`
  / `PostDetailScreen` do). A video preview is tap-to-play/pause via the
  feed's `rememberFeedVideoPlayer`; `SendPostRoute.videoUrl` carries the clip
  because `mediaUrl` may be a poster. The feed's post share still uses the chooser. The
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
