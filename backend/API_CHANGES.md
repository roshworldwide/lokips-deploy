# Backend changes for the client codebases

Everything here was driven by something a client already does — a call it makes,
a payload it sends, or a button it renders with a `// no backend endpoint`
comment behind it. Sources: `../Lokips/Lokips` (web), `../android (1)/android`
(Android), `../jaggu_ai_rebrand_v55_1 (1)` (Corporate View), `../Lokips/ios`.

Contract check after these changes — every endpoint each client calls now
exists: Android 159/159, web 133/133, Corporate View 2/2, iOS 106/106.

Migrations added: **027** (resume client-side), **028** (club moderation),
**029** (tool collaboration invites), **030** (payment settlement). 025/026 were
already deployed.

---

## 1. Professional details / resume — web + Android + Corporate View

**Was broken:** the deployed schema was `.strict()` and only knew the *old*
field set, so `PUT /professional/me` returned **400** for the current web app,
the current Android app, and anything Corporate View needed. `POST
/professional/me/resume/parse` — which web and Android both call — did not
exist at all (the server still had the retired multipart-upload flow).

| Endpoint | Change |
|---|---|
| `PUT /professional/me` | Accepts the full document: `skillLevels`, `projects`, `languages`, `awards`, `websiteUrl` / `twitterUrl` / `leetcodeUrl` / `codeforcesUrl` / `hackerrankUrl` / `behanceUrl` / `dribbbleUrl`, plus `employmentType` / `current` / `technologies` on experiences, `description` on education, and `credentialId` / `credentialUrl` / `expiryDate` / `noExpiry` on certifications. Matches `src/lib/api/professional.ts` and `data/model/Professional.kt` field for field. |
| `POST /professional/me/resume/parse` | **New.** Body `{ text, fileName? }` — already-extracted text, never the file. Returns `{ ok, resumeName, parsed, data, message }`. The text is used for one model call and never written to disk or the DB. |
| `POST /professional/me/resume`, `POST .../resume/reparse` | **Removed.** The server-side PDF upload/parse path; no client called it, and migration 027 drops `user_professional.resume_url` so no resume file is stored server-side at all. |
| `GET /professional/me` | No longer returns `resumeUrl` (dead). Still returns `resumeName`, `parsedAt`, `parsingAvailable`. |

Corporate View's `fetchLokipsProfile` reads `skillLevels`, `projects`, `awards`,
`websiteUrl`, `e.current`, `e.technologies`, `ed.description`,
`c.credentialId`, `c.credentialUrl` — all of these now survive a save.

## 2. Club moderation — web + Android

**Was broken:** every admin control except approve/deny/promote was a
client-side stub. Web's `ClubAdminDashboard.tsx` `alert()`ed and mutated local
state; Android's `ClubAdminScreen.kt` says it outright — *"No ban endpoint —
remove locally"*, *"No announcements endpoint — in-memory only"*, *"No rules
field on the backend"*. Two admins never saw the same club, and nothing
survived a reload.

| Endpoint | Purpose |
|---|---|
| `DELETE /clubs/:id/members/:userId` | Kick a member (they may re-join). |
| `POST` / `DELETE /clubs/:id/members/:userId/ban` | Ban / unban. A banned member cannot re-join — `POST /clubs/:id/join` now 403s, which is what the ban dialog has always promised. |
| `POST` / `DELETE /clubs/:id/members/:userId/mute` | Mute / unmute. Body `{ minutes? }`; omit for indefinite. **Enforced**: `POST /posts` with that `clubId` returns 403 while muted. |
| `DELETE /clubs/:id/members/:userId/admin` | Demote an admin (owner only). |
| `POST /clubs/:id/transfer` | Body `{ userId }`. Owner only, target must be an active member. The former owner stays an admin. |
| `DELETE /clubs/:id` | Owner only; soft-deletes the club's posts too. |
| `GET` / `POST /clubs/:id/announcements`, `DELETE /clubs/:id/announcements/:announcementId` | Real announcements (were `localStorage` / in-memory). Admin writes, everyone reads. |
| `GET /clubs/:id/reports?status=open\|resolved\|all` | The Reports tab. `POST /clubs/:id/posts/:postId/report` always wrote rows; nothing ever read them. Grouped per post with `reportCount` + `reasons` + the decorated post. |
| `POST /clubs/:id/reports/:postId/resolve` | Body `{ action: 'dismiss' \| 'delete_post' \| 'ban_author', reason? }`. |
| `GET /clubs/availability?name=` | Live "is this name free". Web checked `localStorage`; Android's comment: *"No backend availability endpoint … treat a well-formed ID as available"*. Returns `{ slug, available, suggestions }`. |

Also on the club payloads:

