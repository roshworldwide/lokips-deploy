# Backend API — `backend/`

**Last verified:** 2026-09-27 · Fastify 4 + **PostgreSQL** + Zod + JWT

The single API behind all four clients. ~120 files / ~24k lines, 31 route
modules, 72 tables. Listens on **:4000**, everything under **`/api/v1`**.

## ⚠️ It is Postgres, not SQLite

The root `README.md` says "Fastify + SQLite" and claims the Supabase migration
was reverted. **That is wrong and it is the most expensive mistake you can make
here.** `backend/src/db.ts:1` — *"Postgres data layer (Supabase-compatible).
Ported from better-sqlite3."* `DATABASE_URL` is required or the process exits
(`env.ts:26`). `better-sqlite3` is not a dependency; `pg` is. There is no
`schema.sql` — it's `schema.pg.sql`.

### The async facade — the #1 silent bug source

To avoid rewriting ~429 call sites, `db.ts` keeps the old synchronous
better-sqlite3 *shape* — `getDb().prepare(sql).get()/.all()/.run()` and
`db.transaction(fn)()` — but **every method is now async**. The porting rule was
"just add `await`".

```ts
const row = await db.prepare('SELECT …').get(id);   // correct
const row = db.prepare('SELECT …').get(id);         // compiles, returns a Promise
```

A missing `await` gives you a truthy `Promise`, so `if (row)` passes and the
failure surfaces somewhere unrelated. **Always `await` a db call.** Two pieces of
machinery make this work: `toPg()` rewrites `?` placeholders to `$1..$n`, and an
`AsyncLocalStorage` carries the active transaction client so a plain
`getDb().prepare(...)` inside a `db.transaction(...)` body lands on the
transaction connection automatically.

`pg` type parser note: int8/bigint is parsed to a JS **number**, because this
codebase stores epoch-millis and all counts as integers under 2^53. Without it,
every `COUNT(*)` and `*_at` column would come back as a string.

## Run it

```bash
cd backend
npm install
cp .env.example .env    # JWT_SECRET + DATABASE_URL required; both >=32 chars where noted
npm run dev             # tsx watch on :4000
npm test                # Vitest — needs a real Postgres, see Tests
npm run seed            # dev fixtures — NEVER against production
```

`npm run build` compiles with tsc **and copies `schema.pg.sql` into `dist/`** —
if you rename or add a `.sql` file, update that script or production boots
without a schema.

## Server setup — `src/server.ts` (453 lines)

Plugins: `@fastify/helmet` (HSTS 2 years + preload; CSP deliberately **off** —
it's a JSON API), `cors` (allowlist from `CORS_ORIGIN`), `rate-limit` (200
req/min per IP, loopback exempt), `jwt`, `multipart` (50 MB, max 4 files),
`static` (`/uploads` with a sandbox CSP).

Global hooks worth knowing:
- Production rejects plain HTTP with 403 (`:158`), `trustProxy` = 1 hop
- `MAINTENANCE_MODE` short-circuits everything but `/health` (`:172`)
- An `onSend` hook rewrites direct S3 URLs to `/api/v1/media/<key>` (`:226`) —
  which is why you won't find that rewrite in the serializers
- Log redaction strips authorization headers, cookies, passwords, OTPs, tokens

**Background jobs run in-process via `setInterval`** — there is no external
scheduler. Account lifecycle (hourly), campaign notifications (15 min, confined
to 5 IST slots), push flush (2 min), low-reach check (30 min), collaboration
check (hourly), video nudge (5 min), media cleanup (hourly), the database
health probe (10 min, backoff in cache mode — see "Cache mode"), plus the bot
ingester/planner/runner. Consequence: **running two instances double-fires every
job.** Scaling horizontally needs this addressed first.

## SEO API — `routes/seo.routes.ts`

Read-only endpoints under `/api/v1/seo/`, added 2026-10-21. The only consumer
is the web repo's page renderer (`web/netlify/functions/render.mts`), which
calls them server-side to build each public page's first HTML response. Full
spec: `Lokips_SEO_Implementation.md`; the running record is
[../docs/seo.md](../docs/seo.md).

Three things to know before touching it:

- **Every logical result is HTTP 200**, with the real outcome in the body:
  `{status:200,robots,canonicalPath,data}`, `{status:301,location}`,
  `{status:404}`, `{status:410}`. The renderer has to tell "this page should
  404" from "the API is broken" — the first becomes a 404 page, the second a
  503 that asks Google to come back. Collapse them and an outage de-indexes the
  site.
- **`SEO_API_KEY` unset means the API is off**: every route answers 401 rather
  than serving public content unauthenticated. A bulk read of every profile and
  post is what a scraper wants. Sent as `X-SEO-Key`, compared with
  `timingSafeEqual`. `SEO_INDEX_OPINIONS` (default true) gates Opinions topic
  pages.
- **`lib/seoVisibility.ts` is the single source of truth** for who gets
  indexed, shared by these routes and the sitemap queries so a page and its
  sitemap entry cannot disagree. Pure functions, no DB — so
  `test/seo-visibility.test.ts` (54 tests, every row of the spec's section 4
  tables) runs **without a Postgres**, unlike the rest of `test/`.

Endpoints: `/seo/home`, `/profile/:handle`, `/post/:id`, `/hashtag/:tag`,
`/trending`, `/tool/:id`, `/opinions/:slug`, plus `/seo/sitemaps/*`.

**`PUBLIC_POST_SQL` is the one definition of "a post the public may see"**, and
it is composed from `posts.routes.ts`'s own `publishedSql` / `authorActiveSql`
/ `THREAD_HEAD_SQL` / `MEDIA_LIVE_SQL` plus `club_id IS NULL`. Do not hand-roll
it again: the first draft did, and it shipped `scheduled_at IS NULL` (which
hides a post scheduled in the PAST) and no club filter at all, which made club
posts indexable.

**Never select `POST_COLS` and `USER_COLS` in one SELECT.** `posts` and `users`
share `id`, `created_at` and `deleted_at`; node-postgres keeps the LAST
duplicate, so the post's id silently became the author's user id. Joined reads
use `USER_COLS_PREFIXED` (`au_*`) with `authorFromPrefixed()`.

The sitemap buckets run `userState` / `postState` over their rows rather than
re-deriving the rules in SQL, so a sitemap entry and its page cannot disagree.
Day and month buckets are `AT TIME ZONE 'Asia/Kolkata'` — the bare
`to_char(to_timestamp(...))` formats in the server's TimeZone (UTC on RDS) and
put a 02:00 IST post in the previous day.

`lib/indexNow.ts` pings Bing when a URL's indexability changes (`INDEXNOW_KEY`,
plus the key served at `/<key>.txt`). Google ignores IndexNow.

`/seo/opinions/:slug` returns opinion text, vote counts and a calendar date in
IST — **no author field of any kind**, not even `authorOpinionId`, and not the
topic creator. An indexed page is permanent, so one leak would retroactively
attribute every opinion that account has written. See the anonymity invariant
in `CLAUDE.md`.

### What the spec assumes that this schema does not have

The spec's SQL and type sketches describe columns this backend lacks. The code
maps onto reality; the table in `lib/seoVisibility.ts` is the full list, but
the ones that change behaviour:

| Spec assumes | Reality |
|---|---|
| `users.suspended_at` / `banned_at` | Neither exists. `users.status` is `active \| deactivated \| pending_deletion`, plus `deleted_at` |
| `posts.visibility = 'public'` | No per-post visibility. A post is public exactly when its author is not private |
| `posts.removed_at` (moderation) | Does not exist, so **moderation removal cannot 410**. Reports exist; acting on one does not remove the row |
| `posts.kind = 'drop' \| 'clip'` | No `kind`. A clip is `media_type = 'video'`. **Drops do not exist in this backend**, so `dropState()` is not implemented |
| `posts.text`, `posts.thumbnail_url` | `posts.content`; no thumbnail column (the player derives a poster) |
| `boolean` / `timestamptz` | `integer` 0/1 and `bigint` epoch millis, as everywhere else here |

**No `post_tombstones` table.** The spec adds one only if posts are
hard-deleted. They are not — `posts.deleted_at` is a soft delete, so a deleted
row is still there to tell 410 from 404.

**`handle_history` has no writer yet.** Migration 055 creates it and
`/seo/profile/:handle` reads it to 301 an old handle, but **usernames are
immutable in this backend**: the only `SET username` is the anonymiser in
`lib/accountLifecycle.ts` on permanent delete, which must NOT write history (the
account is gone, and the anonymised row 404s correctly via `deleted_at`). If a
rename feature is ever added, writing `handle_history` is part of it.

