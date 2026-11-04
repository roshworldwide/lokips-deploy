# Lokips Android: the new Settings & Privacy

**For Claude Code.** You're working in the Lokips Android app: a Capacitor web view (React, shared with lokips.com) plus some native Jetpack Compose screens such as Drops. This file replaces the tabbed Settings & Privacy screen (Account, Privacy, Notifications, Content, Blocked, About) with one grouped page with search. It also adds the settings Lokips now needs for drops, messages, mentions, security, data, safety and support.

**Three files come with this one:**
- `lokips-settings-schema.json`: every page, row, wording, default and search keyword. Import it as is and render from it. **Don't retype its text into components.** iOS uses the same file.
- `Lokips_Settings_Preview.png`: the design. Put it in `docs/design/`.
- `Lokips_Settings_iOS.md`: the iOS file, which has the same Part A, C and D. Parts B and E here are Android (and lokips.com) only.

**Where Settings lives:**
- This file assumes Settings & Privacy is a React page in the web view, which also makes it the lokips.com settings page.
- **Check that first** (task 1). If on Android it's a native screen, stop and tell Bapu; a Compose version needs its own file.
- Rows marked for `android` show in the app; rows marked for `web` show on lokips.com in a browser.

**Read the whole file before writing code.**

---

## Scope: change only these things

**You may change:**
- the Settings & Privacy page: replaced by the new one behind `settings_v2` (D2). Today's page stays, unchanged, for the flag off;
- new settings components, pages and screens in a new `src/settings/` folder;
- the existing flows (display name, phone, password, deactivate, delete, blocked list, interests, muted words, contact support, help centre): **only** how they're opened and their container (A6.1), never their steps, rules or text. The one exception is Muted words and Interests, which gain the A6.11 and A6.12 additions when the server supports them;
- the login page, **only** to add the two-step code step (A6.5) and, when passkeys are supported, "Log in with a passkey" (A6.6);
- these places, **only** to read a setting (B8): the video players (autoplay, captions), image and video loading (data saver), chat media downloads, the upload pipeline (quality), the home page (feed to open with), the post composer (alt text reminder), voice note bubbles (Transcribe), animations (reduce motion), and the theme (System);
- native code, only for: the `LokipsSystem` plugin (B7.2) and its registration in `MainActivity`; the passkey Gradle dependencies (B7.3); the activity theme's parent, only if it isn't DayNight (B8); and the native Drops viewer, only to read `a11y.reduce_motion`;
- the API client, only for the Part C calls; analytics, only for the D1 events.

**Do not change:**
- **The side menu** (its Settings & Privacy row opens the new page when the flag is on).
- **Profile, feed, Drops, Messages and every other page,** apart from reading settings in B8.
- **How existing settings are stored or what they do.** The new page reads and writes them through the C1 endpoint.
- **The deactivate and delete flows,** including the 31-day grace period.

**House rules:**
- **Libraries:** none new, except these official Capacitor plugins if they aren't installed yet: `@capacitor/preferences`, `@capacitor/app`, `@capacitor/network`, `@capacitor/browser`. Passkeys may add `androidx.credentials` (B7.3). Native code may use `kotlinx.coroutines` and Coil, which the Drops module already uses.
- **Secrets:**
  - no tokens or secrets in `localStorage` or `sessionStorage` (settings values are fine);
  - the two-step secret and backup codes live only in component state while their screen is open;
  - never log passwords, codes, secrets, emails or typed text.
- **Content:** no emoji or pictographic symbols in the UI (ordinary punctuation such as ·, ›, • and – is fine). No sample users, sessions, reports or numbers in shipping code.
- **No third-party scripts.**

---

## 0. Tasks, in order

1. **Inventory** in `docs/settings-inventory.md`:
   - confirm Settings renders in the web view;
   - every row on today's Settings & Privacy page, with its storage and endpoint;
   - which schema key each maps to (A2.2, C1.3);
   - today's options for "Who can message you", and how today's notification switches are stored;
   - today's drops visibility rule;
   - the router, the routes today's settings page uses (the new `/settings` routes must not clash with them when the flag is off), and how the side menu opens Settings;
   - where today's theme is stored (B3 seeds the new device setting from it), and whether the Android app theme is DayNight (B8);
   - the existing flows' components and the icon set in use;
   - the URLs of the Help Centre, Terms, Privacy Policy and Community Guidelines;
   - which Capacitor plugins are installed;
   - anything the schema doesn't cover (for Bapu to place).
2. **Import the schema** and its types (B2).
3. **The settings provider** (B3) and the **visibility rules** (B4).
4. **Tokens, components and the generic page** (B5), the **root page, search and routes** (B6).
5. **Screens** (B7), in this order:
   - People lists, Muted words, Interests and Storage;
   - Sessions, Two-step, Email change, Confirm it's you, Linked sign-ins;
   - Plan, Verification, Download your data;
   - Study mode, Privacy Checkup, View profile as;
   - Reports, Account status, Report a problem, Grievance Officer, Licences;
   - Passkeys last.
6. **Apply settings in the app** (B8), and **the login change** (B9).
7. **The flag and entry point** (B10). The backend todo: `docs/settings-backend-todo.md`, from Part C.
8. **Tests** (Part E). Screenshots of every page, light and dark, on Android and on lokips.com (narrow and wide), in the docs file.

---

## Part A. Product (shared, identical on iOS and Android)

### A1. Principles

1. **One list, not tabs.** The tab bar (Account, Privacy, Notifications, Content, Blocked, About) is replaced by one scrolling page of grouped rows with a search field at the top, like the iPhone's Settings app or Instagram's "Settings and activity". Nothing hides off the edge of the screen any more.
2. **One source of truth.** Every page, row, wording, default and search keyword is in `lokips-settings-schema.json` (shipped with this file). Both apps bundle the same file and render from it, so iOS, Android and lokips.com always match. Part A5 is the same content as tables.
3. **The server enforces privacy.** A switch is a promise. The app never hides something only on the screen: every account setting is enforced on the server (C3). A row appears only when the server says it enforces it (A1.6).
4. **Private by default.** New accounts start with the more private choice wherever the two choices are close (finding by email or phone, AI training, marketing emails, media from strangers). Existing accounts keep what they have (C1.3).
5. **Changes save at once.** No Save buttons on settings pages. A change shows immediately and is sent to the server. If the server refuses, it switches back and says "Couldn't save. Try again." Forms (email change, report a problem, appeals) keep a button.
6. **Rows depend on the server.** The server's settings answer lists which keys and screens it supports (`supported`, C1.1). A row shows only if every name in its `requires` list is supported. Groups with no visible rows, and links to pages with no visible rows, are hidden too. This lets the apps ship the whole design once while the backend switches features on one by one, and a switch that does nothing never appears. A row with `unlessSupported` is the opposite: it shows only **while** those capabilities aren't supported, to keep today's behaviour until the new one is ready (the Email info row).
7. **Plain words.** Every switch says, under its title, exactly what changes. Settings that work both ways (read receipts, activity status, typing) say so.
8. **Sensitive actions ask for the password again** (A6.3): changing email; setting up, turning off or getting new codes for two-step verification; adding or removing passkeys; connecting or disconnecting a linked sign-in; and downloading your data. Deleting the account keeps today's flow and its own checks.

### A2. Structure

#### A2.1 The tree

```
Settings & Privacy
├─ [Search settings]
├─ Profile card ─────────────────────────────── Account
│                                               ├─ Profile: Username, Display name, Email, Phone
│                                               ├─ Security: Password, Two-step verification, Passkeys,
│                                               │            Where you're logged in, Login alerts, Linked sign-ins
│                                               ├─ Plan: Plan and billing, Verification
│                                               ├─ Your data: Download your data
│                                               └─ Deactivate or delete
├─ Privacy Checkup card (until done)
├─ Privacy
│  ├─ Privacy ......... private account, activity status, finding you, search engines, location, view profile as
│  ├─ Drops ........... who can see, close friends, hide from, replies, resharing, profile ring
│  ├─ Messages ........ who can message you, media in requests, read receipts, typing
│  ├─ Mentions ........ who can mention you
│  ├─ Posts and replies  who can reply, hide your counts
│  ├─ Blocked and muted  blocked, muted, restricted
│  └─ AI and data ..... AI training, personalised feed, reset choices, contacts, download your data
├─ Notifications
│  ├─ Notifications ... how many, pause, push by type, email
│  └─ Study mode ...... start now, schedule, close friends exception
├─ Content and media
│  ├─ Feed and interests  feed to open with, interests, sensitive content, hide counts
│  ├─ Muted words
│  ├─ Media and data .. autoplay, data saver, upload quality, chat auto-download
│  ├─ Storage (apps only)
│  ├─ Display ......... theme
│  └─ Accessibility ... captions, transcripts, reduce motion, alt text reminder
├─ Safety and support
│  ├─ Privacy Checkup, Your reports, Account status
│  └─ Help Centre, Contact support, Report a problem, Community Guidelines, Grievance Officer
└─ About
   └─ Terms of Service, Privacy Policy, Cookie Policy (web), Open-source licences, Version
```

#### A2.2 Where today's settings go

| Today (tab › row) | Now |
|---|---|
| Account › Username, Display Name, Email, Phone, Password | Account page (profile card). Display name, phone and password keep their flows. Email gets a change flow (A6.4) |
| Account › Deactivate Account, Delete Account | Account › Deactivate or delete. The flows, the 31-day grace period and the wording of their own screens don't change |
| Privacy › Private account, Who can message you, Show location in posts | Privacy, Messages and Privacy pages |
| Privacy › Discoverability | Split into Find me by email and Find me by phone (both start with today's value, C1.3) |
| Notifications tab | Notifications page. Today's switches keep their keys and values (map them in the inventory) |
| Content › Your Interests | Feed and interests › Interests |
| Content › Sensitive content, Theme | Feed and interests, Display |
| Content › Muted Words | Content and media › Muted words |
| Blocked tab | Blocked and muted › Blocked accounts |
| About tab (Help Centre and documents) | Safety and support, and About |

**Nothing may disappear.** Anything the inventory finds that isn't in this table or the schema is listed in `docs/settings-inventory.md`, and `settings_v2` stays staff-only until Bapu has placed it and the schema is updated for both apps.

#### A2.3 Values shown on the right of a row

Some link rows show a short value before the chevron. The schema names the source:

| Source | Shows |
|---|---|
| `me.handle`, `me.name`, `me.email`, `me.phone` | The account's own values. Phone not set: "Not set" |
| `two_step.state` | "On" or "Off" |
| `passkeys.count`, `sessions.count` | "2" (nothing when 0 passkeys; sessions always show a number) |
| `identities.summary` | The linked providers: "Google", "Google, Apple", or "None" |
| `plan.name`, `verification.state` | "Basic", "Portfolio", "Bureaucrat"; "Verified", "Not verified", "In review" |
| `lists.<name>.count`, `muted_words.count`, `interests.count` | A number; nothing when 0 |
| `study.summary` | "Off", "On until 18:30", or "Weekdays 09:00–17:00" |
| `notifications.pause_summary` | "Off" when `notifications.paused_until` is empty or past, otherwise "Until 14:30" (or "Until 8:00 tomorrow"). Choice rows with a `value` show it instead of the option label |
| `display.theme` | The chosen theme's label |
| `storage.size` | "312 MB" (this device) |
| `checkup.state` | "Done" or "Not done" |
| `account_status.standing` | "Good standing", "Limited" or "At risk" |
| `app.version` | "4.2.0 (312)". On lokips.com, the web build id |
| `always_on` | "Always on" |

Values are 15 pt `textSecondary`, one line, cut with "…", and never push the title onto two lines.

### A3. Visual design

#### A3.1 Tokens

| Token | Light | Dark | Used for |
|---|---|---|---|
| `pageBackground` | `#F4F6F9` | `#0C1424` | Behind the groups |
| `groupBackground` | `#FFFFFF` | `#1A2333` | Groups, cards, search field (dark) |
| `searchField` | `#E9EDF2` | `#1A2333` | Search field |
| `divider` | `#E3E8EF` | `#263247` | Lines between rows |
| `pressed` | `#EEF2F7` | `#222D40` | Pressed row |
| `textPrimary` | `#122033` | `#F2F5F9` | Titles |
| `textSecondary` | `#5B6B80` | `#9AA8BA` | Subtitles, values, headers, footers, chevrons |
| `icon` | `#122033` | `#F2F5F9` | Row icons |
| `accent` | `#1565F0` | `#1565F0` | Switches on, primary buttons, selected choice check |
| `accentText` | `#1565F0` | `#5B9BFF` | Blue text (action rows, links) |
| `accentWash` | `#1565F0` at 10% | `#5B9BFF` at 14% | Checkup card icon circle, search highlight, selected chips |
| `danger` | `#C62F35` | `#FF5C61` | Delete rows, destructive actions, errors |
| `success` | `#1F8A4C` | `#4CC38A` | "Good standing", "Action taken" |

The two reds and two blues are chosen to pass 4.5:1 contrast on their group background.

#### A3.2 Type

| Use | Size and weight |
|---|---|
| Page title (nav bar) | 17 semibold |
| Section header | 13 semibold, `textSecondary`, sentence case |
| Row title | 17 regular on iOS, 16 regular on Android and lokips.com |
| Row subtitle | 14 regular, `textSecondary`, any number of lines |
| Row value | 15 regular, `textSecondary` |
| Footer | 13 regular, `textSecondary` |
| Card title | 16 semibold |

Text follows the system text size everywhere.

#### A3.3 Layout and components

```
 ┌─────────────────────────────────────┐
 │  <      Settings & Privacy          │  nav bar: today's back button
 │                                     │
 │  ( Search settings               )  │  search field
 │                                     │
 │  ┌───────────────────────────────┐  │
 │  │ (av)  Bapu Seth [seal][plan]  │  │  profile card
 │  │       @bapu                 > │  │
 │  └───────────────────────────────┘  │
 │  ┌───────────────────────────────┐  │
 │  │ (o) Privacy Checkup        x  │  │  checkup card
 │  │     Choose who sees your      │  │
 │  │     drops ... About 2 min.    │  │
 │  │     ( Start )                 │  │
 │  └───────────────────────────────┘  │
 │  Privacy                            │  section header
 │  ┌───────────────────────────────┐  │
 │  │ [i] Privacy                 > │  │
 │  │───────────────────────────────│  │
 │  │ [i] Drops                   > │  │
 │  │───────────────────────────────│  │
 │  │ [i] Messages                > │  │
 │  └───────────────────────────────┘  │
 │  Notifications                      │
 │  ┌───────────────────────────────┐  │
 │  │ [i] Study mode            Off │  │  value on the right
 │  └───────────────────────────────┘  │
 └─────────────────────────────────────┘
```

| Component | Spec |
|---|---|
| Page | `pageBackground`. Content 16 pt from the sides. 24 pt above each section header, 32 pt at the bottom plus the safe area |
| Nav bar | Today's back button and centred title (the page's `title`). Sub-pages show their own title |
| Search field | 16 pt below the nav bar. 40 high, radius 12, `searchField` fill, magnifier icon 17 pt `textSecondary` at 12 pt, placeholder "Search settings" (16 regular `textSecondary`). A clear button appears while typing. On iOS, the standard search field styled with these values; it stays at the top as you scroll |
| Section header | 13 semibold `textSecondary`, 4 pt in from the group's edge, 8 pt above its group |
| Group | `groupBackground`, radius 14 (continuous on iOS), no border, no shadow. Rows inside are separated by 1 pt `divider` lines starting at the row's title (52 pt with an icon, 16 pt without) |
| Footer | Under a group, 8 pt below, 4 pt in from the group's edge |
| Link row | Min height 52. Icon 22 pt `icon` at 16 pt from the left (when the row has one), title at 52 pt (16 without icon), value right-aligned, chevron 13 pt semibold `textSecondary` 16 pt from the right. External links (Help Centre, guidelines, policies) show an "opens outside" arrow instead of the chevron. Pressed: `pressed` fill |
| Switch row | Title and subtitle on the left (subtitle 2 pt under the title), the platform switch on the right, `accent` when on. The whole row toggles the switch. Vertical padding 12 |
| Choice row | Like a link row, with the chosen option's label as the value. Opens a choice page |
| Choice page | Nav bar with the row's title. One group of options: label (16 or 17 regular) and detail under it (14 `textSecondary`), and an `accent` check on the selected one. Tapping an option saves it and moves the check; it doesn't go back. Optional footer from `choiceFooter` |
| Action row | Title in `accentText` (or `danger` when destructive), no chevron. With `confirm`, it asks first (A3.4) |
| Destructive link row | A link row with `style: destructive` (Delete account): `danger` title, chevron as usual |
| Info row | Title left, value right (or under, if long), not tappable. Long-press copies the value (version, username) |
| Disabled row | 40% opacity, not tappable, with the reason in the group footer (for example search engines with a private account) |
| Profile card | A group with one row, 76 high: avatar 52, then the name (17 semibold, with the verified seal and plan badge via `NameWithBadges`) and `@handle` under it (14 `textSecondary`), chevron. Opens the Account page |
| Checkup card | A group: `accentWash` circle 36 with the shield icon in `accent`, title "Privacy Checkup", text "Choose who sees your drops, who can message you and how people find you. About 2 minutes." (14 `textSecondary`), a small `accent` capsule button "Start" (32 high), and an `x` (44 × 44) top right that dismisses it. Dismissing hides the card (the Safety and support row stays) |

