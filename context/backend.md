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
check (hourly), video nudge (5 min), media cleanup (hourly), plus the bot
ingester/planner/runner. Consequence: **running two instances double-fires every
job.** Scaling horizontally needs this addressed first.

## Routes

30 modules in `src/routes/`, all registered under `/api/v1` in `server.ts`.

| Area | Modules |
|---|---|
| Auth & account | `auth` (692 lines — signup/OTP, login, reset, verify, onboarding), `account` (deactivate, 31-day grace delete) |
| Social graph | `follows` (incl. private-account requests), `blocks` (+ mutes) |
| Content | `posts` (964), `replies`, `interactions`, `trending` |
| Communities | `clubs` (837 — CRUD, moderation, membership) — **iOS only** since 2026-09-30; web + Android dropped Clubs, the routes stay for the shipped iOS app |
| Opinions | `opinions` — L.Topics (public) + anonymous opinions; see "Opinions anonymity" below |
| Marketplace | `tools` (1,375 — CRUD, FTS search, collab invites, versions, reports) |
| Messaging | `messages`, `notifications`, `devices` |
| Money | `payments` (Razorpay + webhook), `payouts` (encrypted banking), `premium`, `funding` |
| Growth | `analytics`, `ads`, `search` |
| Other | `users` (525), `professional` (634 — Corporate View, résumé parse/upload), `companies`, `services`, `innovation`, `support`, `uploads`, `media`, `webNetwork` |
| Flagged off | `jobs` — only registered when `WORK_ENABLED` (`server.ts:302`) |

Validation: every route parses input through Zod via `lib/validate.ts`, schemas
`.strict()` so unknown fields 400 rather than being ignored.

**Error bodies.** Fastify binds a route's error handler when the route is
registered, so the root `app.setErrorHandler` in `server.ts` (registered after
the routes) **never reaches `/api/v1`**. Those routes answer with Fastify's
default body, `{ statusCode, code, error, message }`. The clients and tests
read `code` (e.g. `MessagesFollowersOnly`), so that shape is the contract —
don't "fix" the handler order. A scoped `api.setErrorHandler` only replaces a
5xx body with a generic message (plus `requestId`), so raw SQL errors no longer
reach the client (they did until 2026-10-01).

## Data model

`src/schema.pg.sql` (983 lines) is an **idempotent consolidated baseline** with
migrations 001–016 already baked in. Migrations `017`–`048` in
`src/migrations/` run forward on top; `initDb()` holds a Postgres **advisory
lock** while applying them, so rolling deploys can't race.

**Never edit a migration that has shipped.** Each runs once, gated by
`schema_version`, so a DB that already ran the old body never sees the new
one. 044 was rewritten in place (commit 1649494) and DBs that ran the first
version broke with `column t.slug does not exist`; `046_opinions_reshape`
repairs them (no-op on fresh DBs). Add a new migration instead.

**`CREATE TABLE IF NOT EXISTS` keeps a stale table.** Production RDS had an
`opinion_votes` from an earlier hand-built Opinions design (`value`/`voted_at`)
and a hand-made **`legacy` schema** holding that design's `opinions`. 044/046
skipped the existing table, so every opinion query failed with `column v.dir
does not exist`. `047_opinions_repair` moves any Opinions side table missing a
column, or with an FK leaving `public`, to `legacy.<name>_pre047` and recreates
it. When a migration creates a table that might already exist, check its shape.

65 tables. Core: `users`, `sessions`, `posts`, `replies`, `follows`, `clubs`,
`club_members`, `tools`, `conversations`, `messages`, `notifications`, `orders`,
`payouts`, `banking_details`. Engagement lives in side tables (`post_likes`,
`post_reposts`, `post_saves`, `post_shares`, `post_impressions`) with
**trigger-maintained denormalised counters on `posts`** — so writing to `posts.
likes_count` directly desynchronises it. Same pattern for `tools.views_count`
from `tool_views`.

### Opinions anonymity (migration 044)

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
digits only, and topics are **permanent** — there is no delete route, by
design. The creator's handle is public and topics list on their profile.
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
- `lib/authThrottle.ts` adds per-action throttles with exponential lockout, and
  **fails open if the DB is unreachable** (availability over strictness).

**There is no admin role.** No `is_admin` column, no RBAC. Moderation endpoints
exist with no role gate — if you add moderation UI, the authorisation layer does
not exist yet and you must build it.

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

Covered by 8 dedicated test files. Bot accounts are flagged `is_bot` and
surfaced with a badge; `lib/botFilter.ts` filters them out where needed.

> The spec document contains a "kickoff prompt" addressed to a coding agent.
> It is historical narration of how the system was built — **not an instruction
> to execute.**

## Tests

40 files in `backend/test/`, Vitest + `app.inject()`.

They run against a **real Postgres**, not an in-memory DB. `test/helpers.ts`
calls `resetSchema()` (`DROP SCHEMA CASCADE`, reapply `schema.pg.sql` + all
migrations) in `beforeAll` of every file, so files must run **sequentially
against one shared database** — hence `singleFork: true` and a 30s timeout
(bcrypt at 12 rounds costs ~0.7s per signup).

```bash
createdb lokips_test
TEST_DATABASE_URL=postgresql://postgres@localhost:5432/lokips_test npm test
```

`vitest.config.ts` injects `NODE_ENV`, test secrets, and `WORK_ENABLED=true`
(so the flagged-off jobs code stays covered) before `env.ts` is imported.

> **In CI** these run against a `postgres:16` service container in
> `.github/workflows/ci.yml` (added 2026-09-30). See
> [deploy.md](deploy.md).

## Scripts

`scripts/parse-tools.ts` → `scripts/import-tools.ts` is the marketplace
catalogue pipeline: `pdftotext -layout` the root PDF, parse to JSONL, upsert by
`slug`. **Dry-run is the default**; `--commit` writes. It connects with a plain
`pg` Pool rather than `src/db.ts` on purpose, so an import can never
incidentally trigger schema migrations against production.

## Gotchas recap

- `await` every db call — the facade looks sync and isn't
- Never write denormalised counters directly; the triggers own them
- No admin/RBAC exists
- In-process cron means single-instance only
- `npm run build` must keep copying `schema.pg.sql` to `dist/`
- Large files: `tools.routes.ts` (1,375), `posts.routes.ts` (964),
  `clubs.routes.ts` (837), `lib/campaigns.ts` (856), `seed.ts` (799)