- `clubs.rules` is a real field now — settable on `POST /clubs` and `PATCH /clubs/:id`, returned on every read.
- `GET /clubs/:id` carries the viewer's own `isMuted` / `mutedUntil` / `isBanned`.
- `GET /clubs/:id/members` rows carry `isMuted` / `mutedUntil` / `bannedAt`, and admins additionally get a `banned[]` array (without it, unbanning was impossible — a banned member simply vanished).

## 3. Analytics — web + Android

**Was broken:** whole sections rendered permanent empty states because the
metrics behind them were never served. Android hardcodes
`val toolImpr = 0 // tool impressions not exposed by backend`, and
`AnalyticsProScreen.kt` lists *"impression time-series, best-time-to-post,
company tool viewers"* as unavailable.

| Endpoint | Change |
|---|---|
| `GET /analytics/dashboard` | `overview.toolImpressions` and a `topTools[]` array added. Tool views have been recorded since migration 024; the owner's own totals were never aggregated. |
| `GET /analytics/revenue` | `tools.impressions` added, and `posts` now splits `videoImpressions` / `photoTextImpressions` — the clients price those at wildly different rates and were re-fetching every post to work the split out client-side. |
| `GET /analytics/impressions?days=` | **New.** "Impressions Over Time". Zero-filled per-day series of `{ date, ts, posts, tools, profileViews, total }`. |
| `GET /analytics/best-time?days=` | **New.** "Best Time to Post" — weekday × hour buckets, likes weighted 3× impressions. Returns `sampleSize` so the client can keep its honest "not enough data yet" state. |
| `GET /analytics/tool-viewers?days=` | **New.** "Companies Checking Your Tools". `companies[]` + `viewers[]`; excludes the owner's own views and anonymous ones. |

## 4. Tool collaboration invites — web + Android

**Was broken:** the table only ever modelled requester → owner. The web modal
has an `invite` mode whose own comment reads *"'invite' mode has no backend
endpoint yet — just surface to the parent"*, and Android renders an owner-only
"Invite Collaborator" button. Pressing either did nothing.

| Endpoint | Change |
|---|---|
| `POST /tools/:id/collaborate/invite` | **New.** Owner only. Body `{ userId \| username, message? }`. Idempotent. Notifies the invitee (`collaboration_invite`). |
| `POST /tools/:id/collaborate/:requestId/accept` and `/reject` | Now answered by whoever the row is *for*: an **invite** is accepted/declined by the invited user, a **request** by the tool owner. |
| `GET /tools/collaborations/me` | New `invitations[]` (invites waiting on me). `incoming[]` now excludes invites the owner sent themselves. |

## 5. Razorpay payments — backend + web

Order creation and the webhook already existed; the half that settles a payment
from the browser did not, so fulfilment depended entirely on a webhook landing
in time. See [PAYMENTS.md](PAYMENTS.md) for the full flow, the env keys, and
the dashboard setup.

| Endpoint | Change |
|---|---|
| `POST /payments/verify` | **New.** Verifies the Checkout handshake signature, reads the payment back from Razorpay (status + amount), and fulfils. |
| `POST /payments/failed` | **New.** Lets the browser report a decline so an order doesn't sit at `created` forever. |
| `GET /payments/config` | **New.** `{ provider, live, currency }`. |
| `GET /payments/orders` | **New.** The payer's own order history. |
| `POST /payments/webhook` | Now also handles `payment.failed` and `refund.processed`, and records the payment id. |

Migration **030** adds `provider_payment_id`, `failure_reason`, `refunded_at`
and `verified_at` to `orders`, plus a unique index on `provider_order_id` —
the webhook resolves our order by that column and settles whatever comes back,
which is only sound if the mapping is one-to-one.

On the web side every paid **service booking** now actually charges: the mock
"Complete Payment" sheets (UPI / Card / Net-Banking rows that all just set
`submitted = true`) are replaced with real Checkout, and two flows that had no
payment step at all gained one.

## 6. Merged from the deploy bundle

The working tree had no `src/` — only a compiled `dist/`, which had diverged
from `../Lokips/backend/src` in both directions. The TypeScript source is
restored here and reconciled: the deploy bundle's newer work (job-application
answers, Apple IAP redemption, seeded feed shuffle, `GET /posts/:id/thread`,
`GET /users/suggested`, recursive reply counts, symmetric block enforcement,
collaborator-only tool libraries, wider upload allowlist, 100-word tool search)
is kept, and so is the source branch's client-side resume work.

Verified by compiling the merged tree and diffing against the shipped `dist/` —
the only differences are the intended ones.

---

## 7. Campaign notifications — five slots a day, and answerable

