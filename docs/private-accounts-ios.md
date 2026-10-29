# Private accounts v2 on iOS

Spec: "Lokips iOS: private accounts stay public, except messages and follower
lists" (`Lokips_Private_Account_iOS.md`). Parts A and C are shared with Android
and the server.

## 1. What the app did before this change (task 1)

### Where the profile shows "This account is private"

- `ProfileView.locked`:
  `(user.isLocked || user.isPrivate == true) && !isSelf && !isFollowing`, where
  `isFollowing` is `followState == .following`, resolved by
  `FollowState.resolve` from the server's `isFollowing` / `isFollowRequested`.
  The session's `followingList` is the fallback when the server doesn't say.
- Only the **Posts** tab checks it: `postsSection` shows `PrivateAccountGate`
  ("This account is private · Follow @handle to see their posts.").
  - Projects and Reposts never showed the card.
  - The Projects tab's own "Projects are private" note is about *offline
    (unpublished) projects* on every account, not private accounts. It is left
    alone.
- **No posts request error is involved.** `GET /posts/by-user/:id` and
  `GET /posts/reposts-by-user/:id` have no privacy check today; only blocks
  empty them. So there is no `account_private` code to fall back on.
- The server's part: `GET /users/:username` sends a non-follower a stub
  `{ id, username, name, avatar, isPrivate: true, isLocked: true, isFollowing,
  isFollowRequested, followsYou }`. It has no bio, no counts and no date.

### The profile model

- `User` (`Models/User.swift`), decoded by hand.
- Privacy and follow state: `isPrivate` (Bool?), `isLocked`, `isFollowing`,
  `isFollowRequested`, `followsYou`, `whoCanMessage`, `followers`, `following`.
- **The API is camelCase** (`isPrivate`, `followsYou`, `allowMessages`). So the
  C2 names are used as they are: `viewerCanMessage`, `messageBlockReason`,
  `viewerCanSeeFollowLists`.

### The message button and every place a chat can start

| Place | What it checked | Notes |
|---|---|---|
| Profile envelope (`ProfileView.actionRow`) | Nothing: shown on every profile but your own | `MessageService.findOrCreate`; a refusal was a red toast |
| Profile `···` menu | n/a | Share Profile and Block only. There is no Message item |
| New message, opening list (`NewMessageView`) | The server's `GET /share-recipients` list, minus existing chats | `ShareRecipient` rows |
| New message, search | Nothing | `GET /users/search` → `User` rows |
| Send to (`SendPostView`, posts and clips) | `GET /share-recipients` | A refusal is an inline line under the name |
| Ideas: message the author (`InnovationView`) | Nothing | Toast on any failure |
| Tool page: message the publisher (`ToolDetailView`) | Nothing | Toast on any failure |
| Drops viewer: reply to a drop (`ViewerView`) | Drops rules | Out of scope ("don't change drops") |
| Chat composer: text, polls, media/voice/files (`ConversationView`, `MessageUploadQueue`) | n/a | A refusal left a "Not sent. Tap to retry." bubble |
| Drops "Send to" sheet | — | **Doesn't exist on iOS** |
| Forward in a chat | — | **Doesn't exist on iOS** |
| Group chats / "add people" | — | **Don't exist** |
| Links that open a new chat | — | **None.** `DeepLink` only knows posts, profiles and tools |

The server already refuses non-followers who try to message a private account
(`lib/messaging.ts`: a private account is "followers only"). It answers 403
`MessagesFollowersOnly`, `MessagesFollowingOnly`, `Blocked` or
`NotAcceptingMessages`. `/share-recipients` leaves a private account out unless
the two follow each other.

### Followers and Following screens