#### A3.4 Confirmations, messages and states

- **Confirm:** a standard alert (iOS) or dialog (Android, web) with the schema's title, message, the action button (red when destructive) and Cancel.
- **Saving error:** a short notice at the bottom, "Couldn't save. Try again.", for 3 seconds. The value switches back.
- **Offline:** a banner under the search field, "You're offline. Settings can't be changed right now." Switches and choices are disabled. Device-only settings still work.
- **Loading:** the last known values show at once (cached on the device). On first open with no cache, grey placeholder rows show until the answer arrives.
- **Server not ready:** if `GET /v1/me/settings` answers `404` or `501` (the endpoint isn't deployed yet), open today's Settings & Privacy screen instead, for the rest of the session. Nobody ever sees an empty page because the backend isn't there yet.
- **Load failure with no cache** (any other error): "Couldn't load your settings." and a Try again button, centred.
- **Action results:** a notice, for example "Location removed from 34 posts." or "Cache cleared."

#### A3.5 Wide screens (lokips.com on a computer)

At 960 px and wider, the root list sits in a 360 px column on the left and the chosen page opens on the right, with the first page (Account) open by default. Narrower, it behaves like the apps.

### A4. Search

- **What's searched:** every row that's visible on this platform and supported, by its title, subtitle, keywords, its page title, its group header and its choice labels. Custom screens are found through the rows that open them.
- **Matching:** case and accent insensitive. The query and the fields are both split into words on spaces and punctuation, so "two-step" and "wi-fi" match. Every word typed must match the start of a word in one of those fields. "read rec" finds Read receipts.
- **Order:** title starts with the query, then title contains it, then keywords, then the rest. At most 30 results.
- **Results:** replace the page under the search field. Each result: the row's icon (or its page's icon), its title, and where it lives under it ("Privacy › Drops", 13 `textSecondary`). Choice rows also show their current value.
- **Opening a result:** goes to the row's page, scrolls it into view, and highlights it with `accentWash` that fades out over 1.2 seconds. Switch results open the page too; they never toggle from the results.
- **No results:** "No settings match \"{query}\"." centred, with "Try another word." under it.
- **Clearing** the field brings the normal page back at its scroll position.

### A5. Every page and row

These tables are generated from `lokips-settings-schema.json` and say the same thing. **If they ever disagree, the JSON wins;** tell Bapu.

- **Type:** Switch, Choice (opens a choice page), Opens (a page, a screen or a website), Action, Info, or Custom (a component from A6).
- **Key or destination:** the setting's key for the server (C1.4), or what the row opens.
- **Defaults** are for new accounts (C1.3).
- **Needs:** capabilities the server must list as supported before the row shows (A1.6). Rows with a key also need that key supported.

#### A5.1 Settings & Privacy (`root`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| profile_card | Custom | Component `profile_card` |  | — |  |
| checkup_card | Custom | Component `checkup_card` |  | — | Needs `checkup`. Hidden once the checkup is done or the card is dismissed (`checkup.completed_at`, `checkup.card_dismissed`). |

**Group: Privacy**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Privacy `lock` | Opens |  |  | `page:privacy` |  |
| Drops `drops` | Opens |  |  | `page:drops` |  |
| Messages `message` | Opens |  |  | `page:messages` |  |
| Mentions `at` | Opens |  |  | `page:mentions` |  |
| Posts and replies `reply` | Opens |  |  | `page:posts` |  |
| Blocked and muted `hand` | Opens |  |  | `page:blocked` |  |
| AI and data `sparkles` | Opens |  |  | `page:ai_data` |  |

**Group: Notifications**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Notifications `bell` | Opens |  |  | `page:notifications` |  |
| Study mode `book` | Opens | Value: `study.summary` |  | `page:study` |  |

**Group: Content and media**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Feed and interests `layers` | Opens |  |  | `page:feed` |  |
| Muted words `volume_x` | Opens | Value: `muted_words.count` |  | `screen:muted_words` | **Exists today**: keep its logic. Moves here from the Content tab. Duration and "Mute in" need `muted_words.v2`; without it the screen works as today. |
| Media and data `play` | Opens |  |  | `page:media` |  |
| Storage `drive` | Opens | Value: `storage.size` |  | `screen:storage` | Only on iOS, Android. |
| Display `contrast` | Opens | Value: `display.theme` |  | `page:display` |  |
| Accessibility `accessibility` | Opens |  |  | `page:accessibility` |  |

**Group: Safety and support**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Privacy Checkup `shield` | Opens | Value: `checkup.state` |  | `screen:checkup` | Needs `checkup`. |
| Your reports `flag` | Opens |  |  | `screen:reports` | Needs `reports`. |
| Account status `shield_alert` | Opens | Value: `account_status.standing` |  | `screen:account_status` | Needs `account_status`. |
| Help Centre `help` | Opens |  |  | `url:help_centre` (opens outside) | **Exists today**: keep its logic. |
| Contact support `support` | Opens |  |  | `screen:contact_support` | **Exists today**: keep its logic. |
| Report a problem `bug` | Opens |  |  | `screen:report_problem` | Needs `report_problem`. |
| Community Guidelines `book_text` | Opens |  |  | `url:community_guidelines` (opens outside) |  |
| Grievance Officer `landmark` | Opens |  |  | `screen:grievance` | Needs `grievance`. |

**Group: About**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Terms of Service `doc` | Opens |  |  | `url:terms` (opens outside) | **Exists today**: keep its logic. |
| Privacy Policy `doc` | Opens |  |  | `url:privacy_policy` (opens outside) | **Exists today**: keep its logic. |
| Cookie Policy `doc` | Opens |  |  | `url:cookie_policy` (opens outside) | Only on lokips.com. |
| Open-source licences `code` | Opens |  |  | `screen:licences` |  |
| Version | Info | Value: `app.version` |  | — |  |

Footer: "Lokips · Lenn Chartered Private Limited"

#### A5.2 Account (`account`)

