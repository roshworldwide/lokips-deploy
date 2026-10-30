# Lokips Admin API

Spec: [`docs/specs/Lokips_Admin_Implementation.md`](specs/Lokips_Admin_Implementation.md).
Frontend: [`lokips-admin/`](../lokips-admin) (vendored from the handoff package,
unmodified). Its `src/api/types.ts` and `src/api/http.ts` are the contract.

## Status

| Spec section | State |
|---|---|
| 1 Hosting and domains | **DNS live, build wrong.** `adminras.lokips.com` CNAMEs to the Netlify site, but that project is a **Netlify Drop** deploy still serving the hero-cards panel — see Hosting below |
| 2 Sign-in | **Built** — `backend/src/admin/` |
| 3 Tracking additions | **Built** — catalogue only; the apps must send the new client events |
| 4 Analytics endpoints | **Built** |
| 5 Drops endpoints | **Built** |
| 6 Revenue endpoints | **Built** — but see the revenue split below |
| 7 Notifications endpoints | **Built** |
| 8 Automations engine | **Built** |
| 9 Team, activity, sessions | **Built** |
| 10 Frontend changes | **Built** — passkeys, `/invite`, `/forgot`, `/reset` |
| 11 Security checklist | Partly — see below |
| 12 Tests | The database-free half; the rest needs Postgres |
| 13 Rollout | Not started |

Everything is downstream of Tracking v3 and Notifications v3, which are merged
but **not deployed**, so there is still nothing in any database for the
endpoints to read. Deploying the backend is what turns this on.

### What will still read zero after the deploy

Three things are built and correct but have no data behind them yet. Worth
knowing before anyone reads the dashboard as a product fact:

1. **Drops events are not tracked.** `drops.routes.ts` makes no
   `trackServer()` call, so none of the 22 drop events is ever emitted. The
   `drops_posted`, `drop_views` and `drop_likes` metrics therefore stay 0.
   Mitigated for the parts that can be: `lib/adminSummaries.ts` computes the
   per-Drop-event counters and the Drops segments from the `drops` and
   `drop_views` **tables** instead, so the Top Drop events card and the
   "Dropped in the last 7 days" segment work without the event pipeline.
2. **The new client events need the apps.** `profile_edit_closed`,
   `drops_closed` and `wn_tool_clicked`'s `query_id` are app-sent (spec
   section 3). Until iOS, Android and web send them, the "Left Edit profile"
   and "Left Drops" automations never trigger and `wn_click_rate` reads 0.
3. **`profile_completed` and `photo_added` need emitting.** Both are server
   events the catalogue now defines but no write path emits yet, so the
   funnel's "Completed profile" step and the "Add a profile photo"
   automation's cancel condition are inert.

### The revenue split has no data model

`lokipsSharePaise` reports the whole gross and `payoutsPendingPaise` reports 0,
because that is what the data says. Nothing in this backend defines a platform
fee, commission or take rate; `payouts` has no link to a booking (no
`order_id`, and no `pending` status); and these are Lokips' own fixed-price
services (`srv-1`…`srv-10` in `lib/orders.ts`), not a marketplace taking a cut.

**This needs a product decision, not a query.** If Developer Help becomes a
marketplace, it needs a fee column and a link from payouts to bookings.
Inventing a percentage would put a fabricated number on an investor-facing
page. See `backend/src/admin/services.ts`.

### What is built

Run it with `npm run admin:dev` (port `ADMIN_API_PORT`, default 4100);
`npm run admin:start` in production. It is a separate process from the product
API and must stay that way.

```
backend/src/admin/
  server.ts     entry point; checks its tables exist, never runs migrations
  range.ts      IST date ranges — every bucket is an IST calendar day
  metricsRead.ts  sum / avg / last / rate over admin_daily_metrics
  services.ts   srv-* -> the two revenue buckets, and why there is no split
  segments.ts   the 8 campaign segments, as SQL
  automations.ts  the 12 triggers and 8 condition attributes
  copyRules.ts  the server half of copy-rules.ts, wording kept identical
  testPush.ts   the Test button — bypasses the caps on purpose
  app.ts        CORS, CSRF, rate limits, error envelope, requireAdmin
  session.ts    the __Host- cookie, 30-min idle / 12-hour absolute
  password.ts   argon2id via hash-wasm
  totp.ts       RFC 6238, hand-written, tested against the published vectors
  passkeys.ts   WebAuthn, sign-in and enrolment
  lockout.ts    5 per email / 20 per IP per 15 minutes
  secrets.ts    AES-256-GCM for the TOTP seeds, ADMIN_ENC_KEY
  activity.ts   admin_activity (shown) and admin_security_log (not shown)
  routes/       auth, invites, team, metrics, notifications, automations
  cli/invite.ts npm run admin:invite -- --email <address>

backend/src/lib/
  adminMetrics.ts     the refresh job (runs in the MAIN backend)
  adminSummaries.ts   user_activity_summary + Drop-event counters
  automationEngine.ts matcher, worker and campaign sender (main backend)
```

