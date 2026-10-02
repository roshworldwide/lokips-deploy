# Backend API — `backend/`

**Last verified:** 2026-09-27 · Fastify 4 + **PostgreSQL** + Zod + JWT

The single API behind all four clients. ~120 files / ~24k lines, 30 route
modules, 65 tables. Listens on **:4000**, everything under **`/api/v1`**.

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
| Communities | `clubs` (837 — CRUD, moderation, membership). **Mobile-only as of 2026-09-27** — the web app dropped Clubs; iOS/Android still use these routes, so they must keep working |
| Opinions | `opinions` (282 — mounts `/topics` *and* `/opinions`, registered with no prefix). L.Topics are attributed; opinions are **pseudonymous** (Opinion ID, never an account). **Read the serializer doc before touching it** |
| Marketplace | `tools` (1,375 — CRUD, FTS search, collab invites, versions, reports) |
| Messaging | `messages` (DMs, **plus `GET /share-recipients`** — the eligibility-filtered "Search people" list for sharing a post), `notifications`, `devices` |
| Money | `payments` (Razorpay + webhook), `payouts` (encrypted banking), `premium`, `funding` |
| Growth | `analytics`, `ads`, `search` |
| Other | `users` (525), `professional` (634 — Corporate View, résumé parse/upload), `companies`, `services`, `innovation`, `support`, `uploads`, `media`, `webNetwork` |
| Flagged off | `jobs` — only registered when `WORK_ENABLED` (`server.ts:302`) |

Validation: every route parses input through Zod via `lib/validate.ts`, schemas
`.strict()` so unknown fields 400 rather than being ignored.

## Data model

`src/schema.pg.sql` (983 lines) is an **idempotent consolidated baseline** with
migrations 001–016 already baked in. Migrations `017`–`045` in
`src/migrations/` run forward on top; `initDb()` holds a Postgres **advisory
lock** while applying them, so rolling deploys can't race.

68 tables. Core: `users`, `sessions`, `posts`, `replies`, `follows`, `clubs`,
`club_members`, `tools`, `conversations`, `messages`, `notifications`, `orders`,
`payouts`, `banking_details`. Migration 044 adds `topics`, `opinions`,
`opinion_votes`; 045 adds `users.opinion_handle` (backfilled, UNIQUE, with a
`gen_opinion_handle()` DEFAULT so every insert path gets one).

Migration 047 adds `messages.shared_post_id` (nullable FK → `posts`,
**`ON DELETE SET NULL`** so deleting a post never deletes someone's message) for
the inbox share card. Its `ALTER` lives in the POSTS section of
`schema.pg.sql`, not beside the other `messages` columns, because `messages` is
created *before* `posts` and the FK needs its target to exist.

> **`/share-recipients` and `POST /conversations` must agree.** The list applies
> the same block / `allow_messages` / `is_private` / `who_can_message` predicate
> that the send path enforces. If they diverge, the app offers a row and then
> rejects the send — the exact failure the share spec was written to prevent.
> Change one, change both; `test/share-inbox.test.ts` asserts both halves.

`/share-recipients` is **keyset-paginated**: `?limit&cursor`, returning
`nextCursor` (null on the last page, so the client stops without a final empty
request). The ordering is `(follows_me DESC, is_verified DESC, username ASC)`,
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

> **Name collision:** `opinion_votes.opinion_id` is a foreign key to
> `opinions(id)`. `users.opinion_handle` is a user's public pseudonym. They are
> unrelated — which is exactly why the user column is *not* called `opinion_id`.

Engagement lives in side tables (`post_likes`,
`post_reposts`, `post_saves`, `post_shares`, `post_impressions`) with
**trigger-maintained denormalised counters on `posts`** — so writing to `posts.
likes_count` directly desynchronises it. Same pattern for `tools.views_count`
from `tool_views`.

Search uses a GIN FTS index on `tools.search_tsv` plus a `pg_trgm` trigram
index. Feed pagination is keyset, not offset.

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
- **Opinion pseudonymity is a one-way door.** Opinions carry the author's
  `users.opinion_handle` (migration 045) — `opinion` + 6 alphanumerics, stable per
  account — and never `author_id`, a username or an avatar. `publicOpinion()` in
  `lib/serializers.ts` is the *only* serializer for an opinion.
  The pseudonym protects anyone only while these hold:
  - `opinion_handle` is in `selfUser()` and **nowhere else** — never `publicUser()`,
    never a profile/search/follower/mention payload.
  - No "opinions by user X" endpoint, no opinion count on a profile — either
    lets a caller correlate a named account with pseudonymous text.
  - `OPINION_SELECT` in `opinions.routes.ts` joins `users` for `opinion_handle`
    **only**. Widening that select list is the likeliest way to leak identity.

  A breach is retroactive and total: it attributes every opinion the account has
  already written, and you cannot un-publish what a client has cached.
  `isMine`/`myVote` are safe — computed per-viewer against the caller's own id.
  `/opinions/mine` is the sole route to your own and is gated to you.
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

42 files in `backend/test/`, Vitest + `app.inject()`.

`test/opinions.test.ts` pins the anonymity contract — it asserts that no opinion
response carries an author under any key, for any viewer, and that the author's
id/handle appears nowhere in the serialized body. Those assertions are the
invariant, not a snapshot: if they fail, fix the code, don't update the test.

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

> **These tests do not run in CI.** `.github/workflows/ci.yml` provisions no
> Postgres service, so the connection to `localhost:5432` fails. See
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
