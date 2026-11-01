# Backend todos — handoff item 1 (Settings & Privacy v2)

30 Oct 2026. Written while building Android's settings data layer against the live routes.

**The headline is that there is almost nothing to do.** START_HERE §4.3 and §5 say the backend
lists only 4 settings and that most of Part C is unbuilt. That is stale: `supportedList()`
(`backend/src/lib/settings.ts:106`) now returns **29 keys + 19 features**, and every screen in the
"supported subset" has a live endpoint. Item 1 needs no backend work to ship.

What follows is the drift between Part C as written and the routes as they are. Most of it is the
spec being ahead of the server, which the client handles — but each one is a place where a reader
of Part C would build the wrong thing.

## 1. `/me/lists/:list` refuses two of its five lists

C2 and A6.10 describe one route for all five people lists.
`ListParam` (`me.routes.ts:154`) accepts only `close_friends`, `drops_hidden`, `restricted`.
`muted` and `blocked` — the two the UI actually renders — answer 400 there and live on the older
`GET /mutes` and `GET /blocks`, whose rows are `{ id, name, username, avatar }` rather than
`{ id, name, handle, avatarUrl }`.

`summaries.lists` does report counts for all five, so the rows' values are fine; it is only the
list screens that need two code paths. Either widen `ListParam` and serve `muted`/`blocked` in the
`{ people, cursor }` shape, or confirm the split is permanent so the client stops treating it as
temporary.

## 2. `/me/two-step/setup` sends no `qrSvg` (done 2 Nov)

**Resolved:** the route now also answers `qrModules` (a square grid, one string of `0`/`1` per row, no quiet zone) and `qrSvg`. Android draws the modules on a `Canvas` (`SettingsV2Qr.kt`); the history below is why it did not before.

B7.1 says to render the server's `qrSvg`; `twoStep.beginSetup` returns `{ secret, otpauthUrl }`.
iOS models the field, never receives it, and draws the code locally with CoreImage.

**Android has no QR generator**, and adding ZXing is a new dependency the owner has not approved.
So the setup screen shows the key in groups of four with Copy, plus a primary "Add to your
authenticator app" that fires `ACTION_VIEW` on the `otpauth://` URL — which Google Authenticator,
Authy and 1Password all register for. On the device that holds the secret that is arguably better
than a QR, since there is no camera and no second device involved.

If `qrSvg` is ever added, both clients can drop their local drawing.

## 3. Naming drift that will bite a reader of Part C

None of these are bugs; they are places the spec and the route disagree, and the client follows the
route.

| Part C | The route |
|---|---|
| `POST /me/two-step/enable` | `POST /me/two-step/confirm` (and it is deliberately **not** reauth-gated — the setup's reauth covers typing the code) |
| `/me/exports/latest` has a `state` | the field is `status`, and `failed` / `expired` / ready-but-past-expiry all fold into `"none"`, so there are three cases, not A6.15's four |
| `/me/verification` has `verifiedAt` | the field is `since` |
| a muted word carries its `duration` | `duration` is write-only; the answer carries an absolute `expiresAt`, so "6 days left" is computed client-side |
| `/me/sessions` has a `place` | nothing sends it, so A6.7's "Mumbai, India" line renders nothing |
| responses are enveloped | `/me/sessions`, `/me/muted-words` and `/me/reports` each answer a **bare array** |
| timestamps are epoch millis | these routes serialise through their own `iso()` helper, so they are **ISO strings** — unlike the rest of `/api/v1`. Worth deciding whether that is intentional, because it is the only place in the API where a client needs a second date parser |

## 4. `viewAs` is honoured on one endpoint, not three

C8 says the posts, drops-ring and lists endpoints all take `viewAs`. In practice `ViewAsQuery` is
used only by `GET /users/me/profile` (`users.routes.ts:437`), which answers a bare user with
`isLocked` and `dropsRing`.

So A6.16's "everything shown comes from the server's own view" is true of the ring alone today. iOS
already took the honest route — a read-only preview of what that one endpoint returns, plus a "What
they can see" group — and Android will mirror it. Widening `viewAs` to posts and lists would let
both clients show a real profile instead.

## 5. Features held back that gate whole screens

From `settings.ts`'s own `UNSUPPORTED` comment, so this is a product list rather than a bug list.
Each one keeps its rows from rendering at all, which is why Android is not building its screen yet:

| Feature | What turns it on |
|---|---|
| `study` (+ `study.*`) | **Done 2 Nov**: the server holds pushes (`pushAllowedBySettings`) and lists `study`; Android draws the status and schedule rows (`SettingsV2Study.kt`) |
| `identities` | **Done 2 Nov**: `GET /me/identities`, `POST /me/identities/google`, `DELETE /me/identities/:provider`; Android lists, disconnects, and connects Google when built with `GOOGLE_WEB_CLIENT_ID` |
| `lists.restricted` | a definition of what restricting *does*. The endpoint already accepts the list |
| `contacts` / `ai.contacts_sync` | contact upload and matching. Android also has no upload flow, so A6.22 keeps the rows hidden regardless |
| `passkeys` | `PASSKEYS_ENABLED`, plus `androidx.credentials` (in) + Digital Asset Links on lokips.com (`assetlinks.json`, `delegate_permission/common.get_login_creds`, one entry per signing cert) and the server accepting `android:apk-key-hash:<hash>` as an origin. The login screen's "Log in with a passkey" is built (2 Nov) |
| `grievance` | `GRIEVANCE_OFFICER_NAME` and `_EMAIL` being configured. The screen must then read `GET /legal/grievance-officer`, never hard-code the officer |
| `content.default_feed` | the key, **and** a For You / Following split on Android — there is one feed stream today, so the row would have nothing to switch |
| `a11y.alt_text_reminder`, `a11y.transcripts` | the keys, plus an alt-text field in the composer and a transcript endpoint the client consumes |

## 6. One client-side gap worth knowing about

`privacy.private_account` and `messages.who` are writable from **both** settings screens through
different endpoints (`PATCH /users/me` and `PATCH /me/settings`) into the same `users` columns. The
values stay consistent, but `SessionManager.user` goes stale after a v2 write, so the client has to
`refreshMe()` after a PATCH touching either key. Not a server change — recorded so nobody
"simplifies" it away.
