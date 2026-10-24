# Lokips Admin: backend and launch

**For Claude Code.** The Lokips Admin frontend is finished. It's in the `lokips-admin` folder next to this file: React, TypeScript and Vite, a static site. It runs today on sample data. Your job is to build the admin API it calls, on the Lokips AWS backend, and to launch both.

The portal does two things:
- shows Lokips analytics, so Bapu can check them from his phone and show investors;
- manages push notifications: templates, rules, campaigns, A/B results and event-triggered automations.

**Everyone who signs in has the same access.** There are no roles.

Read this whole file first. Then read these, in this order:
1. `lokips-admin/README.md`, `lokips-admin/src/api/types.ts` and `lokips-admin/src/api/http.ts`. **These are the contract.** Every path, query string and response shape must match them exactly.
2. `Lokips_Event_Tracking_v3.md`. Its `analytics_events` table is where every number here comes from.
3. `Lokips_Notifications_v3.md`. It describes the notification engine that the admin configures.

**Opinions has been removed from Lokips.** Skip every Opinions part of those two files. Drops stays, with two kinds: **account drops** (a person's own drops) and **event drops** (drops posted into a public Drop event).

---

## 0. Your tasks, in order

1. Read the backend repository. Find:
   - `analytics_events` and the `rpt_*` views (Tracking v3);
   - the notification engine and its tables (Notifications v3);
   - the users, profiles, posts, drops, Drop events, bookings and payments tables;
   - the device-token table;
   - how email is sent;
   - how secrets are loaded.

   Write the findings at the top of `docs/admin-api.md`. If Tracking v3 or Notifications v3 isn't live yet, say so there. The analytics and notification parts below depend on them.
2. Set up hosting and domains (section 1).
3. Build sign-in (section 2) and the first-admin script. Deploy the frontend with the real API, and check that Bapu can sign in.
4. Add the tracking additions (section 3).
5. Build the analytics endpoints: metrics, Drops and revenue (sections 4 to 6).
6. Build the notification endpoints (section 7). Templates move from the JSON file into the database.
7. Build the automations engine (section 8).
8. Build team, activity and sessions (section 9).
9. Make the frontend changes (section 10).
10. Work through the security checklist (section 11) and the tests (section 12). Then follow the rollout (section 13).

---

## 1. Hosting and domains

| Part | Where | Notes |
|---|---|---|
| Frontend | Vercel project from `lokips-admin`, domain **`admin.lokips.com`** | Environment variables: `VITE_USE_MOCK=false`, `VITE_ADMIN_API_URL=https://admin-api.lokips.com`. `vercel.json` already has SPA routing, security headers, a Content-Security-Policy (CSP) and `noindex`. Keep a separate Vercel preview with `VITE_USE_MOCK=true` for demos if Bapu wants one |
| Admin API | The Lokips AWS backend, as **its own deployable** (its own container, Lambda or service) on **`admin-api.lokips.com`** | Not mounted on the public app API. A bug in one must not expose the other |
| Database | The existing Postgres | The admin API connects with its own role (section 11) |

- **Per environment:** the admin API reads its own origin settings from environment variables:
  - `ADMIN_WEB_ORIGIN` (`https://admin.lokips.com`, or `https://admin-staging.lokips.com` on staging), used for CORS, the CSRF check and the WebAuthn origin;
  - `WEBAUTHN_RP_ID` (`admin.lokips.com`, or `admin-staging.lokips.com`).

  The CSP in `vercel.json` already allows both `admin-api.lokips.com` and `admin-api-staging.lokips.com`. If the API lives anywhere else, change `connect-src` to match.
- This portal is separate from the existing Trending and News curation panel. Don't merge them now.
- Both hosts are on `lokips.com`, so browser requests between them count as same-site. The `SameSite=Strict` cookie below works with `credentials: "include"`.

**CORS on the admin API:**
- `Access-Control-Allow-Origin`: exactly `ADMIN_WEB_ORIGIN`, never `*`;
- `Access-Control-Allow-Credentials: true`;
- methods `GET, POST, PUT, PATCH, DELETE`, and header `Content-Type`;
- answer preflight `OPTIONS` requests.

---

## 2. Sign-in

### 2.1 Tables

```sql
CREATE TABLE admin_users (                 -- a row is created when an invite is finished (2.5), never before
  id               uuid PRIMARY KEY,
  email            citext UNIQUE NOT NULL,
  name             text NOT NULL,
  password_hash    text NOT NULL,            -- argon2id
  totp_secret_enc  bytea NOT NULL,           -- encrypted with a KMS key (envelope encryption)
  totp_last_step   bigint,                   -- last accepted 30-second step, to block replays
  lokips_user_id   uuid,                     -- the member's own Lokips account, for test pushes
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_active_at   timestamptz NOT NULL DEFAULT now(),
  removed_at       timestamptz               -- removed members keep their row; a new invite reactivates it
);

CREATE TABLE admin_passkeys (
  id              uuid PRIMARY KEY,
  admin_user_id   uuid NOT NULL REFERENCES admin_users(id),
  credential_id   bytea UNIQUE NOT NULL,
  public_key      bytea NOT NULL,
  sign_count      bigint NOT NULL DEFAULT 0,
  transports      text[],
  name            text NOT NULL,             -- "iPhone", "MacBook"
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_used_at    timestamptz
);

CREATE TABLE admin_sessions (
  id              uuid PRIMARY KEY,
  admin_user_id   uuid NOT NULL REFERENCES admin_users(id),
  token_hash      bytea UNIQUE NOT NULL,     -- SHA-256 of the cookie value; the raw token is never stored
  device          text NOT NULL,             -- "iPhone · Safari", from the user agent
  location        text NOT NULL,             -- city and country from an offline GeoIP lookup at sign-in; never the IP
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_active_at  timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,      -- created_at + 12 hours
  revoked_at      timestamptz
);

CREATE TABLE admin_login_challenges (
  id              uuid PRIMARY KEY,
  admin_user_id   uuid NOT NULL REFERENCES admin_users(id),
  expires_at      timestamptz NOT NULL,      -- 5 minutes
  attempts        int NOT NULL DEFAULT 0,
  used_at         timestamptz
);

CREATE TABLE admin_tokens (                  -- invites and password resets
  token_hash      bytea PRIMARY KEY,
  kind            text NOT NULL CHECK (kind IN ('invite','reset')),
  email           citext NOT NULL,
  created_by      uuid REFERENCES admin_users(id),
  pending_name    text,                      -- invite only, set by /start
  pending_password_hash text,                -- invite only, set by /start
  pending_totp_enc bytea,                    -- invite only: secret shown during setup
  attempts        int NOT NULL DEFAULT 0,    -- wrong codes at /finish
  expires_at      timestamptz NOT NULL,      -- invite 72 hours, reset 30 minutes
  used_at         timestamptz
);

CREATE TABLE admin_webauthn_challenges (     -- passkey sign-in has no user yet, so it can't use admin_login_challenges
  id              uuid PRIMARY KEY,
  challenge       bytea NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('login','register')),
  admin_user_id   uuid REFERENCES admin_users(id),   -- set for 'register' only
  expires_at      timestamptz NOT NULL,      -- 2 minutes
  used_at         timestamptz
);

CREATE TABLE admin_auth_failures (            -- lockout
  key             text NOT NULL,             -- 'email:<email>' or 'ip:<hash>'
  at              timestamptz NOT NULL DEFAULT now()
);
```

### 2.2 Session cookie

- **Name:** `__Host-lokips_admin`. **Value:** 32 random bytes, base64url. **Attributes:** `HttpOnly; Secure; SameSite=Strict; Path=/`, with no `Domain`.
- The cookie lasts until the session expires. Look up sessions by `token_hash`.
- **Expiry:**
  - Idle: a session with no request for **30 minutes** is expired. The frontend warns after 15 minutes of no activity, then signs out.
  - Absolute: **12 hours** after sign-in.
  - Update `last_active_at` at most once a minute.
- Every endpoint except the auth, invite and reset endpoints returns `401 { "message": "Sign in required." }` when there's no valid session.
- Session tokens never go in logs, URLs or response bodies.

### 2.3 Password and code

**`POST /admin/auth/login { email, password }`**
- Returns `{ challengeId }`.
- An unknown email and a wrong password return the same `401 { "message": "Wrong email or password." }`, in about the same time. For an unknown email, hash a dummy password.
- A removed member gets the same answer.
- **Lockout:** 5 failures for one email within 15 minutes, or 20 for one IP, returns `429 { "message": "Too many attempts. Try again in 15 minutes." }` until 15 minutes pass. **Wrong codes at `/2fa` and at invite `/finish` count as failures too,** so a stolen password can't be followed by unlimited code guesses. These are the exact messages the frontend shows; `http.ts` passes the server's `message` through for sign-in calls.
- Use argon2id (memory 64 MB, 3 iterations, parallelism 1, or the library's current recommended values). Passwords must be at least 12 characters.

**`POST /admin/auth/2fa { challengeId, code }`**
- Checks a TOTP code (RFC 6238: SHA-1, 6 digits, 30 seconds, ±1 step).
- Reject a step at or before `totp_last_step`, so a code can't be reused.
- A wrong code returns `401 { "message": "That code didn't work. Try again." }` and counts toward the lockout above. After 5 wrong codes the challenge is dead, and the email is locked for 15 minutes (`429`).
- On success: create the session, set the cookie, return `{ user: { id, name, email } }`.

**Both factors are always needed.** There's no "remember this device". A passkey (2.4) counts as both, because it is phishing-resistant and checks the person on the device.

### 2.4 Passkeys (WebAuthn)

Use `@simplewebauthn/server` on the API and `@simplewebauthn/browser` in the frontend (section 10).

- **Relying party:** `rpID = "admin.lokips.com"`, expected origin `https://admin.lokips.com`. Use discoverable credentials (resident keys), so "Use a passkey" works without typing an email. `userVerification: "required"`.
- **Sign-in:**
  - `POST /admin/auth/passkey/options` returns `{ challengeId, options }`. Store the challenge in `admin_webauthn_challenges` for 2 minutes.
  - `POST /admin/auth/passkey/verify { challengeId, response }` verifies it (single use), updates `sign_count`, creates the session, sets the cookie, and returns `{ user }`.
  - The per-email lockout doesn't apply to passkeys, so someone guessing Bapu's password can't lock him out of his passkey. The per-IP limit still applies.
  - Failure returns `401 { "message": "That passkey didn't work. Try again or use your password." }`.
- **Adding a passkey** (from Account; the session must be less than 10 minutes old, otherwise `403 { "message": "Sign in again to add a passkey." }`):
  - `GET /admin/account/passkeys` returns `{ items: [{ id, name, createdAt, lastUsedAt }] }`;
  - `POST /admin/account/passkeys/options` returns `{ challengeId, options }`;
  - `POST /admin/account/passkeys/verify { challengeId, response, name }` returns the new item;
  - `DELETE /admin/account/passkeys/{id}` removes one.

The frontend today calls a single `POST /admin/auth/passkey`. Section 10 replaces that with the two-step flow above.

### 2.5 Invites, first admin and password reset

- **Invite:** `POST /admin/team/invite { email }` (already in the contract) emails a link, `https://admin.lokips.com/invite?token=…`.
  - The token is 32 random bytes, stored hashed. It's single use and expires in 72 hours.
  - A new invite to the same email replaces the old one.
  - Inviting an active member returns `409 { "message": "They're already on the team." }`. Inviting a removed member is allowed.
- **Accepting** (new endpoints, no session needed). The token goes in the **body**, never the URL path, so it doesn't end up in load-balancer logs:
  - `POST /admin/invites/check { token }` returns `{ email }`. An expired or used token returns `410 { "message": "This invite has expired. Ask a team member for a new one." }`.
  - `POST /admin/invites/start { token, name, password }` returns `{ otpauthUrl, secret }`. Store the name, the password hash and the pending secret (encrypted) on the token row.
  - `POST /admin/invites/finish { token, code }` checks the code, then:
    - creates the `admin_users` row, or for a removed member reactivates it (clear `removed_at`, set the new name, password and secret);
    - marks the token used, creates the session, sets the cookie, and returns `{ user }`.

    Wrong codes count toward the lockout (2.3), and 5 wrong codes kill the token.
- **First admin:** a script, `npm run admin:invite -- --email <email>`, run by a developer with production access. It creates the invite and prints the link. There's no public sign-up.
- **Forgot password** (new endpoints):
  - `POST /admin/auth/forgot { email }` always returns `200 {}`. If the account exists, it emails a reset link (single use, 30 minutes).
  - `POST /admin/auth/reset { token, password }` sets the password and revokes all of that member's sessions. Signing in still needs the code or a passkey.
- **Lost authenticator:** another member removes them and invites them again. There are no roles, so anyone can.
- **Emails:** use the existing transactional email (Amazon SES), plain text and English, with no tracking pixels.
  - Subject "You're invited to Lokips Admin". Body: "{inviter} invited you to Lokips Admin. Set up your account: {link}. This link expires in 72 hours." The script's invite says "Lokips" as the inviter.
  - Subject "Reset your Lokips Admin password". Body: "Reset it here: {link}. This link expires in 30 minutes. If you didn't ask for this, ignore this email."

### 2.6 Other auth endpoints (already in the contract)

- `POST /admin/auth/logout` revokes the session, clears the cookie, and returns `{}`.
- `GET /admin/me` returns `{ id, name, email }`, or 401.

---

## 3. Tracking additions (Tracking v3)

The admin needs these. Add them to the Tracking v3 allowlist and to the apps.

| Change | Type | Why |
|---|---|---|
| New event `profile_edit_closed` | client | The "Left Edit profile" trigger. Props: `saved` (boolean), `has_photo` (boolean, from the screen state) |
| New event `drops_closed` | client | The "Left Drops" trigger. Props: `duration_sec` |
| New event `profile_completed` | server | The "Completed profile" trigger and funnel step. Emitted once per user, the first time the profile has a photo **and** a bio. Props: none |
| `profile_updated`: add `photo_added` (boolean) | server | The "Profile photo added" trigger and cancel. True when the profile goes from no photo to a photo |
| `post_created`: add `is_first_post` | server | The "First post" trigger and funnel step |
| `wn_tool_clicked`: add `query_id` (when `source = search`) | client | Search-to-click rate: a search counts as clicked if any click carries its `query_id` |
| `wn_search_submitted`: add `top_category` | server | The "Top Web Network categories" card. The category the search was classified into |
| `notification_suppressed`: add the reason `disabled` | server | A type switched off in the admin (7.1). Tracking v3's validation would otherwise drop these events |
| `notification_sent`: add `is_test` (boolean) | server | Test sends from the admin (7.6, 8.4). Reports leave them out |
| `notification_created`, `notification_sent`, `notification_suppressed`: add `source_id` | server | The campaign or automation id for types `campaign` and `automation`, so their numbers can be counted |

Existing events used as triggers:
- `signup_completed`, `session_started`, `wn_search_submitted`;
- `drop_posted` (an event drop when `drop_event_id` is set);
- `drop_event_opened`, `drop_event_created`.

---

## 4. Analytics endpoints

### 4.1 Rules for every analytics response

- **Only aggregates.** No response contains a user id, handle, name, email or any text a user wrote. The one exception is Drop event names (section 5), which are public.
- **Excludes house and staff accounts** (`is_bot = true` or `is_internal = true`). The UI says so on every page.
- **Time:**
  - `from` and `to` are ISO instants. Convert them to an **inclusive range of IST dates**: the IST date of `from` to the IST date of `to`.
  - Preset ranges send `to = now`, so today is included with the data so far (refreshed every 15 minutes). Custom ranges send the end of the last day.
  - Every daily bucket is an IST calendar day, `(occurred_at AT TIME ZONE 'Asia/Kolkata')::date`.
  - Weekly buckets are IST weeks starting on Monday. `t` is the ISO date of the bucket's first day, for example `"2026-10-19"`.
- **`platform`:**
  - `all`, `ios`, `android` or `web`, from the event envelope's `platform`.
  - Server events from scheduled jobs (`platform = server`) count only under `all`.
  - Distinct counts for `all` are computed on their own, not by adding the platforms.
- **`compare=true`:** the previous period is the same number of IST days, ending the day before the first day of the range. KPIs fill `previous`, timeseries fill `previous` (same length as `points`, matched by index), and the Drops summary fills `previous`.
- **`compare=false`:** KPIs still send `previous: null`; the frontend checks for `null`, and a missing field breaks the comparison label. Timeseries and the Drops summary leave `previous` out.
- **Units:**
  - money in **integer paise**;
  - rates and shares as **fractions** (`0.309` shows as 30.9%). The one exception is the retention table (4.4);
  - counts as integers.
- **`value: null`** on a KPI means "not live yet", and the UI shows that text.
  - A KPI is live once at least one of its source events has ever been stored. The refresh job keeps the list of live metrics in `admin_meta` under `live_metrics`.
  - A live metric with nothing in the range is `0`, and so is a rate with an empty denominator. Never `null`.

### 4.2 Pre-computed daily table

Don't query `analytics_events` per request. A job fills one table, and the endpoints read it.

```sql
CREATE TABLE admin_daily_metrics (
  ist_date  date    NOT NULL,
  platform  text    NOT NULL CHECK (platform IN ('all','ios','android','web')),
  metric    text    NOT NULL,
  value     numeric NOT NULL,
  PRIMARY KEY (ist_date, platform, metric)
);

CREATE TABLE admin_meta (
  key   text PRIMARY KEY,                    -- 'metrics_refreshed_at'
  value text NOT NULL
);
```

- **Job `admin_metrics_refresh`:**
  - every 15 minutes, recompute today and yesterday (IST) for every metric and platform;
  - every night at 03:10 IST, recompute the last 7 days, because client events arrive late.
  - Use upserts, and write `metrics_refreshed_at` at the end.
- **`GET /admin/meta/last-updated`** returns `{ at: metrics_refreshed_at }`.
- **On the first deploy,** backfill from the oldest `analytics_events` partition.
- **Daily metrics** (one row per day, platform and metric; events as in Tracking v3):

| Metric | Definition for the day |
|---|---|
| `dau` | Distinct users with `session_started` |
| `wau` / `mau` | Distinct users with `session_started` in the 7 or 30 IST days ending that day |
| `weekly_engaged` | Distinct users who, in the 7 days ending that day, had `session_started` on at least 2 different days **and** did at least one of: `post_created`, `reply_created`, `post_liked`, `post_reposted`, `drop_posted`, `drop_liked`, `drop_reply_sent`, `message_sent`, `wn_search_submitted` |
| `signups` | `signup_completed` |
| `d7_cohort`, `d7_returned` | For people who signed up that day: how many, and how many had `session_started` on the 7th IST day after |
| `posts`, `replies`, `likes`, `reposts` | `post_created`, `reply_created`, `post_liked`, `post_reposted` |
| `drops_posted` | `drop_posted`, one per upload (not per 59-second segment) |
| `drops_posted_account` / `drops_posted_event` | `drop_posted` without, or with, `drop_event_id` |
| `drop_views` | `drop_viewed` |
| `drop_views_completed` | `drop_viewed` with `completed = true` |
| `droppers` | Distinct users with `drop_posted` |
| `drop_likes`, `drop_replies` | `drop_liked`, `drop_reply_sent` |
| `drop_events_created` | `drop_event_created` |
| `wn_searches` | `wn_search_submitted` |
| `wn_searches_clicked` | Distinct `query_id` from that day's searches with at least one `wn_tool_clicked` carrying it |
| `wn_tool_clicks` | `wn_tool_clicked` |
| `bookings`, `revenue_dev_help`, `revenue_instant_help` | From the bookings and payments tables, not tracking: bookings **created** that IST day whose status is now `paid`, and their gross amounts in paise by service. Pending and refunded bookings aren't counted. Count them under the platform the booking was made on if you store it, otherwise only under `all`. The nightly run recomputes these for the last 35 days, so later refunds are reflected |

### 4.3 `GET /admin/metrics/overview` returns `{ kpis: Kpi[] }`

Return all 12, in this order. `spark` is the daily series over the range (at most 90 points).

| `key` | `label` | `format` | `value` over the range |
|---|---|---|---|
| `dau` | Daily active users | number | Average of daily `dau` |
| `wau` | Weekly active users | number | `wau` on the last day |
| `mau` | Monthly active users | number | `mau` on the last day |
| `signups` | New signups | number | Sum of `signups` |
| `weekly_engaged` | Weekly engaged users | number | `weekly_engaged` on the last day |
| `d7_retention` | Day-7 retention | percent | Sum of `d7_returned` ÷ sum of `d7_cohort`, over signup days whose 7th day falls inside the range |
| `posts_per_day` | Posts per day | number | Sum of `posts` ÷ days in the range |
| `drops_posted` | Drops posted | number | Sum of `drops_posted` (equals account plus event) |
| `wn_searches` | Web Network searches | number | Sum |
| `wn_click_rate` | Search to tool click rate | percent | Sum of `wn_searches_clicked` ÷ sum of `wn_searches` |
| `bookings` | Service bookings | number | Sum of `bookings`. Must equal the Revenue page |
| `service_revenue` | Service revenue | inr (paise) | Sum of both revenue metrics. Must equal the Revenue page's gross |

### 4.4 Other metrics endpoints

- **`GET /admin/metrics/timeseries?metric=&interval=day|week`** returns `{ points: [{ t, v }], previous? }`.
  - Metrics: every key in `MetricKey`. `drops_viewed` is the same as `drop_views`.
  - `wau` and `mau` points are the rolling values.
  - Weekly points are sums, except `dau` (average), `wau` and `mau` (the week's last day).
- **`GET /admin/metrics/retention`** returns `{ cohorts: [{ week, size, pct }] }`.
  - Cohorts are signup weeks (IST, starting Monday) that overlap the range, newest first, at most 12.
  - `pct[i]` is the **percentage from 0 to 100** (not a fraction; the table prints it as is) of that cohort with `session_started` in week `i` after the signup week, for `i = 0…8`, with one decimal. `pct[0]` is 100. List only weeks that have started.
- **`GET /admin/metrics/funnel`** returns `{ steps }`, in this order and with these keys, for people who signed up in the range:
  - `signed_up`: Signed up;
  - `completed_profile`: Completed profile (`profile_completed` within 7 days of signup);
  - `first_post`: First post (`post_created` within 7 days);
  - `returned_7d`: Came back within 7 days (`session_started` on any of IST days 1 to 7 after signup).
- **`GET /admin/metrics/platform-split`** returns `{ ios, android, web }`: distinct active users in the range, each counted once, under the platform of their latest session.
- **`GET /admin/metrics/top-categories`** returns `{ items: [{ name, searches }] }`: the top 10 `top_category` values by searches. Use the category's display name.

---

## 5. Drops endpoints

- **`GET /admin/drops/summary?from=&to=&platform=&compare=`** returns a `DropsSummary`:

| Field | Value over the range |
|---|---|
| `postedAccount`, `postedEvent` | Sums of `drops_posted_account` and `drops_posted_event` |
| `views` | Sum of `drop_views` |
| `completedRate` | Sum of `drop_views_completed` ÷ sum of `drop_views` (0 if no views) |
| `dropperShareOfDau` | Average over days of `droppers ÷ dau` |
| `likes`, `replies` | Sums |
| `eventsCreated` | Sum of `drop_events_created` |
| `eventDrops` | Same as `postedEvent` |
| `avgPeoplePerEvent` | Over Drop events that had at least one drop in the range: average distinct people who dropped in them, with one decimal |
| `previous` | The same fields for the previous period, when `compare=true` |

- **`GET /admin/drops/events/top?from=&to=&platform=&limit=5`** returns `{ items: DropEventItem[] }`.
  - Events with drops in the range, ranked by drops posted into them in the range.
  - **Fields:**
    - `id`: the Drop event's id;
    - `name`: the event's name;
    - `status`: `live` if now is before its end and it isn't deleted, otherwise `ended`;
    - `drops`, `people` (distinct people who dropped) and `views` (`drop_viewed` with that `drop_event_id`), all counted in the range;
    - `endsAt`: the event's end time.
  - Leave out deleted events and events hidden by moderation.
  - **Never return the creator or anyone who dropped.** The list shows counts only.

Per-event `people` and `views` need per-user history, which the admin API's database role can't read (section 11). The refresh job (running in the main backend) fills a small table, and these endpoints read it:

```sql
CREATE TABLE admin_drop_event_stats (
  drop_event_id  uuid NOT NULL,
  ist_date       date NOT NULL,
  platform       text NOT NULL,
  drops          int  NOT NULL,
  people         int  NOT NULL,            -- distinct people who dropped in it that day
  views          int  NOT NULL,
  PRIMARY KEY (drop_event_id, ist_date, platform)
);
```

For `people` over a multi-day range, the job also stores each event's distinct people for the whole event, because daily distinct counts can't be added up.

---

## 6. Revenue endpoints

Read from the existing bookings and payments tables, never from tracking.

- **`GET /admin/revenue/summary?from=&to=&platform=&compare=`** returns `{ bookings, grossPaise, lokipsSharePaise, payoutsPendingPaise }` for bookings created in the range whose status is `paid` (same basis as the Overview, 4.2):
  - `grossPaise` is what customers paid;
  - `lokipsSharePaise` is the platform fee;
  - `payoutsPendingPaise` is what those bookings still owe experts.

  **Statuses:** `pending` means created but not paid yet, `paid` means the payment was captured, and `refunded` means the money went back. Refunded bookings are left out of every total.
- **`GET /admin/revenue/bookings?from=&to=&platform=&cursor=`** returns `{ items: [{ id, at, type, amountPaise, status }], nextCursor }`.
  - Bookings created in the range, any status, newest first, 20 per page, with an opaque cursor. `at` is the creation time.
  - `id` is the booking reference shown to support (for example `BK-1930`).
  - `type` is `developer_help` or `instant_help`; `status` is `paid`, `pending` or `refunded`.
  - **No customer or expert names.**

---

## 7. Notifications endpoints

These configure the Notifications v3 engine. The engine stays the only thing that sends pushes.

### 7.1 Templates move into the database

Today they live in `config/notification_templates.json`. Load that file into tables once, then make the engine read the tables, cached for 60 seconds.

```sql
CREATE TABLE notification_templates (
  key            text PRIMARY KEY,              -- the notification type
  name           text NOT NULL,                 -- "Drop like"
  category       text NOT NULL,                 -- exempt / capped_activity / capped_nudge / capped_reengage / transactional / inapp
  area           text NOT NULL,                 -- social / drops / web_network / nudges / account
  enabled        boolean NOT NULL DEFAULT true,
  can_disable    boolean NOT NULL DEFAULT true, -- false for security and payment types
  a_title text NOT NULL, a_body text NOT NULL,
  b_title text,          b_body text,
  grouped_title text,    grouped_body text,
  variables      text[] NOT NULL,               -- names allowed in the copy, without braces
  sample_values  jsonb NOT NULL,                -- for the editor preview, for example {"event": "IND vs AUS Wankhede"}
  version        int NOT NULL DEFAULT 1,
  updated_by     uuid REFERENCES admin_users(id),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notification_template_versions (
  key      text NOT NULL REFERENCES notification_templates(key),
  version  int  NOT NULL,
  title    text NOT NULL,
  body     text NOT NULL,
  by       uuid REFERENCES admin_users(id),       -- NULL for the seeded version
  at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key, version)
);
```

- **Seed** every Notifications v3 type except the Opinions ones. Set `area` like this:
  - `drops`: any key containing `drop`;
  - `web_network`: `wn_*`, `*_wn_*` and `inapp_wn_*`;
  - `account`: `tx_*`;
  - `nudges`: `nudge_*`, `reengage_*` and the other `inapp_*`;
  - `social`: everything else.
- **`can_disable = false`** for `tx_password_changed` and the other `tx_*` payment types.
- **The admin edits variant A.** The UI's `title` and `body` are `a_title` and `a_body`. Variant B and `grouped` keep their seeded copy for now.
- **Endpoints:**
  - `GET /admin/notifications/templates` returns `{ items: TemplateSummary[] }`. Include `area` (the frontend accepts it). `sends7d` and `openRate7d` come from `rpt_notifications_daily` over the last 7 days.
  - `GET /admin/notifications/templates/{key}` returns `TemplateDetail`. `variables` and `sampleValues` come from the table.
  - `PUT /admin/notifications/templates/{key} { title, body }` checks the copy (7.2), saves it as a new version and returns the detail.
  - `POST /admin/notifications/templates/{key}/toggle { enabled }` returns the updated `TemplateSummary`. When `can_disable` is false, return `409 { "message": "This notification can't be switched off." }`; the Templates tab shows that message. While a template is off, the engine sends nothing of that type and records `notification_suppressed` with `reason = disabled`.
  - `GET /admin/notifications/templates/{key}/versions` returns `{ items: [{ version, at, by, title, body }] }`, newest first. `by` is the member's name, or "Lokips" for the seed. The UI's Restore sends the old copy back through `PUT`, which creates a new version.

### 7.2 Copy checks (on the server too)

Never trust the browser. Every save of a template, campaign or automation message runs the same checks as `lokips-admin/src/lib/copy-rules.ts`. Port that file, or share it as a package, so both sides always agree. A failure returns `422 { "message": "<the first problem>" }`, worded exactly as `copy-rules.ts` words it. The checks are:
- **Length:** the title is at most `titleMax` and the body at most `bodyMax`.
- **Emoji:** none, when `noEmoji`. The frontend tests `\p{Extended_Pictographic}`. The server also rejects regional-indicator letters (flags) and keycap sequences, as Notifications v3 test 9 does.
- **Exclamation marks:** no `!` when `noExclamation`.
- **Banned words:** whole words or phrases, case-insensitive (`containsPhrase()` in `copy-rules.ts`). "na" is banned, but "name" is fine.
- **Variables:** only the `{variables}` listed for that template. Campaigns and automations allow none.

**Seed `banned_words`** with every word in Notifications v3 section 8.3, plus "guaranteed", "act now" and "free money".

### 7.3 Rules

```sql
CREATE TABLE notification_rules (            -- one row
  id              int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  daily_cap       int  NOT NULL DEFAULT 5  CHECK (daily_cap BETWEEN 1 AND 10),
  quiet_start     time NOT NULL DEFAULT '00:00',
  quiet_end       time NOT NULL DEFAULT '08:00',
  title_max       int  NOT NULL DEFAULT 40 CHECK (title_max BETWEEN 20 AND 65),
  body_max        int  NOT NULL DEFAULT 90 CHECK (body_max BETWEEN 40 AND 178),
  banned_words    text[] NOT NULL DEFAULT '{}',
  no_emoji        boolean NOT NULL DEFAULT true,
  no_exclamation  boolean NOT NULL DEFAULT true,
  updated_by      uuid, updated_at timestamptz NOT NULL DEFAULT now()
);
```

- `GET` and `PUT /admin/notifications/rules` use the `NotificationRules` shape. The rules form has no input limits, so the server checks every value and returns `422` with a plain message rather than letting the database checks fail:
  - "The daily limit must be between 1 and 10."
  - "Quiet hours must be times like 00:00."
  - "Titles can be 20 to 65 characters."
  - "Bodies can be 40 to 178 characters."
  - "Keep the banned list to 200 words or phrases, each under 40 characters." 
- The engine reads this row, cached for 60 seconds, instead of the constants in Notifications v3 (`daily_cap`, `QUIET_START`, `QUIET_END`). The nudge limit (at most 2 of the daily cap) and the re-engagement limit (1) stay as in Notifications v3.
- Existing templates longer than a new limit keep sending, but can't be saved until they're shortened.

### 7.4 A/B tests

`GET /admin/notifications/abtests` returns `{ items: AbTest[] }` for templates with a variant B.
- `sends` and `opens` per variant come from `rpt_notifications_daily`, since the template's last edit.
- `split` is `50/50` until each variant has 500 sends, then `80/20` (Notifications v3, section 11).
- `winner` is the variant with the higher open rate once the split is 80/20, otherwise `null`.

### 7.5 Segments

`GET /admin/segments` returns `{ items: [{ id, name, description }] }`.

Segments are defined in code as SQL, not edited in the admin. They read a per-user summary table that the main backend keeps up to date from its own write paths (not from `analytics_events`, whose raw rows are kept only 13 months):

```sql
CREATE TABLE user_activity_summary (
  user_id                uuid PRIMARY KEY,
  signed_up_at           timestamptz NOT NULL,
  last_session_at        timestamptz,
  last_platform          text,              -- ios / android / web
  first_drop_at          timestamptz,
  last_drop_at           timestamptz,
  last_event_drop_at     timestamptz,
  drop_events_created    int NOT NULL DEFAULT 0
);
```

The `platform`, `has_posted_drop` and `has_created_drop_event` conditions in 8.2 read it too. `drops_posted_7d` counts the drops table directly. Every segment leaves out:
- house, staff, suspended, banned and deleted accounts;
- people with no push token;
- people who turned off "Suggestions and reminders" (`notification_prefs.reminders = false`).

| `id` | Name | Who |
|---|---|---|
| `all` | All users | Everyone eligible |
| `android` / `ios` | Android users / iOS users | Latest session on that platform |
| `inactive_7` | Inactive for 7+ days | No `session_started` in 7 days |
| `joined_30` | Joined in the last 30 days | Signed up in the last 30 days |
| `dropped_7` | Dropped in the last 7 days | At least one drop posted in 7 days |
| `never_dropped` | Never dropped | Has never posted a drop |
| `event_30` | Dropped in an event (30 days) | Posted into a Drop event in the last 30 days |

### 7.6 Campaigns

```sql
CREATE TABLE campaigns (
  id            uuid PRIMARY KEY,
  name          text NOT NULL,
  status        text NOT NULL CHECK (status IN ('draft','scheduled','sending','sent','cancelled')),
  segment_id    text,
  title         text NOT NULL DEFAULT '',
  body          text NOT NULL DEFAULT '',
  deep_link     text,
  send_at       timestamptz,
  audience      int,                        -- the estimate when scheduled, then the real number of recipients
  created_by    uuid NOT NULL, scheduled_by uuid, cancelled_by uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  sent_at       timestamptz
);
CREATE TABLE campaign_recipients (
  campaign_id     uuid NOT NULL REFERENCES campaigns(id),
  user_id         uuid NOT NULL,
  notification_id uuid,
  status          text NOT NULL,            -- queued / sent / suppressed
  PRIMARY KEY (campaign_id, user_id)
);
```

- **Endpoints** (shapes in `types.ts`):
  - `GET /admin/notifications/campaigns` returns `{ items: CampaignSummary[] }`, newest first;
  - `POST /admin/notifications/campaigns { name }` returns a draft `Campaign`;
  - `GET /admin/notifications/campaigns/{id}` returns `Campaign`;
  - `PATCH …/{id}` returns `Campaign`; `…/estimate` returns `{ audience }`; `…/test` returns `{ sent: true }`; `…/schedule` and `…/cancel` return `Campaign`.
- **Edits:** only a draft can be edited. `PATCH` on any other status returns `409 { "message": "Only drafts can be edited." }`.
- **Estimate:** `POST /…/estimate` counts the segment now and returns `{ audience }`.
- **Test:** `POST /…/test` sends the campaign once to the member's own Lokips account (`admin_users.lokips_user_id`). It skips the caps and is marked as a test. With no linked account it returns `400 { "message": "Link your Lokips account to get test pushes. Ask a developer to set it." }`. For now, developers set the link in the database.
- **Schedule:** `POST /…/schedule { confirm: "SEND" }`.
  - It needs a segment, a valid title and body (7.2) and a deep link.
  - `sendAt` null means now. A time inside quiet hours moves to `quiet_end` that day, as the UI warns.
  - The status becomes `scheduled`, and the action is logged.
- **Sending** (a job every minute):
  - At `send_at`, set `sending` and build the recipient list from the segment.
  - Hand recipients to the engine in batches over about 10 minutes. Each push is type `campaign` with `source_id` set to the campaign id. The copy comes from the campaign row, not from `notification_templates`. The engine rules are in 7.7.
  - When done, set `sent`.
- **Cancel:** `POST /…/cancel` works while the campaign is `scheduled`, or `sending` (it stops the batches that haven't gone). Any other status returns 409.
- **Numbers in `Campaign`:**
  - `delivered`: pushes handed to APNs or FCM;
  - `opened`: `notification_opened`;
  - `openRate`: opened ÷ delivered;
  - `optedOut`: recipients who, within 24 hours of delivery, turned off "Suggestions and reminders" or denied push permission.
- **Deep links:** map them to the app routes the apps already use. `home`, `drops`, `drop_composer` (the Drops composer), `web_network`, `profile` (your profile), `edit_profile` and `developer_help`.

### 7.7 Engine rules for `campaign` and `automation` pushes

Both are reminders Lokips chose to send, so Notifications v3 treats them as nudges, with these exact rules:
- **Category:** `capped_nudge`. They count toward the daily cap and toward the limit of 2 nudges a day.
- **Push only,** like nudges (Notifications v3 2.3). No in-app row is written, so a campaign to every user doesn't add a row for each of them.
- **Preference:** "Suggestions and reminders" (`notification_prefs.reminders`). **Android channel:** `reminders`.
- **Quiet hours** apply, and so do all the "never send" rules (v3 2.7).
- **Not a nudge series:** they don't write `nudge_log`. The "one nudge series at a time" and "dormant users get only re-engagement" rules (v3 2.6) don't apply, so the "Inactive for 7+ days" segment can still be reached.
- **Cooldown:** `campaign:{id}` or `automation:{id}`. One user gets a given campaign once, and a given automation at most as often as its frequency allows.

---

## 8. Automations engine

An automation is a message sent after something a user does, for example "left Edit profile without a photo, then 10 minutes later: Add a profile photo".

### 8.1 Tables

```sql
CREATE TABLE automations (
  id                 uuid PRIMARY KEY,
  name               text NOT NULL,
  enabled            boolean NOT NULL DEFAULT false,
  trigger_event      text NOT NULL DEFAULT '', -- a key from 8.2; '' while a new automation is unfinished (the API sends "", never null)
  conditions         jsonb NOT NULL DEFAULT '[]',
  delay_value        int  NOT NULL DEFAULT 10, -- stored as typed, so the editor shows "1 day", not "1440 minutes"
  delay_unit         text NOT NULL DEFAULT 'minutes' CHECK (delay_unit IN ('minutes','hours','days')),
  cancel_if_event    text,
  title              text NOT NULL DEFAULT '',
  body               text NOT NULL DEFAULT '',
  deep_link          text NOT NULL DEFAULT 'home',
  frequency          text NOT NULL DEFAULT 'once' CHECK (frequency IN ('once','every_7_days','every_30_days')),
  goal_event         text,
  goal_within_hours  int,
  updated_by         uuid, updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE automation_runs (
  id              uuid PRIMARY KEY,
  automation_id   uuid NOT NULL REFERENCES automations(id),
  user_id         uuid NOT NULL,
  trigger_event_id uuid NOT NULL,
  triggered_at    timestamptz NOT NULL,
  due_at          timestamptz NOT NULL,
  status          text NOT NULL CHECK (status IN ('waiting','cancelled','held_back','sent','skipped')),
  hold_reason     text,                     -- the engine's suppression reason, stored as it gives it (daily_cap, nudge_cap, cooldown, user_pref, muted, blocked, no_device_token, ...)
  notification_id uuid,
  opened_at       timestamptz,
  goal_reached_at timestamptz,
  UNIQUE (automation_id, trigger_event_id)  -- one run per triggering event, so replays are safe
);
CREATE INDEX ON automation_runs (status, due_at);
CREATE INDEX ON automation_runs (automation_id, user_id, triggered_at DESC);
```

### 8.2 Triggers and conditions

**`GET /admin/automations/events`** returns `{ items: [{ key, label, description }] }`. Use these exact keys, labels and descriptions:

| `key` | Label | Description | Event |
|---|---|---|---|
| `left_edit_profile` | Left Edit profile | The user closed Edit profile. | `profile_edit_closed` |
| `profile_photo_added` | Profile photo added | The user added a profile photo. | `profile_updated` with `photo_added = true` |
| `signed_up` | Signed up | The user created an account. | `signup_completed` |
| `completed_profile` | Completed profile | The user finished their profile. | `profile_completed` |
| `first_post` | First post | The user published their first post. | `post_created` with `is_first_post = true` |
| `opened_app` | Opened the app | The user opened Lokips. | `session_started` |
| `posted_drop` | Posted a drop | The user posted a drop. | `drop_posted` |
| `dropped_in_event` | Dropped in an event | The user posted a drop into a Drop event. | `drop_posted` with `drop_event_id` |
| `opened_drop_event` | Opened a Drop event | The user opened a Drop event. | `drop_event_opened` |
| `created_drop_event` | Created a Drop event | The user created a Drop event. | `drop_event_created` |
| `left_drops` | Left Drops | The user closed Drops. | `drops_closed` |
| `searched_web_network` | Searched Web Network | The user searched Web Network. | `wn_search_submitted` |

The same keys are used for "Cancel if" and for the goal.

**`GET /admin/automations/attributes`** returns `{ items: [{ key, label, type, options? }] }`. Each condition is checked from the user's current data when the automation triggers, and again just before sending:

| `key` | Label | Type | Value |
|---|---|---|---|
| `has_profile_photo` | Has profile photo | boolean | The profile has a photo |
| `has_bio` | Has bio | boolean | The bio isn't empty |
| `posts_count` | Posts count | number | Published posts, not deleted |
| `days_since_signup` | Days since signup | number | Whole IST days |
| `platform` | Platform | enum `iOS`, `Android`, `Web` | Latest session |
| `has_posted_drop` | Has posted a drop | boolean | Any `drop_posted` ever |
| `drops_posted_7d` | Drops posted in the last 7 days | number | `drop_posted` count |
| `has_created_drop_event` | Has created a Drop event | boolean | Any Drop event created |

Operators: `is` and `is_not` for boolean and enum; `gte` and `lte` for numbers. All conditions must pass (AND).

### 8.3 Flow

**Where this runs:**
- The matcher, the worker and the campaign sender (7.6) run in the **main backend**, next to `trackServer()`, `POST /v1/events` and the Notifications v3 engine, because they need the event stream and the push sender.
- The metrics refresh job (4.2) also runs there, as the backend service role.
- The admin API only reads and writes configuration and reads the aggregate tables. The main backend picks up configuration changes from the shared tables within 60 seconds.

1. **Match.** When an event is stored (from `trackServer()` or `POST /v1/events`):
   - find enabled automations whose `trigger_event` matches, using an in-memory cache refreshed every 60 seconds;
   - skip house and staff accounts.

   Client events can only trigger messages to the same user, so a faked event can't reach anyone else.
2. **Frequency.** Skip if this user already has a run for this automation:
   - ever, for `once`;
   - with `triggered_at` in the last 7 or 30 days, for the other two.
3. **Conditions** checked now. If they fail, don't create a run.
4. **Create a run** (`waiting`, `due_at = now + delay`, from `delay_value` and `delay_unit`). If `due_at` falls inside quiet hours, move it to `quiet_end` plus up to 20 minutes of random jitter. Don't drop it.
5. **Worker, every minute:**
   - take due runs with `FOR UPDATE SKIP LOCKED`;
   - if the cancel event happened for this user between `triggered_at` and now, set `cancelled`;
   - if a condition now fails, set `skipped`;
   - otherwise send through the engine as type `automation` with `source_id` set to the automation id, under the rules in 7.7. The copy comes from the automation row. Only quiet hours limit the timing; the nudge send window in Notifications v3 section 6.3 doesn't apply, because these go minutes after the user acts.
6. **Result.**
   - If the engine suppresses it (daily cap, nudge cap, preferences, template off), set `held_back` with the reason. It isn't retried, as with nudges in Notifications v3.
   - If it's sent, store `notification_id` and set `sent`.
7. **Opened:** on `notification_opened` with that `notification_id`, set `opened_at`.
8. **Goal:** on the goal event for the user within `goal_within_hours` of the send, set `goal_reached_at` on their latest sent run of that automation.

### 8.4 Endpoints (shapes in `types.ts`)

- `GET /admin/automations` returns `{ items: AutomationSummary[] }`, with 7-day numbers from `automation_runs`. `triggerLabel` is `"When: {trigger label}"`, or `"When: not set"` with no trigger.
- `POST /admin/automations { name }` creates it switched off, with `triggerEvent: ""`, `cancelIfEvent: null` and `goal: null`. It returns `Automation`.
- `GET` and `PUT /admin/automations/{id}` use `Automation`; `delay` is `{ value, unit }`.
  - `PUT` checks: the message (7.2), that the trigger, cancel and goal keys exist, a wait from 5 minutes to 7 days ("Wait must be at least 5 minutes." / "Wait must be at most 7 days."), and a name of 1 to 60 characters.
  - **The editor's "Turn on" button sends `PUT` with `enabled: true`.** So `PUT` applies the same rule as the toggle: turning on needs a trigger, a title and a body, otherwise `422 { "message": "Finish the trigger and message first." }`.
  - It logs "turned on automation" or "turned off automation" when `enabled` changes, and "edited automation" otherwise.
- `POST /…/toggle { enabled }` (the switch in the list) applies the same rule and returns the updated `AutomationSummary`.
- `POST /…/test` works like a campaign test and returns `{ sent: true }`.
- `GET /…/stats?from=&to=` returns counts of runs triggered in the range:
  - `triggered` (all runs);
  - `cancelled` (`cancelled` plus `skipped`);
  - `heldBack`, `sent`, `opened`, `goalReached`;
  - `daily` sent and opened per IST day.

**Seed** these three, switched off: "Add a profile photo", "Post your first drop" and "Try Web Network". Use the copy from the frontend's sample data in `src/api/mock/store.ts`.

---

## 9. Team, activity and sessions

- `GET /admin/team` returns `{ items: [{ id, name, email, lastActiveAt }] }` for members who haven't been removed. `POST /admin/team/invite` returns `{ invited: true }`.
- **`DELETE /admin/team/{id}`** returns `204`:
  - removing yourself returns `409 { "message": "You can't remove yourself." }`;
  - removing the last member returns `409 { "message": "The team needs at least one member." }`.

  Removal is immediate: set `removed_at`, revoke their sessions and delete their passkeys.
- **Activity log.** Every write endpoint adds a row in the same transaction:

```sql
CREATE TABLE admin_activity (
  id        uuid PRIMARY KEY,
  at        timestamptz NOT NULL DEFAULT now(),
  actor_id  uuid NOT NULL REFERENCES admin_users(id),
  action    text NOT NULL,                  -- "edited template", "scheduled campaign", "turned on automation", "updated rules", "invited", "removed"
  target    text NOT NULL,                  -- template key, campaign or automation name, email
  type      text NOT NULL CHECK (type IN ('template','campaign','automation','rules','team')),
  details   jsonb NOT NULL DEFAULT '{}'     -- before and after for edits
);
```

  - `GET /admin/activity?cursor=&actor=&type=` returns `{ items: [{ id, at, actor, action, target }], nextCursor }`. `actor` is the member's name. The `actor` filter takes a member's name, as the UI sends it.
  - Keep rows for 2 years.
  - Sign-ins, sign-in failures, passkey changes and session sign-outs go only to a separate `admin_security_log` table that the UI doesn't show, never to `admin_activity`.
- **Sessions:**
  - `GET /admin/account/sessions` returns `{ items: [{ id, device, location, lastActiveAt, current }] }` for the current member's active sessions;
  - `DELETE /admin/account/sessions/{id}` signs one out and returns `204`;
  - `POST /admin/account/sessions/revoke-all` signs out every session **except the current one**.

---

## 10. Frontend changes (in `lokips-admin`)

The screens are done. Only these changes are needed, in the same style: phone first, English, no emoji, all calls through `getApi()`.

1. **Passkey sign-in.** In `src/api/http.ts`, reimplement `passkeyLogin()` as:
   - `POST /admin/auth/passkey/options`;
   - `startAuthentication()` from `@simplewebauthn/browser`;
   - `POST /admin/auth/passkey/verify`.

   Keep the `AdminApi` signature `passkeyLogin(): Promise<{ user }>`. The mock stays as it is.
2. **Account, Passkeys card:** list the member's passkeys (name, added, last used), **Add a passkey** (with `startRegistration()`, named after the device) and **Remove**. Add the four passkey methods to `AdminApi`, `http.ts` and the mock.
3. **Invite page** `/invite?token=`, three steps:
   1. name and password (at least 12 characters, typed twice);
   2. a QR code for the authenticator app, drawn locally with the `qrcode` npm package (no outside QR service), with the secret as text beneath it;
   3. the 6-digit code.

   Then the member is signed in, and the page offers "Add a passkey".
4. **Forgot password:** a "Forgot password?" link on the login screen, leading to an email form at `/forgot`, and a new-password form at `/reset?token=`.
5. **Routes:** `/invite`, `/forgot` and `/reset` are top-level routes like `/login`, outside the signed-in `_app` layout. Add their methods to `AdminApi` (`checkInvite`, `startInvite`, `finishInvite`, `forgotPassword`, `resetPassword`) in `http.ts`, and to the mock.
6. **Deploy** on Vercel with the environment variables in section 1. Production must have `VITE_USE_MOCK=false`. The sample client isn't even included in that build.

**Already done in this package**, so you don't need to:
- `http.ts` shows the server's message on a 401 from sign-in calls, and never redirects from `/login`, `/invite`, `/forgot` or `/reset`;
- the Templates tab shows a toggle error, such as the 409 for a type that can't be switched off;
- campaigns can be cancelled while `sending`;
- the quiet-hours time and the daily limit on the campaign and automation screens come from the rules;
- the copy checks match banned words as whole words and check variables.

Keep `npm run typecheck`, `npm run lint` and `npm run build` passing.

---

## 11. Security checklist

- **No secrets in the frontend.** Database URLs, KMS keys, SES credentials and API keys live in AWS Secrets Manager or SSM, are read by the admin API at start-up, and are never committed.
- **Database role** `lokips_admin_api` can:
  - read the aggregate tables (`admin_daily_metrics`, `admin_drop_event_stats`, `admin_meta`), the `rpt_*` views, `user_activity_summary`, `notification_prefs`, the device-token table (existence only, for segment counts), and the bookings, payments and Drop events tables;
  - read and write the `admin_*`, `notification_templates*`, `notification_rules`, `campaign*` and `automation*` tables.

  It **cannot** read messages, emails or phone numbers of Lokips users, passwords, or raw `analytics_events`. The refresh job, the automation worker, the campaign sender and the engine run in the main backend as its service role (8.3).
- **CSRF:** reject every `POST`, `PUT`, `PATCH` and `DELETE` whose `Origin` header isn't `ADMIN_WEB_ORIGIN`. A request with a body must be `application/json`. Requests with no body (logout, estimate, test, cancel, revoke-all) are sent without a `Content-Type`, so allow empty bodies.
- **Rate limits:**
  - auth, invite and reset endpoints: 10 per minute per IP;
  - everything else: 300 per minute per session.
  - Request bodies are limited to 64 KB.
- **Never log** passwords, codes, cookies, tokens, TOTP secrets or WebAuthn responses.
- **Errors** return `{ message }` in plain English, never stack traces.
- **Hosting headers:** `vercel.json` already sets the CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, HSTS and `X-Robots-Tag: noindex`. The admin API also sends HSTS and `Cache-Control: no-store`.
- Run a dependency audit in CI for both projects.
- **Privacy:** analytics responses carry aggregates only (section 4.1). The UI never needs, and must never get, a Lokips user's name, handle or messages.

---

## 12. Tests (write these and run them)

1. **Sign-in:**
   - a wrong password and an unknown email give the same 401 and message;
   - the 6th attempt within 15 minutes gives 429, and wrong codes at `/2fa` count toward it;
   - a passkey still works while the email is locked;
   - a reused TOTP step is rejected;
   - a passkey signs in; a removed member's session stops working immediately.
2. **Session:**
   - no cookie gives 401 everywhere except the auth, invite and reset endpoints;
   - the cookie is `HttpOnly`, `Secure`, `SameSite=Strict` and `__Host-`;
   - a session expires after 30 minutes idle and after 12 hours.
3. **CSRF and CORS:** a `POST` with `Origin: https://evil.example` is rejected, and the preflight allows only the admin origin.
4. **Invite:** an expired token gives 410; the full flow signs the member in; the token can't be used twice.
5. **Analytics:**
   - with fixture events in `analytics_events` (including house and staff accounts, events either side of IST midnight, and all three platforms), every KPI matches a hand count;
   - house and staff accounts are excluded;
   - IST days are right;
   - `compare` gives the previous period, and KPIs send `previous: null` when it's off;
   - retention `pct` values are 0 to 100;
   - `drops_posted` = account + event;
   - Overview bookings and revenue equal the Revenue page for the same filters.
6. **No user data:** snapshot tests show analytics, Drops and revenue responses contain no user ids, handles, names or emails.
7. **Templates:**
   - the server rejects emoji, `!`, banned words, unknown variables and overlong copy with 422, with the same wording as `copy-rules.ts`;
   - "na" is rejected, and "{name}" and "name" are accepted;
   - an edit creates a version;
   - a disabled type sends nothing and logs `disabled`;
   - `tx_password_changed` can't be disabled.
8. **Campaigns:**
   - schedule without `SEND` gives 400;
   - a 02:30 send goes out at 08:00 IST;
   - cancelling while sending stops the remaining batches;
   - recipients count toward the daily cap and the nudge limit, and get no in-app row;
   - an "Inactive for 7+ days" campaign reaches dormant users;
   - house and staff accounts and people with reminders off never receive it.
9. **Automations**, with the "Add a profile photo" case:
   - `profile_edit_closed` with no photo creates a run due in 10 minutes;
   - adding a photo inside the 10 minutes cancels it;
   - otherwise the worker sends one push;
   - a second trigger inside 7 days creates no run;
   - a run due at 01:00 sends at 08:00 to 08:20;
   - a user at the daily cap is `held_back`;
   - the goal is counted when the photo is added within 24 hours;
   - replaying the same event creates no second run.
10. **Activity:** every write endpoint creates exactly one activity row with the right actor.
11. **Frontend:** with `VITE_USE_MOCK=false` against a staging API:
    - sign in by password with a code, and by passkey;
    - refresh any page and stay on it;
    - every screen loads;
    - the browser's network tab shows requests only to `admin.lokips.com` and `admin-api.lokips.com`;
    - there are no CSP errors in the console.

---

## 13. Rollout

1. **Staging first.** Deploy the admin API and the frontend to `admin-staging.lokips.com` and `admin-api-staging.lokips.com`, against a staging database with fixture data. Run section 12.
2. **Production sign-in.** Create Bapu's account with `admin:invite`, and have him set it up with a passkey on his phone.
3. **Analytics**, once Tracking v3 is collecting in production. Until then, KPIs show "Not live yet" (`value: null`).
4. **Templates and rules**, once the Notifications v3 engine is live. Migrate the JSON into the tables, and check that the engine sends the same copy as before.
5. **Campaigns,** then **automations.** The seeded automations start switched off; Bapu turns them on in the portal.
6. **Write `docs/admin-api.md`** with what was built, anything that differs from this file and why, and how to run the jobs and the `admin:invite` script.