## Update gate (Android + iOS)

The `426 UpdateRequired` hook in `server.ts` refuses old iOS apps (App Store lookup) and,
since 2026-11-01, old Android builds: `X-App-Platform: android` + `X-App-Build` below
`ANDROID_MIN_VERSION_CODE` (env, default `0` = off). See `docs/mandatory-updates.md`.
Drops segments also carry `authorFollowState` (`none|following|requested`, omitted on your own
drops) and `authorAvatarUrl`; `GET /drops/mention-suggestions` takes `offset` and returns
`nextOffset` while more remain. `GET /search` takes `sort=latest|top` and `offset` for posts and hashtag posts; `GET /drops/:id/viewers` carries `isVerified` and `plan`. The settings analytics events (`settings_opened`, `setting_changed`, ...) are in the event catalogue. Drops colour and poster are computed on the phone and sent (see Android handoff additions). Not built: message voice
transcripts (no speech-to-text on the server).

### Android handoff additions (1 Nov 2026)

- `POST /me/two-step/setup` also returns `qrModules` (rows of `0`/`1`) and `qrSvg` (npm `qrcode`).
- Passkeys accept Android: `APP_ANDROID_APK_KEY_HASHES` (comma-separated base64url SHA-256 of each signing
  certificate: upload key and Play app-signing key) becomes `android:apk-key-hash:<hash>` origins next to
  `APP_WEBAUTHN_ORIGIN`. The same fingerprints (colon-hex) must be published at
  `https://lokips.com/.well-known/assetlinks.json` (`delegate_permission/common.get_login_creds`) or Credential
  Manager refuses before reaching the server. Not in the repo: the fingerprints are the owner's.
