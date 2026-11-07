# Android app — `android/`

**Last verified:** 2026-09-27 · Kotlin + Jetpack Compose + Hilt, 278 Kotlin files

A shipped native app. Largest sub-project by file count (454 tracked files
including resources), with the most tests of any client — **66 test files**.

| Setting | Value | Source |
|---|---|---|
| `applicationId` | `com.lokips.app` | `app/build.gradle.kts:47` |
| `namespace` | `com.lokips.android` | `:32` |
| `versionName` | `2.0.31` | `:51` |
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
| `work/` | WorkManager jobs: `MessageUploadWorker` + `MessageOutbox` (chat media uploads, see Messages v2) |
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
in `FeedScreen.kt`): Home, Clips, Messages — plus **Drops in the
middle** (`LokipsIcons.Drops`, a drop with a plus in a broken ring) when the
build has `BuildConfig.DROPS_ENABLED`; see "Drops" below — and, since the
27 Oct handoff (item 12), **Search** after Drops (`SocialTab.Search`,
`LokipsIcons.Search`; Search sits under `WithSocialBar`; tapping it again
clears the query, then scrolls to top, then focuses the field — the
`searchReselect` flow; the bar hides while the keyboard is up there). Home is always
highlighted and opens the drawer. Its icons and the drawer's Clips /
Messages icons are `ui/components/LokipsIcons.kt`: lucide-style
outline vectors, because the design's icons have no Material equivalent. Web
uses the same lucide shapes. `LokipsIcons.Reply` (a rounded-rectangle bubble)
is the reply icon everywhere — post and reply action bars, reels, reply
notifications, DM "Replying to" — matching web's `ReplyIcon`.

Since 2026-10-06 `SocialBottomBar` (now `internal`, with a `SocialTab`
`selected`) also sits under the **Inbox** and **Drops**, wired by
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

**Opinions was removed on 2026-10-22** (user decision): the bottom-bar item,
the drawer row, its screens (`ui/feature/opinions/`), `OpinionRepository`,
`data/model/Opinion.kt`, the routes, the profile's L.Topics tab, Saved's
Opinions tab, the help-centre FAQs, `ShareLinks.opinion*` and
`User.opinionId` are all gone, with their tests and screenshot goldens. The
backend keeps the data behind `OPINIONS_ENABLED` (default off, every
`/opinions` route 404s); iOS still has the feature. Bringing it back on
Android means restoring those files from git history (the last commit with
them is the one before the removal), not re-enabling a flag.
**Saved** has Posts | Tools tabs (Ideas is hidden).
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
  `DropsComposer` (system photo picker on open, no media page; multi pick = multi drop; tool
  rail), `DropsStickers` (sticker model/JSON, `StickerStage` gestures, faces,
  text looks), `DropsStickerSheets`, `DropsTextEditor`, `DropsEvents` (create /
  drop in event), `DropsMedia` (ring, avatar, `SegmentVideo`, `UploadBanner`,
  `DropsDialog`). Full-screen layers are `DropsDialog`s built on feed's
  `FullScreenDialogWindow`; their `BackHandler`s must sit **inside** the
  dialog content or the dialog just closes.
