# Settings & Privacy inventory (handoff item 1, task 1)

28 Oct 2026. Spec, schema and preview: `docs/specs/01_Settings_and_Privacy/` (copied unchanged from the
27 Oct handoff. Use `lokips-settings-schema.json` exactly as it is, never regenerated).

> **Update, 31 Oct:** the owner asked for the page to be built from the design image, so work went on past
> task 1 in Compose (the Part B React plan was not used). What was built and what is hidden is in
> `handoff-2026-10-27.md` §"Item 1: the page". The inventory below is still accurate for today's rows.

## Result: stopped at task 1 (28 Oct)

- **Settings is a native Compose screen, not a web view.** The Android app is all Kotlin/Compose. It has no
  Capacitor and no WebView anywhere in `app/src/main`. Settings is `ui/feature/settings/SettingsScreen.kt`,
  the `SettingsRoute(section)` destination in `MainScaffold`'s NavHost.
- The spec says: *"If on Android it's a native screen, stop and tell Bapu; a Compose version needs its own
  file."* Its Part B is all React/Capacitor (`src/settings/`, `settings.css`, the `LokipsSystem` plugin,
  `@capacitor/*`). So nothing from Part B was built.
- `FeatureFlags.Flag.SETTINGS_V2` exists (`core/common/FeatureFlags.kt`) but gates nothing yet. Today's
  page is unchanged.
- **The backend has moved since the handoff.** `GET`/`PATCH /me/settings` is live
  (`backend/src/routes/me.routes.ts:180`), and `supported` now lists 29 keys and 19 features
  (`backend/src/lib/settings.ts:106`), not 4. START_HERE §4.3 is stale on this. The keys held back on
  purpose, with reasons, are listed under `UNSUPPORTED` in that file.

## Today's rows

"Device only" means the value is in SharedPreferences `lokips_settings`, the server never sees it, and **no
code outside the settings screen reads it**, so the switch does nothing today.

| Tab › row | Storage / endpoint | Goes to (A2.2) / schema key | Server `supported`? |
|---|---|---|---|
| Account › Username | read-only, session user | Account profile card | – |
| Account › Display Name | `PATCH /users/me {name}` | Account (flow kept) | – |
| Account › Email | read-only ("cannot be changed") | Account + A6.4 change flow | `email_change` yes |
| Account › Phone (+ Verify) | session user, verify flow | Account (flow kept) | – |
| Account › Password | `ChangePasswordDialog` → `AuthRepository.changePassword` | Account (flow kept) | – |
| Account › Deactivate / Delete | `UserRepository.deactivateAccount` / `scheduleAccountDeletion`, 31-day grace | Account › Deactivate or delete | – |
| Privacy › Private account | `PATCH /users/me {isPrivate}` | `privacy.private_account` | yes |
| Privacy › Who can message you | `PATCH /users/me {whoCanMessage}`: `everyone`, `following` (people you follow), `followers`. **Hidden while the account is private** | `messages.who` | yes |
| Privacy › Discoverability | device only, default on | `privacy.find_by_email` + `privacy.find_by_phone` | no (no contact matching) |
| Privacy › Show location in posts | device only, default off. The composer's own "Add location" dialog doesn't read it | `privacy.location_in_posts` | no |
| Notifications › Push notifications | device only | `notifications.push` (page) / `notifications.pause` | yes |
| Notifications › Email notifications | device only | `notifications.email` (page) | page yes, `email.*` keys no |
| Notifications › Likes / Replies / New followers / Mentions / Direct messages | device only, all default on | `notifications.push.likes` / `.replies` / `.follows` / `.mentions` / `.messages` | yes |
| Content › Your Interests | `PATCH /users/me {interests}` (full set) | Feed and interests › Interests | `interests.catalog` yes |
| Content › Sensitive content | device only, default off | `content.*` | no |
| Content › Muted words | device only (`lokips_muted_words`), applied on the client by `FeedViewModel` | Content and media › Muted words | `muted_words.v2` yes (needs a one-time upload of the device list) |
| Blocked › Blocked accounts / Muted accounts | `BlockRepository.blocked()/muted()/unblock/unmute` | Blocked and muted | `lists.muted` yes |
| About › Version | hard-coded `"1.0.0 (Beta)"` | About › Version (should read `BuildConfig.VERSION_NAME`) | – |
| About › Terms / Privacy Policy / Community Guidelines | `LegalLinks`: `https://about.lokips.com/terms`, `/privacy`, `/guidelines` | About | – |
| About › Help Centre / Contact Support | in-app routes | Safety and support | – |
| About › Log out @username | `onLogout` | **not in A2.2 or the schema: for Bapu to place** | – |

**Consequence for C1.3 ("today's switches keep their keys and values"):** the notification, discoverability,
location and sensitive-content values exist only on each device, so the server can't carry them over. Either
the app uploads them once when v2 first opens, or those keys start at their C1.4 defaults. Bapu to decide.

## Other facts the spec asks for

- **Drops visibility rule today** (`backend/src/lib/dropRules.ts:42`, `canSeeAuthorDrops`). Blocked either
  way: hidden. On the author's `drops_hidden` list: hidden. `drops.audience = close_friends`: close friends
  only. `everyone` on a public account: everyone. Otherwise: followers only. `drops.audience` already
  exists on the server, so C1.3 needs no migration for it.
- **Router.** Compose Navigation with type-safe routes. Today's page is `SettingsRoute(section: String? = null)`.
  `section = "notifications"` opens from the Notifications screen and `"blocked"` from the blocked-account
  path. A v2 route would be a new destination, so there's nothing to clash with.
- **Side menu.** `ui/app/NavDrawer.kt:164`, "Settings & Privacy" → `onNavigate(SettingsRoute())`.
- **Theme.** It isn't on the settings page. The drawer toggle writes `ThemeMode` (prefs `lokips_ui`, key
  `dark`; absent means follow the system), and it's read at `MainActivity.kt:52`. `LocalSettingsStore.theme`
  (`lokips_settings`/`theme`) is dead: nothing reads it. Seed `display.theme` from `ThemeMode`.
- **Activity theme** is `android:Theme.Material.Light.NoActionBar`, not DayNight. Compose's `LokipsTheme`
  does dark mode itself, so B8's "parent must be DayNight" only affects system dialogs.
- **Icons.** `androidx.compose.material.icons` (Outlined/Filled) and `ui/components/LokipsIcons.kt`.
- **Capacitor plugins.** None; there's no Capacitor. B7.2's `LokipsSystem` plugin is moot, because native
  code can call the system directly.

## What a Compose version of the spec has to settle

Part A (product), C (server) and D (flag, analytics) carry over as written. Part B needs a native
equivalent of:
- B3: one settings store per account. START_HERE §4.1 says to provide it with a `CompositionLocal` above
  the NavHost, never inside the first page.
- B4: the visibility and disabled rules.
- B5: rows and pages in Compose, with tokens from `LokipsTheme`.
- B6: root search over the schema's keywords.
- B7: each screen.
- B8: the apply points: video autoplay and captions, Coil data saver, upload quality, reduce motion (the
  Drops viewer).
- B9: the login two-step step.
- B10: the drawer entry and the 404/501 fallback to today's `SettingsRoute`.

Android has no analytics tracker, so the D1 events need one first.