- Study mode is enforced: `lib/settings.ts studyActive()` is checked by `pushAllowedBySettings` (push held; a
  close friend's message gets through when `study.allow_close_friends`; security pushes always go).
- Linked sign-ins: migration 067 `user_identities`; `lib/identities.ts` verifies Google/Apple ID tokens against
  the provider's JWKS. Off (`identities` not in `supported`) until `GOOGLE_CLIENT_IDS` / `APPLE_CLIENT_IDS` is set.
- Drops: migration 067 adds `drops.color` and `drops.poster_url`; `POST /drops` takes text fields `color`
  (`#RRGGBB`) and `poster` (base64 JPEG, 300 KB max, videos only) before the file; segments carry `color` and
  `posterUrl`. Computed on the phone: the server still has no image or video decoder.

## Routes

30 modules in `src/routes/`, all registered under `/api/v1` in `server.ts`.

| Area | Modules |
|---|---|
| Auth & account | `auth` (692 lines — signup/OTP, login, reset, verify, onboarding), `account` (deactivate, 31-day grace delete) |
| Social graph | `follows` (incl. private-account requests), `blocks` (+ mutes) |
| Content | `posts` (964), `replies`, `interactions`, `trending` |
| Communities | `clubs` (837 — CRUD, moderation, membership) — **iOS only** since 2026-09-30; web + Android dropped Clubs, the routes stay for the shipped iOS app |
| Opinions | `opinions` — L.Topics (public) + anonymous opinions; see "Opinions anonymity" below. **Off by default since 2026-10-22** (`OPINIONS_ENABLED`): removed from Android and web, data kept, iOS still calls it |
| SEO | `seo` — read-only `/seo/*` for the web page renderer; key-gated, see "SEO API" below |
| Marketplace | `tools` (1,375 — CRUD, FTS search, collab invites, versions, reports) |
| Messaging | `messages` (DMs, **plus `GET /share-recipients`** — the eligibility-filtered "Search people" list for sharing a post; the rule itself is `lib/messaging.ts`), `gifs` (`GET /gifs/trending`, `/gifs/search?q=&offset=` — **GIPHY proxied through `lib/messageGifs.ts` (a sibling of `lib/giphy.ts`, which serves the Drops sticker tray from GIPHY's sticker endpoints), so the key never ships in an app**; a `type: "gif"` message stores GIPHY's own media URL, and `isGiphyMediaUrl` refuses any other host; no `GIPHY_API_KEY` means `/gifs/*` answers 503 and a gif message is refused; tests in `test/gifs.test.ts`), `notifications`, `devices` |
| Money | `payments` (Razorpay + webhook), `payouts` (encrypted banking), `premium`, `funding` |
| Growth | `analytics`, `ads`, `search`, `refer` (mounts `/refer*` **and** the public `GET /invites/:code`, which is why it registers with no prefix) |
| Other | `users` (525), `professional` (634 — Corporate View, résumé parse/upload), `companies`, `services`, `innovation`, `support`, `uploads`, `media`, `webNetwork` |
| Flagged off | `jobs` — only registered when `WORK_ENABLED` (`server.ts:302`); `drops` — only when `DROPS_ENABLED`, which defaults **on** (experimental, see "Drops"); `refer` — only when `REFER_ENABLED`, also defaults **on** (see "Refer & User Fest"); `opinions` — only when `OPINIONS_ENABLED` (default **off**) |

Validation: every route parses input through Zod via `lib/validate.ts`, schemas
`.strict()` so unknown fields 400 rather than being ignored.

**Follow state is the server's (B7, 2026-10-05).** With a valid bearer token,
`GET /users/:username`'s `user` — the full profile and the locked private stub,
not the `hasBlockedYou` stub — carries the viewer's `isFollowing`,
`isFollowRequested` (a pending request to a private account) and `followsYou`;
anonymous requests get none of them. `POST /follows/:userId` is idempotent and
race-safe (`INSERT … ON CONFLICT DO NOTHING RETURNING` — only the call that
created the follow / request notifies and pushes; 201 when it created
something, 200 when already in place) and answers `{ ok, isFollowing, pending,
followers }`; `DELETE /follows/:userId` also withdraws a pending request (and
its `follow_request` notification) and answers `{ ok, isFollowing: false,
pending: false, followers }`. `followers` is the target's count after the call,
counted exactly as the profile counts it (`lib/follows.ts`, active accounts
only) — clients show it instead of adding one locally, which is what
double-counted after a refresh.

**Badges on person objects (handoff 27 Oct 2026, "Badges after every name", C1).**
`publicUser` exposes `isVerified` and `subscriptionTier`; every *other* place that
returns a person now carries the same two columns via `personBadges(row)` in
`lib/serializers.ts` → `{ isVerified: boolean, plan: 'free'|'portfolio'|'bureaucrat' }`
(`users.is_verified`, `users.subscription_tier ?? 'free'` — the no-badge plan is
`free`, not `basic`, as on share-recipients, Drops and the notification actor; the
old iOS app decodes the tier strictly). `stubBadges(row)` adds `subscriptionTier`
for objects the apps decode as a user stub. Covered (2026-11-01, additive): idea
`author` (`/innovation/ideas`), tool `publisherIsVerified/publisherPlan`
(`decorateTool`), `GET /tools/collaborations/me` (`requester`, `owner`, and
`collaboratorsByTool[].userIsVerified/userPlan`), `GET /tools/:id/collaborators`,
tool comment `author`, tool version `uploaderIsVerified/uploaderPlan`,
`GET /posts/:id/replies` (`authorPlan` beside `authorIsVerified`, `free` for an
anonymised author), `GET /users/:id/profile-views` `viewer`, `GET /blocks` and
`/mutes`, and poll voters (`.../poll/votes`). Still without: club members, the
Drops mention suggestions, `/feed/new` authors (avatars only). Nothing here
checks that `subscription_tier` was reset when a plan expired — it relies on the
billing code doing that.

**Error bodies.** Fastify binds a route's error handler when the route is
registered, so the root `app.setErrorHandler` in `server.ts` (registered after
the routes) **never reaches `/api/v1`**. Those routes answer with Fastify's
default body, `{ statusCode, code, error, message }`. The clients and tests
read `code` (e.g. `MessagesFollowersOnly`), so that shape is the contract —
don't "fix" the handler order. A scoped `api.setErrorHandler` only replaces a
5xx body with a generic message (plus `requestId`), so raw SQL errors no longer
reach the client (they did until 2026-10-01).

**Cache mode — database outages (`lib/staleCache.ts`, product design
2026-10-16).** A circuit breaker in front of Postgres:

- **Live.** An `onSend` hook on `/api/v1` remembers every 200 JSON GET in
  process memory, keyed by session id + URL (a response built with no
  `req.user` is filed as public). Every **10 minutes** (`watchDatabase`, started
  beside the cron jobs) a `SELECT 1` probe runs; healthy → entries not
  refreshed in that window are dropped (not a wholesale flush — that would
  leave nothing to serve if the database died right after).
- **Trip.** A request failing with `isDbUnavailable` — SQLSTATE class
  08/28/53/57P0x (28P01 is the rotated RDS password), socket/DNS errors, pg's
  connect timeout — or a failed probe switches to cache mode (`tripDb`).
- **Cache mode.** The first `/api/v1` `onRequest` hook answers *every* request
  without touching the database: a GET with a remembered body gets it — **200
  + `X-Lokips-Stale: 1` + `Cache-Control: no-store`**, the caller's own copy
  (picked by the token's signature alone; the session check is a query), else
  the public one — and anything else gets a fast **503 `DatabaseUnavailable`**
  (`Retry-After: 30`; not `MaintenanceMode`, so no client shows its
  maintenance screen). `/api/v1/media/*` stays live (it only presigns S3).
  Probes back off 2s, 4s, 8s … capped at 10 minutes; the first success
  switches back to live and restarts the 10-minute clock. Nothing ages out in
  cache mode.

Capped at 32M UTF-16 units, oldest first. `/api/v1/admin/*` is never stored
(its bearer isn't a session, so it would file as public). In-memory and
single-instance, like the cron jobs; a restart empties it. The pool has
`connectionTimeoutMillis: 10_000` (`db.ts`) so an unreachable database fails
in 10s instead of hanging until the OS gives up. Clients need no change.
Tests: `test/staleCache.test.ts` (no DB, fake timers).

## Data model

`src/schema.pg.sql` (983 lines) is an **idempotent consolidated baseline** with
migrations 001–016 already baked in. Migrations `017`–`070` in
`src/migrations/` run forward on top; `initDb()` holds a Postgres **advisory
lock** while applying them, so rolling deploys can't race.

**Never edit a migration that has shipped.** Each runs once, gated by
`schema_version`, so a DB that already ran the old body never sees the new
one. 044 was rewritten in place (commit 1649494) and DBs that ran the first
version broke with `column t.slug does not exist`; `046_opinions_reshape`
repairs them (no-op on fresh DBs). Add a new migration instead.

**Migration numbers are global across branches.** `runMigrations` skips every
version ≤ the DB's highest, so a branch migration deployed to production
(`052_user_language`, feat/public-feed-anon-browsing) made prod skip `main`'s
`052_search_hero_cards`, and 053 then crash-looped boot (2026-10-10; 053 now
re-runs 052's idempotent body). Before numbering a migration, check
`git ls-tree` on the other branches and what production has applied. When
that branch merged into `main` (2026-10-10) its file became
`054_user_language` — idempotent `ADD COLUMN IF NOT EXISTS`, so production
(which already has the column) just records 54, and fresh DBs get it after 053.

**Since 2026-10-17 the runner applies any missing version above 54**
(`IN_ORDER_THROUGH` in `migrations/index.ts`); at or below 54 the old "skip
≤ highest" rule still holds, because every live database applied those in
order. It happened again: Drops shipped as `055` (main `5a51080`, auto-deployed)
while `feat/event-tracking-v3` held `055`–`057`. Drops moved to `058`, the
branch kept its numbers, and `058_drops` deletes schema_version row 55 when
the drops tables already exist (a database that ran it as 055), so the
branch's 055 runs when it merges. Still check the other branches before
numbering — two migrations with the same number can't both run.

**`CREATE TABLE IF NOT EXISTS` keeps a stale table.** Production RDS had an
`opinion_votes` from an earlier hand-built Opinions design (`value`/`voted_at`)
and a hand-made **`legacy` schema** holding that design's `opinions`. 044/046
skipped the existing table, so every opinion query failed with `column v.dir
does not exist`. `047_opinions_repair` moves any Opinions side table missing a
column, or with an FK leaving `public`, to `legacy.<name>_pre047` and recreates
it. When a migration creates a table that might already exist, check its shape.

65 tables. Core: `users`, `sessions`, `posts`, `replies`, `follows`, `clubs`,
`club_members`, `tools`, `conversations`, `messages`, `notifications`, `orders`,
`payouts`, `banking_details`.

Migration 070 adds Refer & User Fest: `refer_campaigns` (a campaign's window
and target), `refer_gifts` (the prize pool — relative `weight`, nullable
`stock`), `refer_claims` (**`UNIQUE (user_id, campaign)`** plus the
`idempotency_key`, which together are the whole one-gift-per-person guarantee)
and `refer_devices` (one Play Integrity verdict per account, indexed by
`android_id_hash` so one handset across many accounts is visible). On `users`:
`invite_code` (partial UNIQUE), `invited_by_user_id` (FK `ON DELETE SET NULL`),
`invited_code` and `invited_at`; on `pending_signups`, `invite_code`. See
"Refer & User Fest" under Routes.

Migration 072 turns Diwali on (3 to 12 Nov 2026 IST) and adds delivery:
`refer_gifts.delivery` / `plan` / `plan_days`, `refer_claims.review` /
`device_hash` / `delivered_at` / `code_last4`, `users.gift_plan_ends_at` /
`gift_plan_previous_tier`, plus `refer_draws` and `refer_ready_sent`.

Migration 050 adds `posts.media_meta_json` — per-item `{width, height,
duration?}` parallel to `media_json`, exposed as `mediaMeta`. `POST /uploads`
probes image dimensions from the file's own bytes (`lib/imageSize.ts`) and takes
video dimensions/duration from client-sent multipart fields; `POST /posts`
accepts an optional `mediaMeta` array, which all three clients now send (see
[monorepo.md](monorepo.md) "Media shape").

**A post's `mediaType` is normalised on read** (`effectiveMediaType` in
`lib/serializers.ts`, 2026-10-05): a stored `media_type` always wins; a NULL one
is read off the **first** media URL's extension, case-insensitive, query and
fragment ignored — `.mp4/.mov/.m4v/.webm/.avi` → `video`,
`.jpg/.jpeg/.png/.gif/.webp/.heic` → `image`, otherwise null. `publicPost`
(every post surface), the DM share card and the inbox's `sharedPostMediaType`
all use it, so no client guesses. No rows are rewritten. (The feed's `VIDEO_SQL`
filter is a separate, looser rule — any URL anywhere in `media_json`.)

Migration 049 adds `messages.shared_post_id` (nullable FK → `posts`,
**`ON DELETE SET NULL`** so deleting a post never deletes someone's message) for
the inbox share card. Its `ALTER` lives in the POSTS section of
`schema.pg.sql`, not beside the other `messages` columns, because `messages` is
created *before* `posts` and the FK needs its target to exist. "Delete for
everyone" clears it along with the body, media and document (2026-10-05).

> **One messaging rule — `lib/messaging.ts`.** `canMessageSql` is the SQL
> predicate `/share-recipients` filters with; `messagingCheck` evaluates the
> *same fragment* for one recipient (`POST /conversations`, a share send) and
> only reads other columns to explain a refusal. The recipient must be live
> (not deactivated / pending deletion / deleted), `allow_messages = 1`, no
> block either way, and pass `who_can_message`: `following` → the recipient
> follows the sender; `followers` → the sender follows the recipient; a
> private account is `followers` whatever it stored. The list adds one
> list-only condition (product decision P-a, 2026-10-05): **a private account
> is listed only when it and the sender follow each other**, so the list is a
> subset of what the send accepts, never wider. Don't reintroduce a second
> copy of the rule — `test/share-send.test.ts` starts a chat with every listed
> row across all privacy × follow combinations.

**Sending a share** (`POST /conversations/:id/messages` with `sharedPostId`,
decision P-b, 2026-10-05). Plain DMs in an existing thread stay grandfathered;
a share does not:

- `messagingCheck` runs against every other participant even in an existing
  thread → **403 `{ code: 'NotAcceptingMessages', message: 'This account is
  not accepting messages.' }`** (a block included — a plain DM across a block
  keeps `Blocked`). Clients show that message verbatim.
- The post must open for the sender **and** every recipient — exists, not
  deleted, published (no future `scheduled_at`), author active, no block either
  way with either → else **404 `{ code: 'PostUnavailable', message: 'This post
  is no longer available.' }`**. The check is `loadSharedPosts`, the same
  function that hydrates cards, so an accepted share always renders.
- A whitespace-only note is stored as `''`. Each share inserts a `post_shares`
  row on channel `'dm'` (so the post's `shares` counts it — clients must not
  also call `POST /posts/:id/share` for a DM send).
- A share with no note notifies `<name> shared a clip with you` / `… a post
  with you` (clip = normalised `mediaType` `video`) as the notification's
  `messagePreview` and the push title; every share's notification payload
  carries `sharedPostId`.
- The 201 `message` carries `sharedPostId`, `sharedPost` (hydrated for the
  sender, the GET shape) and `deletedForEveryone: false` (additive).

`POST /conversations` (find-or-create) refuses a NEW thread with a deactivated
/ pending-deletion / deleted target with 403 `NotAcceptingMessages`; its other
refusals keep their codes (`Blocked`, `Forbidden`, `MessagesFollowingOnly`,
`MessagesFollowersOnly`). An existing thread is still returned regardless.

`sharedPost` in `GET /conversations/:id/messages` is `{ id, media, mediaMeta,
mediaType, content, author }` (`mediaMeta` parallel to `media`, `[]` when
unknown; `mediaType` normalised) and is **null whenever the viewer can't open
the post** (deleted, unpublished, author inactive, block either way between the
viewer and the author) — `sharedPostId` stays. `GET /conversations`'
`lastMessage` adds `deletedForEveryone` and `documentName` (a tombstone has
`body: ''` and null media/share/document fields) and is the newest message the
viewer has **not** deleted "for me" (null if they deleted them all). Its
`sharedPostMediaType` is deliberately *not* gated like `sharedPost`:
`DELETE /posts/:id` is a soft delete that keeps the media, so a deleted clip
still labels "Shared a clip"; it goes null only when the post row is
hard-deleted (an account purge — the FK nulls `sharedPostId` too) or has no
readable type.

`/share-recipients` is **keyset-paginated**: `?limit&cursor`, returning
`nextCursor` (null on the last page, so the client stops without a final empty
request). `q` matches username or name case-insensitively, with `%`, `_` and
`\` taken literally (escaped, not wildcards). The ordering is `(follows_me DESC, is_verified DESC, username ASC)`,
normalised in SQL to three *ascending* ranks (`1 - flag`) so one row-value
comparison expresses "everything after this row" instead of nested ORs. The
eligibility set is an inner query because `follows_me` is computed per row and
can't be referenced from the WHERE that produces it. `username` is
`citext NOT NULL UNIQUE`, so the triple is unique and paging is exact — no
repeats, nothing skipped.

> A cursor that won't decode is a **400, not a silent restart**. Quietly serving
> page 1 looks to the user like the scroll jumped back to the top, which is far
> harder to diagnose than an error. Codec in `lib/paginate.ts`;
> `test/shareRecipientCursor.test.ts` covers it with no database.

**There is no batch share endpoint** — a share to N people is N× `findOrCreate`
+ `send`. The product's 5-recipient cap is therefore enforced client-side only;
if that limit ever needs to be authoritative, it needs a batch route to live on.

Engagement lives in side tables (`post_likes`,
`post_reposts`, `post_saves`, `post_shares`, `post_impressions`) with
**trigger-maintained denormalised counters on `posts`** — so writing to `posts.
likes_count` directly desynchronises it. Same pattern for `tools.views_count`
from `tool_views`.

### Opinions anonymity (migration 044)

> **Switched off 2026-10-22.** `OPINIONS_ENABLED` (default `false`) leaves
> every `/opinions` route unregistered, so they 404; Android and web no longer
> have the feature, the shipped iOS app still calls it (and gets 404s). The
> tables, `users.opinion_id` and `selfUser().opinionId` are untouched, so the
> anonymity rules below still hold for the data at rest — and for anyone who
> turns the flag back on. Account purge (`lib/accountLifecycle.ts`) still
> deletes a user's opinions rows. Tests run with the flag on.

`users.opinion_id` (`opinion` + 6 of `[A-Z0-9]`, e.g. `opinion7X9K2M`) is
filled by a column `DEFAULT gen_opinion_id()`, so every `INSERT INTO users`
site gets one without code changes, and the migration backfilled existing
accounts. It is the only author identity an opinion carries:
`serializeOpinion` in `routes/opinions.routes.ts` returns `authorOpinionId`
plus the *viewer's* own `isMine` / `myVote` / `isSaved`, never the user id or
handle, and `opinionId` is in `selfUser()` only — **adding it to
`publicUser()` or an opinion row would unmask every opinion**. Votes, saves and
view logs are only ever returned as counts or as the viewer's own.

L.Topics (`ltopics`) are `L.<slug>`: `slug` is `citext UNIQUE`, letters and
digits only. Since 2026-10-04 the creator can delete a topic
(`DELETE /opinions/topics/:idOrSlug`, 403 for anyone else) — its opinions,
votes, saves and reports cascade, the FK-less `opinion_view_log` rows are
cleared in the same transaction, and the slug becomes free again. Each topic
carries the viewer's `isMine` so clients know when to offer it; an author
deletes their own opinion with `DELETE /opinions/:id` (its `opinion_view_log`
rows are cleared in the same transaction, 2026-10-05). The creator's handle is
public and topics list on their profile.
Logos are small `data:` URLs (clients crop to 160px). Opinions sort by
`score` = `upvotes − downvotes`, then more upvotes, then newest (offset
pagination, since the score moves); each opinion carries `score` so clients
don't re-derive it. `POST /opinions/:id/vote` takes `{ dir: 'up'|'down'|null }`
and writes only the opinion in the path — one row per (opinion, user), so up
replaces down; the client sends `null` to clear (the server doesn't toggle, so
a retried request is idempotent). Saving a topic and saving an opinion are
independent; `GET /opinions/saved` lists both for the Saved page's Opinions
tab (newest save first, 100 each, no cursor; migration 048 indexes the save
tables by user).
Views are batched through `POST /opinions/views` and count once per viewer per
hour (`opinion_view_log`). Every opinions table with a `user_id` is in
`OWNED_BY_USER` (`lib/accountLifecycle.ts`), so a permanent delete scrubs
them. Reports land in `opinion_reports`; there is no moderation UI yet.
Creating a topic or an opinion runs the insert and its read-back in one
transaction, so a failed response never leaves a row behind (a retry would
double-post).

Search uses a GIN FTS index on `tools.search_tsv` plus a `pg_trgm` trigram
index.

### Media storage (verified against production 2026-10-16)

`lib/storage.ts` writes public media to S3 when `S3_BUCKET` is set — and in
production it is: new uploads are `media/<id>` in the bucket, served as
`/api/v1/media/media/<id>` (302 → presigned GET). Rows from **before ~2026-09-15**
still store `https://zgiqrsxalklnhgcydcup.supabase.co/storage/v1/object/public/media/…`,
and **that hostname is NXDOMAIN** — the Supabase project is paused or deleted,
so those images and clips fail at DNS lookup. On 2026-10-16 that was 17 of the first
20 clips in `GET /feed?contentType=video`. The comments in `storage.ts` that
said "feed media is on Supabase" were wrong and are fixed. **The project is
deleted (confirmed 2026-10-16), so the files are gone.** `MEDIA_LIVE_SQL`
(`posts.routes.ts`) keeps posts whose `media_json` names that host out of
discovery — `feedBase` (social feed, Clips stream, `/feed/new`),
`/feed/following`, `/feed/trending`, `/posts/by-hashtag`, `/posts/news` and
Search's posts / hashtag / clips — so even installed app builds without the
Clips skip are never handed a dead clip. A profile, Saved and `/posts/:id`
still list them (the text survives; the media won't load). No rows are
changed.

### Notifications list (`GET /notifications`)

`payload` is the row's frozen `payload_json` **overlaid with the actor's live
`userName` / `userHandle` / `userAvatar`** (2026-10-10; name falls back to the
username). Rows written with no name used to render "Unknown User", and renames
never showed. When the row's post is live and its first media is a photo, the
payload also gets `postImage` (the row thumbnail; never a video). No Opinions code writes notifications, so this can't attach an
account to an opinion — keep it that way. `campaign`, `post_low_reach`,
`collab_pending` and `video_follow_dispatched` are push-only nudges: every
client hides them from the list and marks them read on sight.

### The feed (`GET /feed`, client spec 2026-09-30)

Two shapes behind one endpoint (`routes/posts.routes.ts`, pure helpers in
`lib/feedMix.ts`):

- **Social** (no `contentType`, or `social` = no videos) is **one batch of ≤20,
  never paginated** — `nextCursor` is always null and clients refresh for the
  next batch. Only posts the viewer hasn't seen, in phases: up to 5 from
  followed accounts (+ their own), newest first → 10 from the top 4 Trending
  hashtags (2–3 each, random) → the rest random from non-followed accounts,
  with videos ≤40% of those slots. Only when no unseen post is left does the
  batch fill with already-seen ones. **"Seen" = any `post_impressions` row for
  the viewer** (indexed by migration 045), so clients must only log an
  impression for posts actually shown.
- **Videos** (`contentType=video`) is an endless stream: unwatched first in a
  per-session random order (`md5(seed || id)`, keyset-paged, cursor `vf|…`),
  then replays; each page is reordered so one account never plays twice in a
  row (`scatterByAuthor`, which also carries the last authors across pages).

`GET /trending/topics` and the feed's phase 2 share `trendingTags()`.
`/feed/following` and `/feed/trending` are unchanged keyset/top lists.

### Curated Search cards (migration 052, admin handoff 2026-10-09)

Admins publish the featured cards on Search's Trending and News tabs from
`admin.lokips.com/` (see [admin.md](admin.md)). Six slots:
`trending_hero`, `news_hero_1` (topic only), `news_hero_2` (topic or article),
`news_feature_1..3` (articles). Routes in `routes/heroCards.routes.ts`:

- `GET /admin/me`, `POST|GET /admin/hero-cards`, `GET /admin/hero-cards/active`,
  `DELETE /admin/hero-cards/:id` — admin-token only (below).
- A topic card's `hashtag` may hold **several tags** ("#Delhi #JantarMantar";
  `validateHeroCard` normalises any spacing/commas/missing `#`). Clients pass
  it whole as the search query, and `GET /search` matches `hashtagPosts` (and
  clips) on **any** `#tag` in `q`, lowercased like `post_hashtags`
  (2026-10-10: before, the whole string was one tag and the card found nothing).
- Public, 60 s `Cache-Control`: `GET /trending` → `{ hero, list }` (in
  `trending.routes.ts`; `list` = the `trendingTags()` ranking + `category`,
  `'General'` until categorised, + `spark` — the tag's posts per day for the
  last 7 days, oldest first, same liveness filter (`tagSparks`; additive
  2026-10-10, drawn as each row's sparkline); `hashtag` is the tag as people
  write it — the commonest spelling in its posts over those 7 days, a
  capitalised one winning a tie (`tagDisplayForms`, 2026-10-11: "#PaperLeak2026"
  as the FrostGlass mock shows, not `post_hashtags`' "#paperleak2026"). Display
  only — every lookup lowercases) and `GET /news` → `{ heroes, features }` in
  slot order. The News tab's user posts are still `GET /posts/news`.

> **This contract is snake_case and its errors are `{ error: '<code>',
> details? }`** — the handoff's shape, which the panel's `src/api.ts` speaks —
> not the house camelCase / Fastify-default body. Both sides change together.
> All three clients read it (iOS/Android decode snake_case explicitly).

Publishing retires the slot's live card in the same transaction
(`expires_at = NOW()`), so one live card per slot and an old card never
"comes back"; take-down is the same soft update. Nothing is hard-deleted.
`v_active_hero_cards` is the read path. Timestamps here are `timestamptz`
(ISO in JSON), unlike the epoch-millis `bigint` everywhere else.
`curated_hero_cards.hashtag` keeps its `#`; `topic_categories.hashtag` is
stored like `post_hashtags.tag` (lowercase, no `#`). `article_url` is http(s)
only (`isSafeHttpUrl`) — clients re-check before opening.

`lib/topicCategories.ts` fills `topic_categories` **in-process every 10 min**
(server.ts) — a TS port of the handoff's Python cron, which is not used: it
categorises only the tags `/trending` shows, re-doing each at most hourly.
Phase 1 is keyword seeds; phase 2 is **xAI Grok** via the Web Network's client and
`GROK_API_KEY` / `GROK_MEDIA_MODEL` (not the handoff's Gemini — product call
2026-10-10; migration 053 swapped the `source` CHECK to `phase2_grok`). Optional —
unset means no network call. Rows with `source = 'manual'` are never
overwritten. Tests: `test/hero-cards.test.ts`, `test/topicCategories.test.ts`
(no DB).

### Drops (migration 058, experimental, 2026-10-17)

Stories-style photos/videos in rings, from the "Drops product contract"
(Android handoff `PRODUCT.md`). `routes/drops.routes.ts`, registered at
`/drops` **only when `DROPS_ENABLED`** (default **on**; `false` → 404). All `requireUser`.

- Tables `drop_events`, `drops`, `drop_likes`, `drop_views`, `drop_replies`
  (all in `OWNED_BY_USER`). Every row carries `expires_at`, so "live" is one
  comparison: a personal drop lives **24 h** (the contract doesn't say; picked
  as the stories convention), an event its 12/18/24/36/48 h, a drop in an
  event takes the event's expiry. Expired rows are never swept — reads just
  skip them.
- `POST /drops` and `POST /drops/events` are **multipart with text fields
  before the file** (`eventId`, `duration` / `name`, `location`, `hours`), so
  a dead event is refused before the bytes are stored. Drops take `.jpg`,
  `.mp4`, `.mov`, `.webm` up to **200 MB** (a per-request multipart limit —
  the global cap stays 50 MB), magic bytes checked, stored with `putObject`.
  The file is buffered in memory, so a 200 MB upload holds 200 MB of RAM.
- A video is stored once and split into one `drops` row per 59 s window
  sharing `media_url` (`splitSegments`). The length is the **client's**
  `duration` field (no demuxer here); missing → one 59 s window played to EOF.
- People = accounts the viewer follows with live drops **outside** events;
  events = every live event (unpaginated). Blocks hide both ways, inactive
  authors are skipped. `POST /drops/seen { ring }` (a user id or
  `event:<id>`) inserts a view row for every live drop in that ring; a ring is
  `unseen` while any non-own drop lacks one.
- `likeCount` / `viewCount` are non-null **only on the viewer's own drops**.
  The owner can't like or reply to their own drop (403); replying to a private
  account needs a follow (403; `canReply` tells clients up front).
  `GET /drops/:id/replies` is owner-only.
- **Composer extras (migration 059, 2026-10-19).** `POST /drops` also takes
  `stickers` (a JSON array, validated by `Stickers` in the route: text, gif,
  poll, time, hashtag, location, mention, link, graphic, image; max 20, every
  field bounded, a GIF or an `image` — the app's bundled sticker pack, added
  2026-10-21 — is a bundled id never a URL, a link's `href` must be http(s);
  `graphic` is legacy, kept for installed builds)
  and `repliesOff` (`"true"`), both before the file. Stored as
  `drops.stickers_json` / `drops.replies_off` on every window of a split video.
  Each drop now carries `stickers` (`[]` when none) and `repliesOff`; replies to
  such a drop are 403 and `canReply` is false. Additive — older Android builds
  ignore both. Android is the only client that draws stickers.
- **`GET /drops/:id/viewers`** (2026-10-20), owner-only like replies (403
  otherwise): `{ viewers: [{ id, name, handle, avatar, liked, viewedAt }] }`,
  everyone with a `drop_views` row plus anyone who liked without one, newest
  first; blocked and inactive accounts are left out. A view row is written per
  **ring** open (`/drops/seen`), so "viewed" means "opened that ring".
- **Every URL out of `serializeDrop` is absolute as of 6 Nov 2026.**
  `S3_PUBLIC_BASE_URL` points at the media proxy's own path in production, so
  `putObject` stores a **relative** `/api/v1/media/<key>`; every other
  serializer runs its URLs through `absUrl`, and this one did not. `mediaUrl`,
  `posterUrl` and `authorAvatarUrl` all went out relative. Android survived it
  (`DropsViewModel.mediaUri` resolves against `API_BASE_URL`) but only for the
  first two, and nothing on iOS or the web resolved any of them. The origin
  now rides on `DropCtx` rather than being threaded through `serializeDrop`,
  `serializePerson` and `serializeEvent` separately, since all three already
  take the context and they nest. `absUrl` leaves an already-absolute URL
  alone, so this is a no-op for a client that was resolving.
- **Mention stickers notify** (2026-10-20): after `POST /drops` stores the
  rows, every distinct `mention` handle (case-insensitive, `@` stripped) that
  is a live account other than the author and not blocked either way gets one
  `notifications` row, type **`drop_mention`** (`payload.dropId`, plus
  `payload.message` for clients that don't know the type — web prints it), and
  a push (category `replies`). It is listed under the `comments` (Mentions)
  filter. The mention does **not** let a non-follower see the drop: People is
  still followers-only.
- Tests: `test/drops.test.ts`. Locally they need `S3_BUCKET=` (empty) so uploads
  go to disk, or every upload 500s on missing AWS credentials.

### Refer & User Fest (migration 070, 6 Nov 2026)

**Who counts, and delivery (migration 072, 7 Nov 2026):**
- **An account counts once it has opened the app** (a `refer_devices` row), and
  only the first account on a phone does, never one on the inviter's own phone.
  `android_id_hash` is the phone on either platform, whatever its name says: iOS
  sends `iosDeviceHash`, a hash of an id in the keychain. Neither is verified
  against Apple or (until `PLAY_INTEGRITY_SA_JSON` is set) Google, so a modified
  client can still lie. Likes follow the same rules, and the owner's never counts.
- **Gifts are delivered by `delivery`:** a `plan` is on in the claim's own
  transaction, for `plan_days`, and never replaces an equal or higher paid plan;
  `developer_help` emails a booking link; `code_email` waits for the team.
- **Plans had no end date.** `gift_plan_ends_at` gives a gift one, and
  `expireGiftPlans` (hourly) restores `gift_plan_previous_tier`. Anything that
  sets a paid tier must clear both, or the sweep takes a paid plan away:
  `orders.ts` `fulfill`, `POST /premium/apple` and `/cancel` do.
- **A claim is held** (`review = 1`, no plan, no booking email) when 3 of the
  friends or likes behind it landed within 10 minutes (`looksCoordinated`).
- **A person acts through `dist/refer/cli.js`:** `list`, `send <claimId> <code>
  [redeem-by]`, `approve <claimId>`, `cancel <claimId>`. Each claim that needs
  someone emails `REFER_TEAM_EMAIL` (default `support@lokips.com`). The admin
  portal's list (C9) isn't built.
- **Pushes only, no in-app row** (`refer_friend_joined`, `refer_friend_followed`,
  `refer_ready`, `refer_gift_sent`): the clients' Activity lists don't know these
  types. `route` is `refer/joining` or `refer/diwali`.

`routes/refer.routes.ts` + `lib/refer.ts` (the rules) + `lib/playIntegrity.ts`.
Registered only when `REFER_ENABLED`, which **defaults on**.

This API was written *after* its client. The Android section shipped on
4 Nov 2026 against routes that did not exist, so the hub answered "Couldn't
load this." on a live phone; the contract is therefore
`android/.../data/model/Refer.kt` **field for field**, not ours to reshape, and
`android/docs/refer-backend-todo.md` is the spec it was built from.

    GET  /refer                   { firstName, joining, diwali, fest }
    GET  /refer/joining           invite code + who joined / followed
    GET  /refer/diwali            the campaign page
    POST /refer/:campaign/claim   draw + claim; `Idempotency-Key` REQUIRED
    POST /refer/device            204 always — the Play Integrity verdict
    GET  /invites/:code           { inviter } — public, 20/min, 404 if unknown

- **Dates are ISO-8601 strings**, not epoch millis. The app parses them with
  `Instant.parse`, so a number renders as nothing at all — silently. `iso()`
  in `lib/refer.ts` is the only thing that should format them.
- **The client decides nothing.** `canClaim`, `reason`, `chanceLabel` and the
  delivery line are all worded server-side and printed verbatim; the app has
  no fallback copy for `reason`. `chance` is a number the app uses *only* to
  order the cycling gift box.
- **One gift per account per campaign**, and `Idempotency-Key` is what makes a
  retry safe: the same key returns the saved claim, a different key is a **409**
  ("already claimed"). The app treats any 4xx as final and 5xx / network as
  "retry with the same key", so a claim must **never** 5xx after it has saved a
  draw — `drawAndClaim` is one transaction for exactly that reason. A missing
  header is a 400 rather than an unsafe draw.
- **`chanceLabel`'s denominator is the weight still in stock**, so a sold-out
  headline prize stops inflating the odds of what is left. Below 0.1% it reads
  "1 in 3,000" instead of "0.0%".
- **A referral counts when the invited account also follows you** and its
  device was not caught failing Play Integrity — `verdict <> 'failed'`, not
  `= 'passed'`. With `PLAY_INTEGRITY_SA_JSON` unset (the default) every device
  records `unverified`, and demanding `passed` would mean nobody on earth could
  ever claim. Every failure path in `lib/playIntegrity.ts` degrades to
  `unverified`, so a bug there can only under-enforce. Set
  `PLAY_INTEGRITY_SA_JSON` + `PLAY_INTEGRITY_PACKAGE` to start enforcing.
- **`POST /refer/device` answers 204 either way and never says which**, by
  design: telling the app would tell a phone farm what to defeat. It also
  never downgrades a stored verdict back to `unverified`.
- **The catalogue and both campaign windows are rows, not code.** `refer_gifts`
  seeds Lokips's own rewards only (Executive Room months, `mark: 'letter'`) —
  the pack's gift list is third-party vouchers whose logos need permission
  first. `refer_campaigns` seeds `joining` active with target 5 and `diwali`
  **inactive with no dates**, which the hub reads as `visible: false`: the
  window is a product decision, and a dated campaign is an UPDATE, not a
  deploy.
- **Invite codes are minted lazily** on the first `GET /refer/joining`: 8
  characters over a 31-character alphabet with no 0/O/1/I/L, because people
  type these off a phone screen. `users.invite_code` has a partial UNIQUE
  index; Postgres *throws* on a collision rather than reporting 0 rows, which
  is why `inviteCodeFor` catches 23505 and retries.
- **`POST /auth/signup` now takes an optional `inviteCode`** (C3). Additive and
  forgiving: an unknown code adds `inviteCodeInvalid: true` to the response and
  **sign-up still succeeds** — losing an account to a mistyped referral code
  would be the worse bug. It parks on `pending_signups.invite_code` and is
  resolved **again** at `/auth/email-verify/confirm`, because up to 24 hours
  pass and the inviter may delete their account in between;
  `users.invited_code` is kept either way and outlives `invited_by_user_id`
  (FK `ON DELETE SET NULL`). Android sends it from `SessionManager.signUp`, not
  from a sign-up screen, so every path that creates an account carries it.
- **The gift catalogue is the pack's** (migration 071). Names, details and
  chances come from `Lokips_Refer_Android.md` A11, and **the weights are those
  chances × 10** because `chanceLabel` divides by the sum of the in-stock
  weights — joining totals 1000 (0.7 / 1.0 / 0.7 / 24.4 ×4), diwali 3000
  (two at "1 in 3,000", one at 99.9%). Every row is `mark: 'image'` with a
  **null `image_url`**, which `GiftTile` draws as the blue "D" tile: the seven
  logos in the pack's `gift-images/` need each brand's permission before they
  go on the media CDN, and when they do it is an UPDATE of `image_url` with no
  app release. `stock` is NULL (unlimited) everywhere — capping the paid rows
  is a business decision, also an UPDATE. 070's placeholder gifts are set
  `active = 0`, not deleted, because a claim may already point at one and that
  person's card must keep naming what they were given.
- **Delivery lines are per gift** (`refer_gifts.delivery_template`, A12): a
  code gets emailed, a plan is simply on, a consult gets booked. `{email}`
  (masked, `lib/dataExport.ts`), `{plan}` and `{date}` are filled in when the
  gift is given, and the resolved sentence is stored on the claim.
- Tests: `test/refer.test.ts`.

## Auth

- JWT payload `{ sub, username, sid }`, HS256, **60-day expiry** — long on
  purpose, because revocation is server-side.
- Every authenticated request does one `SELECT` on `sessions` to confirm `sid`
  is live (`auth/middleware.ts:41`, `requireUser`). Uncached by design: logout
  must take effect immediately. `optionalUser` (`:55`) soft-auths public routes.
- Logout revokes the `sid`; password change revokes all sessions except the
  current device.
- bcrypt, 12 rounds (`auth/hash.ts:3`). Policy: ≥8 chars, a letter, a digit or
  symbol, not in a blocklist.
- Signup writes a `pending_signups` row (24h TTL), **not** a `users` row — the
  user is created only when the emailed OTP is confirmed.
  A pending signup holds its **email** (one per address; a retry replaces it)
  but **not its username** (migration 051 dropped that UNIQUE, 2026-10-04):
  until an email is verified the name is free for anyone, several pending
  signups may name it, and the first to confirm its code gets it.
  `/auth/email-verify/confirm` then 409s the others with "username @x was just
  taken — go back and choose another"; clients route on `/username/` back to
  their username step, and re-posting `/auth/signup` with a new name replaces
  the pending row. `schema.pg.sql` declares the column without `UNIQUE` too
  (2026-10-05), so a fresh baseline already matches 051.
- `GET /auth/username-available?username=` (2026-10-05) is the signup form's
  live check: `200 { available, reason: 'taken' | 'invalid' | null }`. Exact
  and case-insensitive against registered `users` only (pending signups never
  count), `invalid` = fails signup's own username schema (whatever its length —
  an over-long value is `invalid`, not a 400), 60/min per IP.
  Clients fall back to the old user-search check if it 404s (an older server).
- `lib/authThrottle.ts` adds per-action throttles with exponential lockout, and
  **fails open if the DB is unreachable** (availability over strictness).

**There is no admin role.** No `is_admin` column, no RBAC. Moderation endpoints
exist with no role gate — if you add moderation UI, the authorisation layer does
not exist yet and you must build it.

The one exception is narrow: `/admin/*` in `heroCards.routes.ts` (Search
cards only) checks a personal bearer token from **`ADMIN_TOKENS`**
(`token:email` pairs, ≥32 chars, constant-time compare) — *not* a user JWT —
and refuses any browser `Origin` outside **`ADMIN_ALLOWED_ORIGINS`** with
403 `cors_blocked` (those origins are also added to CORS in `server.ts`).
`created_by` is the token's email. Revoke = remove the pair and restart.
Don't reuse it as a general admin layer without designing one.

## Providers — `src/providers/`

Each has a dev impl (logs to stdout) and a real one, chosen by the matching
`*_ENABLED` flag plus its keys. See [monorepo.md](monorepo.md) for the flag table.

| Provider | Real impl | Interface |
|---|---|---|
| `email.ts` | Resend | `send(msg)` |
| `sms.ts` | MSG91 (v5 flow, DLT template required in prod) | `sendOtp(e164, code)` |
| `payments.ts` | Razorpay | `createOrder`, `verifyWebhook`, `verifyPaymentSignature`, `fetchPayment` |

> **The dev payment provider auto-confirms every order for free.** Booting
> production without `PAYMENTS_ENABLED` + Razorpay keys logs an ERROR but does
> **not** refuse to start (`payments.ts:166`). That combination silently gives
> away paid subscriptions.

## Security

- **Banking PII:** AES-256-GCM (`lib/crypto.ts`). `banking_details.
  {account_number_enc, pan_enc}`, random 12-byte IV, key = SHA-256 of
  `BANKING_ENC_KEY`, stored as `gcm1:base64(IV‖tag‖ciphertext)`. Masked on read
  (`maskAccount`, `maskPan`). Dev falls back to a hardcoded insecure key —
  production requires the real one or startup aborts.
- **Env validation:** `src/env.ts` parses all config through Zod and
  `process.exit(1)`s on failure, before listen.
- **Uploads:** extension allowlist for inline-safe types; everything else is
  forced to `application/octet-stream` + attachment + `nosniff`, served under a
  sandbox CSP (`server.ts:257`).
- **Known debt:** `premium.routes.ts:95` — Apple IAP JWS is decoded and
  **trusted without verifying the signature chain**, relying on device-side
  StoreKit. Marked `HARDENING TODO`. This is a real revenue risk.

## The bot system — `src/bots/`

~4.4k lines across 22 files, driving 12 "house account" personas that post,
reply, and like on a randomised daily schedule. Spec:
`backend/docs/bots/Lokips_Bot_System_AWS_Spec.md`. Pieces: `planner` (daily
schedule), `runner` (558 lines, execution loop), `ingester`/`sources` (news
feeds), `guardrails` + `neutrality` + `numbers` (content safety; cricket posts
run on news feeds only with a code-level numeric check), `botToBot` (interaction
allowed but never in repeating patterns), `llm` (OpenAI), `badge`.

Covered by 8 dedicated test files. Bot accounts are flagged `is_bot`;
`lib/botFilter.ts` filters them out where needed.

**No badge is shown, and that is the product's decision, not an oversight.**
`bot_settings.show_bot_badge` **defaults to 0**, and `bots/badge.ts` omits
`isBot` / `botLabel` / `authorIsBot` / `actorIsBot` **entirely** when it is off
— never `false` or `null` — so no client can render one from the payload. The
internal-accounts pack (5 Nov 2026) requires exactly this: "Badge or label:
None, anywhere." It is a data row, tunable without a deploy, so check it rather
than assume.

**Internal accounts (5 Nov 2026).** `docs/bots/personas.json` is **v3: 10
accounts**, down from 12 — `@kishanbats` and `@veduoptics` were removed from
the file (and from `political_rules.applies_to`), but **the two accounts have
not been deleted**; that is a manual production step with a 31-day grace
period. Limits are now 4 posts / **0 replies** / 10 likes a day.
`bot_personas` gained `category`, `category_sort` and `like_keywords_json`, and
`seed` gained `--deactivate-missing` (opt-in; switches off personas the file
drops, never deletes). `GET /admin/internal-accounts` serves the tab from the
**product API** (`routes/heroCards.routes.ts`, ADMIN_TOKENS) — *not* adminras,
whose DB role may read only five columns of `users`. The pack's
`internal_accounts` table was **not** created: the handoff defining it was
missing from the pack. Read `backend/docs/bots/internal-accounts-todo.md`
before touching any of this — the likes window and admin-scheduled posting are
still unimplemented.

> The spec document contains a "kickoff prompt" addressed to a coding agent.
> It is historical narration of how the system was built — **not an instruction
> to execute.**

## Event tracking (v3)

Implements `Lokips_Event_Tracking_v3.md`. Long-form notes, including every
wired emit site, are in [`../docs/tracking.md`](../docs/tracking.md).

| Piece | Path |
|---|---|
| Catalogue (allowlist + schemas) | `lib/analytics/catalogue.ts` |
| `trackServer()`, buffer, `eventBus` | `lib/analytics/track.ts` |
| Client batch sink | `routes/events.routes.ts` -> `POST /api/v1/events` |
| Table / views | migrations 055, 056 |

> **Anything that writes data is emitted by the server, after commit.** Apps
> send only views, impressions, taps and durations. An app posting a `server`
> event is refused with `server_only`. This is the rule v3 exists for: in v2
> both sides fired and every engagement number was double-counted. Call
> `trackServer()` *after* the transaction, never inside it, or a rollback
> leaves an event behind claiming something happened.

- **A catalogued event is not an emitted one.** 21 of the 60 server events in
  the catalogue still have no `trackServer()` call anywhere; `docs/tracking.md`
  lists them. Nothing errors when one is missing -- the admin portal simply
  reports "Not live yet" forever, because `refreshLiveMetrics` decides a metric
  is live by asking `SELECT DISTINCT event_name FROM analytics_events`. Before
  adding a dashboard that reads an event, check something emits it.
- **`signup_completed` is emitted in `POST /auth/email-verify/confirm`, not in
  `POST /auth/signup`.** Signup only parks a `pending_signups` row; the account
  is created when the OTP is confirmed, and someone who never enters the code
  never became a user. New signups and Day-7 retention are both built from it.

- **`trackServer()` never throws and never awaits.** Events buffer in memory
  and flush every 2 s / 200 events, off the request path. A flush failure logs
  and drops. Analytics must never be able to fail a user's request.
- **`is_internal` / `is_bot` are stamped at flush from the users table**, cached
  5 minutes, never taken from the caller or the app. Every `rpt_*` view filters
  on them, so these two flags decide whether a number is real.
- **`analytics_events` was rebuilt** (055). The old flat table from 035 is kept
  as `analytics_events_v1` with its rows copied forward -- the existing
  dashboards still read it, and `POST /analytics/events` still works for
  shipped app builds.
- **Partitioned by month on `occurred_at`.** `analytics_ensure_partition(date)`
  creates them; schedule it monthly. A `DEFAULT` partition catches anything
  that slips through, so a missed run loses nothing.
- **Privacy is enforced by tests, not convention.** No event schema may accept
  a property carrying user text, and no Opinions event may carry an author,
  anonymous id or avatar -- `test/analyticsCatalogue.test.ts` asserts both
  across the whole catalogue. Unknown props are stripped before storage, so
  text cannot ride in on an undeclared key.
- **Drops events: the server ones are wired in `drops.routes.ts`, the client
  ones by the Android app** (`ui/feature/drops/DropsTracking.kt`, 2026-11-01:
  tab, rings, viewer, composer, event search, the ... sheet, reporting, reshare,
  the profile chip). The catalogue gained the item 3 / item 9 events
  (`drop_options_*`, `drop_report_*`, `drop_reshare_*`, `drop_tag_chip_shown`,
  `profile_photo_viewed`, plus `drop_reported` / `drop_reshared` /
  `drop_mention_card_opened`). None is `unwired` now: `drop_reported` (`POST /drops/:id/reports`, also when already reported) and
  `drop_reshared` (`POST /drops` with `meta.reshare`) are emitted inline; `drop_expired` and `drop_event_ended` by
  `lib/dropLifecycle.ts`, a 10-minute sweep that claims ended drops/events with the migration 068 flags
  (`drops.expiry_tracked`, `drop_events.end_tracked`; history before 068 is not replayed; a multi-window video is one
  `drop_expired`). `drop_mention_card_opened` is sent by the Android Messages card. iOS has no Drops, so these are
  Android-only today.
- **`users.is_bot` comes from `bots/schema.ts`, not a migration.** `db.ts:280`
  applies `BOT_SCHEMA_SQL` unconditionally after `runMigrations`, so the column
  always exists -- but a search of `migrations/` alone will not find it, and
  both the analytics flush and the notification engine read it on every call.
  `is_internal` is separate again (migration 040). Verified, not assumed.
- **`eventBus` is the seam the notification engine listens on.** In-process on
  purpose; if notification workers are ever split out, replace it with the
  existing queue rather than adding a second bus.

## Notifications (v3)

Implements `Lokips_Notifications_v3.md`. Long-form notes, including every
wired trigger, are in [`../docs/notifications.md`](../docs/notifications.md).

| Piece | Path |
|---|---|
| Template deck (the only source of notification words) | `config/notification_templates.json` |
| Renderer + section 9 formatting | `lib/notifications/render.ts` |
| Rule table (categories, caps, cooldowns, deep links) | `lib/notifications/rules.ts` |
| Engine (section 5 flow) | `lib/notifications/engine.ts` |
| Triggers / jobs / boot wiring | `lib/notifications/{triggers,jobs,install}.ts` |
| Tables | migration 057 |
| Preference API | `GET`/`PATCH /api/v1/notifications/prefs` |
| Copy + rule tests (no database) | `test/notification{Templates,Rules}.test.ts` |
| Engine tests (needs Postgres) | `test/notifications.test.ts` |

> **Every notification's words come from the deck.** Nothing builds a title or
> body by hand any more. That is how v2 ended up with Hinglish roast copy and
> emoji scattered across seven files with no way to audit it, and why
> `notificationTemplates.test.ts` scans the whole backend for the old lines
> rather than only checking the JSON.

- **`fitTitle` shortens variables, never the sentence.** Several of the spec's
  own titles overflow 40 characters once a long name and a big count are
  substituted. Section 9's rule is to squeeze `{name}`, then `{topic}` and
  `{event}`; the fixed words carry the meaning and are left alone.
- **v2 is gone, not disabled.** The Hinglish bodies, the roast lines and every
  emoji were deleted outright rather than kept as a fallback. Corporate View
  and Clubs notifications went with them; both features themselves are
  untouched, because they are still live and shipped mobile apps still call
  them.
- **Caps and quiet hours moved to v3 values** in `lib/pushNotify.ts`:
  5 capped pushes per IST day (nudges at most 2, re-engagement at most 1), and
  quiet hours 00:00-08:00 rather than 22:00-08:00 -- Drops and Opinions are
  busiest from 9 PM, and the old window silenced the app exactly then.
- **`inapp_*` types are never pushed.** The old "you are ignoring
  notifications" push is now an in-app row; pushing a notification to say
  someone ignores notifications was always the wrong instrument.

### Operating notes

- **`NOTIF_V3` defaults off**; with it off every trigger and job is a no-op and
  the v2 push path runs as before, now reading v3 copy. `NOTIF_V3_DRY_RUN`
  defaults **on**: the engine decides and records everything but only
  `is_internal` accounts receive a push, which is section 14's 48-hour
  rehearsal against real traffic.
- **The daily counter is a single statement** (`claimCappedSlot`). Ten capped
  events at once send exactly five; any read-then-write would let all ten
  through, and a viral post guarantees that race.
- **A failed send returns the slot.** Otherwise a dead device token burns five
  pushes a day and the cap silently becomes a cap on attempts.
- **Opinions anonymity is enforced twice**: the engine refuses to store an
  actor for `topic_opinion` even when handed one, and the trigger never looks
  the author up. The deep link and group key are keyed on the topic.
- **Still unwired**: everything Drops (no tables here), the milestone triggers,
  `following_new_clip`, the Web Network / Developer Help / paywall nudges, and
  the monthly A/B winner review. Listed with reasons in `docs/notifications.md`.

## Tests

59 test files in `backend/test/` (plus two helpers), Vitest + `app.inject()`.

They run against a **real Postgres**, not an in-memory DB. `test/helpers.ts`
calls `resetSchema()` (`DROP SCHEMA CASCADE`, reapply `schema.pg.sql` + all
migrations) in `beforeAll` of every file, so files must run **sequentially
against one shared database** — hence `singleFork: true` and a 30s timeout
(bcrypt at 12 rounds costs ~0.7s per signup).

```bash
createdb lokips_test
TEST_DATABASE_URL=postgresql://postgres@localhost:5432/lokips_test npm test
```

`vitest.config.ts` injects `NODE_ENV`, test secrets, `WORK_ENABLED=true`, `OPINIONS_ENABLED=true` and
`DROPS_ENABLED=true` (so flagged code stays covered whatever `.env` says) before `env.ts` is
imported.

> It also loads `.env`, and a local `.env` with `S3_BUCKET` set sends every
> upload test to real S3 — without AWS credentials they 500 with
> `CredentialsProviderError`. Run upload tests with `S3_BUCKET=` (empty) in the
> environment; `loadEnvFile` doesn't override variables already set.

> **In CI** these run against a `postgres:16` service container in
> `.github/workflows/ci.yml` (added 2026-09-30). See
> [deploy.md](deploy.md).

## Scripts

`scripts/migrate-supabase.mjs` (2026-10-16) brings files from an old Supabase
project to S3: it finds every Supabase Storage URL in any text/json column in
RDS, reports which the source project still has, and with `--commit` copies
them to `media/<name>` in S3 (through the container's memory — no disk) and
rewrites the stored URLs; with `SOURCE_DATABASE_URL` it also reports rows
that exist only in Supabase (report only — no merge yet). Plain `.mjs`, run
inside the backend container via `docker cp` + `docker exec` (the image has
no `scripts/` and no tsx); usage in its header. Report-only by default.

`scripts/parse-tools.ts` → `scripts/import-tools.ts` is the marketplace
catalogue pipeline: `pdftotext -layout` the root PDF, parse to JSONL, upsert by
`slug`. **Dry-run is the default**; `--commit` writes. It connects with a plain
`pg` Pool rather than `src/db.ts` on purpose, so an import can never
incidentally trigger schema migrations against production.

## Gotchas recap

- **DB won't connect in production? Run `backend/update-rds-password.sh
  <secret-arn>` (on the EC2 box) first**, before debugging anything else. RDS
  password rotation (28P01) is the known cause of every-DB-route-500s; the script
  compares `.env.production`'s `DATABASE_URL` password with Secrets Manager and,
  only if they differ, runs `deploy/ec2/sync-db-password.sh`. "Already matches"
  means the password is not the problem. Details in [deploy.md](deploy.md).
  Meanwhile the API is in cache mode (`X-Lokips-Stale: 1` on GETs, 503
  `DatabaseUnavailable` on the rest) — see "Cache mode" above. It switches back
  by itself once a backoff probe reaches the database.
- `await` every db call — the facade looks sync and isn't
- Never write denormalised counters directly; the triggers own them
- No admin/RBAC exists
- In-process cron means single-instance only
- `npm run build` must keep copying `schema.pg.sql` to `dist/`
- Large files: `tools.routes.ts` (1,375), `posts.routes.ts` (964),
  `clubs.routes.ts` (837), `lib/campaigns.ts` (856), `seed.ts` (799)
