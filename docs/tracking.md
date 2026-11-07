# Event tracking (v3)

Implementation of `Lokips_Event_Tracking_v3.md`. This file is task 8 of that
spec: every event, where it is emitted, and what is not wired yet.

**Keep this file true.** If you add a `trackServer()` call, add its row here in
the same commit. A tracking doc that lags the code is worse than none, because
the next person trusts it.

## Where things live

| Piece | Path |
|---|---|
| Catalogue (allowlist + per-event schemas) | `backend/src/lib/analytics/catalogue.ts` |
| `trackServer()`, buffer, `eventBus` | `backend/src/lib/analytics/track.ts` |
| Client batch sink | `backend/src/routes/events.routes.ts` -> `POST /api/v1/events` |
| Table | migration `055_analytics_events_v3` |
| Reporting views | migration `056_analytics_reporting_views` |
| Catalogue tests (no database) | `backend/test/analyticsCatalogue.test.ts` |
| Write-path tests (needs Postgres) | `backend/test/tracking.test.ts` |

## The two rules that matter

1. **Anything that writes data is emitted by the server, after commit.** Apps
   send only what the server cannot see: screens, impressions, taps, durations.
   An app that posts a `server` event to `/api/v1/events` is rejected with
   `server_only`. This is what removes v2's double-counting.
2. **`is_internal` and `is_bot` are stamped by the server**, from the users
   table, at flush time. Never from anything a caller or an app passes. Every
   reporting view filters on them, so they decide whether a number is real.

## Deviations from the spec, and why

| Spec says | This implementation | Why |
|---|---|---|
| `uuid` columns | `text` | Every id in this codebase is text (`makeId()`). A uuid column could not join to `users.id`. The spec's own instruction is to match the existing stack. |
| `timestamptz` | `bigint` epoch ms | Matches every other timestamp in this schema. Mixing conventions is how an IST report ends up 5.5 hours out. |
| `POST /v1/events` | `POST /api/v1/events` | Everything in this service mounts under `/api/v1`. |
| Drop the old table | Renamed to `analytics_events_v1`, rows copied forward | It holds real history the current dashboards read. A migration that destroys data because a new design arrived is not reversible. |
| Delete Clubs tracking | No Clubs events added; Clubs feature untouched | Clubs is still live here and shipped iOS/Android still call `/api/v1/clubs`. Removing the feature is a separate, product-level decision. |

## Wired server events

| Event | File | Emitted when |
|---|---|---|
| `post_created` | `posts.routes.ts` | After the create transaction commits |
| `user_mentioned` | `posts.routes.ts` | Once per resolved `@handle`, excluding self-mentions |
| `post_liked` / `post_unliked` | `interactions.routes.ts` | Only on a real state change |
| `post_saved` | `interactions.routes.ts` | After the upsert |
| `post_reposted` / `post_unreposted` | `interactions.routes.ts` | Only on a real state change |
| `reply_created` | `replies.routes.ts` | `parent_author_id` resolves to the parent reply's author, or the post's |
| `user_followed` | `follows.routes.ts` | Public follow, and again when a private account **accepts** -- that is when the follow row is created |
| `user_unfollowed` | `follows.routes.ts` | Unfollow, and withdrawing a pending request |
| `message_sent` | `messages.routes.ts` | Conversation id only; no text, no recipient list |
| `opinion_posted` | `opinions.routes.ts` | Length bucket only -- no author, no text |
| `opinion_voted` | `opinions.routes.ts` | Records the prior vote, read before the write |
| `opinion_saved` / `opinion_unsaved` | `opinions.routes.ts` | No author |
| `login_succeeded` / `login_failed` | `auth.routes.ts` | Failures carry a reason; a missing account is attributed to nobody, so the event cannot confirm an address exists |
| `password_reset_completed` | `auth.routes.ts` | Feeds `tx_password_changed` |
| `user_blocked` / `user_unblocked` | `blocks.routes.ts` | After the write |
| `wn_collaboration_requested` | `tools.routes.ts` | Feeds `wn_collab_request` |
| `payout_requested` | `payouts.routes.ts` | Feeds `tx_payout_processing` |
| `subscription_started` | `premium.routes.ts` | `plan` is the plan id string, not an enum |
| `post_deleted` | `posts.routes.ts` | Carries how long the post survived, read before the soft delete |
| `report_submitted` | `posts.routes.ts` | Inside the idempotency guard, so a double tap does not double-count |
| `subscription_cancelled` | `premium.routes.ts` | After the tier is cleared |
| `notification_*` (4) | `lib/notifications/engine.ts` | Emitted by the engine at every decision |