Tables: migrations `062_admin_portal` and `063_admin_metrics_and_config`.

**Where things run** (section 8.3): the admin API only reads and writes
configuration. The refresh job, the automation matcher and worker, and the
campaign sender all run in the **main backend**, wired in `server.ts`, because
they need the event bus and the push sender. Configuration changes are picked
up within 60 seconds.

New environment variables (`src/env.ts`): `ADMIN_API`, `ADMIN_API_PORT`,
`ADMIN_WEB_ORIGIN`, `WEBAUTHN_RP_ID`, `ADMIN_ENC_KEY`, `ADMIN_INVITE_BASE_URL`.
`ADMIN_ENC_KEY` is required when `ADMIN_API=true`, and the app refuses to boot
if `WEBAUTHN_RP_ID` does not match `ADMIN_WEB_ORIGIN`'s host — a passkey
registered against the wrong rpID cannot be repaired, only re-enrolled.

### Security checklist (section 11) — where it stands

Done: CSRF on every write, CORS pinned to one origin with credentials, 10/min
per IP on auth routes and 300/min per session elsewhere, 64 KB bodies, cookie
and authorization headers redacted from logs, `{ message }` errors with no
stack traces, HSTS and `Cache-Control: no-store`, `noindex` on the frontend.

Outstanding:
- **Run `backend/scripts/admin-db-role.sql`.** The role is written but has not
  been created on any database, so the API still connects with `DATABASE_URL`
  — the same role as the product API — and section 11's separation is notional
  until it does. One command, as a superuser or the database owner:

  ```bash
  psql "$DATABASE_URL" -v role_password="'$(openssl rand -base64 32)'" \
       -f backend/scripts/admin-db-role.sql
  ```

  Then point the admin API's own `DATABASE_URL` at `lokips_admin_api`. The
  script verifies itself — it raises if the role can reach `analytics_events`,
  `users.email`, `users.password_hash`, `messages` or `banking_details`, and
  also if it *cannot* reach what it needs.

  `backend/test/admin-db-grants.test.ts` keeps the grant list in step with what
  the code queries, so a new query against an ungranted table fails in CI
  rather than with "permission denied" on a production dashboard.
- `user_activity_summary` now exists (migration 063) and is filled by
  `lib/adminSummaries.ts`.
- No dependency audit in CI for either project.

### First admin

Locally, with dev dependencies installed:

```bash
cd backend
npm run admin:invite -- --email bapu@example.com
```

**On the server, use the compiled build.** `npm run admin:invite` runs through
`tsx`, which is a devDependency the production image does not carry — it fails
with `tsx: not found`. Run it inside the **backend** container, not `admin-api`:
creating an invite calls `initDb()`, and the admin API deliberately connects as
a role with no right to touch the schema.

```bash
cd ~/lokips/deploy/ec2
docker compose -f docker-compose.prod.yml --env-file .env.production   exec -T backend node dist/admin/cli/invite.js --email bapu@example.com
```

Prints a single-use link valid 72 hours. A new invite for the same address
replaces any earlier one, so there is never more than one live link. There is
no public sign-up.

---

## Survey (spec section 0.1)

### Tracking v3 — **not live**

The admin's every number comes from Tracking v3's `analytics_events` table and
`rpt_*` views. Neither is on `main`.

| | Where |
|---|---|
| Implemented | `feat/event-tracking-v3` — 8 commits, ~5,200 insertions, **unmerged** |
| `analytics_events` v3 (partitioned, `properties` jsonb) | `backend/src/migrations/060_analytics_events_v3.ts` (branch) |
| `rpt_*` views | `backend/src/migrations/056_analytics_reporting_views.ts` (branch) — `rpt_events`, `rpt_daily_active`, `rpt_retention`, `rpt_drops_daily`, `rpt_opinions_daily`, `rpt_notifications_daily`, `rpt_notification_suppressions`, `rpt_web_network`, `rpt_devhelp` |
| `trackServer()` and the event allowlist | `backend/src/lib/` + `backend/src/routes/events.routes.ts` (branch) |
| Docs | `docs/tracking.md` (branch) |

