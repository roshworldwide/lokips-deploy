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

## 9. The feed and the Videos tab — owner spec 2026-09-30

`GET /feed` no longer interleaves tiers or pages. The response shape is
unchanged (`{ posts, nextCursor }`, posts decorated as everywhere else), but
the social feed is now **one server-built page** and the Videos tab is a
**session** with its own cursor. `GET /feed/following` and
`GET /feed/trending` are unchanged.

Everything below is built from posts the viewer has **not been shown yet**. A
post counts as shown once `POST /posts/:id/impression` has been called for it
**with the viewer's token** — call it when the post is actually on screen, not
when it is fetched. An impression sent without a token is anonymous and does
not count for anyone. Its rate limit is now **300 a minute per account**
(logged out: per address), up from 60 a minute per address — a limited call
is lost, and the post it was for comes back.

**Muted words** — both feeds (and `GET /feed/following`) take an optional
`muted` query parameter: the viewer's muted words and phrases in **one
string, one per line** (`\n`, URL-encoded `%0A`). Each line is trimmed and
blank lines are ignored; at most 50 words, each 1–60 characters, and the raw
string at most 8000 characters — anything more is a `400`. A post whose text
contains any of them (case-insensitive substring; `%` and `_` match
literally) is left out as if it did not exist: it is never shown and never
counts as unseen, so it does not take a slot or hold the feed off its
fallback. Send the same list on every Videos-tab page. Keep it short: every
character rides in the URL, and 50 words of 60 non-Latin characters would
pass Node's 16 KB request-header limit once percent-encoded.

**Social feed** — no `contentType`, or `contentType=social` (the same feed with
video posts left out). At most 20 posts, in three phases:

| Phase | Posts |
| --- | --- |
| 1 | Up to 5 posts by accounts the viewer follows, newest first. Fewer if fewer are unseen; never padded. |
| 2 | 10 posts over the top 4 topics of `GET /trending/topics`: 2 or 3 random posts per topic (two topics get 3, two get 2), each topic's posts together, topics in random order. A topic short of posts gives its slots to the others (never more than 3 per topic); slots nobody can take go to phase 3. |
| 3 | Random posts by accounts the viewer does not follow, filling the feed to 20. Videos are at most 40% of this phase; if there are too few non-video posts the phase is shorter instead. |

- `nextCursor` is always `null`. A refresh builds a new feed, different because
  the posts that were shown have dropped out. A request that sends a `cursor`
  (load-more from an older app) gets `{ posts: [], nextCursor: null }`.
- If only a few unseen posts exist, the feed is just those. Only when the
  unseen posts cannot make a feed at all does it fall back to the same three
  phases over every post: unseen first, then least recently shown. So unseen
  videos, which the 40% rule keeps out of a phase 3 with no unseen text, can
  fill that share beside rewatched text (10 seen text posts + unseen videos
  make 10 text + 6 videos).
- The viewer's own posts are not in it. Mutes, blocks, deleted, club,
  scheduled, deactivated-author and thread-continuation posts stay out, as
  before.
- `limit` below 20 shortens the feed; above 20 it is ignored. `seed` is
  accepted and ignored (each request is a new random draw).
- Logged out: phases 2 and 3 only, nothing is filtered as seen.
- The trending ranking (phase 2, and `GET /trending/topics`) is computed at
  most once a minute per server instance, the same for every viewer, so a new
  hashtag can take up to a minute to show.

**Videos tab** — `contentType=video`. Continuous scrolling, `limit` per page
(default 20), `nextCursor` non-null while any video exists:

- Unseen videos first, in a random order fixed for the pass, never repeated
  within it. An optional `seed` on the first request sets that order.
- Authors, literally: never the same account twice in a row while another
  account's video is left anywhere in the pass (page boundaries included).
  Among the other accounts, the one with the **most videos left in the pass**
  goes next (then one not among the last three shown), so a big account is
  spread through the pass instead of piling up at its end. Back-to-back
  videos then come only when one account has more than half of what is
  left: its surplus, at the end of the pass. At 20 a page, 60 videos from one
  account and 60 from others give none, and 100 and 60 give the unavoidable
  39; very small pages choose from fewer videos, so a few more can slip to
  the end.
- Logged out, at most 40 videos can be served out of order at a time (the
  cursor carries their ids). A pass where one account has far more than half
  the videos — say 300 of 380 — can use that up, and some of the big
  account's back-to-back videos then come before the other accounts' last
  ones. Signed in, videos already reported as shown drop off that list, so
  the rule holds (with views reported up to a page late).
- Once nothing unseen is left, the session carries on with seen videos, least
  recently shown first, so scrolling does not end; a video can then come back
  on a later page. This rewatch goes in laps. Every page checks for videos
  published since the lap began (new uploads) and serves them first; each
  new lap first checks for every unseen video, including one that was served
  but never reported as on screen. So an unreported video comes back once per
  lap, not at the top of every page. Only the last author (and then the last
  three) reorder the rewatch; it is not reordered by account size. The videos
  of the previous page are never served on the next one, since their
  impressions may still be on the way.
- An app that never reports Videos-tab impressions keeps getting everything
  as unseen: the session laps the whole set in random order and never reaches
  the least-recently-shown order.
- No 20-post cap and no 40% rule here.
- The cursor is opaque (base64url JSON, typically ~1–2 KB, at most ~5 KB).
  Cursors from older app versions start a fresh session instead of failing.

Clients: the social feed needs no load-more any more (older apps simply get an
empty second page). Refresh is how the user gets more.

New index `idx_post_impressions_user_post` on
`post_impressions(user_id, post_id, ts) WHERE user_id IS NOT NULL`, checked on
every boot by `initDb()` (`src/lib/feedSchema.ts`), not by a versioned
migration. Boot builds it (plain `CREATE INDEX`) only while `post_impressions`
is at most 32 MB; above that it logs a warning and skips it. **Production:
build it by hand once, before deploying**:

```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_post_impressions_user_post
  ON post_impressions(user_id, post_id, ts) WHERE user_id IS NOT NULL;
-- then: SELECT indisvalid FROM pg_index
--        WHERE indexrelid = 'idx_post_impressions_user_post'::regclass;  → t
```

Boot cannot use `CONCURRENTLY` itself: under `initDb`'s advisory lock it hangs
against a second booting instance, and after the lock it deadlocks with that
instance's `schema.pg.sql` (details in `feedSchema.ts`).

**Campaigns:** `video_no_like_nudge` ("Interests update kar, feed sudhrega") is
retired — never sent again, since the feed no longer reads interests. Its
buttons on notifications already delivered still work. The Help Centre copy
on web and iOS ("personalized based on topics you selected") is now stale
too.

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