Campaign pushes used to be one 09:00 blast: the send window opened at 09:00 IST
and the global cap was one per user per day, so the first hourly sweep of the
day took everyone eligible and nothing else went out until tomorrow.

Now sends happen only in five IST slot hours — **08, 12, 15, 18, 21** — chosen
as the troughs either side of a working day, and the per-user gap is 2h, so the
slots themselves are the ceiling: at most five campaign pushes a day, none
overnight. Per-campaign cooldowns and `campaignNotifications` are unchanged.

Every campaign notification now carries `actions`, the buttons it is answered
with. The last one is always `dismiss`.

| Endpoint | Change |
| --- | --- |
| `GET /notifications` | `payload.actions` added on `type: "campaign"` rows: `[{ id, label, route?, dismiss? }]`. `route` falls back to `payload.route`. |
| `POST /notifications/:id/action` | **New.** Body `{ actionId }`. Records the answer, marks the notification read, returns `{ ok, route, dismissed }` — navigate to `route` when it is non-null. 400 for a non-campaign notification or an id the campaign never offered. |
| Push payload | `actions` added. APNs: in the payload, plus `category: "CAMPAIGN"`. FCM: `data.actions`, a JSON **string** — parse it. |

A campaign with several non-dismiss actions is a poll (`web_network_search`
asks which vertical; `winback_dormant` asks what brings you back). Every tap
lands in `analytics_events` as `campaign_action` with `campaign_id` /
`action_id`, so answers are queryable next to the rest of the funnel. A
`dismiss` answer retires that one campaign for that user permanently — it is
not the blanket opt-out, which is still `PATCH /users/me
{ campaignNotifications: false }`.

Migration **037** adds `campaign_sends.dismissed_at`.

iOS cannot render server-supplied button labels from a push, so the `CAMPAIGN`
category should register a static Open / Not interested pair; the full action
set renders in-app from the notification row.

## 8. Bot badge and bot-free analytics — iOS + Android + web

Bot house accounts (`src/bots`, spec R2/R3) are marked wherever their name is
shown, and their activity is left out of analytics. The new fields are
**optional**: present only when the account is a bot AND
`bot_settings.show_bot_badge = 1`, otherwise omitted (never `false`/`null`).
Show the badge iff the `*IsBot` field is `true`; its text is the label, or
"Automated" when the label is empty. Never infer bot status from anything else.

**Switched off since 2026-09-26 (product decision: bots look like any other
account).** `show_bot_badge` now defaults to 0 and is 0 in production, so none
of the fields below are sent. iOS 1.0.14, Android 2.0.28 and the web app no
longer read them; only iOS 1.0.13 would still draw a badge if the flag were
turned back on.

| Object | Fields |
| --- | --- |
| User objects: profiles (incl. blocked / locked stubs), `/auth/me` and every self-user response, people search, `/users/search`, `/users/suggested`, follower / following lists, follow requests, DM `participants` (inbox and thread), `GET /blocks`, `GET /mutes` | `isBot: true`, `botLabel` |
| Posts (every post surface) and replies (incl. nested and `GET /replies/:id`) | `authorIsBot: true`, `authorBotLabel` |
| `GET /notifications` items | `actorIsBot: true`, `actorBotLabel` — top level, resolved when the list is read, never inside `payload` |

The label is `bot_settings.badge_label` (default `Automated`, 1–24 chars). A
settings change reaches every server within 30 s. An anonymised (deactivated)
bot carries no badge.

Visible counters stay as they are (spec §15): post likes / replies / reposts,
follower counts, notifications, threads, search and trending all count bot
activity like anyone else's. Only analytics leave it out:

| Endpoint | Change |
| --- | --- |
| `GET /analytics/dashboard` | `overview.totalLikes` counts likes from real accounts only. **New** `overview.totalReplies` (real accounts, replies the author has not hidden, over the same posts as `totalLikes`). `topPosts[]` ranks by real likes and **adds** `replies` (real) and `reposts`. Build totals and engagement rate — `(totalLikes + totalReplies + totalReposts) / totalImpressions` — from these, not from summing per-post counters. |
| `GET /analytics/best-time` | Bot likes no longer count. |
| `GET /analytics/tool-viewers` | Bot viewers left out. |

Also: campaigns never target a bot, the low-reach nudge skips bot posts, bots
never get a push (gated as `bot_account`; the in-app row still lands), bot
requests don't move `last_active_at`, and seeded bots refuse DMs
(`allowMessages: false`, `whoCanMessage: "following"`).

---

## Running it

```bash
npm run build && npm start
```

Tests need a throwaway Postgres (`TEST_DATABASE_URL`, default
`postgresql://postgres@localhost:5432/lokips_test`); each file resets the schema:

```bash
npm test
```