### Not yet wired

These are in the catalogue (so the names and shapes are fixed) but nothing
emits them yet. Each is a straightforward addition at its write path.

- **Drops: 15 of the 22 still unwired, and all 15 are CLIENT events.** The
  seven server events were wired on 2026-10-30 at their write paths in
  `routes/drops.routes.ts`: `drop_posted`, `drop_liked`, `drop_unliked`,
  `drop_reply_sent`, `drop_deleted`, `drop_event_created`,
  `drop_event_deleted`. What is left is the view/seen funnel and the ring and
  tray events, which only the apps can send -- no backend change reaches
  them. `lib/adminSummaries.ts` still reads the `drops` tables directly for
  the admin portal's Drop cards, which is why those showed real numbers
  while the event stream was empty.
- Auth: `otp_*`, `password_reset_requested`, `onboarding_interests_saved`,
  `onboarding_follows_saved`. (`signup_completed` was wired on 2026-10-30, in
  `POST /auth/email-verify/confirm` -- NOT in `POST /auth/signup`, which only
  parks a `pending_signups` row. Someone who never enters the code never
  became a user.)
- `video_liked`, `opinion_topic_created`, `opinion_deleted`,
  `message_request_accepted`. (`profile_updated` and `profile_completed` were
  wired on 2026-11-04 in `PATCH /users/me`. `profile_completed` fires once per
  user, guarded by `users.profile_completed_at` (migration 069) rather than by
  counting events -- the stream is kept 13 months and an account that finished
  its profile two years ago must still read as completed. The backfill writes
  the column only, so no automation fires for a profile completed months ago.)
- Web Network: `wn_tool_uploaded`, `wn_collaboration_accepted`.
  (`wn_search_submitted` was wired on 2026-10-30, in the relevance-ranked
  branch of `GET /tools`. It mints a `query_id` and returns it as
  `searchMeta.queryId` so a client can echo it on `wn_tool_clicked` -- the
  search-to-click rate joins the two on that id, not on same-day proximity.)
- Money: `devhelp_*`, `tool_promoted`, `creator_eligibility_reached`.

### Attribution: an event with no user counts for nothing

Daily, weekly and monthly active users are `COUNT(DISTINCT user_id)`. An event
that arrives without a user is stored, is visible in the raw table, makes the
metric "live" -- and adds nothing to it.

iOS hit exactly this. Once the ingest route was fixed, 18 `session_started`
rows arrived from real handsets within the hour, every one with `user_id`
NULL, and iOS DAU stayed at zero. `AnalyticsIngestService` passed
`requiresAuth: false`, so no Authorization header went out and the server had
nothing to attribute to. The name misleads: `HTTPClient` reads it as "send the
token if `tokenStore` has one", and the route is `optionalUser`, so a
signed-out send still works. It is `true` now.

The server never trusts a `user_id` in the body (spec 4.5) -- the legacy
adapter deletes it. A client-supplied id is a claim; the token is the fact.
So a client that wants its events attributed must send the token.

Android does this already: its Retrofit `AuthInterceptor` attaches the bearer
token to every call including `POST /events`.

### What each client sends, and what the server will store

`test/client-events-catalogued.test.ts` reads the iOS and Android sources and
fails if either sends a name the catalogue does not have, or a `server` event.
The sink answers `unknown_event` and drops the rest -- a counter, not an error
anyone sees, so the first symptom is a dashboard reading zero weeks later.

It found 17 on its first run: the shipped iOS app had been sending
`camera_opened`, `message_actions_opened`, `voice_record_finished` and twelve
more into a void since v3. Those are catalogued now, with the props their
Swift call sites actually pass. Five others -- `corporate_view_opened`,
`resume_uploaded`, `resume_parse_succeeded`, `resume_parse_failed`,
`zadran_query_sent` -- are in `RETIRED_EVENTS` (Jobs/Work and Zadran are gone)
and still have enum cases in `AnalyticsEvent.swift` that nothing fires. The
test skips retired names for exactly that reason.

It also asserts both apps send `session_started`, because daily, weekly and
monthly active users are defined as distinct users with that event, and a
client that never sends one is invisible to all three however much it is used.

### The two ingest routes, and why one was dead

`POST /api/v1/events` is the v3 sink. `POST /api/v1/analytics/events` is the
v1/v2 envelope two shipped mobile builds still post to.