- **27 Oct handoff (items 7, 9, 13, 14):**
  - Rings are `CircleSize` 76dp, with a 2.5dp ring and a 3dp gap
    (`DropsMedia.kt`).
  - The composer's edit screen uses a frosted `ComposerToolPanel` (Music is
    dimmed with a note) over `ComposerEdgeShades`. There is **no "Your media" page**
    (31 Oct): opening the composer launches the system picker; one pick opens it, several
    open the first as a multi drop. The access card and persisted library were dropped with
    the page (`DropsStore.mediaAccess`/`library` are now unused). **The camera is back
    (1 Nov)**: backing out of the picker with nothing picked lands on a start state
    (`ComposerStart`: Camera, Photos, Close) instead of closing the composer. Camera opens
    `DropCamera` (`DropsCamera.kt`, CameraX, inline in the composer's dialog): tap the
    shutter for a photo, hold for a video (one 59 s segment), flash, flip, pinch zoom, then
    Retake / Use. It asks CAMERA the first time (RECORD_AUDIO on the first hold; silent
    without). **Use** hands back a `content://` Uri on the `.drops` FileProvider
    (`cache/drops-camera/drop-*`, swept after 24 h) and that goes down the same `add()` path
    as a picker pick. The code is copied from `MessageCamera.kt` (which has a caption bar and
    recipient built in), not shared; fold both onto a `ui/components/camera/` when chat's file
    is free to edit.
  - The viewer is a rounded card above a 72dp black reply band. Taps step only
    above the band.
  - `···` on every drop opens `DropOptionsSheet` (`DropOptionsAndReport.kt`):
    View profile, Follow / Unfollow / Cancel request, Report drop, and the
    owner's deletes. Follow goes through `/follows/:id`.
  - Report (`DropReportFlow`, 12 reasons, `POST /drops/:id/reports`) is
    behind `drops_report_v1`. Afterwards `DropsStore.hide` drops that drop's
    segments from the rings for the session.
  - Seconds chooser (A4/B5): built 1 Nov (`DropDurationChooser.kt`, 15/30/45/60 s, photos only; sent as
    `duration`, the server already stored it). 15 s stays the default (`DropRules.PHOTO_SECONDS`).
- **Item 3 finished 30 Oct.** Mentions now travel as `meta.mentions`
  (`DropDraft.postMeta` is the one place a sticker's percent/degrees becomes
  C1's 0..1/radians) and **mention stickers no longer go in the `stickers`
  payload** — the viewer draws them from `mentions` instead, so a drop carries
  each mention once and the pill stays tappable. Drops from older builds keep
  their mention stickers and simply are not tappable.
  - The picker uses `GET /drops/mention-suggestions`, not `users/search`: only
    that route applies the recipient's `mentions.who` and hides blocks both
    ways. A blank query is the pre-typing list.
  - `DropMentionTargets.kt` draws the pills, the reshare target and A2.5's
    profile chip. They are real composables with their own tap handling, so a
    child consumes its tap before the viewer's gesture loop sees it and the
    30/70 % zones keep working untouched; draw order in `Pane` is what gives
    A2.5's "the header and the band keep their own taps" for free.
  - `hitsRotatedBox` (`DropsStickers.kt`) is now the single piece of hit
    geometry, with thin adapters for a sticker (percent + degrees) and a
    mention or reshare (0..1 + radians). `DropHitGeometryTest` pins both
    conventions — getting one backwards reads as a dead sticker, not a maths
    bug.
  - "Add to your drop" is `DropsReshare.kt` + `DropsReshareRender.kt`, which
    flattens the background and the card into a 1080x1920 JPEG. Mentions are
    deliberately left out of the render so they stay tappable. A reshare rides
    the normal `DropsStore.post` path (`DropDraft.reshare`), so it inherits the
    banner, the notice and the failure copy.
  - The profile ring is on the large avatar only (`ProfileScreen.ProfileHeader`
    + `ProfileAvatarSheet.kt`); `User.dropsRing` is read as a **String**, folded
    by `User.dropRing`, so an unknown server value cannot break a profile load.
    `UserAvatar` is untouched — its KDoc's "deliberately has NO status ring"
    still holds, and A3 limits the ring to the header.
  - `DropsLauncher.kt` opens the viewer from outside the Drops tab (a profile
    ring, a chat card), hosted in `MainScaffold` beside the upload banner
    because the store lives there. Nothing to show closes it silently — drops
    expire in 24 h, so that is the common case, not an error.
- **Stickers and "Disable reply" are stored server-side** (backend migration
  059): `stickers` (JSON, `encodeStickers`) and `repliesOff` go up as text
  parts of `POST /drops`; each drop comes back with them. `DropDto.stickers`
  stays a raw `JsonArray` and `decodeStickers` skips any sticker it can't read,
  so a new sticker type on the server never breaks the list. Keep the Kotlin
  sticker model and the backend's `Stickers` Zod schema in step. **The sticker
  gallery** (Stickers sheet, under the panel buttons) is the 40-sticker "Lokips
  Drops — Desi Vibes" pack v1.1, one section per group: transparent WebPs in
  `assets/drops/stickers/<id>.webp`, listed in `DROP_ART`, sent as
  `{ type: "image", src: <id> }` (2026-10-21). It replaced the prototype's ten
  drawn "graphic" stickers; this build skips a `graphic` from an older one. A
  new sticker = its file + a `DROP_ART` row (`DropsLogicTest` checks every row
  has its file). GIFs are the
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
- Media comes from the system photo picker (no storage permission) or the in-app camera
  (CAMERA, asked on first use; see above). The composer opens the system photo picker itself
  (no access card, no persisted library since 31 Oct; `DropsStore.mediaAccess`/`library`
  remain but are unused). Nothing uses `ACTION_IMAGE_CAPTURE` any more.
- **Dominant colour and video poster are measured on the uploader's device** (the server
  cannot decode media), 1 Nov. `DropsMediaProbe.kt` (`probeDropMedia`, off the main thread,
  best effort): the colour is the mean of the photo, or the video's first frame, shrunk to
  about 32 px, sent as the text part `color` (`#RRGGBB`); for a video the first frame at
  360 px wide, JPEG q70 (at most 300 KB), goes as the **text** part `poster` — base64 NO_WRAP,
  not a file part, the server reads one file part — both before the file, from
  `ApiDropsRepository.postDrop`. Responses carry `color` and `posterUrl` on every segment:
  `DropDto` -> `DropSegment.color` / `posterUri` (resolved against `API_BASE_URL`). Readers:
  the reshare background (`parseDropColor(color)`, else the thumbnail's mean) and
  `DropSegment.thumbUri` (poster, else the media) — the "Your drop" ring, a neighbour video in
  the viewer, the reshare card — plus `SegmentVideo(poster=)` under the live video until its
  first frame. A 360 px poster is soft as a full-size reshare card; raise the width in
  `POSTER_WIDTH` and the server cap together if that shows.
- **Drops tracking** (1 Nov): `DropsTracking.kt` is the one place that calls
  `Analytics.track` for Drops, against `backend/src/lib/analytics/catalogue.ts`: the tab
  (`drops_tab_opened`, `drops_closed`, `drops_people_expanded`), rings (`drop_ring_opened` with
  `source` tray / profile / message_card / swipe / event_chip, `drop_event_opened`),
  `drop_viewed` (once per drop shown, with watch time, completion and why it ended), the
  composer (`drop_composer_opened`, `drop_media_selected` / `_rejected`, `drop_upload_failed`),
  event search and create failures, the `···` sheet (`drop_options_opened` / `_action`), the
  report flow (`drop_report_started` / `_reason_selected` / `_abandoned` / `_failed`), the profile
  chip (`drop_tag_chip_shown`, `profile_viewed` with source `drop_options` / `drop_tag`),
  reshare (`drop_reshare_started` / `_discarded`) and `profile_photo_viewed` (profile
  header). Never the report details, a name or a handle. `drop_mention_card_opened` comes from the chat card;
  the server events (`drop_reported`, `drop_reshared`, `drop_expired`, `drop_event_ended`) are emitted by the backend.
  `drops_tab_opened.source` is `notification` after a drop-mention tap (`DropsEntry`), else `tab`.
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
drawer avatar, title and a settings gear (`settingsDestination(page =
"notifications")`: the new Notifications page, or `SettingsRoute(section =
"notifications")` when `settings_v2` is off), **All | Mentions** tabs (Mentions = `COMMENTS`), rows of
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
matching status-bar style so the icons stay readable.

## Messages

Inbox rows and reply chips share ONE label rule, `messagePreviewLabel` in
`data/model/Message.kt` — **no emoji since the 27 Oct handoff** (item 3): the
note → "Sent a clip" / "Sent a post" → "Voice message (0:12)" / "Poll: …" /
"File: …" / "GIF" / "Mentioned you in their drop" → "Video" / "Photo". The
inbox row adds the sender (`Conversation.Preview.line(viewerId)`: "You: …",
"Sent a clip by @h", "You mentioned @h in your drop"). `Conversation.Preview`
reads the additive `lastMessage.*` fields from `GET /conversations` (all
default null; an older server still yields "Photo"). Tapping a shared card opens a clip in Clips at that clip
(`VideosRoute(startPostId)`, same as a Search clip tile) and any other post in
`PostDetailRoute`; `ConversationScreen`'s `onOpenPost` / `onOpenClip` are
deliberately non-defaulted — a `= {}` default is how the card shipped dead.
`ui/components/ImageViewer.kt` is the app's only full-screen image viewer (a
`Dialog`; black, image fit, pinch 1-3x, double tap 2x, pan when zoomed, swipe down /
close button / back closes): DM photos and the profile avatar (only when there is a
photo) use it. The drop viewer header's text carries the A2 shadow and a person's
name there uses `NameWithBadges`; the item 9 tracking events are wired (see "Drops
tracking" above).

**Messages v2 (27 Oct handoff, items 2–4; status and deviations in
`android/docs/handoff-2026-10-27.md`).**
- `Message` keeps `voice` / `file` / `poll` / `reactions` as raw
  `JsonElement`s, decoded lazily (`decodeBlock`, `messageBlockJson`), so one
  bad block never breaks a thread. A `type` outside `KNOWN_MESSAGE_TYPES`
  renders `UnknownTypeLine` ("needs the latest version").
- `MessageKinds.kt` holds `PollCard` / `PollVotesSheet`, `VoiceBubble` +
  `VoicePlayer` (MediaPlayer, prefs `lokips_voice`), `FileBubble` (downloaded
  to `cache/message-files/`, opened through the `.drops` FileProvider),
  `VideoTile`, and `ReactionPill` / `QUICK_REACTIONS` (the only emoji allowed
  in the UI). Receive side is unflagged.
- Send side is behind `messages_composer_v2`: `MessageComposer.kt`
  (`ComposerV2`, `PlusSheet`, `CreatePollSheet` with drag-to-reorder - pure
  `reorderTarget`), `VoiceComposer.kt` (`VoiceSession` phases Idle / Holding /
  Locked / Paused; `VoiceRecorder` records one file per pause and joins them
  with `concatM4a`; `voiceSlide`: 120 dp left cancels, 80 dp up locks),
  `MessageCamera.kt` (CameraX, in a `DropsDialog`), `MediaPreview.kt` (picker
  preview pager + `CaptionBar`) and `MessagePhotos.kt` (upright, 2160 px, JPEG
  80). Uploads use `MessageRepository.uploadAttachment`: a ticket from
  `POST /messages/uploads`, then a PUT to the signed URL, wrapped by
  `RequestBody.reporting` (now in `work/MessageOutbox.kt`) for the progress rings.
  **Every send** (text too) goes through `ConversationViewModel.sendV2` ->
  `dispatch`. A `PendingSend` per temp id lets a failed bubble ("Not sent. Tap to
  retry.") `retry` with the same `clientId`; `cancelSend` (long-press Cancel, or
  the link) stops and removes it. Camera shots live in `cache/drops-camera/`
  (already a FileProvider path).
- **Uploads run in WorkManager** (`work/`, 1 Nov; `androidx.work:work-runtime-ktx`
  2.9.1, no hilt-work: the worker reaches Hilt through the `OutboxEntryPoint`
  EntryPoint, so the default initializer stays and there is no
  `Configuration.Provider`). Text, poll and GIF are still sent in-process
  (`deliverHere`); anything with a file (photo, video, voice, document) is
  **staged** into `cache/outgoing/` (a photo picker's URI dies with the process;
  voice is already in `cache/voice-out/`) and queued with `MessageOutbox.enqueue`
  -> `MessageUploadWorker` (`CoroutineWorker`, `NetworkType.CONNECTED`,
  exponential back-off from 10 s, 5 starts). The worker does the whole send:
  ticket, streaming PUT, then `POST .../messages` with the bubble's `clientId` and
  the `mediaId`. Both are kept (`OutboxStore`, prefs `lokips_outbox`; the
  `mediaId` for 12 h), so a retry never double-sends and never uploads twice. It
  is **ordinary deferrable work — not expedited, no foreground service** (changed
  2026-11-06 to clear the Play release; see "Foreground service" in the release
  notes below). It still survives the process being killed, but the OS may hold
  the upload until the app is foregrounded again, where the old "Sending media…"
  notification carried it on with the screen off. The chat only **watches** the job by its work id
  (`MessageOutbox.states` -> `OutboxState`): the ring is the worker's progress;
  `Retrying` (queued again after an attempt, e.g. airplane mode) shows "Not sent.
  Tap to retry." while WorkManager keeps trying, and a tap re-queues at once;
  `Sent` loads the thread and drops the draft. A text typed behind media still on
  its way waits for it (`mediaStates`), so messages land in the order sent. After a
  process kill the bubble is gone but the message still arrives. A different
  active account never runs a job (it retries, then fails). The order of two
  workers in one chat is best effort (a fair per-chat `Mutex`).
- **"typing…" and "{name} is recording…"** (1 Nov). The backend already had it
  (`POST /conversations/:id/activity` `{state: typing|recording|idle}`, 3 s beat,
  8 s TTL; the thread GET carries `activity: [{userId, state}]`).
  `ConversationViewModel` posts `typing` while the field has non-blank text and a
  key landed in the last 5 s, `recording` while the mic is held or locked
  (`ComposerV2.onRecordingChange`; paused is not recording), and `idle` on send, on
  clearing the text, on `ON_STOP` and on leaving; a 3 s beat repeats the state.
  Posts are ordered by `activityLock`. The poll reads `activity` into
  `UiState.otherActivity` and the header shows "typing…" or "{first name} is
  recording…" in the `@handle`'s place. Pure rules: `MessageActivity.kt`
  (`MessageActivityTest`). It honours **`messages.typing_indicator`**: the VM reads
  `SettingsStore.values` (and calls `SettingsStore.load()` once if Settings has not
  been opened this run; until loaded it counts as on); off sends nothing and shows
  nothing. Nothing is sent during a message request either (the server shares
  none). **The thread poll is now 3 s** (was 6 s) so "typing…" shows within about
  three seconds; that doubles the polling load of an open chat (no lighter
  activity-only endpoint exists).
- **Chat auto-download** (`media.download.photos|voice|videos|files`, this device,
  1 Nov). `store/AutoDownload.kt`: `shouldAutoDownload(kind, mode, onWifi)` is the
  pure rule (`all` / `wifi` / `never`; an unknown value reads as the kind's default:
  photos and voice `all`, videos `wifi`, files `never`);
  `DeviceSettings.autoDownload(context, kind)` applies it; `ChatDownloads` remembers
  the messages a person tapped to download (prefs `lokips_chat_downloads`, 500
  newest). In `BubbleStack` a **received** photo, GIF, video, voice note or file the
  phone may not fetch by itself shows a tap-to-download state (`DownloadTile` for
  photo / GIF / video; the voice note's play button becomes a download glyph; the
  file tile shows one); a tap fetches it (a file or voice note also opens / plays) and
  it stays shown. Mine are never held. Sizes: a file's real size, a voice note's
  estimate (~8 KB/s); the server sends no size for photos and videos, so their tile
  says "Photo" / "Video". An allowed video's tile now shows its first frame
  (coil-video) under the play glyph. The four rows are in `SettingsBuild.DEVICE_KEYS`.
  Nothing prefetches: "allowed" just means there is no download step.
- The long-press overlay is `MessageActions.kt` (`MessageActionsOverlay`;
  `layoutActions` is pure and unit-tested), behind `messages_actions_v2`.
  Its reaction bar is behind `messages_reactions`. Bubble bounds come from
  `onGloballyPositioned` coordinates, looked up when the overlay opens.
- The manifest declares **`RECORD_AUDIO`** (voice; mic feature `required=false`)
  and, since 1 Nov, **`CAMERA`** (camera feature `required=false`) for the
  in-app cameras (chat's and the Drops composer's), asked when a camera first opens. Still
  no `READ_MEDIA_*`. **Side effect:** with CAMERA declared, any `ACTION_IMAGE_CAPTURE`
  intent throws until the permission is granted — nothing sends one today; keep it that
  way or ask for CAMERA first.

`ConversationScreen` polls every 3s (6s before 1 Nov). Its auto-scroll must target the LAST LIST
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

**Login: two-step and passkey (2 Nov).** `POST /auth/login` answers `{ token, user }` **or**
`{ challenge: "two_step", challengeId }` when the account has two-step on (`LoginAnswerDto`;
decoding that into `AuthResponse` used to fail, so an account that turned two-step on in
Settings could not log in on Android at all). `SessionManager.signIn` returns the
`challengeId`; `LoginViewModel` keeps it in `LoginUiState.twoStepChallengeId` and
`LoginScreen` shows the code step (step 3: authenticator code, "Use a backup code" toggle,
`POST /auth/login/two-step`; wrong code, five tries and lockout copy as iOS). **"Log in with a
passkey"** sits between the Google and Apple buttons and is drawn only when
`GET /auth/config` says `passkeys: true` (the server's `PASSKEYS_ENABLED`) and the screen has an
activity; otherwise nothing, silently. It runs `POST /auth/passkey/options`, then Credential
Manager's `GetPublicKeyCredentialOption` (`Passkeys.get`, in `SettingsPasskeys.kt`), then
`POST /auth/passkey`, which is a whole login (it never asks for the code). The server must
accept the origin `android:apk-key-hash:<base64url sha256 of the signing cert>` next to
`https://lokips.com`, and lokips.com needs `/.well-known/assetlinks.json` listing `com.lokips.app`
with `delegate_permission/common.get_login_creds` for **each** signing cert (upload and Play
app signing); without them Credential Manager refuses before reaching the server.
`CREDENTIAL_PATH` now includes `/auth/passkey`, so a wrong passkey is not a dead session.

JWT in `core/auth/TokenStore.kt`, attached as `Authorization: Bearer` by an
OkHttp interceptor. There's an auth event bus so a 401 anywhere propagates to a
single sign-out path.

> **Not every 401 is a dead session.** `UnauthorizedInterceptor` skips the
> sign-out for `CREDENTIAL_PATH` (login/signup/verify/forgot/reset, `/auth/reauth`,
> and the two `users/me` password re-checks) **and** for any 401 whose body
> carries `reauth_required`, which it finds by peeking the body the way
> `MaintenanceInterceptor` does. Settings v2 raises three such 401s —
> `wrong_password`, `wrong_code` and `reauth_required` — and without this a typo
> in "Confirm it's you" signs the viewer out of the whole app. The body check
> beats extending the path list, because any endpoint may demand re-auth while a
> genuine expiry on those same endpoints still should sign out.
> `ApiError.ReauthRequired` is the typed case. `core/network` wraps responses in `ApiResult`/`ApiError`
with retry logic — use it rather than calling Retrofit services raw.

Push is **FCM HTTP v1**. Backend side needs `FCM_PROJECT_ID`,
`FCM_CLIENT_EMAIL`, and `FCM_PRIVATE_KEY_B64` (the service-account
`private_key`, base64-encoded, because hosting providers store secret *values*,
not files). Push no-ops when unset.

## Update prompt on launch

Added 30 Oct 2026, reworked 1 Nov (not a handoff item). **Google Play In-App Updates**,
not a backend minimum-version endpoint: Play already knows the latest version, so
there is no fourth version line to keep in step with the three that have already
diverged.

- One new dependency: `com.google.android.play:app-update:2.1.0`, the
  Task-based artifact rather than `app-update-ktx`.
- `core/update/AppUpdatePrompt.kt`. `AppUpdateEffect()` is called from
  `LokipsApp.kt` beside `ToastHost`, so it runs whatever the auth phase. It checks
  on **every resume** (the launch's first one included), and when Play has a newer
  version it shows the app's own dialog: "You're using an older version of Lokips."
  with **Update** and **Not now**.
- **Update** starts Play's IMMEDIATE in-app flow (one confirmation in Play's sheet,
  then it downloads, installs and reopens the app); FLEXIBLE if Play refuses that
  (with `completeUpdate()` on `DOWNLOADED`, because Play does not restart a flexible
  update itself); and if Play runs neither, `openPlayStore()` — the Play listing,
  where Update is one tap. `MessageKinds.UnknownTypeLine` uses the same helper.
- **Not now** lasts until the process dies (`UpdateSession.postponed`), so the prompt
  is back the next time the app is opened but does not nag within a sitting. There is
  no longer a 7-day preference. A release with `updatePriority >= 4`, or a build
  `clientVersionStalenessDays >= 7` behind, gets **no "Not now"** and cannot be
  dismissed; it stays up until the update is installed.
- The two decisions are pure (`AppUpdatePolicy.mustUpdate`, `AppUpdatePolicy.flow`),
  so they are tested without Play Services.
- **Silent on debug and sideloaded builds** — Play answers `UPDATE_NOT_AVAILABLE`
  there, and for a release Play has not yet rolled out to that device. That is
  inherent to the mechanism. Covering sideloaded APKs (the downloads page) would need a
  version number served by our own backend.

## CI

`.github/workflows/android.yml` runs on pushes to `main` / `android-app` and PRs
touching `android/**`: assemble debug → **upload the debug APK** (artifact
`lokips-debug-apk`, before the tests so a red test still leaves an installable
build) → unit tests → lint, then the reports. It uses the runner image's own
Android SDK: the `android-actions/setup-android@v3` step it had died on
`sdkmanager --licenses` (exit 1, cmdline-tools 16.0), so **every run from
2026-10-10 to 2026-10-22 failed in ~25 s before Gradle started** — no test or
lint result from that period means anything. Licenses are now accepted with
`yes | sdkmanager --licenses || true`. CI runs no Roborazzi verify, so stale
screenshot goldens don't fail it.

## Feature flags and the 27 Oct 2026 handoff

Status of all 14 items, the deviations and the backend todos:
`android/docs/handoff-2026-10-27.md`. **Uncompiled when written.**

- **Flags:** `core/common/FeatureFlags.kt` is one line —
  `getBoolean(flag.key, true)`. **Every flag is on by default, release
  included**, since 2026-10-31 (owner: these are real production features, not
  experiments). Nothing calls `FeatureFlags.set`, so the prefs file is never
  written and the default always wins; the `lokips_flags` override is adb-only.
  There's no remote config, so these are **effectively build-time constants** — a
  bad one needs another release, not a switch.
  - **They are no longer a staging mechanism:** a default-on flag hides nothing,
    so never wire an unfinished feature to one. Leave its entry point unwired
    instead. That is how `settings_v2` was handled until the page existed; it
    now gates the drawer's Settings & Privacy entry (`settingsDestination`).
  - `messages_gif_enabled` is on but **vestigial**: there is no GIF API, so the
    plus sheet's GIF row is hard-dimmed on its own and never reads it.
  The flags are `settings_v2`,
  `messages_composer_v2`, `messages_gif_enabled` (always off),
  `messages_actions_v2`, `messages_reactions`, `drops_report_v1`,
  `drops_mentions_v1`, `drops_reshare_v1`, `profile_drop_ring_v1` and
  `refer_v1` (on; its endpoints shipped 6 Nov — see "Refer & User Fest").
  **Received data is never flagged** — a `drop_mention` card and the viewer's
  mention pills always draw, because the server already sends them to iOS.
- **Badges (items 5, 6):** `VerifiedBadge` draws the `LokipsSeal`.
  `NameWithBadges` / `NameWithInlineBadges` (`ui/components/NameWithBadges.kt`)
  put the seal and the plan badge after every name, sized to the text's cap
  height. Models carry `authorIsVerified` / `isVerified` and a
  `SubscriptionTier`, both optional and defaulting to not verified and FREE.
  Edit profile refuses names with check marks or badge symbols
  (`nameRuleError`).
  - **1 Nov: the sites that had no data now have it** (backend `personBadges` /
    `stubBadges`, see [backend.md](backend.md) "Badges on person objects"). New
    optional fields, all defaulting to no badge: `InnovationAuthor.isVerified/plan`
    (Innovation + Saved ideas, via `InnovationIdea.authorIsVerified/authorPlan`),
    `CollabUser` (collaboration requester), `ToolCollaborator.userIsVerified/userPlan`,
    `ToolCollaboratorPublic`, `ToolVersion.uploaderIsVerified/uploaderPlan`,
    `Tool.publisherIsVerified/publisherPlan` (tool cards, tool page, "Owner" stat),
    `Reply.authorPlan` (replies used to pass `FREE`), `DropViewerDto` /
    `DropViewerEntry` (the "Viewed by" sheet), `Message.Voter` (the poll votes sheet),
    `BlockedAccount` (Settings blocked/muted rows) and the ads wizard's "Promote my
    profile" preview + Analytics Pro header (your own tier, from the session).
    A flat server key is `<prefix>IsVerified` / `<prefix>Plan`; a nested person is
    `{ isVerified, plan }`. Tool comments, profile views and blocked/muted rows
    decode as `UserStub`, which reads the plan as `subscriptionTier`, so the server
    sends both keys there.
  - **Still without badges (no data in the model):** the Drops mention picker
    (`DropMentionCandidateDto`; the endpoint is the Drops owner's), `DropMentionDto` /
    reshare headers, the poll bubble's three voter faces (no names drawn), club members
    (iOS only), and company pages (a company is not an account). Not drawn on purpose:
    A2 "not shown" (previews, "Replying to @x", mentions in text).
- **Drawer (item 8):** the Services row is now **Developer Consult**, a Custom
  Tab to `developerhelp.lokips.com` (`DEVELOPER_CONSULT_URL`).
  `ServicesListRoute` still exists in MainScaffold.
- **New message (item 10):** suggestions come from `/share-recipients`, parsed
  row by row (`parseShareRecipients`), so one bad row is dropped and the list
  still shows.
- **Search (item 11):** results have Latest | Top (`PostSort`). The server
  sorts and pages each choice (`GET /search?type=posts&sort=latest|top&offset=`,
  backend 1 Nov); the app only appends pages (`SearchViewModel.loadPosts`).
- **Settings & Privacy (item 1): built (1 Nov), as few screens as possible.** The
  drawer opens it when `settings_v2` is on (`settingsDestination`, also used by the
  Notifications gear) and today's `SettingsRoute` otherwise. Not compiled or run —
  see the handoff log.
  - **Where:** schema asset `app/src/main/assets/lokips-settings-schema.json`;
    `store/SettingsSchema.kt` (types), `store/SettingsRules.kt` (visibility,
    hosting, search — pure, `SettingsRulesTest`), `store/SettingsStore.kt` (values,
    optimistic saves, cache, fallback); UI in `ui/feature/settings/SettingsV2*.kt`
    (`Screen`, `Rows`, `Checkup`, `People`, `Account`, `Hubs`, `Style`). Today's
    `SettingsScreen.kt` is unchanged and still the fallback.
  - **Pages are merged, on purpose** (owner, 1 Nov: fewer screens, fewer taps — the
    design had a page each). `SettingsBuild.MERGED` hosts Drops, Messages, Mentions,
    Posts, Blocked and AI-and-data as sections of **Privacy**, Study mode on
    **Notifications**, Media, Display and Accessibility on **Feed and interests**. The
    root drops the links to hosted pages; search sends a hosted row to its host
    (`Entry.pageId`) with a breadcrumb like "Privacy › Drops". To un-merge a page,
    delete its line.
  - **A choice is a bottom sheet** (`ChoiceSheet`): open, tap, closed — no page. The
    Privacy Checkup's choices use the same sheet over the step.
  - **One route, one stack.** `SettingsV2Route(page)`; each page is a string on a
    saveable stack inside it (`"page:privacy"`, `"manage:blocked"`,
    `"hub:security:two_step"`, `"list:close_friends"`, `"checkup:2"`), all reading
    the one `SettingsStore` singleton through `SettingsV2ViewModel`. That makes the
    iOS "crashed on every row tap" bug impossible here.
  - **A row shows only if the schema, the server and this build all agree.**
    `SettingsBuild` (in `SettingsRules.kt`) lists the `screen:` targets that open
    something, the custom components, actions and device keys this build can honour.
    Everything else is hidden — a switch is a promise (A1.3). Growing the build means
    growing one of those sets in the same change as the screen.
  - **The old Account tab's flows run inside Settings** (`SettingsV2Account.kt`):
    display name (a dialog, held to Edit profile's `nameRuleError`), phone, password
    and "forgot it", deactivate, delete — each a dialog over the page — and Blocked and
    muted, Muted words and Interests as `ManagePage`, using the old sections
    (`AccountListSection`, `MutedWordsSection`, `InterestsSection`) so what they
    store is unchanged. Nothing sends the user to the old tabbed screen any more.
  - **Two combined account pages** (`SettingsV2Hubs.kt`): **Security and data**
    (Email, Two-step, Where you're logged in, Linked sign-ins, Download your data) and
    **Plan and status** (Plan, Verification, Account status, Your reports). A row that
    would have opened one of them opens its page scrolled to that section. "Confirm
    it's you" (`ReauthDialog`) is shared: any call that answers `reauth_required` asks
    for the password (then a code if two-step is on) and runs again — a wrong password
    never signs anyone out (`ApiError.ReauthRequired`).
  - **Two-step QR (2 Nov).** `POST /me/two-step/setup` also answers `qrModules` (a
    square grid, one string of `0`/`1` per row, no quiet zone) and `qrSvg`.
    `SettingsV2Qr.kt` draws the modules on a `Canvas` — black on white **always, even in
    dark mode**, with a 4-module white quiet zone — and the key in groups of four, Copy
    and "Open authenticator app" stay under it. `QrGrid.parse` returns null for anything
    that is not a square of `0`/`1` (or is over 177 a side), and the screen then shows
    only the key, as it did before the server sent modules. No QR library.
  - **Linked sign-ins (2 Nov).** The `identities` row opens a section of Security and
    data (`IdentitiesSection`): `GET /me/identities` (bare array of provider, email,
    linkedAt), `POST /me/identities/google` with `{ idToken }`, and `DELETE
    /me/identities/:provider`. The last two are reauth-gated through `Guard`, and the
    server refuses to remove the last way to log in (its message is shown). **Google** is
    linked with Credential Manager's `GetGoogleIdOption` (`SettingsGoogleId.kt`,
    `com.google.android.libraries.identity.googleid:googleid:1.1.1`), and only when the
    build has a web client id: the Gradle property **`GOOGLE_WEB_CLIENT_ID`** becomes
    `BuildConfig.GOOGLE_WEB_CLIENT_ID` (empty by default, which hides Connect). The
    Google sheet opens once; if the password is then asked for, the same token is reused.
    **Apple cannot be linked from Android**, so it is listed only when already linked,
    with Disconnect. `summaries.identities` is read as raw JSON (`identityProviders`) so
    a server that sends objects instead of strings cannot break the settings document.
  - **Study mode (2 Nov).** The server holds pushes (`study.*` in `supported`); Android
    draws `study_status` and `study_schedule` (`SettingsV2Study.kt`) in the **Study mode
    section of Notifications** (still merged — delete the `study` line in
    `SettingsBuild.MERGED` for a page of its own with a root row). The rules are
    `store/SettingsStudy.kt` (`StudyMode`), a port of the server's `studyActive`, so the
    card says On exactly when pushes are held: Start now (1 h, 2 h, or until turned off;
    `study.manual_until`, ISO **whole seconds** — the server rejects more than 3 fraction
    digits), End now (clears a Start now; inside a scheduled period it also sets
    `study.skip_until` to that period's end), seven day chips (at least one), From and To
    with Material3 `TimeInput` (`HH:mm` up, the phone's 12/24 h shown). To earlier than
    From runs past midnight; From equal to To is no period. `study.summary` is computed on
    the phone (`SettingsStore.studySummary`).
  - **Contact support, Report a problem and Help Centre are one screen** (see
    "Help & support" below).
  - **Own pages** (`SettingsV2Extras.kt`, stack entries `screen:storage|licences|
    grievance|view_as|passkeys`): **Storage** (cache sizes from `DeviceStorage`, Clear
    cache removes the Coil caches, clip frames and downloaded message files, never
    drafts or unsent media), **Licences** (hand-kept `LICENCES` list; Apache text is
    `res/raw/licence_apache_2_0.txt`, the three non-Apache entries link out),
    **Grievance Officer** (`GET /legal/grievance-officer`, row needs `grievance`),
    **View profile as** (`GET /users/me/profile?viewAs=` drawn as a read-only header
    card; no other route takes `viewAs`) and **Passkeys** (`androidx.credentials`,
    `SettingsPasskeys.kt`; row needs the server to list `passkeys`, i.e.
    `PASSKEYS_ENABLED`).
  - **Device settings** (`store/SettingsDevice.kt`, `DeviceSettings`, prefs
    `lokips_settings_device`): `media.autoplay`, `media.data_saver`,
    `media.upload_quality`, `a11y.reduce_motion`, plus a mirror of the account's
    `a11y.captions`. Readers: the feed player (`rememberFeedVideoPlayer`) and clips
    (`ReelPage` starts paused) honour autoplay/data saver; all three players
    (`applyCaptionSetting`) honour captions; `DataSaverInterceptor` (Coil, registered in
    `LokipsApplication`) halves decode size on mobile data; `ImageUpload` and the post
    composer use `uploadMaxEdge/uploadJpegQuality` (High on Wi-Fi = 4096 px, q90);
    `DropViewer` and the search highlight skip animations under reduce motion (also on
    when the phone's animator scale is 0). `media.download.*` is read by the chat bubbles
    (`store/AutoDownload.kt`, see "Chat auto-download" under Messages v2). **Not read:**
    video transcoding for upload quality, the NavHost's own transitions.
  - **Analytics** (`core/analytics/Analytics.kt`): `Analytics.track(event, props)` with an
    `AnalyticsSink` seam; the D1 settings events are emitted but the sink only logs in debug
    builds, because `POST /events` rejects names missing from
    `backend/src/lib/analytics/catalogue.ts` (`unknown_event`) and none of the settings
    events are catalogued. Install a batching sink once they are.
  - **Still hidden:** the rows the server withholds. Passkeys,
    Grievance Officer, Linked sign-ins and Study mode exist but show only when the server
    lists them (`passkeys`, `grievance`, `identities`, `study`). `display.theme` is
    applied: it reads and writes `ThemeMode` (`System` is `ThemeMode.clear`), so the
    drawer toggle and Settings agree. At font scale >= 1.3 a row's value moves under its title.
  - `privacy.private_account` and `messages.who` also live in `PATCH /users/me`'s
    columns, so a v2 save of either calls `SessionManager.refreshMe`.
  - **The schema asset is iOS's copy, not the handoff pack's.** They differ in
    one row: the pack omits `messages.who`'s `followers` option, which the
    backend *does* enforce, so with the pack's copy an account set to Followers
    would show no value at all.
  - `SettingsSchemaSource.schema` is `by lazy` and **no constructor touches
    it**: parsing 87 KB at launch would cost every cold start even with the flag
    off. `SettingsStore` is built only when Settings opens, and its settings
    cache (`lokips_settings_cache` prefs, per account) is cleared on sign-out
    and account switch through `clearOnAccountChange`.
  - A `404` or `501` from `GET /me/settings` sets
    `SettingsStore.fallbackForSession`; the screen hands over to today's
    `SettingsRoute` and the drawer keeps doing so until the process restarts.
  - **The backend has moved well past START_HERE.** `supportedList()` returns
    29 keys + 19 features, not 4, and every supported screen has a live
    endpoint, so item 1 needs no backend work. The shapes that differ from
    Part C — bare arrays, ISO-string timestamps, `status` not `state`,
    `/me/lists` refusing `muted`/`blocked` — are tabled in
    `android/docs/settings-backend-todo.md`.
  - Today's notification, Discoverability, location and sensitive-content
    switches are still **device-only and read by nothing**. The inventory is
    `android/docs/settings-inventory.md`.


## Help & support (one screen, 1 Nov)

`HelpCentreScreen` is the whole Support area. The Help Centre's search, topics,
answers and quick links come first; the last item is `ContactSection` — a switch
between **Send a message** (category, subject, message; the account's own email goes
with it, so there is no email field) and **Request a call** (paid plans), then the
viewer's tickets. It replaced `SupportScreen`, `FileTicketScreen` and
`RequestCallbackScreen` (and their screenshot tests and goldens). `HelpCentreRoute(contact,
bug)` is the one route: `contact` opens it scrolled to the last section, `bug`
preselects "Report a Bug" — Settings' Contact support and Report a problem both land
there. The form fields are `rememberSaveable`, so scrolling away mid-sentence keeps the
text. Report a problem goes through the ticket route (`POST /support/tickets`, type
`bug`); `SettingsRepository.reportProblem` (`/support/problems`) is unused.

## Messages: GIFs and the chat list (1 Nov)

- **GIFs.** The plus sheet's GIF row opens `GifPickerSheet` (trending, debounced
  search, paging, "Powered by GIPHY" — GIPHY's attribution rule). It calls
  `GET /gifs/trending|search` through `MessageRepository.gifs`; **the key is on the
  server only** (`GIPHY_API_KEY`, see [backend.md](backend.md)). A pick sends one
  `type: "gif"` message whose `mediaUrl` is GIPHY's own URL — nothing uploads — and the
  bubble draws it like a photo. It animates because `coil-gif` is registered in
  `LokipsApplication` (`AnimatedImageDecoder` from API 28, `GifDecoder` below). The
  row is gated by `messages_gif_enabled`.
- **The chat list's row** (`InboxScreen.ConversationRow`): the date and unread count are
  an overlay in a **fixed 64 dp slot** at the right edge, and the text column reserves
  that slot as end padding, so a wide date or a long name can never move the name or
  the preview. The preview is one line ending in "…"; the whole row opens the thread.
  The date is `RelativeTime.inbox`: the app's `5m` / `3h` / `2d` for a week, then the
  phone's short date — never "Oct 31, 2025", which was what pushed the layout around.

## Refer & User Fest (4 Nov 2026; backend shipped 6 Nov) — live

`ui/feature/refer/` + `data/model/Refer.kt`, `data/repository/ReferRepository.kt`,
`core/refer/`. Built from `Lokips_Refer_Android_Pack`. **Uncompiled when
written.**

- **The pack describes a different app.** It assumes this is "a Capacitor web
  view running React shared with lokips.com, plus native Compose screens", and
  its Part B is written around a `ReferActivity`, a `LokipsRefer` Capacitor
  plugin, and side-menu / sign-up changes in React. **None of that exists
  here** — this app is native Compose + Hilt + Retrofit throughout, so the
  section is four `composable<…>` destinations behind `ReferRoute` in
  `MainScaffold`, reached from a drawer row. Part A (the design) and Part C
  (the contract) were followed exactly; Part B's structure was not.
- **The API exists now.** Part C shipped 6 Nov 2026: `backend/src/routes/
  refer.routes.ts` + `lib/refer.ts`, migration 070, behind `REFER_ENABLED`
  (default on). Until then `GET /api/v1/refer` answered 404 on production and
  the hub read "Couldn't load this." on a live phone. The backend was written
  against `data/model/Refer.kt` — **this app's models are the contract**, so
  do not reshape them to follow a server change; see
  [backend.md](backend.md) "Refer & User Fest".
- **`refer_v1` is on, like every flag here** (`FeatureFlags.isOn` defaults to
  `true`; the owner asked for the row in the build, 4 Nov). This file used to
  say the flag was "off by default" — it never was, and the drawer row ships.
- **A 404 is a state, not an error.** `ReferViewModel.Remote.Unavailable`
  renders `ReferComingSoonState` ("Coming soon") on the hub and both campaign
  pages, in place of "Couldn't load this." with a Try again button. That is
  what a shipped build shows against an older deploy or with `REFER_ENABLED`
  off — it degrades, it does not break. Keep it.
- **The entry point is the drawer**, above "More" (owner, 4 Nov; the pack's
  A13 said "below Developer Consult", which is the same slot). The icon is
  `LokipsIcons.ReferGift`, redrawn from the owner's artwork on the set's
  24-unit grid — a PNG would have been black-on-black in dark mode.
- **One view-model for the section**, scoped to the hub's back-stack entry
  (`referViewModel` in `MainScaffold`). A claim on a campaign page refreshes
  the hub behind it, so it cannot still offer a claim that has happened.
- **The palette is the section's own** (`ReferTheme.kt`, sky blue), not
  `LokipsTheme`. The design is a different scheme and the pack forbids
  touching the app theme; nothing outside the package reads it, or vice versa.
  The type is the app's Inter at the pack's sizes — not Roboto — so the
  section does not render in a face unlike every screen around it.
- **The gift box is drawn in code** (`GiftBox.kt`, pack A8), at two sizes
  sharing one set of fractions. It cycles **every** gift, likeliest first:
  cycling only the headline prizes (which the reference build did) makes the
  rarest look like the usual outcome.
- **Claims are idempotent from this side.** The `Idempotency-Key` is made once
  when the "Your gift" pop-up opens and reused on every retry; the app treats
  5xx and network failure as retryable and any 4xx as final. The server must
  honour the key or a timeout costs a second gift.
- **The invite code is collected AND submitted** (6 Nov). `/invite/{code}`
  App Links (`LokipsDeepLink.Invite`, manifest `pathPrefix="/invite/"`) and
  Play's install referrer both land in `core/refer/ReferInviteStore`;
  `SignUpPayload` carries an optional `inviteCode` and **`SessionManager.signUp`
  sends it** — there and not in a sign-up screen, so SignupScreen and
  CreateCompanyScreen both carry it without knowing invite codes exist. It is
  cleared in `confirmEmailOtp`, not at sign-up: sign-up only parks a pending
  registration, and a cancelled or restarted one must not throw away a real
  invite. A null code is omitted from the body entirely (`explicitNulls =
  false` on the shared `Json`), which is what keeps the backend's `.strict()`
  schema happy — and why the field had to land on the backend first.
- **The device check** (`core/refer/ReferDeviceCheck`) runs once per sign-in
  from `RootViewModel`, best effort and silent. It only forwards a Play
  Integrity token — it proves nothing until the server verifies it. New deps:
  `play-integrity`, `install-referrer`.

## Drops: palette and quick reactions (6 Nov 2026)

**Uncompiled**, like the rest of the Drops work — no Gradle run, by the
owner's standing instruction.

- **`DropsPalette` was a different brand.** Five of its tokens were the
  handoff spec's *fallback* literals — blue `#1565F0`, ink `#122033`, muted
  `#5C6B80`, line `#E3EAF3`, wash `#F4F7FB` — taken even though A0's rule is
  "use the app's existing tokens. **Where one is missing**, use these", and the
  app is missing none of them. So the Drops tab drew in a blue no other screen
  uses. They are now `LokipsLightColors`' values (`ui/theme/Color.kt`).
  `Paper`, `Silver`, `Stage`, `StageFg` and `StageDim` stay fixed on purpose:
  that chrome sits on someone's photo, not on a surface of ours, which is the
  same reason the camera and the image viewer are fixed black-and-white.
- **Dark mode, done file by file** — and it was far narrower than the raw
  count implied: 62 uses of the five surface tokens, not the 237 you get by
  counting every token. **`DropsStickerSheets.kt` is themed** (reads
  `LokipsTheme.colors` inline — no wrapper and no local `val`, so there is no
  scope to get wrong): it is the one opaque panel system in the package that
  behaves like an app sheet, and in dark mode it was a white flashbang.
  `DropsScreen.kt` needed **nothing** — the tray never used those five.
  **Everything else stays fixed on purpose**: DropsEvents, DropsTextEditor,
  DropsStickers, DropViewer, DropsComposer, DropsMedia, DropDurationChooser
  and DropMentionTargets draw over someone's photo, and several use
  `.background(DropsPalette.Ink)` as *dark* chrome — theming that turns it
  near-white in dark mode. A poll sticker is a white card on a photo in both
  themes, exactly as on Instagram.
- **The trap, written down once:** a scrim must darken in both themes, so
  `DropsPalette.Scrim` (new) is plain black at 50%. Mapping a scrim onto an
  ink token is the one change here that looks right and is catastrophic —
  `colors.ink` is near-white in dark mode, so the sheet's backdrop becomes a
  flashbang.
- **One-tap reactions in the viewer** (`QuickReactionRow` in `DropViewer.kt`),
  the thing the viewer was missing next to Instagram. It **sends a reply whose
  body is the emoji** — a drop reply already goes privately to the author,
  which is what a story reaction is, so this needed no migration, no route and
  nothing of the two shipped mobile builds. The set is `QUICK_REACTIONS` from
  `ui/feature/messages/MessageKinds.kt` (`internal`, same module): the five
  item 4 chose, and as that file puts it "the only emoji in the app's UI".
  Instagram shows eight; copying the count would add two emoji for decoration
  and break the one place that rule is written down. The row hides while the
  keyboard is up. The typed reply and the tap now share **one** send path, so
  the draft reset and the "Replying" / "Reply sent" flash cannot drift.
- Not built, and what "like Instagram" still means after this: highlights /
  archive, a question sticker, music, and a close-friends mark on a drop. The
  rings, seen-first ordering, tap zones, swipe between people, hold-to-pause,
  swipe-down close, swipe-up viewers, polls, location, mention and link
  stickers, reshare and the report flow are all already there.

## Verification (4 Nov 2026)

- The **"Verify" pill** on your own profile used to open a hard-coded
  "Verification is coming soon" dialog. It now opens Settings & Privacy →
  Verification, which reads `GET /me/verification` — the one place that knows
  the live state. The dialog could not show "in review", and would have gone
  on saying "coming soon" after the badge opened.
- That section shows **Apply** only when the response carries an `applyUrl`,
  which the backend does not send today. Same contract as iOS
  `VerificationScreen`, so adding that one field turns both apps on with no
  release.
- `SettingsV2Screen`'s `openPage` used to assume every name was a schema page.
  The eight account screens are hub *sections*, so `page = "verification"`
  rendered blank; `destinationFor` now maps those names to `hub:status:…` /
  `hub:security:…`.

## Gotchas

- **A permission can silently require hardware, and cost you devices on Play.**
  `<uses-permission android:name="android.permission.CAMERA">` makes Play imply
  `android.hardware.camera` (a **rear** camera) and
  `android.hardware.camera.autofocus` as `required="true"`. The build that added
  CAMERA for the chat/Drops cameras declared only
  `android.hardware.camera.any required="false"` — a **different feature name**,
  which cancels neither — and Play rejected the release with "no longer supports
  **459 devices**". Fixed 2026-11-05 by declaring `android.hardware.camera` and
  `android.hardware.camera.autofocus` `required="false"` explicitly; all three
  lines must stay. `RECORD_AUDIO` → `android.hardware.microphone` works the same
  way and was already covered. **Check the merged manifest, not the source one**
  (`app/build/intermediates/merged_manifest/release/.../AndroidManifest.xml`) —
  implied features never appear in the file you wrote.
- **Foreground service: removed 2026-11-06, so there is no Play declaration to
  answer.** `work/MessageUploadWorker` used to call `setForeground` with
  `FOREGROUND_SERVICE_TYPE_DATA_SYNC`, which made Play block every release on
  **App content → Foreground service permissions** (type *Data sync*, answered
  with a video demo of the "Sending media…" notification). That video was the
  last thing standing between the repo and a demo release, so the foreground
  service went instead. Three things had to move together, and they come back
  together or not at all:
  - `setForeground` + `getForegroundInfo` out of the worker.
  - **`setExpedited` out of `MessageOutbox.enqueue`.** Not optional: `minSdk` is
    24, and below API 31 WorkManager implements expedited work *as* a foreground
    service, so it calls `getForegroundInfo()` and `CoroutineWorker`'s default
    throws `IllegalStateException`. Removing one without the other crashes
    Android 7–11 only — the emulator you reach for first is API 34, and it
    passes.
  - **`FOREGROUND_SERVICE` needs `tools:node="remove"`, not deletion.**
    `work-runtime` 2.9.1 declares that permission in **its own library
    manifest**, so deleting our line leaves it in the merged manifest and Play
    keeps asking. `FOREGROUND_SERVICE_DATA_SYNC` was only ever ours, so that one
    just goes. This is the sharpest case of the "check the merged manifest" rule
    above: the source manifest looked clean while the shipped one was not.

  The cost paid: the OS may hold a chat upload until the app is foregrounded
  again. Putting the notification back means undoing all three **and** answering
  the declaration with a video.
- **The Android app is ahead of iOS** (`2.0.31` vs `1.0.14`) and the downloads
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
