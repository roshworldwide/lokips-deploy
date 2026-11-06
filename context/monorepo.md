# Monorepo — cross-cutting context

**Last verified:** 2026-09-27 · **Read this before any other context file.**

## What Lokips is

A creator-economy super-app: X-style social feed, anonymous Opinions on
L.Topics (iOS only since 2026-10-22, and off on the backend by default — see
`OPINIONS_ENABLED`), clubs (iOS only since 2026-09-30), an AI-tools marketplace ("Web
Network"), ads, and premium subscriptions with creator payouts. Owned by LENN
CHARTERED PRIVATE LIMITED. India-first — pricing is INR, payments are Razorpay,
SMS is MSG91 with DLT templates.

Four clients, one API. The web SPA, the iOS app, and the Android app are
independent codebases that all speak to the same Fastify backend at `/api/v1`.

## Scale

| Sub-project | Stack | Size |
|---|---|---|
| `web/` (app in `web/src/`) | React 18 + Vite + TS + Tailwind v4 + shadcn | 277 files, ~76k lines |
| `backend/` | Fastify 4 + Postgres + Zod + JWT | 120 files, ~24k lines, 31 route modules |
| `ios/` | SwiftUI (iOS 17), XcodeGen, Fastlane | 197 Swift files, ~40k lines |
| `android/` | Kotlin + Compose + Hilt | 278 Kotlin files, 66 test files |
| `web/middleware.ts` + `web/api/` + `web/lib/` | Vercel edge functions (dormant on Netlify, see [edge.md](edge.md)) | 12 files, ~600 lines |
| `lokips-admin/` | Analytics + push portal, React 19 + Vite 8 + TanStack ([lokips-admin.md](lokips-admin.md)). **Frontend only — its API is unbuilt** | 54 files, ~7k lines |
| 6 satellite sites | static HTML or standalone Vite apps | ~390 files |

Total ~349k lines, 1,667 tracked files.

## The shared contract

Everything below is the thing most likely to bite you, because it spans
sub-projects that don't share a compiler.

- **Base URL:** `/api/v1`. Web reads `VITE_API_URL`; iOS reads `API_BASE_URL`
  per build config; Android has its own base URL constant.
- **Auth:** JWT, `Authorization: Bearer <token>`, 60-day expiry. The token
  embeds a session id (`sid`) checked against the `sessions` table on every
  request, so logout revokes server-side and immediately.
- **Not every endpoint needs a token.** `backend/src/auth/middleware.ts` has
  two preHandlers: `requireUser` (401s without a live session) and
  `optionalUser` (populates `req.user` when a valid token is present, shrugs
  otherwise). ~43 routes run on `optionalUser` — `GET /feed`, `/feed/new`,
  `/feed/trending`, `/posts/:id`, `/posts/:id/replies`, `/posts/by-user/:id`,
  `/posts/by-hashtag/:tag`, `/search`, `/tools`, `/tools/:id`,
  `/users/:username`, `/users/:id/followers|following`, `/trending` — so most of
  the read surface is anonymous-capable. **Opinions is not:** `/opinions/topics`
  and `/opinions/topics/:idOrSlug` were `optionalUser` for one day (2026-10-11,
  undone 2026-10-12) and are `requireUser` again; the web gates `/opinions*` and
  profile pages too. Reach for
  `tryCurrentUserId` (not `currentUserId`, which throws) inside those handlers,
  and widen the serializer's `viewerId` to `string | null`. The web app leans on
  this for its public browsing; see [web.md](web.md).

  Two Opinions reads stay on `requireUser` even though the page is public, and
  it's worth reading why before "finishing the job": `GET /opinions/me` and
  `/opinions/saved` are per-account by definition, and `POST /opinions/views`
  keys its dedupe on `(kind, target_id, user_id)` — which in Postgres never
  collides for a NULL user, so an anonymous viewer would insert a log row and
  bump the counter on every scroll-past. That's unbounded growth plus a free
  view-inflation lever. Counting anonymous views needs a different key (an
  IP/device hash) and a retention policy, not a preHandler swap.
- **Token storage:** web → `localStorage['lokips_token']`; iOS → Keychain;
  Android → `TokenStore`. Each client clears it on 401.
- **Serialization:** the backend owns the JSON shape
  (`backend/src/lib/serializers.ts`): snake_case rows → camelCase JSON, with
  `publicUser` vs `selfUser` deciding whether contact fields are exposed.

- **A GET can be stale.** While Postgres is unreachable the API is in cache
  mode: a GET it answered in the last ~10 minutes comes back as that earlier
  body with `X-Lokips-Stale: 1` (200, `no-store`); anything else is a fast 503
  `DatabaseUnavailable` — see [backend.md](backend.md) "Cache mode". The body
  is the normal shape, so clients need nothing; the header is there if one
  wants to say "offline".
- **Clips skip what won't play** (2026-10-16). A clip whose file fails to load
  is removed from the Clips list on all three clients and the next one takes
  its place — no "Video failed to load" screen (web `pages/Videos.tsx`, iOS
  `VideosView.skip`, Android `VideosViewModel.dropReel`).

### An invite code at sign-up

`POST /auth/signup` takes an optional `inviteCode` (migration 070). The schema
is Zod `.strict()`, so the field had to exist on the backend **before** any
client could send one — that ordering is the whole reason Android collected
codes for two days without submitting them. An unknown code never fails
sign-up: the response gains `inviteCodeInvalid: true` and the account is still
created. Android sends it from `SessionManager.signUp`, so every path that
creates an account carries it.

**The `/refer*` responses date in ISO-8601 strings, not epoch millis** — the
Android models parse them with `Instant.parse`, and a number renders as
nothing at all, silently. That is the opposite of every other date on this API.

> **Change responses additively.** iOS and Android are shipped binaries on
> user devices. A renamed or removed field breaks them for everyone who hasn't
> updated, and you cannot roll them back the way you can a web deploy. Add new
> fields; deprecate old ones over a release cycle.

## Media shape is one rule in three copies

Per the product spec *"Lokips — Media format (video and image posts)"*
(1 Oct 2026): `aspect = width / height`, vertical `<= 0.7`, horizontal `>= 1.2`,
square in between. Every surface **fits** the media — the single exception is a
vertical file in the vertical reels frame, which may fill. A horizontal file is
never cropped to fill; doing so is what cut faces off 16:9 talking-head clips
inside the 9:16 player.

| Client | File |
|---|---|
| web | `web/src/lib/mediaAspect.ts` + `mediaAspect.test.ts` |
| iOS | `ios/LokipsiOS/Utilities/MediaAspect.swift` |
| Android | `core/common/MediaAspect.kt` + `MediaAspectTest.kt` |

**These are duplicates, not a shared module** — there is no cross-language
source of truth available here. Change all three together or the same upload is
shaped one way on one client and differently on the next. The web and Android
tests assert the same boundary cases deliberately; they are the tripwire.

**Dimensions are persisted as of migration 050** — `posts.media_meta_json`, an
array *parallel* to `media_json` (`{width, height, duration?}` per item, entries
nullable, array may be shorter). It is separate rather than folded into
`media_json` because that is a plain string array in every shipped mobile build.
The serializer exposes it as `mediaMeta`.

Where the numbers come from: the upload route **probes images from their own
bytes** (`lib/imageSize.ts` — pure header parse, no dependency, no decode), so
image sizes are authoritative and not client-trusted. **Video is the exception** —
reading a container needs a demuxer this deployment has no ffprobe for, so a
clip's dimensions and duration are taken from multipart fields the client
measures and sends.

> **Reading it is still best-effort.** An entry can be null, the array can be
> short, and every row written before 050 reports nothing. Clients must index
> defensively and keep their measure-on-load fallback — which they all still
> have (`onLoadedMetadata`, `AVPlayerItem.presentationSize`,
> `Player.Listener.onVideoSizeChanged`).

**All three clients populate it**, via the same trick rather than threading a
parallel array through every composer: the upload remembers what it measured,
keyed by the URL it returned, and the post-creation choke point looks it up when
it builds the payload. So a composer that knows nothing about dimensions still
posts them.

| Client | Cache | Attached in |
|---|---|---|
| web | `lib/mediaMeasure.ts` | `lib/api/posts.ts` → `createPost` |
| iOS | `Utilities/MediaMetaCache.swift` (actor) | `PostService.create` |
| Android | `core/common/MediaMetaCache.kt` | `PostRepository.create` |

All three are bounded (100 entries, oldest evicted) and a miss is harmless. The
key is the **absolute** URL — the one that ends up in `media` — so normalise
before looking up or every lookup silently misses.

### Sharing a post into a DM

A message can carry a post (migration 049). Two **additive** fields on each
message in `GET /conversations/:id/messages`:

- `sharedPostId` — the id, or `null`
- `sharedPost` — `{ id, media, mediaMeta, mediaType, content, author }`, or
  `null` (`mediaMeta` and the normalised `mediaType` added 2026-10-05)

They are independent on purpose. Both `null` means nothing was shared; an id
with a `null` object means the viewer can no longer open the post (deleted,
unpublished, author inactive, or a block either way), which the client renders
as an unavailable card rather than dropping the message. Older shipped
iOS/Android builds ignore both and are unaffected. The send response
(`POST /conversations/:id/messages`) carries the same two fields plus
`deletedForEveryone: false`, so the sender's card needs no refetch.

A share is refused with **403 `NotAcceptingMessages`** ("This account is not
accepting messages.") when the recipient's current settings no longer allow
the sender — re-checked on every share, even in an existing thread — and with
**404 `PostUnavailable`** ("This post is no longer available.") when the
sender or a recipient can't open the post. Plain DMs keep the old rules.

Every post's `mediaType` is normalised server-side (a NULL type is read off the
first media URL), so clients no longer guess "video or photo" themselves.

`GET /conversations` labels the inbox row the same way: `lastMessage` also
carries `mediaUrl`, `sharedPostId` and `sharedPostMediaType` (the shared
post's normalised `mediaType`) — additive, 2026-10-04. Unlike the thread's
`sharedPost`, `sharedPostMediaType` is **kept** for a soft-deleted or
no-longer-openable post (a post delete keeps its media), so the row still reads
"Shared a clip" while the card shows unavailable; it is null only when the post
row is gone (FK `SET NULL`, which nulls `sharedPostId` too) or no type can be
read off it (e.g. a text post). Since 2026-10-05 `lastMessage` also carries
`documentName` and `deletedForEveryone` (a tombstone
has `body: ''` and every media/share/document field null). The preview skips
messages the viewer deleted "for me". A client
must not read an empty `body` as "photo": that is how a shared clip showed as
"📷 Photo" in the inbox. (All three clients use the fields; iOS since Blank 67,
through `MessagePreviewLabel`.)

`GET /share-recipients?q=&limit=&cursor=` (keyset-paged; `nextCursor` is null on the last page) is the "Search people" list — eligibility
filtered and ordered followers-first. A private account appears only when it
and the sender follow each other. It is **not** `/search?type=users`, which
applies no messaging rules. See [backend.md](backend.md).

## Feature flags

All default **off** except `DROPS_ENABLED` and `REFER_ENABLED`, all live in `backend/src/env.ts`. A flag that's off means
the routes are never registered, so the endpoint 404s rather than erroring.

| Flag | Effect when off |
|---|---|
| `WORK_ENABLED` | Jobs/Work is hidden — routes unregistered (`server.ts:302`), search bucket skipped, job credits disabled. **Being sunset (2026-09-12); rows retained pending sign-off.** |
| `OPINIONS_ENABLED` | Opinions / L.Topics — every `/opinions` route unregistered (404). **Removed from Android and web on 2026-10-22; data retained**; the shipped iOS app still has the screens and gets 404s. `selfUser().opinionId` is still sent. |
| `DROPS_ENABLED` | **Defaults on.** Drops (experimental, 2026-10-17) — when set `false`, `/drops` routes are unregistered (404). Android shows the Drops tab when `BuildConfig.DROPS_ENABLED` (on in debug and release); turn both off together. See [backend.md](backend.md) "Drops". |
| `REFER_ENABLED` | **Defaults on.** Refer & User Fest (Part C, 6 Nov 2026) — when set `false`, `/refer*` and the public `/invites/:code` are unregistered (404) and the Android section degrades to "Coming soon" rather than an error. The Android row is gated separately by its own local `refer_v1` flag, also on. See [backend.md](backend.md) "Refer & User Fest". |
| `PAYMENTS_ENABLED` | A dev payment provider auto-confirms every order **free**. Deploying production without Razorpay keys logs an error but does **not** block boot. |
| `SMS_ENABLED` | Phone OTPs log to stdout instead of sending |
| `EMAIL_ENABLED` | Verification/reset emails log to stdout instead of sending |
| `MAINTENANCE_MODE` | (on) every route except `/health` returns 503 |

Optional AI keys: `OPENAI_API_KEY` (search answers, `gpt-5-mini`; résumé
parsing; media insight, `gpt-4o-mini`) and `GROK_API_KEY` (media analysis,
`grok-4.3`). Each degrades gracefully when unset — no key, no network call.
**The LLM provider here is OpenAI and xAI, not Anthropic.**

`GIPHY_API_KEY` (message GIFs and the Drops sticker tray) is server-side only: the apps call `/api/v1/gifs/*`,
never GIPHY. Unset, GIFs are simply off — the picker says "GIFs are not available".
It is in the local `backend/.env`; production needs it set as a secret too.

## Conventions

- **TypeScript is loose.** `web/tsconfig.app.json` sets `strict: false` (though
  `noImplicitAny: true`). Don't assume null-safety is enforced; `web/tsconfig.json`
  is solution-style with `files: []`, so its compiler options do **not** apply
  to `web/src/`.
- **Validation:** Zod everywhere on the backend, `.strict()` so unknown fields
  are rejected rather than ignored.
- **Tests:** Vitest on both web and backend. Backend tests hit a **real
  Postgres** and reset the schema per file.
- **Package managers are mixed.** `web/package.json` declares
  `packageManager: pnpm@11.20.0` but ships only a `package-lock.json`, and CI
  uses `npm ci`. Follow CI (npm) unless a sub-project has only a pnpm
  lockfile. Don't add a third. The repo root has no `package.json`.
- **Comment style:** this codebase writes unusually thorough "why" comments
  (see `backend/src/db.ts`, `web/middleware.ts`, `downloads.lokips.com/config.js`).
  Match that when you touch non-obvious code.

## Repo-wide gotchas

- **`README.md` is materially wrong** about the database, the router, and the
  deploy topology. The table of specific errors is in
  [`../CLAUDE.md`](../CLAUDE.md). Don't trust it; don't cite it.
- **Backend CI tests against a Postgres service container** (added
  2026-09-30; previously it had none and every test failed to connect). See
  [deploy.md](deploy.md).
- **`supabase/` at the root is dead** — edge-function stubs, outside the
  deployed `web/` root, referenced only by the unused `test:edge-functions` script. The live database is AWS RDS
  Postgres (it was Supabase before that).
- **Two parallel deploy configs** (`deploy/` and `deploy/ec2/`) each with their
  own Caddyfile, compose file, and smoke script. `deploy/ec2/` is the one CI
  uses. See [deploy.md](deploy.md).
- **Version numbers are independent and diverged:** Android `2.0.31`, iOS
  `1.0.17`, downloads page advertises `1.0.19`. Don't assume they track.
- **The 5.7 MB PDF at the root is real input, not clutter.** `Tools Data Base 90
  CATEGRY , 1020..pdf` is the source catalogue (~1020 tools, 90 categories) for
  the marketplace, consumed by `backend/scripts/parse-tools.ts` →
  `import-tools.ts`. Don't delete it.
- **`stanhartley.com/` is the founder's personal site**, not part of the
  product. It just lives here.

## Where truth lives

| Question | Authority |
|---|---|
| What the API returns | `backend/src/lib/serializers.ts` + the route file |
| What config is required | `backend/src/env.ts` |
| What the schema is | `backend/src/schema.pg.sql` + `backend/src/migrations/` |
| What deploys to Netlify | Base directory `web/` + `web/netlify.toml` (each satellite has its own `netlify.toml`) — see [deploy.md](deploy.md) |
| Long-form backend reference | `docs/BACKEND-DOCS.md` |
| Anything in `docs/legacy/` | Historical — ignore |