- `FollowersFollowingView` loads the owner with `GET /users/:username`.
- It decides with `listsVisible`: `isPrivate != true || isSelf || isFollowing`.
- When that is false it shows its own card ("This account is private · Follow
  @handle to see their followers and following.") and never asks for the lists.
- Otherwise it loads `GET /users/:id/followers` and `/following` with `try?`, so
  any error shows as an empty list. Today's server refuses with 403
  `Forbidden` / "this account is private".

### Does the app hide private accounts' posts anywhere else?

No.
- Feeds, search, hashtags and post screens never look at `isPrivate`.
- "View profile as" (`ViewAsScreen`) draws only what
  `GET /users/me/profile?viewAs=` returns. Its "Posts: Hidden/Visible" row reads
  the server's `isLocked`, so it follows the server with no app change.
- There are no "Followed by …" lines on iOS.

### Every user-facing string about private accounts

| Where | Text | This change |
|---|---|---|
| `ProfileView` `PrivateAccountGate` | This account is private · Follow @{handle} to see their {posts}. | Kept for an old server only (A7 removes it once the server sends the new fields) |
| `FollowersFollowingView.privateGate` | This account is private · Follow @{handle} to see their followers and following. | Kept for an old server only |
| `ProfileView` Projects, offline tab | Projects are private · Follow @{handle} to see their projects and request collaboration | Unchanged (about offline projects, not private accounts) |
| Schema `privacy.private_account` subtitle | Only approved followers can see your posts, drops and lists. New follows become requests. | **Changed (A6)** |
| Schema, Privacy footer | Private accounts are never shown in search engines. | Unchanged |
| Schema, AI training row | … Private accounts, drops and messages are never used. | Unchanged |
| Schema, `drops.audience` note (not shown) | … With a private account, Everyone isn't offered … | Unchanged |
| `CheckupFlow` step 1 | Who sees your posts and drops · Choose who can see what you share. | **Changed (A6)** |
| Legacy `SettingsView` (Settings v2 off) | Private account · Only approved followers can see your posts and lists. New follows become requests. | Unchanged, out of scope. **Needs the A6 text too** (see below) |
| `HelpCentreView` FAQ | … When enabled, only approved followers can see your posts. | Unchanged, out of scope. **Needs rewriting with C5's Help Centre update** |
| `ConversationView` | Messages are private between you two. | Unrelated |

## 2. What changed on iOS

All of it follows the server. With today's server (none of the three new
fields) the app looks and works as before. The lock after the handle and the
settings text are the only exceptions: B2 and A6 apply them unconditionally.

| Part | Where | What |
|---|---|---|
| B1 | `Models/User.swift`, `Models/ShareRecipient.swift` | Decode `viewerCanMessage`, `messageBlockReason`, `viewerCanSeeFollowLists` (and `isPrivate` on recipient rows), leniently: a missing or malformed field is nil |
| B1 | `Models/PrivateAccount.swift` | `ProfileAccess`: the one place that decides `usesOpenPrivacy`, `canMessage`, `canSeeFollowLists`, `hidesTabs`, `opensLockedListSheet`. `MessageBlockReason` (an unknown reason reads as `settings`). `MessageablePerson` for rows |
| B2 | `ProfileView` | The private card uses `hidesTabs`. Lock after the handle (12 pt, muted, "Private account"). Envelope only when `canMessage`. Counts open `PrivateListSheet` when `opensLockedListSheet` and send `private_list_locked_shown`. A refusal from the envelope shows the alert |
| B3 | `Features/Profile/PrivateListSheet.swift` | The sheet, sized to its content. The text scrolls at the largest sizes and OK stays below it. It uses the app's outline pill as the secondary button |
| B4 | `FollowersFollowingView` | The A5 lock, title and body, centred with no OK, when the server says the viewer can't see the lists or answers `403 lists_private`. Sends `private_list_locked_shown` |
| B5 | `Features/Messages/MessageBlock.swift` | The alert (title, text, OK), the A7 text, the C4 codes, and `message_blocked_private` |
| B5 | `NewMessageView` (list and search), `SendPostView` | Rows the server marks `viewerCanMessage: false` are at 40%, with "Private account" / "Not accepting messages" in place of the @handle. A tap shows the alert and never opens a chat or picks the person |
| B5 | `NewMessageView`, `SendPostView`, `ProfileView`, `InnovationView`, `ToolDetailView` | A `recipient_private` / `recipient_settings` / `request_pending` refusal shows the alert (the server's message, else A7's). Send to drops the refused person from the selection |
| B5 | `ConversationView`, `MessageUploadQueue` | The same refusal on a text, poll, photo, video, voice or file send removes the message. No failed bubble |
| B6 | `lokips-settings-schema.json`, `CheckupFlow` | The three A6 values (edited in place, formatting kept) and step 1's title and description |
| C6 | `AnalyticsEvent`, `AnalyticsSpecTests` | `private_list_locked_shown` {list}, `message_blocked_private` {source, reason}, both P2 |

### Calls made where the spec left room

- **Old server, count tap:** B2 says to open the sheet whenever
  `canSeeFollowLists` is false. On an old server that would replace today's
  behaviour, which E1 forbids. So the sheet opens only once the server sends the
  new fields. Before that, the count pushes the list and the list's old card
  answers, as it always did.
- **No posts fallback:** the server has no private-account error on the posts
  endpoints (see 1), so there is nothing for B2's fallback to catch.