What is on `main` instead is the **v1** table, `backend/src/migrations/035_analytics_events.ts`:
a single unpartitioned table with `properties_json text`, no event allowlist
(only a forbidden-property denylist), no `trackServer()` and no views. Ingest is
`POST /api/v1/analytics/events` in `backend/src/routes/analytics.routes.ts`,
which the apps call directly; nothing is emitted server-side after a write. The
existing `/api/v1/analytics/*` endpoints are **creator-facing** (a user's own
post impressions, best time to post, tool viewers, their own revenue) — they are
not a product-analytics surface and the admin cannot reuse them.

Consequence: until that branch is merged **and** deployed, every KPI, timeseries,
retention, funnel, platform-split, Drops and top-categories endpoint has no
source. Rollout step 3 covers this — serve `value: null` ("Not live yet").

### Notifications v3 — **not live**

| | Where |
|---|---|
| Implemented | same branch, `backend/src/lib/notifications/{engine,rules,triggers,jobs,render,install}.ts` |
| Tables | `backend/src/migrations/057_notifications_v3.ts` (branch) — `notification_prefs`, `notification_daily_counters`, `notification_last_sent`, `nudge_log`, plus columns on `notifications` |
| Template deck | `config/notification_templates.json`, read by `lib/notifications/render.ts` (branch) |
| Docs | `docs/notifications.md` (branch) |

The engine live on `main` is the **v2 copy deck** (migration 040):

- `backend/src/lib/pushNotify.ts` — `pushTo()`, with `gate()` doing caps,
  cooldowns and quiet hours, and `inferCategory()` mapping type → category;
- `backend/src/lib/engagementPush.ts` — 10-minute batching of
  like/reply/repost/follow (`BATCH_WINDOW_MS`), `flushPushBatches()`;
- `backend/src/lib/notifCrons.ts` — `runPostLowReachCheck`,
  `runCollabPendingCheck`, `runVideoFollowNudge`;
- `backend/src/lib/campaigns.ts` — re-engagement campaigns, reading
  `analytics_events` for "hasn't searched in 30 days"-style targeting;
- tables `push_log`, `push_batches` (migration 040), `campaign_sends`
  (migration 037).

Its copy is the Hinglish roast copy with emoji that Notifications v3 section 0.1
says to delete. **Admin spec section 7.1 ("templates move into the database")
therefore has two sources to reconcile, not one:** the v2 copy in code/migrations
on `main`, and the v3 JSON deck on the branch. Migrate from the v3 deck; delete
the v2 copy.

### Product tables

All in `backend/src/schema.pg.sql` unless noted. 62 tables there, plus migrations.

| Thing | Table(s) |
|---|---|
| Users | `users` (`id text`, not uuid) |
| Profiles | columns on `users`, plus `user_professional`, `user_interests` |
| Posts / threads | `posts`, `replies`, `post_likes`, `post_reposts`, `post_saves`, `post_impressions`, `post_hashtags` |
| Drops and Drop events | `drop_events`, `drops`, `drop_likes`, `drop_views`, `drop_replies` — migration `058_drops.ts`; stickers in `059_drop_stickers.ts` |
| Opinions | migrations `044`–`048`; `backend/src/routes/opinions.routes.ts` |
| Bookings | `service_bookings` (`amount_inr integer`, status `pending/paid/completed/cancelled`) |
| Payments | `orders`, `payment_events`, `payouts`, `banking_details` |
| Follows / blocks | `follows` (`follower_id`, **`followed_id`**), `user_blocks`, `user_mutes`, `follow_requests` |
| In-app notifications | `notifications` |

**Money units.** `service_bookings.amount_inr` is **whole rupees**. The admin
contract is **integer paise** (`grossPaise`, `lokipsSharePaise`,
`payoutsPendingPaise`). Multiply by 100 at the boundary; do not change the
column. `orders` is the place to check for a paise-accurate amount before
falling back to `amount_inr * 100`.