**Group: Profile**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Username | Info | Value: `me.handle` |  | — | "Your username can't be changed." |
| Display name | Opens | Value: `me.name` |  | `screen:edit_display_name` | **Exists today**: keep its logic. |
| Email | Opens | Value: `me.email` |  | `screen:change_email` | Needs `email_change`. |
| Email | Info | Value: `me.email` |  | — | "Email cannot be changed once linked." Shows only while `email_change` is **not** supported (today's behaviour). |
| Phone | Opens | Value: `me.phone` |  | `screen:phone` | **Exists today**: keep its logic. |

**Group: Security**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Password | Opens |  |  | `screen:change_password` | **Exists today**: keep its logic. |
| Two-step verification | Opens | Value: `two_step.state` |  | `screen:two_step` | Needs `two_step`. |
| Passkeys | Opens | Value: `passkeys.count` |  | `screen:passkeys` | Needs `passkeys`. |
| Where you're logged in | Opens | Value: `sessions.count` |  | `screen:sessions` | Needs `sessions`. |
| Login alerts | Switch | On / Off | On | `security.login_alerts` | "Email you when someone logs in to your account from a new device." |
| Linked sign-ins | Opens | Value: `identities.summary` |  | `screen:identities` | Needs `identities`. |

**Group: Plan**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Plan and billing | Opens | Value: `plan.name` |  | `screen:plan` | Needs `plan`. |
| Verification | Opens | Value: `verification.state` |  | `screen:verification` | Needs `verification`. |

**Group: Your data**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Download your data | Opens |  |  | `screen:data_export` | Needs `data_export`. |

**Group: Deactivate or delete**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Deactivate account | Opens |  |  | `screen:deactivate` | "Temporarily hide your account. Reactivate any time." **Exists today**: keep its logic. |
| Delete account | Opens |  |  | `screen:delete` | "Permanently delete after a 31-day grace period." **Exists today**: keep its logic. Red title. |

#### A5.3 Privacy (`privacy`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Private account | Switch | On / Off | Off | `privacy.private_account` | "Only approved followers can see your posts, drops and lists. New follows become requests." **Exists today**: keep its logic. |
| Activity status | Switch | On / Off | On | `privacy.activity_status` | "Show people you message when you're active or were last active. When this is off, you won't see theirs either." |

**Group: How people find you**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Find me by email | Switch | On / Off | Off | `privacy.find_by_email` | "People who have your email address can find your profile." Replaces today's single Discoverability switch (C1.3). |
| Find me by phone | Switch | On / Off | Off | `privacy.find_by_phone` | "People who have your phone number can find your profile." Replaces today's single Discoverability switch (C1.3). |
| Show my profile in search engines | Switch | On / Off | On | `privacy.search_engines` | "Lets Google and other search engines show your public profile page." Off and disabled with a private account. |

Footer: "Private accounts are never shown in search engines."

**Group: Location**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Show location in posts | Switch | On / Off | Off | `privacy.location_in_posts` | "Add location information to your posts." **Exists today**: keep its logic. |
| Remove location from past posts | Action |  |  | action `remove_past_locations` | Needs `privacy.remove_past_locations`. Confirm: "Remove location from all your past posts?" / "This can't be undone." / **Remove**. |

**Group: Preview**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| View profile as | Opens |  |  | `screen:view_as` | Needs `view_as`. |

#### A5.4 Drops (`drops`)

**Group: Viewing**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Who can see your drops | Choice | Everyone (Anyone who can see your profile) *(not with a private account)* · Followers · Close friends (Only people on your Close friends list) | Followers | `drops.audience` | Existing accounts keep today's behaviour as their value (C1.3). With a private account, Everyone isn't offered and reads as Followers. |
| Close friends | Opens | Value: `lists.close_friends.count` |  | `screen:list_close_friends` | Needs `lists.close_friends`. |
| Hide your drops from | Opens | Value: `lists.drops_hidden.count` |  | `screen:list_drops_hidden` | Needs `lists.drops_hidden`. |

Footer: "Drops you post in an event are seen by everyone in the event. "Hide your drops from" still applies."

**Group: Interactions**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Who can reply to your drops | Choice | Everyone who can see them · People you follow · Off | Everyone who can see them | `drops.replies` |  |
| Allow adding to their drops | Switch | On / Off | On | `drops.allow_reshare` | "People who can see your drop can add it to their own drop, with a link back to you." |
| Show the drop ring on your profile | Switch | On / Off | On | `drops.show_ring` | "A blue ring around your photo while you have a live drop." |

#### A5.5 Messages (`messages`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Who can message you | Choice | Everyone · People you follow · No one | Everyone | `messages.who` | **Exists today**: keep its logic. Keep today's options and values if they differ; record them in the inventory. |
| Media in message requests | Switch | On / Off | Off | `messages.media_from_non_followers` | "Photos, videos, files and voice notes from people you don't follow. When this is off, they stay hidden until you accept the request." |

Footer: "Messages from people you don't follow go to Requests."

**Group: Activity**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Read receipts | Switch | On / Off | On | `messages.read_receipts` | "Show when you've read a message. When this is off, you won't see other people's read receipts either." |
| Typing indicator | Switch | On / Off | On | `messages.typing_indicator` | "Show when you're typing. When this is off, you won't see other people typing either." |

#### A5.6 Mentions (`mentions`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Who can mention you | Choice | Everyone · People you follow · No one | Everyone | `mentions.who` |  |

Footer: "Applies to posts, replies and drops. When someone can't mention you, your handle shows as plain text and you aren't notified."

#### A5.7 Posts and replies (`posts`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Who can reply to your posts | Choice | Everyone · People you follow · Only people you mention | Everyone | `posts.replies` | Choice page footer: "Applies to posts you share from now on." |
| Hide like and view counts on your posts | Switch | On / Off | Off | `posts.hide_my_counts` | "Only you will see the numbers." |

#### A5.8 Blocked and muted (`blocked`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Blocked accounts | Opens | Value: `lists.blocked.count` |  | `screen:list_blocked` | **Exists today**: keep its logic. |
| Muted accounts | Opens | Value: `lists.muted.count` |  | `screen:list_muted` | Needs `lists.muted`. |
| Restricted accounts | Opens | Value: `lists.restricted.count` |  | `screen:list_restricted` | Needs `lists.restricted`. |

Footer: "Muted: you won't see their posts or drops, and they won't know. Restricted: they can't see when you're online or have read their messages, their replies to you stay hidden until you approve them, and their messages go to Requests."

#### A5.9 AI and data (`ai_data`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Use my public posts to improve Lokips AI | Switch | On / Off | Off | `ai.train_on_public_posts` | "Lets Lokips use your public posts to train and improve its AI features. Private accounts, drops and messages are never used." |
| Personalise my feed | Switch | On / Off | On | `ai.personalised_feed` | "Uses who you follow and what you like and watch to choose posts for you. When this is off, For you shows popular and recent posts from topics you follow." |

**Group: Your data**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Reset "Not interested" choices | Action |  |  | action `reset_not_interested` | Needs `ai.reset_not_interested`. Confirm: "Reset your "Not interested" choices?" / "Posts and topics you marked may show up again." / **Reset**. |
| Sync contacts | Switch | On / Off | Off | `ai.contacts_sync` | "Upload your phone's contacts to find people you know. Turning this off stops new uploads." Needs `contacts`. |
| Remove uploaded contacts | Action |  |  | action `remove_contacts` | Needs `contacts`. Confirm: "Remove your uploaded contacts?" / "Lokips deletes the contacts you've uploaded and turns off Sync contacts." / **Remove**. |
| Download your data | Opens |  |  | `screen:data_export` | Needs `data_export`. |

#### A5.10 Notifications (`notifications`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| How many notifications | Choice | Fewer (Up to 2 activity notifications a day) · Standard (Up to 5 a day) · All (Every notification, still grouped) | Standard | `notifications.amount` |  |
| Pause all | Choice | Off · For 1 hour · For 8 hours · Until 8:00 tomorrow | Off | `notifications.pause` | The server stores the end time; the row's value comes from `notifications.pause_summary` (A2.3), for example "Until 14:30". |

**Group: Push notifications**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Likes | Switch | On / Off | On | `notifications.push.likes` | If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| Replies | Switch | On / Off | On | `notifications.push.replies` | If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| Mentions | Switch | On / Off | On | `notifications.push.mentions` | "In posts, replies and drops" If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| Replies to your drops | Switch | On / Off | On | `notifications.push.drop_replies` | If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| New followers | Switch | On / Off | On | `notifications.push.follows` | If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| Follow requests | Switch | On / Off | On | `notifications.push.follow_requests` | If today's Notifications tab has this switch, it keeps its key and value (inventory). Needs `follow_requests`. |
| Messages | Switch | On / Off | On | `notifications.push.messages` | If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| Message requests | Switch | On / Off | On | `notifications.push.message_requests` | If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| Reactions to your messages | Switch | On / Off | On | `notifications.push.reactions` | If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| Event activity | Switch | On / Off | On | `notifications.push.events` | "New drops in events you're in" If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| From Lokips | Switch | On / Off | Off | `notifications.push.lokips` | "Product news and tips" If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| Security alerts | Info | Value: `always_on` |  | — | Needs `notifications.push`. |

**Group: Email**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Weekly summary | Switch | On / Off | Off | `notifications.email.weekly` | "A short email about activity you missed." If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| News and tips | Switch | On / Off | Off | `notifications.email.news` | "Occasional emails about new features." If today's Notifications tab has this switch, it keeps its key and value (inventory). |
| Security emails | Info | Value: `always_on` |  | — | Needs `notifications.email`. |

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Open phone settings | Action |  |  | action `open_os_notification_settings` | Only on iOS, Android. |

Footer: "To stop all notifications, turn them off in your phone's settings."

#### A5.11 Study mode (`study`)

Intro line under the title: "Focus on classes and exams without notifications."

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| study_status | Custom | Component `study_status` |  | `study.manual_until`, `study.skip_until` | Needs `study`. Shows Off, "On until 18:30" or "Scheduled", with Start now or End now (A6.9). |

Footer: "Study mode silences notifications. They're waiting in Notifications afterwards. Security alerts always come through."

**Group: Schedule**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Use a schedule | Switch | On / Off | Off | `study.schedule_on` | "Turn on study mode automatically." Needs `study`. |
| study_schedule | Custom | Component `study_schedule` |  | `study.days`, `study.from`, `study.to` | Needs `study`. Days, From and To. Shown only when Use a schedule is on. Defaults: Monday to Friday, 09:00 to 17:00, in the phone's time zone. |

**Group: While it's on**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Let messages from close friends through | Switch | On / Off | On | `study.allow_close_friends` | "Messages from people on your Close friends list still notify you." Needs `study`, `lists.close_friends`. |

#### A5.12 Feed and interests (`feed`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Feed to open with | Choice | For you · Following | For you | `content.default_feed` |  |
| Interests | Opens | Value: `interests.count` |  | `screen:interests` | **Exists today**: keep its logic. Today's chips, on their own page. The wider, grouped topic list needs `interests.catalog` (C7). |

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Sensitive content | Switch | On / Off | Off | `content.sensitive` | "Show posts that may contain sensitive content." **Exists today**: keep its logic. |
| Hide like and view counts | Switch | On / Off | Off | `content.hide_counts` | "On posts you see. People's own posts still show them their numbers." |

#### A5.13 Media and data (`media`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Autoplay videos | Choice | Always · Wi-Fi only · Never | Always | `media.autoplay` (this device) |  |
| Data saver | Switch | On / Off | Off | `media.data_saver` (this device) | "Loads smaller images and videos, and doesn't autoplay on mobile data." |
| Upload quality | Choice | Standard (Faster uploads) · High on Wi-Fi (Full quality when you're on Wi-Fi) | Standard | `media.upload_quality` (this device) | Only on iOS, Android. |

Footer: "These settings apply to this device only."

**Group: Auto-download in chats**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Photos | Choice | Wi-Fi and mobile data · Wi-Fi only · Never | Wi-Fi and mobile data | `media.download.photos` (this device) | Only on iOS, Android. |
| Voice notes | Choice | Wi-Fi and mobile data · Wi-Fi only · Never | Wi-Fi and mobile data | `media.download.voice` (this device) | Only on iOS, Android. |
| Videos | Choice | Wi-Fi and mobile data · Wi-Fi only · Never | Wi-Fi only | `media.download.videos` (this device) | Only on iOS, Android. |
| Files | Choice | Wi-Fi and mobile data · Wi-Fi only · Never | Never | `media.download.files` (this device) | Only on iOS, Android. |

Footer: "Anything that isn't downloaded shows a download button."

#### A5.14 Display (`display`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Theme | Choice | System (Matches your phone) · Light · Dark | System | `display.theme` (this device) | **Exists today**: keep its logic. Today's Theme setting, now kept on each device. On first run, seed it from today's stored theme so nobody's choice changes (B3). System is new. |

#### A5.15 Accessibility (`accessibility`)

**Group (no header)**

| Row | Type | Values | Default | Key or destination | Notes |
|---|---|---|---|---|---|
| Captions on videos | Switch | On / Off | On | `a11y.captions` | "Shows captions on clips and video drops when they're available." |
| Voice note transcripts | Switch | On / Off | On | `a11y.transcripts` | "Shows a Transcribe button on voice notes." |
| Reduce motion | Choice | Use phone setting · On | Use phone setting | `a11y.reduce_motion` (this device) |  |
| Remind me to add alt text | Switch | On / Off | Off | `a11y.alt_text_reminder` | "Before you post a photo, asks you to describe it for people who use screen readers." |

### A6. Screens and flows that aren't plain rows

Each screen below is opened by a `screen:` link in the schema. It uses the same components (A3), and is listed with the server calls it needs (Part C). A screen whose capability isn't supported never shows its row (A1.6).

#### A6.1 Existing screens

Display name, Phone, Password, Deactivate (`screen:deactivate`), Delete (`screen:delete`), Contact support, Help Centre, Blocked accounts, Muted words and Interests keep their **steps, rules and wording**. Only their container changes: they open from the new rows and use the new page background, groups and buttons where they're plain layout. Today's "Username cannot be changed" becomes the Username row's subtitle, "Your username can't be changed."

The only additions to existing screens are the ones A6.11 and A6.12 describe (durations and "Mute in" for muted words, the topic catalog for interests), and only when the server supports them.

#### A6.2 Privacy Checkup (`screen:checkup`)

A full-screen flow in four steps, then a summary.

| Step | Title | Line under it | Rows (live, saving at once) |
|---|---|---|---|
| 1 | Who sees your posts and drops | Choose who can see what you share. | Private account · Who can see your drops |
| 2 | Who can contact you | Choose who can message you and mention you. | Who can message you · Who can mention you · Media in message requests |
| 3 | How people find you | Choose how people can find your profile. | Find me by email · Find me by phone · Show my profile in search engines |
| 4 | Keep your account secure | Make it harder for anyone else to get in. | Two-step verification · Login alerts. The Two-step row is drawn by the checkup itself: an info row reading "On" when it's on, or the title with a small `accent` "Set up" button (32 high) that opens A6.5 and comes back |

- **Layout:** "Step 2 of 4" (13 semibold `textSecondary`), then the title (24 bold), the line under it (15 `textSecondary`), then a group with the rows. Bottom bar: Back (text button) and Next (`accent` capsule, 50 high). Rows the server doesn't support are left out; a step with none is skipped.
- **Summary:** "You're all set" (24 bold), "You can change these any time in Settings & Privacy." and the chosen values as info rows. Done saves `checkup.completed_at` (C1.2), which hides the card and makes the Safety and support row read "Done".
- **Closing early** (x top left) keeps what was changed and doesn't mark it done.
- **Rows** are the schema rows with these ids, in this order: `privacy.private_account`, `drops.audience`, `messages.who`, `mentions.who`, `messages.media_from_non_followers`, `privacy.find_by_email`, `privacy.find_by_phone`, `privacy.search_engines`, `two_step`, `security.login_alerts`.
- **Choice rows** open their choice page inside the checkup, and Back returns to the same step.

#### A6.3 Confirm it's you (re-authentication)

A sheet shown before sensitive actions (A1.8) when the server answers `reauth_required` (C4.1).

- Title "Confirm it's you", text "Enter your password to continue.", a password field, and Continue.
- With two-step verification on, after the password or the Google or Apple sign-in: "Enter the 6-digit code from your authenticator app." with a code field and "Use a backup code".
- Accounts without a password (Google or Apple only) see "Continue with Google" or "Continue with Apple", using the existing sign-in flow.
- Wrong password: "That password isn't right." After 5 tries: "Too many attempts. Try again in 15 minutes."
- Success continues the action the person started. The confirmation lasts 10 minutes (server).

#### A6.4 Change email (`screen:change_email`)

1. Confirm it's you (A6.3).
2. "New email address" field and "Send code". Errors: "Enter a valid email address.", "This email is already used by another account."
3. "We sent a 6-digit code to {new email}." Code field, "Resend code" (after 30 seconds) and Confirm.
4. Done: the Email row shows the new address, with the notice "Email updated."

The old address gets an email saying it was changed, with a link to secure the account (C4.3). Once `email_change` is supported, the text "Email cannot be changed once linked" goes away (the info row that shows it is hidden).

#### A6.5 Two-step verification (`screen:two_step`)

**Off:**
- A short explanation: "Ask for a code from an authenticator app when you log in on a new device." and "Set up" (`accent` button).
- Setup:
  1. Confirm it's you.
  2. "Scan this QR code with an authenticator app, such as Google Authenticator, Microsoft Authenticator or 1Password." with the QR code (200 × 200, white square behind it in dark mode), and under it "Can't scan it? Enter this key:" with the key in groups of 4 and Copy.
  3. "Enter the 6-digit code from the app." Wrong code: "That code didn't work. Check the time on your phone and try again."
  4. "Save your backup codes": 10 codes in two columns (monospaced), "Each code works once, if you can't use your authenticator app." with Copy and Save to Files (iOS) / Download (Android, web). Copying the key or the codes clears them from the clipboard after 60 seconds. A required checkbox "I've saved my backup codes", then Done.

**On:**
- Rows: "Status: On", "Backup codes: 8 left" with "Get new codes" (confirm it's you, then confirm: "Your old codes will stop working."), and "Turn off two-step verification" (red, confirm it's you first).

**Login:** with it on, logging in on a new device asks for the code after the password or after Google or Apple sign-in ("Enter the 6-digit code from your authenticator app." / "Use a backup code"). Errors: "That code didn't work.", then "Too many attempts. Log in again." after 5 in one login, and "Too many wrong codes. Try again in an hour." when the account is locked (C4.2). A passkey login doesn't ask (a passkey is already two factors). This is the only change to the login screen in this file (Scope).

#### A6.6 Passkeys (`screen:passkeys`)

- A list of passkeys: the name the server gives ("iCloud Keychain", "Google Password Manager"), created and last used dates, and Remove (confirm). Empty: "Log in with Face ID, Touch ID or your screen lock instead of a password."
- "Add a passkey": confirm it's you, then the system's passkey sheet.
- When passkeys are supported, the login screen also gets "Log in with a passkey".

#### A6.7 Where you're logged in (`screen:sessions`)

- One group per session, this device first with a "This device" tag. Each row: device and app ("iPhone 15 · Lokips for iOS", "Chrome on Windows"), approximate place ("Mumbai, India", from the IP address), and "Active now" or "Last active 2 days ago".
- Tapping another session opens its details with "Log out" (red).
- At the bottom: "Log out of all other devices" (red, confirm: "You'll stay logged in on this device.").
- Logging others out doesn't need the password, so it's quick to do if the account is at risk.

#### A6.8 Linked sign-ins (`screen:identities`)

- Rows for Google and Apple: "Connected · {email}" with Disconnect, or "Not connected" with Connect (the existing sign-in flow). Both need confirm it's you first.
- The last way to log in can't be removed: "Set a password before you disconnect {provider}."

#### A6.9 Study mode (`page:study`)

- **Status card** (`study_status`): one of
  - "Off" with "Start now";
  - "On until 18:30" with "End now";
  - "Scheduled · Weekdays 09:00–17:00", and while inside the scheduled time, "On until 17:00" with "End now" (ends it for today only).
- **Start now** asks: For 1 hour · For 2 hours · Until I turn it off.
- **Schedule** (`study_schedule`): seven day chips (M T W T F S S, multi-select, at least one), From and To times. A To earlier than From runs past midnight ("Ends 01:00 the next day.").
- **While it's on:** push notifications are held by the server and appear in Notifications as usual. Security alerts always come through. With "Let messages from close friends through" on, their messages still notify.
- The root row shows `study.summary`.

#### A6.10 People lists

Close friends, Hide your drops from, Blocked, Muted and Restricted share one screen.

- A search field filtering the list, then "{n} people" (13 `textSecondary`), then rows: avatar 40, name with badges, `@handle`, and a small outlined button on the right: Remove, Unblock, Unmute or Unrestrict.
- **Add people** (every list except Blocked, where blocking stays on profiles): opens a people search with multi-select and Done.
- Empty states:
  - Close friends: "Add people to share drops with only them."
  - Hide your drops from: "People you add here won't see your drops."
  - Muted: "You haven't muted anyone."
  - Restricted: "You haven't restricted anyone."
  - Blocked: today's empty text.
- Nobody is ever told they were added to or removed from a list.
- Adding Mute and Restrict to profile menus is a separate change, not in this file.

#### A6.11 Muted words (`screen:muted_words`)

- Today's field and Add button at the top, then the list. Each row: the word, and under it "Forever · Posts and replies" or "6 days left · Posts and replies, message requests".
- Tapping a word opens it with:
  - **Duration:** Forever, 24 hours, 7 days, 30 days.
  - **Mute in:** Posts and replies (on), Message requests (off).
  - Delete (red).
- A word or phrase is 1 to 50 characters, at most 200 words. Matching ignores case and also catches the hashtag (`#word`).
- Without `muted_words.v2` (C1.1), durations and "Mute in" are hidden and the screen works as today.

#### A6.12 Interests (`screen:interests`)

- Today's chips, on their own page.
- With `interests.catalog`, topics come in groups from the server (for example Technology, Careers and exams, Startups and business, Design and creativity, Finance, Science, Sports, Music, Film and TV, Gaming), with a search field.
- A chosen chip has the `accentWash` fill, `accentText` label and a check. Tapping saves at once.

#### A6.13 Storage (`screen:storage`, apps only)

- "Lokips is using 312 MB on this device." Then info rows: Images and videos, Voice notes and files, Other.
- "Clear cache" (confirm: "Downloaded images, videos, voice notes and files will be removed from this device. They'll download again when you open them."). It never clears the login, drafts, settings or unsent messages.

#### A6.14 Plan and billing, Verification

- **Plan and billing** (`screen:plan`):
  - a card with the plan badge and name, and the status: "Renews on 12 Nov 2026", "Ends on 12 Nov 2026", or "Basic (free)";
  - **Manage subscription:** opens the store the plan was bought in. Bought on iPhone, it opens Apple's subscription sheet. Bought on Android, it opens Google Play's subscriptions page. Bought on lokips.com, it opens the existing web billing. Where that isn't possible on this device, it says "You subscribed on your iPhone. Manage it there.", "You subscribed on Android. Manage it in Google Play." or "You subscribed on lokips.com. Manage it there.";
  - **Billing history:** lokips.com purchases only, with invoices to download;
  - **Compare plans:** today's plans screen.
- **Verification** (`screen:verification`):
  - "Your account is verified." with the seal and the date;
  - or "Not verified" with Apply (if the server gives an application link);
  - or "In review".

#### A6.15 Download your data (`screen:data_export`)

- What's included:
  - profile, posts and replies, drops you posted;
  - messages you sent and received, the photos, videos and files you uploaded;
  - follows and followers, lists, settings, reports you filed, and login history.
- The file is a ZIP with the data as JSON plus a readable HTML page.
- **States:**

  | State | Shows |
  |---|---|
  | None | "Request a download" |
  | Preparing | "We're preparing your file. We'll email {masked email} when it's ready, usually within 48 hours." |
  | Ready | "Ready until 1 Nov 2026" with Download. Download asks to confirm it's you, gets a short-lived link (C5), and opens it in the browser |
  | Expired | Request again |

- One request a day.

#### A6.16 View profile as (`screen:view_as`)

- Choose "The public" or "A follower". Your profile opens as they'd see it, with a banner on top: "Viewing as the public" and Done.
- Everything is read-only: buttons and links are disabled, scrolling still works. The profile, posts, drops ring and lists all come from the server's view (C8), never from hiding things on the device.

#### A6.17 Your reports (`screen:reports`)

- A list of reports you filed in the last 90 days. Each row:
  - what it was: "Drop by @quotes", "Post by @x", "Account @x", "Message";
  - the reason, and the date;
  - a status pill: Received (grey), In review (blue), Action taken (`success`), No violation found (grey).
- Tapping opens the steps with dates and, for decided reports, one line on the outcome ("We removed this drop." / "We didn't find a violation of our Community Guidelines.").
- No thumbnails of other people's content.
- Empty: "You haven't reported anything recently."

#### A6.18 Account status (`screen:account_status`)

- **Your standing:** "Good standing" (`success` dot), "Some features are limited" or "Your account is at risk", with a line explaining it.
- **Then a list:**
  - warnings, removed content and feature limits;
  - for each: the rule, the date, a text-only preview of your own removed content, and "Appeal" while an appeal is possible.
- **Appeal:** a text field (up to 1000 characters) and Send, then "Appeal sent. We'll review it within {n} days." (`{n}` is the item's `appeal.reviewDays`, C9).
- Empty: "No warnings or removed content."

#### A6.19 Report a problem (`screen:report_problem`)

- **What's it about:** Something isn't working, Account and login, Drops, Messages, Payments, Something else.
- **What happened:** required, 10 to 2000 characters.
- **Add a screenshot (optional):** from the photo library.
- **Device details:** "App 4.2.0 (312) · iOS 18.1 · iPhone 15", always included and shown so people know.
- **Send:** "Thanks. We've sent this to our support team. Reference LKP-48213."

#### A6.20 Grievance Officer (`screen:grievance`)

- Info rows from the server (C9): Name, Designation, Email (opens mail), Address, and "We acknowledge complaints within {n} hours and resolve them within {n} days."
- Under them: "You can also contact us through Report a problem or Contact support."
- **The app never hard-codes these details.**

#### A6.21 Open-source licences, Version

- **Open-source licences** (`screen:licences`): a list of the libraries the app uses (name and licence), each opening its full licence text. Built from a file bundled at build time (B).
- **Version:** an info row. Long-press copies "Lokips 4.2.0 (312), iOS 18.1".

#### A6.22 Action rows

| Action | After confirming |
|---|---|
| Remove location from past posts | Runs on the server, then "Location removed from {n} posts." (or "None of your posts had a location."). If it takes more than 2 minutes: "We'll finish this in the background." |
| Reset "Not interested" choices | "Your choices were reset." |
| Sync contacts (switch) | Turning it on starts today's contact upload flow (the app's own, found by the inventory, including its permission prompt). If the app has no such flow, the server doesn't list `contacts` and these rows never show |
| Remove uploaded contacts | "Your contacts were removed." |
| Open phone settings | Opens the system notification settings for Lokips |

### A7. Copy rules

- English only, sentence case, no emoji, no exclamation marks. Ordinary punctuation such as ·, ›, • and – is fine.
- Every new string is in the schema, in A5 or in A6. Don't invent others; anything missing goes in the docs for Bapu.
- Masked email: the first letter, dots, then the domain ("b•••@gmail.com").
- Dates: "12 Nov 2026". Times: the phone's 12 or 24 hour setting.

### A8. Accessibility

- Every row is one element: "Read receipts, switch, on. Show when you've read a message. When this is off, you won't see other people's read receipts either."
- Section headers are headings. Choice pages read "selected" on the chosen option.
- At the largest text sizes, values move under the title instead of being cut.
- Everything is reachable with a keyboard on lokips.com, with a visible focus ring (2 px `accent`).
- Reduce motion: no slide or highlight animation; the search highlight shows for 1.2 seconds without fading.
- Minimum tap target 44 × 44.

### A9. Icons

The schema names icons; each platform maps the name to its own icon set. Line icons only, 22 pt, in `icon`.

| Name | iOS (SF Symbol) | Android and lokips.com (lucide name, or the closest in the app's icon set) |
|---|---|---|
| `lock` | `lock` | `Lock` |
| `drops` | `app's Drops tab icon` | `app's Drops tab icon` |
| `message` | `bubble.left.and.bubble.right` | `MessagesSquare` |
| `at` | `at` | `AtSign` |
| `reply` | `arrowshape.turn.up.left` | `Reply` |
| `hand` | `hand.raised` | `Hand` |
| `sparkles` | `sparkles` | `Sparkles` |
| `bell` | `bell` | `Bell` |
| `book` | `book.closed` | `BookOpen` |
| `layers` | `square.stack` | `Layers` |
| `volume_x` | `speaker.slash` | `VolumeX` |
| `play` | `play.rectangle` | `SquarePlay` |
| `drive` | `internaldrive` | `HardDrive` |
| `contrast` | `circle.lefthalf.filled` | `Contrast` |
| `accessibility` | `accessibility` | `Accessibility` |
| `shield` | `checkmark.shield` | `ShieldCheck` |
| `flag` | `flag` | `Flag` |
| `shield_alert` | `exclamationmark.shield` | `ShieldAlert` |
| `help` | `questionmark.circle` | `CircleHelp` |
| `support` | `bubble.left` | `MessageCircle` |
| `bug` | `ant` | `Bug` |
| `book_text` | `text.book.closed` | `BookText` |
| `landmark` | `building.columns` | `Landmark` |
| `doc` | `doc.text` | `FileText` |
| `code` | `chevron.left.forwardslash.chevron.right` | `Code` |

Use the app's own Drops tab icon for `drops`. If the app's icon set isn't lucide, use its closest equivalent, keeping one style.

---

## Part B. Android implementation (web view, shared with lokips.com)

### B1. Files

```
src/settings/
  lokips-settings-schema.json     the shipped file, unchanged
  types.ts                        B2
  platform.ts                     B2: android or web
  api.ts                          Part C calls, on the app's existing API client (httpOnly cookie session)
  localSettings.ts                B3: device-only keys
  store.ts                        B3: values, supported, summaries, saving
  visibility.ts                   B4
  values.ts                       A2.3 value text
  search.ts                       B6
  settings.css                    B5.1
  components/                     B5: Group, rows, cards, notice, offline banner
  pages/                          B5, B6: SettingsRoot, SettingsPage, ChoicePage, wide layout
  screens/                        B7: one file per A6 screen
  lokipsSystem.ts                 B7.2: the native plugin's TypeScript interface
android/app/src/main/java/com/lokips/app/LokipsSystemPlugin.kt     B7.2
scripts/licences.mjs              B7.4
```

### B2. Types and platform

```ts
// types.ts
import schemaJson from './lokips-settings-schema.json';

export type JsonValue = boolean | number | string | null | JsonValue[] | { [k: string]: JsonValue };
export type Platform = 'ios' | 'android' | 'web';

export interface Option { value: string; label: string; detail?: string; hiddenWhen?: Record<string, JsonValue> }
export interface Confirm { title: string; message: string; button: string; destructive: boolean }

export interface Row {
  type: 'toggle' | 'choice' | 'link' | 'action' | 'info' | 'custom';
  id: string;
  title?: string;
  subtitle?: string;
  key?: string;
  icon?: string;
  platforms: Platform[];
  keywords: string[];
  requires: string[];
  scope?: 'account' | 'device';
  default?: JsonValue;
  options?: Option[];
  choiceFooter?: string;
  to?: string;                 // "page:…", "screen:…", "url:…"
  external?: boolean;
  unlessSupported?: string[];
  value?: string;              // A2.3 source
  action?: string;
  style?: 'normal' | 'destructive';
  confirm?: Confirm;
  component?: string;
  keys?: string[];
  disabledWhen?: Record<string, JsonValue>;
}
export interface Group { id?: string; header?: string; footer?: string; rows: Row[] }
export interface Page { id: string; title: string; intro?: string; platforms: Platform[]; groups: Group[] }
export interface ExtraKey { key: string; type: string; default: JsonValue; scope: 'account' | 'device'; requires: string[] }
export interface Schema {
  version: number; pages: Page[]; icons: Record<string, { sfSymbol: string; lucide: string }>; extraKeys: ExtraKey[];
}

export const schema = schemaJson as unknown as Schema;
export const pageById = (id: string) => schema.pages.find((p) => p.id === id);
export const rowsByKey: Record<string, Row> = Object.fromEntries(
  schema.pages.flatMap((p) => p.groups.flatMap((g) => g.rows)).filter((r) => r.key).map((r) => [r.key!, r]),
);
export const rowById: Record<string, Row> = Object.fromEntries(
  schema.pages.flatMap((p) => p.groups.flatMap((g) => g.rows)).map((r) => [r.id, r]),
);

/** Every key the store can save: rows' keys, custom rows' `keys`, and `extraKeys` (C1.4). */
export const keyInfo: Record<string, { device: boolean; default: JsonValue }> = (() => {
  const out: Record<string, { device: boolean; default: JsonValue }> = {};
  for (const r of Object.values(rowById)) {
    if (r.key) out[r.key] = { device: r.scope === 'device', default: r.default ?? null };
    for (const k of r.keys ?? []) out[k] ??= { device: false, default: null };
  }
  for (const x of schema.extraKeys) out[x.key] = { device: x.scope === 'device', default: x.default };
  return out;
})();

// lib.dom has no Network Information API; declare the part B8 uses.
declare global {
  interface Navigator { connection?: { type?: string; effectiveType?: string; saveData?: boolean } }
}
```

```ts
// platform.ts
import { Capacitor } from '@capacitor/core';
export const platform: 'android' | 'web' = Capacitor.getPlatform() === 'android' ? 'android' : 'web';
export const isApp = platform === 'android';
```

Fields the app doesn't read (`note`, `existing`, `comment`) are for people reading the schema.

### B3. Device settings and the store

```ts
// localSettings.ts — device-only keys. Preferences in the app (native code can read them, B8); localStorage on lokips.com.
import { Preferences } from '@capacitor/preferences';
import { isApp } from './platform';
import { keyInfo, type JsonValue } from './types';

const PREFIX = 'settings.';
const cache = new Map<string, JsonValue>();

export async function initLocalSettings() {
  for (const key of Object.keys(keyInfo).filter((k) => keyInfo[k].device)) {
    const raw = isApp ? (await Preferences.get({ key: PREFIX + key })).value : safeGet(PREFIX + key);
    if (raw != null) cache.set(key, raw === 'true' ? true : raw === 'false' ? false : raw);
  }
}
export const getLocal = (key: string) => cache.get(key);
export async function setLocal(key: string, value: JsonValue) {
  cache.set(key, value);
  const raw = String(value);
  if (isApp) await Preferences.set({ key: PREFIX + key, value: raw });
  else safeSet(PREFIX + key, raw);
  window.dispatchEvent(new CustomEvent('lokips:local-setting', { detail: key }));
}
function safeGet(k: string) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* private mode: keep in memory */ } }
```

```ts
// store.ts
import { useContext, createContext, useSyncExternalStore } from 'react';
import { keyInfo, rowsByKey, type JsonValue } from './types';
import { getLocal, setLocal } from './localSettings';
import * as api from './api';

export interface Summaries {
  two_step?: 'on' | 'off'; passkeys?: number; sessions?: number; identities?: string[];
  plan?: string; verification?: string; lists?: Record<string, number>;
  muted_words?: number; interests?: number; account_status?: 'good' | 'limited' | 'at_risk';
}

export class SettingsStore {
  values: Record<string, JsonValue> = {};
  supported = new Set<string>();
  summaries: Summaries = {};
  loadState: 'idle' | 'loading' | 'loaded' | 'failed' = 'idle';
  offline = false;
  notice: string | null = null;
  serverTimeZone: string | null = null;
  private version = 0;
  private seq = 0;
  /** Saves in flight, by key, so a server answer never wipes them and only the latest can roll back. */
  private pending = new Map<string, { value: JsonValue; seq: number }>();
  private listeners = new Set<() => void>();

  constructor(private accountId: string, private track: (e: string, p: Record<string, unknown>) => void) {
    const cached = readCache(accountId);                      // last known values (A3.4)
    if (cached) { this.values = cached.values; this.supported = new Set(cached.supported); }
  }

  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  getVersion = () => this.version;
  private emit() { this.version++; this.listeners.forEach((l) => l()); }

  async load() {
    this.loadState = Object.keys(this.values).length ? 'loaded' : 'loading';
    this.emit();
    try {
      this.apply(await api.getSettings());
      this.loadState = 'loaded';
      this.offline = false;
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz && tz !== this.serverTimeZone) void api.setTimeZone(tz);
    } catch (e) {
      this.offline = api.isOffline(e);
      if (!Object.keys(this.values).length) this.loadState = 'failed';
    }
    this.emit();
  }

  /** Device keys from this device, account keys from the server, the schema default otherwise. */
  value(key: string): JsonValue {
    const info = keyInfo[key];
    if (info?.device) return getLocal(key) ?? info.default ?? null;
    return this.values[key] ?? info?.default ?? null;
  }
  bool = (key: string) => this.value(key) === true;
  str = (key: string) => { const v = this.value(key); return typeof v === 'string' ? v : undefined; };

  /** Saves at once; account keys switch back if the server refuses (A1.5). */
  async set(key: string, next: JsonValue, from: 'page' | 'checkup') {
    const info = keyInfo[key];
    if (!info) return;
    const isChoice = rowsByKey[key]?.type === 'choice';
    this.track('setting_changed', {
      key, from,
      ...(typeof next === 'boolean' || isChoice ? { value: next } : {}),   // never times or free text
      ...(info.device ? { scope: 'device' } : {}),
    });
    if (info.device) { await setLocal(key, next); this.emit(); return; }
    const old = this.values[key];
    const mine = ++this.seq;
    this.pending.set(key, { value: next, seq: mine });
    this.values = { ...this.values, [key]: next };
    this.emit();
    try {
      const answer = await api.patchSettings({ [key]: next });
      if (this.pending.get(key)?.seq === mine) this.pending.delete(key);
      this.apply(answer);
    } catch (e) {
      if (this.pending.get(key)?.seq === mine) {             // a newer save of this key wins
        this.pending.delete(key);
        this.values = { ...this.values, [key]: old };
        this.showNotice("Couldn't save. Try again.");
      }
      this.track('setting_save_failed', { key, error: api.errorCode(e) });
    }
    this.emit();
  }

  canEdit = (key?: string) => !key || keyInfo[key]?.device || !this.offline;

  showNotice(text: string) {
    this.notice = text;
    this.emit();
    window.setTimeout(() => { if (this.notice === text) { this.notice = null; this.emit(); } }, 3000);
  }

  setOffline(offline: boolean) { this.offline = offline; this.emit(); if (!offline) void this.load(); }

  /** Takes the server's answer, keeping any value whose save is still in flight. */
  private apply(a: api.SettingsAnswer) {
    const merged = { ...a.values };
    this.pending.forEach((p, key) => { merged[key] = p.value; });
    this.values = merged;
    this.supported = new Set(a.supported);
    this.summaries = a.summaries;
    this.serverTimeZone = a.timeZone ?? null;
    writeCache(this.accountId, { values: a.values, supported: a.supported });
  }
}

export const SettingsContext = createContext<SettingsStore | null>(null);
export function useSettings() {
  const store = useContext(SettingsContext)!;
  useSyncExternalStore(store.subscribe, store.getVersion);
  return store;
}
```

- **The cache:** `readCache` and `writeCache` keep `{ values, supported }` in `localStorage` under `lokips.settings.cache.<accountId>`. It holds preferences only, nothing secret. Delete it on log out.
- **Offline:** in the app, `Network.addListener('networkStatusChange', s => store.setOffline(!s.connected))`; on lokips.com, the `online` and `offline` window events.
- **Time zone:** send `Intl.DateTimeFormat().resolvedOptions().timeZone` with a `PATCH` when it differs from the answer's `timeZone` (C1.1).
- **Device keys on load:** call `initLocalSettings()` once at app start, before the first render that reads device keys.
- **Theme seeding:** the first time, when `settings.display.theme` isn't saved yet, copy today's theme (from wherever the inventory found it) into it with `setLocal`. Nobody's theme changes.
- `api.setTimeZone` sends `PATCH /v1/me/settings` with `"timeZone"` and an empty `changes` (C1.1). `api.errorCode` gives the server's `error` string, or `offline` / `timeout` / `unknown`.

### B4. Visibility and disabled rules

```ts
// visibility.ts
import { platform } from './platform';
import { pageById, type Group, type Page, type Row, type JsonValue } from './types';
import type { SettingsStore } from './store';

export const rowVisible = (s: SettingsStore, r: Row) =>
  r.platforms.includes(platform)
  && r.requires.every((x) => s.supported.has(x))
  && !(r.unlessSupported ?? []).some((x) => s.supported.has(x))     // A1.6
  && linkTargetVisible(s, r) && customVisible(s, r);

export const visibleRows = (s: SettingsStore, g: Group) => g.rows.filter((r) => rowVisible(s, r));

export const pageVisible = (s: SettingsStore, p: Page): boolean =>
  p.platforms.includes(platform) && p.groups.some((g) => visibleRows(s, g).length > 0);

function linkTargetVisible(s: SettingsStore, r: Row) {
  if (!r.to?.startsWith('page:')) return true;
  const p = pageById(r.to.slice(5));
  return !!p && pageVisible(s, p);
}

function customVisible(s: SettingsStore, r: Row) {
  if (r.component === 'checkup_card') return !s.value('checkup.completed_at') && !s.bool('checkup.card_dismissed');
  if (r.component === 'study_schedule') return s.bool('study.schedule_on');   // no empty row or stray divider
  return true;
}

export const matches = (s: SettingsStore, c?: Record<string, JsonValue>) =>
  !!c && Object.entries(c).every(([k, v]) => s.value(k) === v);

export const isDisabled = (s: SettingsStore, r: Row) => matches(s, r.disabledWhen);
export const visibleOptions = (s: SettingsStore, r: Row) => (r.options ?? []).filter((o) => !matches(s, o.hiddenWhen));
```


### B5. Tokens and components

#### B5.1 Tokens (`settings.css`)

```css
.lk-settings {
  --pageBackground: #F4F6F9; --groupBackground: #FFFFFF; --searchField: #E9EDF2; --divider: #E3E8EF;
  --pressed: #EEF2F7; --textPrimary: #122033; --textSecondary: #5B6B80; --icon: #122033;
  --accent: #1565F0; --accentText: #1565F0; --accentWash: rgba(21, 101, 240, .10);
  --danger: #C62F35; --success: #1F8A4C;
  background: var(--pageBackground); color: var(--textPrimary); min-height: 100%;
}
/* Dark: follow the app's own theme switch. Use the selector the app already uses for dark mode. */
:root[data-theme="dark"] .lk-settings {
  --pageBackground: #0C1424; --groupBackground: #1A2333; --searchField: #1A2333; --divider: #263247;
  --pressed: #222D40; --textPrimary: #F2F5F9; --textSecondary: #9AA8BA; --icon: #F2F5F9;
  --accentText: #5B9BFF; --accentWash: rgba(91, 155, 255, .14); --danger: #FF5C61; --success: #4CC38A;
}

.lk-set-page { padding: 16px 16px calc(32px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: 24px; }
.lk-set-header { font-size: 13px; font-weight: 600; color: var(--textSecondary); margin: 0 4px 8px; }
.lk-set-group { background: var(--groupBackground); border-radius: 14px; overflow: hidden; }
.lk-set-footer { font-size: 13px; color: var(--textSecondary); margin: 8px 4px 0; line-height: 1.35; }
.lk-set-row { display: flex; align-items: center; min-height: 52px; padding: 12px 16px; gap: 14px; width: 100%;
  background: none; border: 0; text-align: left; color: inherit; font: inherit; cursor: pointer; position: relative; }
.lk-set-row + .lk-set-row::before { content: ""; position: absolute; top: 0; right: 0; left: 52px; height: 1px; background: var(--divider); }
.lk-set-row.no-icon + .lk-set-row::before, .lk-set-row + .lk-set-row.no-icon::before { left: 16px; }
.lk-set-row:active { background: var(--pressed); }
.lk-set-row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.lk-set-icon { width: 22px; height: 22px; flex: none; color: var(--icon); }
.lk-set-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.lk-set-title { font-size: 16px; line-height: 1.3; }
.lk-set-sub { font-size: 14px; color: var(--textSecondary); line-height: 1.35; }
.lk-set-value { font-size: 15px; color: var(--textSecondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 45%; }
.lk-set-chev { width: 14px; height: 14px; color: var(--textSecondary); flex: none; }
.lk-set-action { color: var(--accentText); }
.lk-set-action.destructive { color: var(--danger); }
.lk-set-row[aria-disabled="true"] { opacity: .4; pointer-events: none; }
.lk-set-row.highlight { animation: lk-flash 1.2s ease-out; }
@keyframes lk-flash { from { background: var(--accentWash); } to { background: transparent; } }

.lk-switch { width: 51px; height: 31px; border-radius: 16px; background: var(--divider); position: relative; flex: none; transition: background .2s; }
.lk-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 50%; background: #fff;
  box-shadow: 0 2px 4px rgba(0,0,0,.2); transition: transform .2s; }
.lk-switch[data-on="true"] { background: var(--accent); }
.lk-switch[data-on="true"]::after { transform: translateX(20px); }

.lk-set-search { height: 40px; border-radius: 12px; background: var(--searchField); display: flex; align-items: center; gap: 8px; padding: 0 12px; }
.lk-set-search input { flex: 1; border: 0; background: none; font: inherit; font-size: 16px; color: var(--textPrimary); outline: none; }
.lk-set-search input::placeholder { color: var(--textSecondary); }

@media (prefers-reduced-motion: reduce) { .lk-set-row.highlight { animation: none; background: var(--accentWash); } .lk-switch, .lk-switch::after { transition: none; } }
:root.lk-reduce-motion .lk-set-row.highlight { animation: none; background: var(--accentWash); }

/* Wide screens (A3.5) */
@media (min-width: 960px) {
  .lk-set-split { display: grid; grid-template-columns: 360px 1fr; min-height: 100vh; }
  .lk-set-split > nav { border-right: 1px solid var(--divider); overflow-y: auto; }
}
```

- If the app already has these tokens as CSS variables with the same values, use them instead.
- A row highlighted with Reduce Motion on keeps its wash for 1.2 seconds, then the class is removed in code.

#### B5.2 Rows

```tsx
// components/Rows.tsx (excerpt)
import { useNavigate } from 'react-router-dom';   // use the app's router
import { Browser } from '@capacitor/browser';
import { isApp } from '../platform';
import { useSettings } from '../store';
import { isDisabled, visibleOptions } from '../visibility';
import { valueText } from '../values';
import { Icon } from './Icon';                     // maps schema icon names to the app's icon set (A9 table)
import type { Row } from '../types';

export function SettingsRow({ row, highlighted, from = 'page' }: { row: Row; highlighted?: boolean; from?: 'page' | 'checkup' }) {
  const s = useSettings();
  const navigate = useNavigate();
  const cls = `lk-set-row${row.icon ? '' : ' no-icon'}${highlighted ? ' highlight' : ''}`;

  if (row.type === 'toggle') {
    const disabled = isDisabled(s, row) || !s.canEdit(row.key);
    const on = isDisabled(s, row) ? false : s.bool(row.key!);
    return (
      <button className={cls} role="switch" aria-checked={on} aria-disabled={disabled} id={`row-${row.id}`}
              onClick={() => !disabled && s.set(row.key!, !on, from)}>
        {row.icon && <Icon name={row.icon} className="lk-set-icon" />}
        <span className="lk-set-text">
          <span className="lk-set-title">{row.title}</span>
          {row.subtitle && <span className="lk-set-sub">{row.subtitle}</span>}
        </span>
        <span className="lk-switch" data-on={on} aria-hidden="true" />
      </button>
    );
  }

  if (row.type === 'choice') {
    const current = s.str(row.key!) ?? (row.default as string);
    // A choice row shows its `value` source when it has one (Pause all), otherwise the chosen option's label.
    const label = (row.value && valueText(s, row.value)) || visibleOptions(s, row).find((o) => o.value === current)?.label;
    return <LinkButton row={row} cls={cls} value={label} onClick={() => navigate(choicePath(row.id, from === 'checkup' ? checkupStep : undefined))} />;
  }

  if (row.type === 'link') {
    const to = row.to ?? '';
    if (to.startsWith('url:')) {
      const url = settingsUrl(to.slice(4));        // from the inventory
      return isApp
        ? <LinkButton row={row} cls={cls} external onClick={() => Browser.open({ url })} />
        : <a className={cls} href={url} target="_blank" rel="noopener"><LinkInner row={row} external /></a>;
    }
    const path = to.startsWith('page:') ? `/settings/${to.slice(5)}` : `/settings/screen/${to.slice(7)}`;
    return <LinkButton row={row} cls={cls} value={valueText(s, row.value)} onClick={() => navigate(path)} />;
  }

  if (row.type === 'action') return <ActionRow row={row} cls={cls} />;     // confirm dialog, then runAction (A6.22)
  if (row.type === 'info') return <InfoRow row={row} cls={cls} />;         // long-press copies (A3.3)
  return <CustomRow row={row} />;                                          // profile_card, checkup_card, study_status, study_schedule
}
```

- `LinkButton` and `LinkInner` render the icon, the title and subtitle, the value and the chevron (or the "opens outside" arrow), and give each row `id="row-<id>"` for search. A link with `style: 'destructive'` (Delete account) gets the `lk-set-action destructive` class on its title.
- `choicePath(rowId, step?)` is `/settings/choice?row=<rowId>`, or, with a step, `/settings/screen/checkup/choice?row=<rowId>&step=<n>` (B7.1). `checkupStep` comes from a `CheckupContext` the checkup provides (`useContext`, undefined elsewhere). Row ids contain dots, so they go in the query string, not the path.
- `safeUrl(url)` lets through only `https:` links (and `mailto:` for the grievance email). Use it for every link that comes from the server (apply, manage, invoice and export links), because React before 19 doesn't block `javascript:` URLs (C11).
- Deactivate and Delete are links (`screen:deactivate`, `screen:delete`) that open today's flows unchanged.
- `runAction` performs the A6.22 actions. Remove location starts the job and polls `GET /v1/me/jobs/{id}` (C11).
- **Confirmations** use the app's existing dialog component, with the schema's title, message and button (red when destructive).
- **Accessibility:**
  - switch rows are `role="switch"` with `aria-checked`, and the title and subtitle are their accessible name and description;
  - choice pages use `role="radiogroup"` with `role="radio"` and `aria-checked` options;
  - headers are `<h2>`.
- **Info rows:** a long press copies the value with `navigator.clipboard.writeText`. The version row copies "Lokips 4.2.0 (312), Android 15".

#### B5.3 Pages

`SettingsPage` renders a schema page:
- the intro, if any;
- each group with visible rows: header `<h2>`, `.lk-set-group` with the rows, and the footer;
- the title in the app's existing page header with its back button.

`ChoicePage` renders the choice row's visible options with a check on the current one. Selecting saves (with `from: 'checkup'` on the checkup's choice route, `'page'` otherwise) and stays on the page. Offline, the options are disabled when `!s.canEdit(row.key)` (A3.4).

### B6. Root page, search and routes

**Routes,** added to the app's router:

| Route | Shows |
|---|---|
| `/settings` | The root page with search |
| `/settings/:pageId` | A schema page. `?highlight=<rowId>` scrolls to that row and flashes it |
| `/settings/screen/checkup/choice?row=<rowId>&step=<n>` | A choice page opened from the Privacy Checkup; Back returns to step `n` |
| `/settings/choice?row=<rowId>` | A choice page |
| `/settings/screen/:screenId` | The B7 screens |

- On lokips.com at 960 px and wider, `/settings/*` uses the split layout (A3.5): the root list on the left, the page on the right, `/settings` opening Account.
- Android's back button goes back through these routes as it does elsewhere in the app.

**Search** (`search.ts`): the same rules as A4.

```ts
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const words = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export interface Entry { row: Row; pageId: string; breadcrumb: string; title: string; keywords: string[]; fields: string[] }

export function search(query: string, entries: Entry[]): Entry[] {
  const q = fold(query.trim());
  const qs = words(query);                 // split like the fields, so "two-step" and "wi-fi" match
  if (!qs.length) return [];
  const hit = entries.filter((e) => qs.every((w) => e.fields.some((f) => words(f).some((x) => x.startsWith(w)))));
  const rank = (e: Entry) => {
    const t = fold(e.title);
    return t.startsWith(q) ? 0 : t.includes(q) ? 1 : e.keywords.some((k) => fold(k).includes(q)) ? 2 : 3;
  };
  return hit.sort((a, b) => rank(a) - rank(b)).slice(0, 30);
}
```

- **Build the entries** from every visible row on every visible page, except custom rows, and skip a root link row when its page's own rows are already in the results (so "Drops" isn't listed twice). Fields: title, subtitle, keywords, the page title, the group header, and the option labels.
- **The breadcrumb** is the root group header and the page title ("Privacy › Drops"); for root rows, just the group header.
- **Results:** a list under the search field while there's a query. Opening one navigates to `/settings/<pageId>?highlight=<rowId>`; the page scrolls the row into view (`scrollIntoView({ block: 'center' })`) and flashes it. For a row on the root page itself (Help Centre, Version, Your reports…), clear the query instead and scroll to and flash the row in place; never open `/settings/root`.
- Track `settings_search_used` with `query_length`, `results` and `opened_row`. Never the query text.

### B7. Screens

#### B7.1 Screen notes

Every screen uses the B5 components and `api.ts`. On `401 reauth_required`, show the Confirm it's you sheet (A6.3) and retry.

| Screen | Notes |
|---|---|
| Profile card, checkup card | A3.3. The name uses the React `NameWithBadges` from the badges work |
| Confirm it's you | A sheet with `<input type="password" autocomplete="current-password">`, then `<input inputmode="numeric" autocomplete="one-time-code">`. Google and Apple accounts use the existing sign-in flows to get a fresh token |
| Change email | A6.4. `type="email"`, `autocomplete="email"` |
| Two-step | A6.5. Status and the backup codes left come from `GET /v1/me/two-step`. Show the QR as `<img src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(qrSvg)} width="200" height="200">`. **Never** insert the server's SVG with `dangerouslySetInnerHTML`, because an `<img>` can't run scripts. **Save the codes:** in the app, `LokipsSystem.pickSaveLocation` then `writeTextFile` (B7.2); on lokips.com, a `Blob` download named `Lokips backup codes.txt`. **Copy:** in the app, `LokipsSystem.copySensitive` (marked sensitive and cleared after 60 seconds); on lokips.com, `navigator.clipboard.writeText` |
| Passkeys | A6.6, B7.3 |
| Sessions, Linked sign-ins | A6.7, A6.8. Connect and Disconnect handle `reauth_required` like the other screens |
| Plan and billing | A6.14. Manage subscription: `"google"` → `LokipsSystem.openPlaySubscriptions({ productId })` in the app (on lokips.com: "You subscribed on Android. Manage it in Google Play."); `"apple"` → "You subscribed on your iPhone. Manage it there."; `"web"` → `manageUrl` (C10), after `safeUrl` |
| Verification, Download your data | A6.14, A6.15. Download calls `POST /v1/me/exports/latest/link` (confirm it's you if asked) and opens the returned `url` with `Browser.open` in the app, a new tab on lokips.com. The link needs no login, so it works outside the web view |
| Study mode rows | A6.9. Days are seven 36 px round toggle buttons (`aria-pressed`); times are `<input type="time">`, sent as `HH:mm` |
| People lists | A6.10, one component for all five lists, paging with `cursor`. Add people reuses the app's people search with multi-select |
| Muted words, Interests | A6.11, A6.12. Interests reuses today's chip component |
| Storage (app only) | A6.13, with `LokipsSystem.getCacheSize()` and `clearCache()` |
| Privacy Checkup | A6.2, a full-screen route `/settings/screen/checkup?step=<n>`, providing `CheckupContext` with the step. Its rows are `<SettingsRow from="checkup">` for the A6.2 row ids (`rowById`), except Two-step, which the checkup draws itself ("On", or "Set up" opening Two-step with a return to the same step). Choice rows open `/settings/screen/checkup/choice?row=…&step=<n>` |
| View profile as | A6.16. Renders the existing profile component fed by the `viewAs` endpoints (C8), inside a `PreviewModeContext` that the profile's buttons and links read to render disabled. Scrolling still works. The banner and Done sit on top |
| Reports, Account status, Report a problem, Grievance Officer | A6.17 to A6.20. The screenshot uses `<input type="file" accept="image/*">` and the existing private media upload. The device line comes from `App.getInfo()` (version and build) and `LokipsSystem.getDeviceInfo()` in the app, the browser's name on lokips.com |
| Open-source licences | A6.21, from `licences.json` (B7.4) |
| Open phone settings (action) | `LokipsSystem.openNotificationSettings()` |

#### B7.2 The `LokipsSystem` plugin (native, Kotlin)

A small Capacitor plugin in the app for what the web view can't do.

```kotlin
@CapacitorPlugin(name = "LokipsSystem")
class LokipsSystemPlugin : Plugin() {
    private val io = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun handleOnDestroy() { io.cancel() }

    @PluginMethod
    fun getCacheSize(call: PluginCall) {
        io.launch {
            val loader = SingletonImageLoader.get(context)
            val media = (loader.diskCache?.size ?: 0L) + dirSize(File(context.cacheDir, "WebView"))
            val chat = downloadedChatMedia().sumOf { it.length() }
            val total = dirSize(context.cacheDir) + chat
            call.resolve(JSObject().put("total", total).put("media", media).put("chat", chat)
                .put("other", (total - media - chat).coerceAtLeast(0)))
        }
    }

    @PluginMethod
    fun clearCache(call: PluginCall) {
        activity.runOnUiThread {
            bridge.webView.clearCache(true)                          // the web view's HTTP cache, on the UI thread
            io.launch {
                val loader = SingletonImageLoader.get(context)
                loader.diskCache?.clear()                            // Coil's own API, not deleting its live folder
                loader.memoryCache?.clear()
                downloadedChatMedia().forEach { it.delete() }        // received media only (below)
                call.resolve()
            }
        }
    }

    @PluginMethod
    fun openNotificationSettings(call: PluginCall) {
        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
        }
        try {
            activity.startActivity(intent)
            call.resolve()
        } catch (e: ActivityNotFoundException) {
            call.reject("unavailable")
        }
    }

    @PluginMethod
    fun openPlaySubscriptions(call: PluginCall) {
        val builder = Uri.parse("https://play.google.com/store/account/subscriptions").buildUpon()
        call.getString("productId")?.let { builder.appendQueryParameter("sku", it) }   // C10 productId
        builder.appendQueryParameter("package", context.packageName)
        try {
            activity.startActivity(Intent(Intent.ACTION_VIEW, builder.build()))
            call.resolve()
        } catch (e: ActivityNotFoundException) {
            call.reject("unavailable")
        }
    }

    @PluginMethod
    fun getDeviceInfo(call: PluginCall) {
        call.resolve(JSObject().put("model", "${Build.MANUFACTURER} ${Build.MODEL}").put("osVersion", Build.VERSION.RELEASE))
    }

    /** Copies text marked as sensitive (hidden from the clipboard preview on Android 13+), and clears it after 60 seconds. */
    private var sensitiveClipLabel: String? = null
    private var sensitiveClipUntil = 0L

    @PluginMethod
    fun copySensitive(call: PluginCall) {
        val text = call.getString("text") ?: return call.reject("missing")
        val clipboard = context.getSystemService(ClipboardManager::class.java)
        val label = "Lokips " + UUID.randomUUID()                 // a nonce: we can recognise our clip without reading it
        val clip = ClipData.newPlainText(label, text)
        if (Build.VERSION.SDK_INT >= 24) {
            val key = if (Build.VERSION.SDK_INT >= 33) ClipDescription.EXTRA_IS_SENSITIVE else "android.content.extra.IS_SENSITIVE"
            clip.description.extras = PersistableBundle().apply { putBoolean(key, true) }
        }
        clipboard.setPrimaryClip(clip)
        sensitiveClipLabel = label
        sensitiveClipUntil = SystemClock.elapsedRealtime() + 60_000
        Handler(Looper.getMainLooper()).postDelayed({ clearSensitiveClip(force = true) }, 60_000)
        call.resolve()
    }

    /** From Android 10 a background app can't touch the clipboard, so also try again when the app comes back. */
    override fun handleOnResume() { clearSensitiveClip(force = false) }

    private fun clearSensitiveClip(force: Boolean) {
        val label = sensitiveClipLabel ?: return
        if (!force && SystemClock.elapsedRealtime() < sensitiveClipUntil) return
        val clipboard = context.getSystemService(ClipboardManager::class.java)
        val ours = clipboard.primaryClipDescription?.label?.toString() == label   // the description, not the text
        if (ours) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) clipboard.clearPrimaryClip()
            else clipboard.setPrimaryClip(ClipData.newPlainText("", ""))
            sensitiveClipLabel = null
        } else if (clipboard.primaryClipDescription != null) {
            sensitiveClipLabel = null                            // something else was copied since: leave it alone
        }
    }

    /**
     * Step 1 of saving backup codes: the person picks where. Only the file name goes through the
     * picker, never the codes, so they aren't kept in the activity's saved state.
     */
    @PluginMethod
    fun pickSaveLocation(call: PluginCall) {
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("text/plain")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name") ?: "Lokips backup codes.txt")
        startActivityForResult(call, intent, "onSaveLocation")
    }

    @ActivityCallback
    private fun onSaveLocation(call: PluginCall, result: ActivityResult) {
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) return call.resolve(JSObject().put("uri", JSONObject.NULL))
        call.resolve(JSObject().put("uri", uri.toString()))
    }

    /** Step 2: writes the text to the chosen place, then forgets it. */
    @PluginMethod
    fun writeTextFile(call: PluginCall) {
        val uri = call.getString("uri")?.let(Uri::parse) ?: return call.reject("missing")
        val text = call.getString("text") ?: return call.reject("missing")
        io.launch {
            try {
                context.contentResolver.openOutputStream(uri, "wt")?.use { it.write(text.toByteArray()) }
                call.resolve(JSObject().put("saved", true))
            } catch (e: Exception) {
                call.reject("write_failed")
            }
        }
    }

    /** Downloaded media from other people only. Use the chat store from the inventory: never outgoing or unsent files. */
    private fun downloadedChatMedia(): List<File> = ChatMediaStore.downloadedReceivedFiles(context)

    private fun dirSize(f: File): Long = if (!f.exists()) 0 else f.walkTopDown().filter { it.isFile }.sumOf { it.length() }
}
```

- Register it in `MainActivity` (`registerPlugin(LokipsSystemPlugin::class.java)`), and declare its TypeScript interface in `lokipsSystem.ts` with `registerPlugin<LokipsSystemPlugin>('LokipsSystem')`.
- **`ChatMediaStore.downloadedReceivedFiles`:** the inventory finds where chat media lives. If received downloads and outgoing (possibly unsent) media share a folder, list only files the chat code marks as downloaded and received. If that can't be told apart, show Storage without the chat part and note it.
- **What clearing never touches:** the cookie store (the login), Preferences, drafts or the database.
- **Imports:** standard Android, Capacitor (`com.getcapacitor.*`, `ActivityCallback`, `ActivityResult`), `kotlinx.coroutines` and Coil 3 (`coil3.SingletonImageLoader`), all already in the app.

#### B7.3 Passkeys

- **On lokips.com:** the browser's WebAuthn. Turn the server's options (C4.4) into the browser's format with `PublicKeyCredential.parseCreationOptionsFromJSON` (falling back to manual base64url decoding where it's missing), call `navigator.credentials.create({ publicKey })`, and send `credential.toJSON()` (`RegistrationResponseJSON`) to `POST /v1/me/passkeys`. Login works the same way with `parseRequestOptionsFromJSON` and `navigator.credentials.get`.
- **In the app:** the Android web view has no WebAuthn, so add two plugin methods using Credential Manager (`androidx.credentials:credentials` and `credentials-play-services-auth`).

```kotlin
@PluginMethod
fun passkeyCreate(call: PluginCall) {
    val json = call.getString("requestJson") ?: return call.reject("missing")
    CoroutineScope(Dispatchers.Main).launch {
        try {
            val result = CredentialManager.create(activity).createCredential(activity, CreatePublicKeyCredentialRequest(json))
            call.resolve(JSObject().put("responseJson", (result as CreatePublicKeyCredentialResponse).registrationResponseJson))
        } catch (e: CreateCredentialCancellationException) {
            call.reject("cancelled")
        } catch (e: CreateCredentialException) {
            call.reject("failed")
        }
    }
}
// passkeyGet: the same with GetCredentialRequest(listOf(GetPublicKeyCredentialOption(json))), returning
// (result.credential as PublicKeyCredential).authenticationResponseJson. Cancelled → "cancelled".
```

- `responseJson` goes to `POST /v1/me/passkeys` (or `POST /v1/auth/passkey`) as is. Credential Manager needs the activity, so always call it on the main thread as above.
- The login page calls `GET /v1/auth/config` and shows "Log in with a passkey" only when `passkeys` is true.
- **Server setup** (C4.4): the server accepts the app's `android:apk-key-hash:` origin, and `assetlinks.json` on lokips.com lists the app with `get_login_creds`.

#### B7.4 Licences

- `scripts/licences.mjs` (Node, no packages) runs before the build. It reads the production dependency tree (`npm ls --omit=dev --all --json`, or the package manager's own listing) and each package's `license` field and LICENSE file. It adds the Android native libraries from a hand-kept `licences-native.json` (name, version, licence, text), and writes `public/licences.json`.
- The Licences screen loads it. lokips.com uses the same file.

### B8. Applying the settings

| Setting | Where | What |
|---|---|---|
| `media.autoplay`, `media.data_saver` | Feed and Clips video players | One helper `shouldAutoplay()`: never → false; Wi-Fi only → only when `Network.getStatus()` says `wifi` (lokips.com: when `navigator.connection?.type` isn't `cellular`); always → true, except data saver on mobile data. `navigator.connection?.saveData` counts as data saver (declared in `types.ts`) |
| `media.data_saver` | Images and video sources | On mobile data, use the smaller variant from the media contract (`srcset` or the variant list) |
| `media.upload_quality` (app) | The upload pipeline | Standard is today's processing. High on Wi-Fi: photos up to 4096 px on the long side at quality 0.9, videos up to 1080p, only on Wi-Fi |
| `media.download.*` (app) | Chat media | `shouldAutoDownload(kind)` with the same Wi-Fi rule. Not downloaded shows the bubble's download button |
| `content.default_feed` | Home | Opens on For you or Following |
| `a11y.captions` | Video players | When on and the video has a captions track, show it (`<track kind="captions" default>` or the HLS subtitles). When off, hide it |
| `a11y.transcripts` | Voice note bubbles | Shows "Transcribe", which calls the transcript endpoint (C11) and shows the text under the waveform |
| `a11y.reduce_motion` | Animations | "On" adds `lk-reduce-motion` to `<html>`; CSS treats it like `prefers-reduced-motion: reduce`. Native Drops reads `settings.a11y.reduce_motion` from the `CapacitorStorage` SharedPreferences (Preferences' native store) and skips its transition animations when it's `on` |
| `a11y.alt_text_reminder` | Post composer | Before posting a photo with no description, ask "Add a description?" with Add and Post without. Only where the composer has an alt-text field; otherwise note it in the docs |
| `display.theme` | App root | System follows `prefers-color-scheme` (and updates live when it changes); Light and Dark as today. In the Android web view, `prefers-color-scheme` follows the phone only if the app's native theme is DayNight: if the inventory finds it isn't, set the activity theme's parent to a DayNight theme (no other native change) |

Account settings that change what the server sends need nothing extra: show what the server sends. Where it sends `canReply: false` or `canReshare: false`, hide that control. The native Drops viewer already reads those flags from the drops work.

### B9. Login

- After `POST /v1/auth/login`, a `challenge: "two_step"` answer shows a code step:
  - "Enter the 6-digit code from your authenticator app." (`inputmode="numeric"`, `autocomplete="one-time-code"`);
  - "Use a backup code" switches the field to a backup code;
  - then `POST /v1/auth/login/two-step`.
- Errors and lockout texts: as A6.5.
- **Passkeys:** when `GET /v1/auth/config` says so, "Log in with a passkey" uses B7.3's get flow and `POST /v1/auth/passkey`.
- **Google and Apple sign-in** get the same code step when they answer with a two-step challenge.

### B10. Flag and entry point

- The side menu's Settings & Privacy row goes to `/settings` when `settings_v2` is on, and to today's page when it's off.
- **Fallback (A3.4):** if `GET /v1/me/settings` answers `404` or `501`, replace the route with today's settings page, remember that for the rest of the session, and track `settings_v2_fallback`. Other errors keep the new page's error state.
- **Create the store:** one `SettingsStore` per signed-in account, in a `SettingsContext.Provider` at the app root. Call `store.load()` whenever `/settings` opens.
- **On log out:** drop the store and delete the settings cache.

---

## Part C. Server contract (shared)

The apps build against this contract. Write whatever is missing on the server in `docs/settings-backend-todo.md`. Because rows only show when the server lists them as supported (C1.1), the apps can ship before every part below exists. **Never list a key or capability as supported until it's enforced everywhere C3 says.**

### C1. Settings API

#### C1.1 Read and change

```
GET /v1/me/settings
```

```json
{
  "values": {
    "privacy.private_account": false,
    "privacy.find_by_email": false,
    "drops.audience": "followers",
    "notifications.pause": "off",
    "notifications.paused_until": null,
    "study.days": [1, 2, 3, 4, 5],
    "study.from": "09:00",
    "study.to": "17:00",
    "study.manual_until": null,
    "checkup.completed_at": null,
    "checkup.card_dismissed": false
  },
  "supported": ["privacy.private_account", "privacy.find_by_email", "drops.audience", "checkup", "sessions"],
  "summaries": {
    "two_step": "off",
    "passkeys": 0,
    "sessions": 3,
    "identities": ["google"],
    "plan": "bureaucrat",
    "verification": "verified",
    "lists": { "blocked": 2, "close_friends": 12, "drops_hidden": 0, "muted": 1, "restricted": 0 },
    "muted_words": 4,
    "interests": 7,
    "account_status": "good"
  },
  "timeZone": "Asia/Kolkata"
}
```

- `values` has every account key in C1.4, for this account, with defaults filled in. Keys contain dots: clients must decode this body with a plain JSON decoder, never one that converts key case.
- `supported` lists the keys and capabilities the server enforces today: account keys from C1.4, plus these capabilities: `account_status`, `ai.reset_not_interested`, `checkup`, `contacts`, `data_export`, `email_change`, `follow_requests`, `grievance`, `identities`, `interests.catalog`, `lists.close_friends`, `lists.drops_hidden`, `lists.muted`, `lists.restricted`, `muted_words.v2`, `passkeys`, `plan`, `privacy.remove_past_locations`, `report_problem`, `reports`, `sessions`, `study`, `two_step`, `verification`, `view_as`. Also `notifications.push` and `notifications.email` (the push and email groups as a whole). **Settings that exist today are supported from day one.**
- `summaries` feeds the values on link rows (A2.3), so the root page needs one call. `account_status` is `good`, `limited` or `at_risk`.
- `timeZone`: the account's time zone for study mode and "Until 8:00 tomorrow". The apps send the phone's time zone in a `PATCH` whenever it changes (`"timeZone": "Asia/Kolkata"` next to `changes`).

```
PATCH /v1/me/settings
{ "changes": { "drops.audience": "close_friends", "messages.read_receipts": false } }
```

- Applies all changes or none. Answers `200` with the same body as `GET`.
- `400 { "error": "invalid_value", "key": "drops.audience" }` for an unknown key, a wrong type or a value not in the list. `400 not_allowed` for a combination the rules forbid (for example `drops.audience` = `everyone` on a private account).
- Last write wins per key (two phones changing different keys never clash).
- Rate limit: 60 changes a minute per account.
- Every change is written to an audit log (account, key, old value, new value, time, device). Changes to privacy keys also go to the account's security history.

#### C1.2 Keys with special handling

| Key | Rule |
|---|---|
| `notifications.pause` | The app sends `off`, `1h`, `8h` or `tomorrow`. The server stores `notifications.paused_until` (a time; `tomorrow` = 08:00 next day in `timeZone`) and answers with both. When the time passes, `pause` reads `off` |
| `study.manual_until` | A time, `"forever"`, or `null`. Start now sends one; End now sends `null`. "End now" inside a scheduled period sends `study.skip_until` = the end of that period |
| `study.days`, `study.from`, `study.to` | Days 1 (Monday) to 7, at least one. Times `HH:mm`, 24 hour, in `timeZone` |
| `checkup.completed_at` | Set by the app with `"now"`; the server stores its own time |
| `privacy.search_engines` | Ignored (reads `false`) while `privacy.private_account` is `true`, and back to its saved value when the account is public again |
| `drops.audience` | `everyone` isn't allowed on a private account. Making an account private while it's `everyone` changes it to `followers` |

#### C1.3 Defaults and moving today's settings

- **New accounts** get the defaults in C1.4.
- **Existing accounts:**
  - keys that exist today keep their values;
  - `privacy.find_by_email` and `privacy.find_by_phone` both start with today's Discoverability value;
  - `drops.audience` starts with whatever today's drops rule is (record it). If it can't be expressed, use `followers`;
  - every other new key gets its default.
- **Theme** is now a device setting (`display.theme`, scope device). Each app seeds it once from today's stored theme, so nobody's choice changes. The server's theme setting, if there is one, stays as it is for old app versions.
- **Keep today's storage** for existing settings. The settings endpoint can read and write them where they live now. Old app versions keep working with the old endpoints, and both stay in sync.

#### C1.4 The keys

Account keys (stored on the server):

| Key | Type | Values | Default (new accounts) | Exists today |
|---|---|---|---|---|
| `security.login_alerts` | toggle | true / false | true | No |
| `privacy.private_account` | toggle | true / false | false | Yes |
| `privacy.activity_status` | toggle | true / false | true | No |
| `privacy.find_by_email` | toggle | true / false | false | No |
| `privacy.find_by_phone` | toggle | true / false | false | No |
| `privacy.search_engines` | toggle | true / false | true | No |
| `privacy.location_in_posts` | toggle | true / false | false | Yes |
| `drops.audience` | choice | `everyone` / `followers` / `close_friends` | `followers` | No |
| `drops.replies` | choice | `everyone` / `following` / `off` | `everyone` | No |
| `drops.allow_reshare` | toggle | true / false | true | No |
| `drops.show_ring` | toggle | true / false | true | No |
| `messages.who` | choice | `everyone` / `following` / `no_one` | `everyone` | Yes |
| `messages.media_from_non_followers` | toggle | true / false | false | No |
| `messages.read_receipts` | toggle | true / false | true | No |
| `messages.typing_indicator` | toggle | true / false | true | No |
| `mentions.who` | choice | `everyone` / `following` / `no_one` | `everyone` | No |
| `posts.replies` | choice | `everyone` / `following` / `mentioned` | `everyone` | No |
| `posts.hide_my_counts` | toggle | true / false | false | No |
| `ai.train_on_public_posts` | toggle | true / false | false | No |
| `ai.personalised_feed` | toggle | true / false | true | No |
| `ai.contacts_sync` | toggle | true / false | false | No |
| `notifications.amount` | choice | `fewer` / `standard` / `all` | `standard` | No |
| `notifications.pause` | choice | `off` / `1h` / `8h` / `tomorrow` | `off` | No |
| `notifications.push.likes` | toggle | true / false | true | If today's Notifications tab has it (inventory) |
| `notifications.push.replies` | toggle | true / false | true | If today's Notifications tab has it (inventory) |
| `notifications.push.mentions` | toggle | true / false | true | If today's Notifications tab has it (inventory) |
| `notifications.push.drop_replies` | toggle | true / false | true | If today's Notifications tab has it (inventory) |
| `notifications.push.follows` | toggle | true / false | true | If today's Notifications tab has it (inventory) |
| `notifications.push.follow_requests` | toggle | true / false | true | If today's Notifications tab has it (inventory) |
| `notifications.push.messages` | toggle | true / false | true | If today's Notifications tab has it (inventory) |
| `notifications.push.message_requests` | toggle | true / false | true | If today's Notifications tab has it (inventory) |
| `notifications.push.reactions` | toggle | true / false | true | If today's Notifications tab has it (inventory) |
| `notifications.push.events` | toggle | true / false | true | If today's Notifications tab has it (inventory) |
| `notifications.push.lokips` | toggle | true / false | false | If today's Notifications tab has it (inventory) |
| `notifications.email.weekly` | toggle | true / false | false | If today's Notifications tab has it (inventory) |
| `notifications.email.news` | toggle | true / false | false | If today's Notifications tab has it (inventory) |
| `study.schedule_on` | toggle | true / false | false | No |
| `study.allow_close_friends` | toggle | true / false | true | No |
| `content.default_feed` | choice | `for_you` / `following` | `for_you` | No |
| `content.sensitive` | toggle | true / false | false | Yes |
| `content.hide_counts` | toggle | true / false | false | No |
| `a11y.captions` | toggle | true / false | true | No |
| `a11y.transcripts` | toggle | true / false | true | No |
| `a11y.alt_text_reminder` | toggle | true / false | false | No |
| `notifications.paused_until` | time | a time or null | null | No. Set by the server from `notifications.pause` (C1.2). Read-only for the apps. |
| `study.manual_until` | time | a time, `forever` or null | null | No. Start now / End now. |
| `study.skip_until` | time | a time or null | null | No. End now inside a scheduled period. |
| `study.days` | days | 1 (Monday) to 7, at least one | [1, 2, 3, 4, 5] | No |
| `study.from` | clock | `HH:mm` | `09:00` | No |
| `study.to` | clock | `HH:mm` | `17:00` | No |
| `checkup.completed_at` | time | a time or null (send `now`) | null | No |
| `checkup.card_dismissed` | toggle | true / false | false | No |

Device-only keys (never sent to the server):

| Key | Type | Values | Default |
|---|---|---|---|
| `media.autoplay` | choice | `always` / `wifi` / `never` | `always` |
| `media.data_saver` | toggle | true / false | false |
| `media.upload_quality` | choice | `standard` / `high` | `standard` |
| `media.download.photos` | choice | `all` / `wifi` / `never` | `all` |
| `media.download.voice` | choice | `all` / `wifi` / `never` | `all` |
| `media.download.videos` | choice | `all` / `wifi` / `never` | `wifi` |
| `media.download.files` | choice | `all` / `wifi` / `never` | `never` |
| `display.theme` | choice | `system` / `light` / `dark` | `system` |
| `a11y.reduce_motion` | choice | `system` / `on` | `system` |

`study.skip_until` and `notifications.paused_until` are server-kept companions (C1.2). They're in `values` but have no rows.

### C2. People lists

```
GET    /v1/me/lists/{list}?q=&cursor=        list = close_friends | drops_hidden | muted | restricted | blocked
PUT    /v1/me/lists/{list}/{userId}
DELETE /v1/me/lists/{list}/{userId}
```

- `GET` returns people with the same person fields as everywhere else (`id`, `name`, `handle`, `avatarUrl`, `isVerified`, `plan`) and a `cursor`. 50 per page.
- **Blocked** keeps today's endpoints if they exist; this path can wrap them.
- Limits: close friends 500, the others 10,000. Adding someone already on the list is a no-op `200`.
- **Nobody is ever notified** about being added to or removed from a list, and no other answer reveals it.

### C3. Enforcement (what each key must change on the server)

| Key | Enforced in |
|---|---|
| `privacy.private_account` | As today. Also: drops become followers-only (C1.2) |
| `privacy.activity_status` | Online and last-active are never sent about this person when off. **Both ways:** with it off, this person gets nobody's activity either |
| `privacy.find_by_email`, `privacy.find_by_phone` | People search and contact matching only match on email or phone when on |
| `privacy.search_engines` | Off (or private): the public profile page and its posts send `noindex`, are left out of the sitemap, and the server asks search engines to drop them (C11). On: as today |
| `privacy.location_in_posts` | As today |
| `drops.audience` | Who gets this person's drops in rings, the tray, the profile ring, deep links and single-drop loads. `close_friends`: only people on the list. Event drops: everyone in the event |
| `lists.drops_hidden` | People on it never get this person's drops anywhere, events included |
| `drops.replies` | Drop reply endpoint refuses (`403 replies_off` / `not_allowed`). The viewer hides the reply bar from the same flag in the drop data (`canReply: false`) |
| `drops.allow_reshare` | The reshare endpoint refuses, and drop data carries `canReshare: false` so "Add to your drop" isn't offered |
| `drops.show_ring` | Profile responses send `dropsRing: none` to others |
| `messages.who` | As today |
| `messages.media_from_non_followers` | In a pending request from someone this person doesn't follow, media messages are stored but delivered as `held: true` (no thumbnail, no file URL) until the request is accepted |
| `messages.read_receipts` | Read state isn't sent to others when off. **Both ways** |
| `messages.typing_indicator` | Typing events aren't sent to others when off. **Both ways** |
| `mentions.who` | Posting a post, reply or drop: mentions of this person by someone not allowed are saved as plain text (no link, no notification, no Messages card) |
| `posts.replies` | Set on each new post. The reply endpoint refuses people outside it, and post data carries `canReply` |
| `posts.hide_my_counts` | Like and view counts aren't sent to anyone but the author |
| `ai.train_on_public_posts` | Only posts from accounts with it on (and public) can enter AI training sets. Turning it off removes the account's posts from future training runs |
| `ai.personalised_feed` | Off: For you uses no activity signals from this account (popular and recent posts from followed topics only) |
| `notifications.amount` | The daily activity cap in Notifications v3: Fewer 2, Standard 5 (today), All no daily cap. Repeat limits and grouping still apply. Exempt types stay exempt |
| `notifications.pause`, study mode | Push is held (not sent) during the period. In-app notifications are still created. Security alerts are never held. With `study.allow_close_friends`, messages from close friends still push |
| `notifications.push.*`, `notifications.email.*` | Each type's switch, as today's switches work. Security alerts and security emails can't be turned off |
| `content.default_feed` | Returned to the apps, which open that feed |
| `content.sensitive` | As today |
| `content.hide_counts` | Counts aren't sent to this person on others' posts |
| `a11y.captions`, `a11y.transcripts` | Need captions on videos (a WebVTT `captionsUrl` or an HLS subtitles track on video media) and voice-note transcription (C11). List them as supported only once those exist |
| `a11y.alt_text_reminder` | Returned to the apps; the composer asks for alt text. List it as supported only once posts can store a description per image (`altText` on media) |
| `security.login_alerts` | C4.5 |
| `ai.contacts_sync` | Off: the server refuses contact uploads (`403 contacts_sync_off`), and the apps check it before uploading. Remove uploaded contacts also turns it off |
| `lists.muted` | Their posts and drops are left out of this person's feeds, rings and tray. They can still message and mention (their notifications still arrive). They aren't told |
| `lists.restricted` | They never get this person's activity status or read receipts. Their new replies on this person's posts are visible only to them and to the author, until the author approves. Their messages go to Requests. They aren't told |

Device-only keys (C1.4) are never sent to the server.

### C4. Security

#### C4.1 Confirm it's you

```
POST /v1/auth/reauth   { "password": "…" }  or  { "provider": "google", "idToken": "…" }
                       then, with two-step on: { "totp": "123456" } or { "backupCode": "…" }
```

- With two-step on, the password **and** the Google or Apple `idToken` answer `200 { "challenge": "two_step" }`, and a second call with `totp` or `backupCode` completes it. Otherwise they answer `200 { "confirmed": true }`.
- Success marks the current session as confirmed for 10 minutes.
- These endpoints answer `401 { "error": "reauth_required" }` without it, and the apps show A6.3 and retry:
  - email change;
  - two-step setup, turning it off, and new backup codes;
  - adding passkeys (the gate is `POST /v1/me/passkeys/options`, so the system sheet is never shown for nothing) and removing them;
  - connecting and disconnecting linked sign-ins;
  - the data export download link.
- Account deletion keeps today's checks.
- 5 wrong tries lock re-authentication for 15 minutes (`429`).

#### C4.2 Two-step verification (authenticator app, TOTP)

```
GET    /v1/me/two-step           → { "enabled": true, "enabledAt": "…", "backupCodesLeft": 8 }
POST   /v1/me/two-step/setup     → { "secret": "JBSW…", "otpauthUrl": "otpauth://totp/Lokips:@bapu?secret=…&issuer=Lokips", "qrSvg": "<svg…>" }
POST   /v1/me/two-step/confirm   { "code": "123456" } → { "backupCodes": ["a1b2-c3d4", …] }   (10 codes)
POST   /v1/me/two-step/backup-codes → new codes, old ones stop working
DELETE /v1/me/two-step
```

- Standard TOTP: 30-second steps, 6 digits, one step of drift allowed.
- Secrets are encrypted at rest. Backup codes are stored hashed, each works once.
- **Login:**
  - with it on, every login path (`POST /v1/auth/login`, Google and Apple sign-in) answers `{ "challenge": "two_step", "challengeId": "…" }` instead of signing in, and `POST /v1/auth/login/two-step { "challengeId", "code" | "backupCode" }` completes it;
  - passkey login doesn't need a code;
  - **old app versions** that can't show the code step get `426 { "error": "update_required", "message": "Update Lokips to log in." }` for accounts with two-step on;
  - 5 wrong codes end a challenge, and 10 wrong codes in an hour across challenges lock two-step logins for that account for an hour and email it.
- Turning it on or off emails the account and logs a security event.

#### C4.3 Change email

```
POST /v1/me/email-change          { "newEmail": "…" }   → sends a 6-digit code to the new address (valid 15 minutes)
POST /v1/me/email-change/confirm  { "code": "123456" }
```

- `409 email_taken` if another account uses it. 5 wrong codes cancel the change.
- After the change, the old address gets an email with a "Secure my account" link. It resets the password, logs out every session and reverts the email for 7 days after the change.

#### C4.4 Passkeys (WebAuthn)

```
POST   /v1/me/passkeys/options        → registration options (challenge, rp id lokips.com, user handle)
POST   /v1/me/passkeys                RegistrationResponseJSON   → { id, name, createdAt }
GET    /v1/me/passkeys                → [{ "id", "name", "createdAt", "lastUsedAt" }]
DELETE /v1/me/passkeys/{id}
POST   /v1/auth/passkey/options  and  POST /v1/auth/passkey   (login)
GET    /v1/auth/config                → { "passkeys": true }   (public, so the login screen knows)
```

- Relying party: `lokips.com`.
- **Formats:** options use the standard WebAuthn JSON (`PublicKeyCredentialCreationOptionsJSON`, base64url fields, `user.id`). The registration body is the standard `RegistrationResponseJSON` (what `credential.toJSON()` gives in a browser), and the login body is `AuthenticationResponseJSON`.
- **Accepted origins:** `https://lokips.com`, and the Android app's `android:apk-key-hash:<hash>` origin.
- The apps need their associated domains set up:
  - **iOS:** `webcredentials:lokips.com` in the entitlements, and `apple-app-site-association` on lokips.com;
  - **Android:** `assetlinks.json` on lokips.com with the app's signing certificate and the `delegate_permission/common.get_login_creds` relation.
- Removing the last way to log in isn't allowed (C4.6).

#### C4.5 Sessions and login alerts

```
GET    /v1/me/sessions          → [{ "id", "current": true, "device": "iPhone 15", "app": "Lokips for iOS", "place": "Mumbai, India", "lastActiveAt" }]
DELETE /v1/me/sessions/{id}
POST   /v1/me/sessions/revoke-others
```

- A revoked session is signed out on its next request, and its push token is removed.
- `place` is approximate (city and country from the IP address). Raw IP addresses are never returned.
- **Login alerts** (`security.login_alerts`): a login from a device not seen in 90 days emails the account (device, approximate place, time, and a "This wasn't me" link to secure the account).

#### C4.6 Linked sign-ins

```
GET    /v1/me/identities                → [{ "provider": "google", "email": "…" }]
POST   /v1/me/identities/{provider}     { "idToken": "…" }
DELETE /v1/me/identities/{provider}     → 409 last_sign_in_method if nothing else would remain
```

### C5. Download your data

```
POST /v1/me/exports          → { "id", "status": "preparing" }     (429 if one was requested in the last 24 hours)
GET  /v1/me/exports/latest   → { "status": "none" | "preparing" | "ready" | "expired", "readyAt", "expiresAt", "emailMasked" }
POST /v1/me/exports/latest/link → { "url", "expiresAt" }   a signed storage URL valid 10 minutes, needing no login (needs C4.1)
```

- Built by a background job: a ZIP with JSON per data type and media, plus an `index.html` that shows it readably.
- The finished file is kept for 7 days, then deleted. Email when ready.

### C6. Muted words v2

```
GET    /v1/me/muted-words      → [{ "id", "text", "expiresAt": null, "scope": ["posts"] }]
POST   /v1/me/muted-words      { "text", "duration": "forever" | "24h" | "7d" | "30d", "scope": ["posts", "message_requests"] }
PATCH  /v1/me/muted-words/{id}   { "duration"?, "scope"? }   (the text can't be edited)
DELETE /v1/me/muted-words/{id}
```

- Today's muted words become `forever` with scope `posts`.
- Matching is whole-word and case-insensitive, and includes `#text`.
- Expired words are removed by a daily job. At most 200 words.

### C7. Interests catalog

`GET /v1/interests` → `[{ "id": "careers", "title": "Careers and exams", "topics": [{ "id": "upsc", "title": "UPSC" }, …] }]`. The chosen topics keep today's storage. Make the catalog global, not only Indian topics.

### C8. View profile as

`GET /v1/users/me/profile?viewAs=public|follower` returns the profile exactly as that viewer would get it, built by the same code that serves real viewers, so the preview can't drift from reality. The profile's posts, drops ring and lists endpoints take the same `viewAs` parameter, for the account's own profile only.

### C9. Safety and support

| Endpoint | Returns |
|---|---|
| `GET /v1/me/reports` | The account's reports from the last 90 days: `{ id, target: "drop" \| "post" \| "account" \| "message", targetLabel: "Drop by @quotes", reason, createdAt, status: "received" \| "in_review" \| "action_taken" \| "no_violation", updatedAt, outcome }`. From the drop reports work and any other report types. Never other people's media |
| `GET /v1/me/account-status` | `{ standing, explanation, items: [{ id, kind: "warning" \| "removed_content" \| "feature_limit", rule, createdAt, contentPreview, appeal: { state: "available" \| "pending" \| "decided", until, reviewDays, result } }] }` |
| `POST /v1/me/account-status/{id}/appeal` | `{ text }`, up to 1000 characters. Goes to the moderation queue in the admin portal |
| `POST /v1/support/problems` | `{ category, description, screenshotKey, appVersion, platform, osVersion, device }` → `{ reference: "LKP-48213" }`. Creates a ticket in the existing Support panel. The screenshot uses the existing private media upload |
| `GET /v1/legal/grievance-officer` | `{ name, designation, email, address, acknowledgeHours, resolveDays }`, from config so legal can update it without an app release |

### C10. Plan and verification

| Endpoint | Returns |
|---|---|
| `GET /v1/me/subscription` | `{ plan, status: "active" \| "ending" \| "none", renewsAt, endsAt, store: "apple" \| "google" \| "web" \| null, productId, manageUrl (web only), invoices: [...] (web only) }` |
| `GET /v1/me/verification` | `{ state: "verified" \| "not_verified" \| "in_review", since, applyUrl }` |

### C11. Actions

The apps only open server-given links (`applyUrl`, `manageUrl`, invoice links, the export link) when they're `https`, and the grievance email as `mailto:`. Anything else is ignored.

| Endpoint | Does |
|---|---|
| `POST /v1/me/posts/remove-location` | Starts a background job that clears location from every post of this account. Returns `{ "jobId" }` |
| `GET /v1/me/jobs/{jobId}` | `{ "status": "running" \| "done" \| "failed", "count" }`. The apps poll every 2 seconds, for at most 2 minutes, then say "We'll finish this in the background." |
| `DELETE /v1/me/feed/not-interested` | Clears "Not interested" signals |
| `DELETE /v1/me/contacts` | Deletes uploaded contacts and the matches made from them, and sets `ai.contacts_sync` to off |
| `POST /v1/messages/{id}/transcript` | Voice notes only, for people in the conversation. Returns `{ text, language }`, made once and kept with the message (deleted with it) |
| Search engine removal | When `privacy.search_engines` turns off or the account turns private: `noindex` at once, the profile is left out of the sitemap, and it's submitted for removal where the search engine offers an API |

---

## Part D. Tracking and flags (shared)

### D1. Tracking v3 additions

| Event | Side | When | Properties |
|---|---|---|---|
| `settings_opened` (new) | client | The root page opens | `source`: `side_menu` / `profile` / `deep_link` / other existing values |
| `settings_page_viewed` (new) | client | A page or screen opens | `page` (schema id, for example `drops`, `screen:sessions`) |
| `settings_search_used` (new) | client | A search result is opened, or the field is cleared after typing | `query_length`, `results`, `opened_row` (row id or null). **Never the query text** |
| `setting_changed` (new) | client | A switch or choice is saved | `key`, `value` (only for switches and choices, which are never free text), `from`: `page` / `checkup` |
| `setting_save_failed` (new) | client | The server refuses a change | `key`, `error` |
| `settings_v2_fallback` (new) | client | The settings endpoint isn't there (`404`/`501`) and today's screen opens instead (A3.4) | `status` |
| `privacy_checkup_started` / `privacy_checkup_completed` (new) | client | Start / Done | `from`: `card` / `row` |
| `privacy_checkup_card_dismissed` (new) | client | The card's x | none |
| `two_step_enabled`, `two_step_disabled`, `email_changed`, `session_revoked`, `passkey_added`, `passkey_removed`, `data_export_requested` (new) | server | When they happen | `method` where useful. No codes, emails or device names |
| `problem_reported` (new) | server | A problem report is saved | `category`, `has_screenshot` |
| `appeal_submitted` (new) | server | An appeal is saved | `kind` |

- Device-only settings still send `setting_changed` (with `scope: device`) so their use is known.
- No names, handles, emails, typed text or list members in any event.

### D2. Flags

| Flag | Default | Controls |
|---|---|---|
| `settings_v2` | On for staff, then everyone | The new Settings & Privacy (all of Part A). Off shows today's tabbed screen, unchanged |

- Everything else is controlled by the server's `supported` list (C1.1), not by flags, so a feature appears when its backend is ready.
- **Rollout:** staff (`is_internal`) first, then 10%, then everyone. Watch `setting_save_failed`, crash rate and support tickets about settings at each step.
- Keep the old screen's code until `settings_v2` has been on for everyone for two releases, then remove it in a separate change.

---

## Part E. Tests (Android and lokips.com)

Use staging accounts: A (public, no phone), B (private), C (a follower of A), D (not following A), and a server where you can switch entries in `supported` on and off.

1. **Schema:**
   - a unit test imports `lokips-settings-schema.json` and checks that every `page:` link exists and every choice default is one of its options;
   - the file is byte-identical to the one shipped with this spec (and to the iOS copy).
2. **Visibility (A1.6):**
   - with `supported` empty, only device rows and the always-available rows show (Help Centre, Terms, Privacy Policy, Version, Contact support, the existing flows), and empty groups and pages are hidden;
   - adding `sessions` shows "Where you're logged in";
   - without `email_change`, the Account page shows the email as an info row with today's text; with it, the Email row opens Change email;
   - removing `privacy.activity_status` hides that row;
   - Cookie Policy shows on lokips.com only;
   - Storage, Upload quality, chat auto-download and Open phone settings show in the app only.
3. **Layout:** every page matches the preview and A3 in light and dark mode, at 100% and 200% font size, on a small phone (360 dp wide), and on lokips.com both narrow and at 960 px and wider (split layout).
4. **Saving:**
   - each switch and choice saves at once, and survives an app restart, the iPhone app and lokips.com;
   - with the server refusing (force `400`), the value switches back with "Couldn't save. Try again.";
   - two quick changes to different switches both stick, even when the first answer arrives after the second change;
   - Study mode Start now, the schedule, and the Privacy Checkup's Done and dismiss all save (they use C1.4's extra keys);
   - offline, the banner shows, account switches are disabled, and device settings still change.
5. **Defaults:** a new account shows the C1.4 defaults (for example Find me by email and phone off, AI training off, Media in message requests off).
6. **Moved settings:**
   - A's old Discoverability value appears on both Find me rows;
   - today's private account, who can message you, location, sensitive content, theme, interests, muted words and notification switches show the same values as before;
   - their old page (with the flag off) agrees.
7. **Rules:**
   - turning on Private account turns Show my profile in search engines off and disables it (with the footer), and changes "Who can see your drops" from Everyone to Followers;
   - Everyone isn't offered while private;
   - turning private off brings search engines back to its saved value.
8. **Search:**
   - "read rec" finds Read receipts under "Privacy › Messages";
   - "2fa" finds Two-step verification;
   - "dark" finds Theme;
   - opening a result scrolls to the row and flashes it;
   - a switch result never toggles from the results list;
   - no results shows the A4 text;
   - `settings_search_used` carries no query text.
9. **Enforcement, end to end** (with the server's support switched on):
   - **Drops:**
     - A sets drops to Close friends with C on the list, so C sees A's drop and D doesn't;
     - A hides drops from C, so C doesn't see them, even in an event;
     - with drop replies Off, the reply bar is gone for C;
     - with resharing off, "Add to your drop" isn't offered.
   - **Messages:**
     - read receipts off on A: C doesn't see A's "Seen", and A doesn't see C's;
     - typing indicator: the same, both ways;
     - activity status: the same, both ways;
     - D (not followed) sends A a file: it stays hidden in the request until A accepts.
   - **Mentions:** set to "People you follow". D mentions A: plain text, no notification.
   - **Posts and counts:**
     - with replies limited to people A follows, D can't reply;
     - with A's counts hidden, C sees no counts on A's posts;
     - with Hide counts on for A, A sees none on others' posts.
   - **Lists:** muted: C's posts and drops are gone from A's feed and tray. Restricted: C can't see A's activity status, and C's new replies wait for approval.
   - **Search engines:** with "Show my profile in search engines" off, A's public profile page sends `noindex` and isn't in the sitemap.
10. **Notifications:**
    - "Fewer" caps activity pushes at 2 a day;
    - "Pause all for 1 hour" holds pushes, and the row reads "Until 14:30" (its time) until it ends, then "Off";
    - the study schedule holds pushes in its hours, close friends' messages come through when allowed, and security alerts always come through;
    - each push switch stops its type;
    - "Open phone settings" opens Lokips's notification settings in Android Settings.
11. **Security:**
    - **Change email:** it needs the password, then the code, and the old address gets the notice.
    - **Two-step:** set up with a real authenticator app; logging in again (with the password, and with Google or Apple) asks for the code; a backup code works once; "Get new codes" needs the password and stops the old ones; turning it off needs the password; 10 wrong codes lock two-step logins for an hour; an old app version gets the "Update Lokips to log in." answer.
    - **Copying codes:** the copied key and codes are gone from the clipboard 60 seconds after copying, or as soon as the app is opened again after that, and never reach another device.
    - **Sessions:** another phone appears with an approximate place; "Log out" signs it out on its next request.
    - **Login alerts** email on a new device.
    - **Linked sign-ins:** the last way to sign in can't be removed.
    - **Passkeys:** add one, log in with it, remove it, in the app (Credential Manager) and on lokips.com (WebAuthn).
    - **No leaks:** none of the two-step secret, codes or passwords appear in logs, analytics, `localStorage` or Preferences.
    - **QR code:** it renders through `<img>`. A test SVG containing a script never runs it.
12. **Plan, verification and data:**
    - **Manage subscription** opens Google Play's subscriptions page for a Play plan, and shows the right text for iPhone and web plans.
    - **Download your data:** the request shows Preparing, then Ready with the email, and Download asks for the password, then opens a link that works outside the app.
13. **Safety and support:**
    - a drop report from the drops work shows in Your reports with its status;
    - account status shows a test warning and an appeal can be sent;
    - Report a problem creates a ticket in the Support panel with the reference shown;
    - the Grievance Officer details come from the server.
14. **Privacy Checkup:**
    - the four steps save as you go;
    - a choice row opens its choice page inside the checkup, and Back returns to the same step; "Set up" opens two-step and comes back;
    - Done hides the card and marks the row Done;
    - x keeps changes without marking it done;
    - unsupported rows are left out.
15. **Device settings:**
    - **Autoplay and data:** autoplay Wi-Fi only on mobile data doesn't autoplay feed videos; data saver loads the smaller variants; Android's Data Saver (`saveData`) acts as data saver.
    - **Chat downloads:** Files Never shows a download button.
    - **Upload quality:** High on Wi-Fi uploads a 4096 px photo on Wi-Fi and the standard size on mobile data.
    - **Storage:** shows a size, and Clear cache empties the web view and image caches without logging out or losing drafts.
    - **Display:** Theme System follows the phone, and switches live when the phone changes.
    - **Reduce motion:** On also stops the native Drops viewer's transitions.
16. **View profile as:** the public view of B (private) shows only what a stranger sees (profile, posts, drops ring and lists), scrolling works, and no button or link does anything.
17. **Flag off:** today's tabbed screen, unchanged. **Server not ready:** with the flag on and the settings endpoint answering `404`, today's screen opens (never the error page). With it on, Deactivate account and Delete account open today's flows, step for step, and nothing from the inventory is missing.
18. **Accessibility:**
    - TalkBack reads each switch with its subtitle and state;
    - headers are headings;
    - choice options read "selected";
    - everything on lokips.com works with the keyboard alone, with a visible focus ring;
    - Reduce motion stops the highlight fade;
    - every tap target is at least 44 × 44.
19. **Back button:** Android's back goes back one settings page at a time, closes sheets first, and never skips past a sheet that's asking to discard.

Lokips · Lenn Chartered Private Limited
