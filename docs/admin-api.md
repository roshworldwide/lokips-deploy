# Lokips Admin API

Spec: [`docs/specs/Lokips_Admin_Implementation.md`](specs/Lokips_Admin_Implementation.md).
Frontend: [`lokips-admin/`](../lokips-admin) (vendored from the handoff package,
unmodified). Its `src/api/types.ts` and `src/api/http.ts` are the contract.

**Status: nothing of the admin API is built yet.** This file currently holds
only the survey that section 0.1 of the spec asks for — what exists in the
backend today, and which of the two specs the admin depends on are actually
live. Read the "Blockers" section before starting section 2.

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
5. **"Opinions has been removed from Lokips"** (spec, line 23). Opinions is
   fully built and live in this repo — `opinions.routes.ts`, migrations 044–048,
   web and app screens — and the two v3 specs have Opinions sections. Read here
   as scope for *this* work only: **skip Opinions in the admin portal** (no
   Opinions KPIs, no Opinions triggers) and leave the product alone. Deleting
   Opinions from Lokips is a product decision and is not in this spec's task
   list.

## Deviations from the spec

Recorded as they are decided. So far:

| Spec says | Here | Why |
|---|---|---|
| Amazon SES (2.5) | Resend, via `emailProvider()` | What the backend already uses |
| AWS Secrets Manager / SSM (11) | Environment variables via `src/env.ts` | What the backend already uses; migrating is a separate change |
| `uuid` primary keys (2.1) | `admin_*` tables use uuid as specced; `admin_users.lokips_user_id` references `users(id)`, which is **`text`** | The existing `users.id` is text, not uuid |