**Account flags.** `users.is_internal` — migration 040. `users.is_bot` —
migration **055**, which is written but **not yet applied in production**.
`backend/src/lib/botFilter.ts` has the SQL fragment every report must use:
`humanSql(alias)` → `COALESCE(alias.is_bot, 0) = 0`. Section 9 of Tracking v3
requires excluding both flags from every metric.

`user_activity_summary`, named in security checklist section 11, **does not
exist** anywhere in the repo. Either create it or drop it from the grant list.

### Device tokens

`devices` (`schema.pg.sql`): `user_id`, `apns_token text UNIQUE`,
`platform CHECK (platform IN ('ios','android'))`, `created_at`, `last_seen_at`.
Routes in `backend/src/routes/devices.routes.ts`; sending in
`backend/src/lib/pushNotify.ts` (APNs) and `backend/src/lib/fcmPush.ts` (FCM).

**There is no web push.** The admin's `platform` filter offers
`all|ios|android|web`, and segment counts are specified as "device-token
existence". For `platform=web` there are no tokens, so a web segment count is
always 0 — report it as such rather than silently folding web into the total.

### Email

**Resend, not SES.** `backend/src/providers/email.ts`: `emailProvider()` returns
`ResendEmailProvider` when `EMAIL_ENABLED && RESEND_API_KEY && EMAIL_FROM`, else
a dev provider that logs. Message builders (`verificationEmail`,
`passwordResetEmail`, …) live in the same file.

Deviation from spec section 2.5, which says Amazon SES: the invite and reset
emails will go through `emailProvider()`, which is what "the existing
transactional email" means here. No new provider.

### Secrets

`backend/src/env.ts` — one zod schema over `process.env`, with cross-field
`require()` checks (e.g. `RESEND_API_KEY` is required when `EMAIL_ENABLED`).
Nothing reads AWS Secrets Manager or SSM. Deployment is EC2 via
`deploy/ec2/01-deploy.sh`, with the environment supplied on the host.

Deviation from security checklist section 11, which says Secrets Manager or SSM:
the admin API will take its secrets the same way the existing backend does.
Moving the whole backend to Secrets Manager is a separate change, not part of
this one.

Relevant existing variables: `JWT_SECRET`, `DATABASE_URL`, `PGSSL`,
`PG_POOL_MAX`, `CORS_ORIGIN`, `ADMIN_TOKENS`, `ADMIN_ALLOWED_ORIGINS`.

---

## Hosting, as it actually stands

`adminras.lokips.com` resolves (CNAME to `adminraslokips.netlify.app`), but the
portal is not what it serves.

**The Netlify projects are all "Netlify Drop" deploys** — dragged-in folders,
with no repository connected. Two consequences that are easy to miss:

- **`netlify.toml` is never read.** It only applies to a Git-connected build,
  so the SPA rewrite and every security header were absent. `public/_redirects`
  and `public/_headers` now carry them instead, because Vite copies `public/`
  into `dist/` and they travel with the folder.
- **There is no "Base directory" setting**, so the project cannot be pointed at
  `lokips-admin/`. It still serves `admin.lokips.com/`, the hero-cards panel —
  which is why the domain shows an admin-token login.

To finish: either connect the repo (base directory `lokips-admin`, which also
makes `netlify.toml` apply), or build locally and drag `lokips-admin/dist`.

A plain `npm run build` is refused if `VITE_USE_MOCK=true` is in `.env`, which
it is for anyone who has run the portal locally. Measured: mock on emits a
`mock-*.js` chunk and `member1@example.com`; mock off or unset emits neither.
Use `VITE_USE_MOCK=false VITE_ADMIN_API_URL=https://adminras-api.lokips.com npm run build`,
or `ALLOW_MOCK_BUILD=1` for a deliberate demo bundle.

**`admin.lokips.com` is currently broken**: its CNAME points at
`lokipsadmin.netlify.app`, a name that stopped existing when the project was
renamed. The curation panel needs its own site, or that record should go.

---

## Decisions taken (2026-10-22, Bapu)

| Question | Answer |
|---|---|
| Portal domain | **`adminras.lokips.com`**. The curation panel keeps `admin.lokips.com`. |
| Admin API origin | **`adminras-api.lokips.com`** (staging: `adminras-api-staging.lokips.com`) |
| `WEBAUTHN_RP_ID` | **`adminras.lokips.com`** — fixed now, because every passkey is bound to the rpID it was registered against |
| Frontend host | **Netlify**, headers ported from `vercel.json` into `lokips-admin/netlify.toml` |
| `feat/event-tracking-v3` | **Merged** into `main` (`db5f9f7`), with the 056→061 ordering fix |