From migration 060 (which renamed the old table to `analytics_events_v1` and
built a partitioned v3 one) until 2026-11-04, the legacy route was still
INSERTing `event` / `properties_json` / `created_at`. Those columns no longer
existed, so **every call 500ed and every event the iOS app sent was lost** --
`column "event" of relation "analytics_events" does not exist`, thousands of
times, in the backend log. The same stale schema broke `lib/campaigns.ts`:
`candidates()` read `ae.event` and the campaign sweep failed every 15 minutes,
so in-app campaign prompts never went out at all.

That is the whole reason the admin portal's daily, weekly and monthly active
users read zero for `ios` and `android` while `web` worked. The web sender
posts to the v3 route; the app posts to the legacy one. Platform stamping was
never the problem -- iOS and Android server events were arriving correctly the
whole time.

The legacy route is now an adapter: it translates the old envelope into the v3
shape and hands it to `enqueueClientEvent`, the same path the v3 sink uses, so
those events get the same catalogue validation, the same `is_internal`/`is_bot`
stamping and the same event bus. Its response keeps `ok` and `accepted`
because shipped builds read them, and adds `rejected`.

**Android now has an analytics sender** (`core/analytics/EventPoster.kt`), posting
the v3 envelope to the right route. It sends `session_started` on a cold start
and again on resume after 30 minutes in the background, the same session rule
the web sender and the iOS tracker use. That needs an app release to reach
anyone; iOS needs only this backend deployed.

### Where the web's client events come from

`web/src/lib/analytics.ts` (added 2026-10-30) is the web app's only client-
event sender; `main.tsx` calls `startSession()` once per session. Before it,
the web sent **nothing**, which is why daily, weekly and monthly active users
read "Not live yet" in the admin portal indefinitely: all three are defined as
distinct users with a `session_started` event. Server events were arriving the
whole time, so the gap looked like a reporting bug rather than a missing
sender. Signed-out sessions carry an `anonymous_id` and no user, and
`COUNT(DISTINCT user_id)` ignores them -- so they make the metric live without
inflating it.

### Spec section 3, as of 2026-11-04

Everything the admin spec's tracking table asks for is now in place except one
line, and that one is not a backend change:

| item | state |
|---|---|
| `profile_edit_closed`, `drops_closed` | catalogued; client events, the apps send them |
| `profile_completed` | wired (`PATCH /users/me`, migration 069) |
| `profile_updated.photo_added` | wired |
| `post_created.is_first_post` | wired -- asked before the insert, or it is never true |
| `wn_search_submitted.top_category` | wired |
| `notification_sent.is_test` | wired (`admin/testPush.ts`) |
| `notification_created`/`_sent`/`_suppressed`.`source_id` | wired -- `notify()` takes `sourceId`, the automation engine passes the campaign or automation id |
| `notification_suppressed` reason `disabled` | in the catalogue |
| **`wn_tool_clicked.query_id`** | **outstanding** -- a client event; the apps must send it, and until they do the search-to-click rate has a numerator of zero |

## Privacy

Section 5 of the spec, enforced by tests rather than by convention:

- No event schema accepts a property that would carry user text. The catalogue
  test checks every event against a list of forbidden key names; `*_len` and
  `length_bucket` are the sanctioned alternatives.
- **Opinions carry no identity.** No author id, no anonymous `opnion…` handle,
  no avatar, no text -- only the acting user in the envelope. The catalogue
  test asserts this across every Opinions event, and `rpt_opinions_daily`
  exposes counts with no user column at all.
- Unknown properties are stripped before storage, so text cannot be smuggled
  through an undeclared key.

## Operating notes

- **Partitions.** `analytics_events` is partitioned by month on `occurred_at`.
  Migration 055 creates this month plus two, and
  `analytics_ensure_partition(date)` creates more. Schedule it monthly. A
  `DEFAULT` partition catches anything that slips through, so a missed job
  loses nothing.
- **Retention.** Raw rows for 13 months, then drop the old partition. The views
  are kept.
- **Buffering.** Events flush every 2 s or every 200 events, off the request
  path. `trackServer()` never throws and never awaits; a flush failure logs and
  drops rather than failing anyone's request. At 10,000 buffered events it
  sheds load rather than growing without bound.
- **Access.** Raw rows are for the backend service role only. Dashboards read
  the `rpt_*` views, which already exclude internal and bot accounts.