- **Send to with several people:** everyone refused for privacy leaves the
  selection, because a retry can't help, and their rows dim with the reason
  like any blocked row. Anyone else who failed stays picked with today's inline
  line. The alert names the first refused person. If others were reached, "Sent"
  shows as well.
- **Ideas and tool pages:** they have no row data to dim, so only the server's
  refusal changes there (alert instead of a toast).
- **Drops reply** (`ViewerView`) was left alone: drops are out of scope.

## 3. What waits on the server (Part C)

Nothing here is live until the backend ships C2–C5 behind `private_account_v2`.
- **C2:** `GET /users/:username` must send the full profile and the three
  fields. Today a non-follower gets the locked stub. `/share-recipients` and
  `/users/search` rows must carry `isPrivate`, `viewerCanMessage` and
  `messageBlockReason`. Today `/share-recipients` simply leaves private accounts
  out.
- **C3:** `403 lists_private` on followers/following (today: `403 Forbidden`,
  "this account is private"). `GET /users/me/profile?viewAs=public` must stop
  answering `isLocked` for a private account, or "View profile as" keeps saying
  "Posts: Hidden".
- **C4:** the codes `recipient_private`, `recipient_settings`, `request_pending`.
  Today they are `MessagesFollowersOnly`, `MessagesFollowingOnly` and
  `NotAcceptingMessages`, which keep their old toasts and inline lines.
- **C5:** the owner notice, email and 14-day wait before the flag goes on for
  an existing private account. Also the Privacy Policy and Help Centre text,
  plus `HelpCentreView`'s FAQ and the legacy `SettingsView` row, which still
  promise hidden posts.
- **C6:** the two events are not in the server's v3 catalogue
  (`backend/src/lib/analytics/catalogue.ts`). iOS sends them to
  `/analytics/events` like every other app event.
- **The A6 text ships with this build.** Until the flag is on for an account, it
  describes the new behaviour, and posts are still hidden. That errs on the
  private side.

## 4. Tests

- `LokipsiOSTests/PrivateAccountTests` (E1, E19, E20 in part, E23): old and
  new profile decoding and rules, rows, the alert text, the sheet text, the
  schema text and the event names.
  - E20 needs a response captured from staging with the flag on. None exists
    yet, so the fixtures follow C2's example. **Replace them with a real
    capture when the server ships.**
- `LokipsiOSUITests/PrivateAccountTour` (debug-only route stubs,
  `UITestRoutes`):
  - E1: an old server keeps the card, the envelope and the old list card.
  - E2: profile with the lock, no envelope, posts, counts, both sheets (OK
    reachable), and Projects and Reposts without the card.
  - E4: the owner's own profile shows the lock and opens the lists.
  - E7, E8, E9, E15: dimmed rows and alerts in New message and Send to, and the
    server's refusal. A refused person stays dimmed in Send to.
  - E9 in a chat: a refused text send leaves no bubble and no "Not sent" line.
  - E11: refused list screen.
  - E19: Settings text and Privacy Checkup step 1.
  - E21, E22: the tour takes `TEST_RUNNER_PRIVATE_TOUR_TEXT_SIZE` (e.g.
    `UICTContentSizeCategoryAccessibilityXXXL`) and
    `TEST_RUNNER_PRIVATE_TOUR_THEME=dark`. It was run both ways; the sheet's OK
    is asserted reachable on every run. Dark mode was checked by eye from its
    screenshots.
- Not tested: Follow then Requested (E2; follow is unchanged), and polls,
  media and voice refused in a chat (same code path as text, untested).
- Not testable without the server: E3, E5, E6, E10, E12–E14, E16–E18, E24
  (real iPhone with the flag on).

## 5. Independent review (2026-10-29)

A second reviewer read the spec and this change cold. Fixed after it:
- A refusal with no message showed "Forbidden" (the network layer's stand-in)
  instead of A7's text.
- Send to: refused people after the first are now dimmed too, and a partial
  send says "Sent".
- The upload queue keeps every refusal until its own chat shows it.
- The gaps in the tests above.

Left as they are, on purpose:
- An empty handle (a tool or idea with no handle, a chat not loaded yet)
  makes the title "Can't message" without the @.
- After an unfollow the envelope and the list push stay until the next
  profile load. The server's refusal covers that moment.
- A refused text send discards the typed text, as B5 asks ("remove the unsent
  message").
- `LokipsiOSUITests/ProfileAuthTour` expects the old private card from the
  real backend for `meeraprivate`. **It will fail once the flag is on for that
  account. Update it then.**