---

## Blockers

These need a decision or an action outside this repo before the matching part of
the spec can be built.

1. ~~**`admin.lokips.com` is already taken.**~~ **Resolved** — see Decisions
   above. The original problem, kept because it explains the naming: It is the live Trending/News
   curation panel — `admin.lokips.com/` in this repo, a Vite + Nitro app on
   **Netlify**, talking to `backend/src/routes/heroCards.routes.ts` with
   `ADMIN_TOKENS` bearer auth (see `context/admin.md`). Spec section 1 puts the
   new portal on that exact domain and section 1 also says "This portal is
   separate from the existing Trending and News curation panel. Don't merge
   them now." Both cannot hold. One of the two has to move, which also changes
   `WEBAUTHN_RP_ID` and the WebAuthn origin — a passkey registered against one
   rpID does not work on another, so this has to be settled **before** section 2
   is built, not after.
2. ~~**Vercel vs Netlify.**~~ **Resolved: Netlify.** Headers ported into
   `lokips-admin/netlify.toml`; `vercel.json` is kept but is not what serves
   the site. Both files pin `connect-src` to the API origin and must be changed
   together.
3. **`feat/event-tracking-v3` is merged** (`db5f9f7`) but **not yet deployed.**
   Merging fixed the source dependency; the views and tables only exist once
   the backend is released and `runMigrations()` applies 057, 060 and 061.
   Until then every analytics endpoint still has nothing to read.

   Merging it also surfaced a boot-breaking bug: the `rpt_*` views sat at
   version 056, four migrations *before* the v3 `analytics_events` they select
   from (060), so `CREATE VIEW` would have thrown and aborted the whole
   migration run. Renumbered to 061, guarded by
   `backend/test/migration-order.test.ts`.
4. **Migration 055 is not applied in production.** `users.is_bot` comes from it,
   and every report has to exclude bots. See
   `.claude`-adjacent notes and `backend/scripts/verify-seo-sql.mjs`.
5. ~~**"Opinions has been removed from Lokips"**~~ **Resolved by the product,
   not by this work.** As of 2026-10-22 Opinions is behind `OPINIONS_ENABLED`
   (default off) and has been removed from the web and Android clients and
   from iOS 1.0.20; the backend routes and the data are kept. So the spec's
   line 23 is simply true now. For this portal it means what it always meant:
   **no Opinions KPIs and no Opinions triggers.** `rpt_opinions_daily`
   (migration 061) still exists and still works — leave it, it costs nothing
   and the data is still there — but nothing in the admin should read it.

## Deviations from the spec

Recorded as they are decided. So far:

| Spec says | Here | Why |
|---|---|---|
| AWS Secrets Manager / SSM (11) | Environment variables via `src/env.ts` | What the backend already uses; migrating is a separate change |
| `uuid` primary keys (2.1) | `text` ids throughout, via `makeId()` | `admin_users.lokips_user_id` references `users(id)`, which is `text`; a uuid column could not be joined to it |
| `timestamptz` (2.1) | `bigint` epoch ms, serialised to ISO at the edge | Every timestamp in this schema is bigint; mixing conventions is how an IST report ends up 5.5 hours out |
| `bytea` for hashes and keys (2.1) | hex `text` | `db.ts` is a positional-parameter facade; Buffers need their own binding care. Same security property |
| KMS envelope encryption for `totp_secret_enc` (2.1) | AES-256-GCM under `ADMIN_ENC_KEY` | Nothing here reads KMS; banking PII, which is more sensitive, is already protected exactly this way |
| GeoIP city/country for a session (2.1) | `'Unknown'` | No GeoIP database in the repo, and adding one means shipping and licensing a ~60 MB .mmdb. The part that matters — never storing the IP — is kept |
| `admin.lokips.com` (1) | `adminras.lokips.com` | Taken by the curation panel, which the same section says to keep separate |
| Vercel (1) | Netlify | Every other site in this monorepo is on Netlify |
| Amazon SES (2.5) | Resend, via `emailProvider()` | What the backend already uses. `EmailMessage.html` was made optional so a plain-text email is expressible at all |
