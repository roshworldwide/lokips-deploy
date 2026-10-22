# Lokips — Event Tracking v3 (backend implementation)

**For Claude Code.** You are working in the Lokips backend repository, which runs on AWS. This file is the full specification for product event tracking: what to track, where each event is emitted, how events are stored, and how to test it. Read the whole file before writing code. Match the existing backend stack (language, framework, ORM, migration tool and folder layout). Do not add a new service or a third-party analytics vendor; store events in the existing Postgres database.

A separate file, `Lokips_Notifications_v3.md`, builds the notification engine on top of the server events defined here. Build this file first.

---

## 0. Your tasks, in order

1. Read the codebase. Find: the users table (and the `is_internal` and `is_bot` flags), the auth middleware, and the write paths for posts, replies, likes, reposts, follows, DMs, Drops, Drop events, Opinions and Opinion topics.
2. Add the `analytics_events` table (section 4.3) with a migration.
3. Build `trackServer()` (section 4.4) and call it after every successful database write listed as **Source: server** in section 7.
4. Build `POST /v1/events` (section 4.5) for client events.
5. Add the event-name allowlist and per-event property validation (section 4.6) from the catalogue in section 7.
6. Add the reporting views in section 9.
7. Write the tests in section 11. Run them.
8. Write `docs/tracking.md` in the repo listing every event you wired, with the file and function that emits it.

Two words clash, so this file uses them carefully:
- **Tracked event**: an analytics record (this file).
- **Drop event**: a public event inside Drops, such as "IND vs AUS Wankhede", that people post drops into.

---

## 1. Context: Lokips today

Lokips is a microblogging and AI platform for Gen Z in India, with apps on iOS, Android and the web. Backend on AWS.

| Surface | What it is |
|---|---|
| Social feed | Posts, threads, replies, likes, reposts, saves, hashtags, trending |
| Clips | Short videos in a swipe feed |
| **Drops** (new) | Stories-style moments. Rings for people, "Your drop", and public **Drop events** that anyone can post into. Viewer with likes and private replies to the author |
| **Opinions** (new) | Topics named with an `L.` prefix (for example `L.GenZvoice`). People post **anonymous** opinions under a topic, shown with a permanent anonymous ID such as `opnion7X9K2M`. Upvotes, downvotes, views, share and save. No replies |
| Web Network | AI tool search and marketplace (search, insight, guidance, tool cards, uploads, collaborations) |
| Messages | Direct messages and message requests |
| Developer Help | Paid expert calls |
| Search | Global search across posts, people and more |
| Premium | Paid subscription |

**Removed from Lokips** (do not track, delete their tracked events if they exist): Corporate View (including resume upload and parsing, Zadran / Jaggu AI career assistant, company CV views), Jobs / Work (job listings, applications, hot jobs, hot applications) and Clubs.

**House accounts:** Lokips runs automated house accounts (`is_bot = true`) that post, reply and like. Staff and seed accounts are `is_internal = true`. Both are tracked, but every metric and report excludes them (section 9).

---

## 2. What changed from v2

v2 is the "User Events to Track" sheet the team already has. v3 keeps its event names wherever possible.

| Change | Detail |
|---|---|
| Added | Drops (22 tracked events), Opinions (13), Messages (3), reposts, saves and mentions, notification delivery events (server side), push permission events |
| Removed | Corporate View: `corporate_view_opened`, `resume_uploaded`, `resume_parse_succeeded`, `resume_parse_failed`, `zadran_query_sent`. Jobs: `job_viewed`, `job_applied`, `hot_application_purchased`, `hot_job_purchased`. Clubs: `club_opened`, `club_joined`, `club_post_created`. The `work` tab in search |
| Changed | Any action that writes to the database is now emitted by the **server** after the write succeeds, not by the app. Apps send only views, impressions, taps and screen events. This removes double-firing and missing events from old app versions |
| Changed | `plan` is now the plan id string from the subscriptions table, not a fixed list |
| Moved up | `report_submitted` and `user_blocked` move from P2 to P1, because Drop events and Opinions are public and Opinions are anonymous |

---

## 3. Priorities

- **P0**: ship now. Dashboards are wrong without these.
- **P1**: ship within two weeks of P0 passing QA.
- **P2**: after 10k real users.

---

## 4. Architecture

### 4.1 Two sources

| Source | Used for | How |
|---|---|---|
| **server** | Anything that changes data: posts, likes, follows, drops, opinions, votes, messages, payments, notifications sent | `trackServer()` called in the same request handler, after the database transaction commits. Never before commit, never inside the transaction |
| **client** | Things only the app knows: screens shown, items viewed, taps that don't write data, durations | Apps queue events and send them in batches to `POST /v1/events` |

If an action has a server event, the app must not also send it. For example, the app never sends `post_liked`; the like API emits it.

### 4.2 Envelope (every tracked event)

| Field | Type | Notes |
|---|---|---|
| `event_id` | uuid | Created by the emitter (server or app). Used to drop duplicates |
| `event_name` | text | From the allowlist in section 7 |
| `occurred_at` | timestamptz | When it happened (app clock for client events, server clock for server events) |
| `received_at` | timestamptz | Set by the server |
| `user_id` | uuid, nullable | Null only before signup |
| `anonymous_id` | text, nullable | Device-scoped id from the app, used before signup and linked after |
| `session_id` | text, nullable | From the app. Server events copy it from the request header `X-Lokips-Session` if present |
| `platform` | text | `ios`, `android`, `web`, or `server` for scheduled jobs |
| `app_version` | text, nullable | From the app or the `X-Lokips-App-Version` header |
| `source` | text | `server` or `client` |
| `is_internal` | boolean | **Set by the server from the users table.** Never trust the app |
| `is_bot` | boolean | Same: set by the server |
| `props` | jsonb | Event properties from section 7 |

### 4.3 Table

```sql
CREATE TABLE analytics_events (
  event_id      uuid        NOT NULL,
  event_name    text        NOT NULL,
  occurred_at   timestamptz NOT NULL,
  received_at   timestamptz NOT NULL DEFAULT now(),
  user_id       uuid,
  anonymous_id  text,
  session_id    text,
  platform      text        NOT NULL,
  app_version   text,
  source        text        NOT NULL CHECK (source IN ('server','client')),
  is_internal   boolean     NOT NULL DEFAULT false,
  is_bot        boolean     NOT NULL DEFAULT false,
  props         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (event_id, occurred_at)
) PARTITION BY RANGE (occurred_at);

-- One partition per month. Create the current and next month now, and add a monthly job that
-- creates the partition for the month after next.
CREATE INDEX ON analytics_events (event_name, occurred_at);
CREATE INDEX ON analytics_events (user_id, occurred_at);
```

- Insert with `ON CONFLICT DO NOTHING` so a repeated `event_id` is ignored.
- Keep raw rows for 13 months, then drop old partitions. Aggregated views (section 9) are kept.
- Only the backend service role can read this table. No dashboard or intern account reads raw rows (see Opinions privacy, section 5).

### 4.4 `trackServer()`

One function that every server write path calls. Pseudocode (adapt to the stack):

```ts
// Never throws. Never slows down the user's request.
export function trackServer(name: EventName, userId: string | null, props: object, req?: Request) {
  const event = {
    event_id: uuid(),
    event_name: name,
    occurred_at: new Date(),
    user_id: userId,
    session_id: req?.header('X-Lokips-Session') ?? null,
    platform: req ? platformFromHeaders(req) : 'server',
    app_version: req?.header('X-Lokips-App-Version') ?? null,
    source: 'server',
    props,
  };
  validate(event);            // section 4.6. On failure: log and drop, never throw
  eventBuffer.push(event);    // flushed to the table every 2 s or every 200 events, off the request path
  eventBus.emit(name, event); // the notification engine subscribes to this (Notifications v3 file)
}
```

- `is_internal` and `is_bot` are filled in when the buffer flushes, from the users table (cache user flags for 5 minutes).
- Call it **after commit**. If the transaction rolls back, no event.
- If the backend already has a queue (SQS or similar), the buffer may write through it. Don't add one just for this.
- The in-process `eventBus` is what the notification engine listens to. Keep it in-process unless the backend already runs multiple workers that need a shared bus; then use the existing queue.

### 4.5 `POST /v1/events` (client events)

- Body: `{ "events": [ envelope without received_at, is_internal, is_bot, source ] }`. Up to 50 events per request, 64 KB max.
- Auth: send the user's token if signed in. Signed-out requests are allowed but may only contain `signup_started`, `session_started`, `session_ended` and `app_opened_from_deep_link`, with `anonymous_id` set.
- The server sets `source = 'client'`, `received_at`, `is_internal` and `is_bot`, and overrides `user_id` with the token's user (never trust a `user_id` in the body).
- Validation: drop events with unknown names or invalid properties, keep the rest. Response: `{ "accepted": n, "rejected": [{ "index": i, "reason": "..." }] }` with status 200.
- Reject client events that are listed as **Source: server** in section 7 (reason `server_only`).
- Rate limit: 300 events per minute per user or anonymous id.
- `occurred_at` more than 72 hours in the past or 10 minutes in the future: keep the event but set `occurred_at = received_at` and add `props.clock_skew = true`.

**App contract** (send this to the app developers with the file):
- `track(name, props)` adds to a local queue with a fresh `event_id`.
- Flush at 20 events, every 10 seconds, and when the app goes to the background.
- Keep up to 500 unsent events on the device across restarts. Retry with backoff. Never block the UI.
- `session_id`: new random id at app start and after 30 minutes in the background.
- Send `X-Lokips-Session` and `X-Lokips-App-Version` on every API call, so server events carry them too.

### 4.6 Validation

Build an allowlist from section 7: event name, source (server or client), and a property schema per event (zod, JSON Schema, or whatever the stack uses). Rules:
- Unknown properties are dropped, not stored.
- Enum properties accept only the listed values.
- Strings are capped at 200 characters. No free text from users is ever stored (section 5).
- Count rejected events per reason and expose the count in the service logs.

---

## 5. Privacy rules

1. Never store passwords, OTP codes, tokens, or payment card data.
2. Never store free text written by users: post text, reply text, message text, drop reply text, opinion text, topic descriptions, or search queries. Store lengths and buckets instead (`query_len`, `length_bucket`).
3. **Opinions are anonymous.** For every Opinions event:
   - Never include the anonymous ID (`opnion…`).
   - Never include the **author's** user id when someone else acts on an opinion (votes, views, saves, shares). Only the acting user's own `user_id` is in the envelope.
   - Dashboards show Opinions numbers **only in aggregate** (counts per day, per topic). No dashboard may list opinions next to user ids.
4. DMs: no message text, no recipient lists. `conversation_id` only.
5. Drop replies are private messages to the drop's author: no text, only `reply_len`.
6. Location strings on Drop events: store `location_len` only.
7. Raw `analytics_events` rows are readable only by the backend service role (section 4.3).

---

## 6. Global properties

These live in the envelope (section 4.2): `user_id`, `anonymous_id`, `session_id`, `platform`, `app_version`, `source`, `is_internal`, `is_bot`, `occurred_at`.

The server also adds these to `props` of every event at flush time, from the users table:
- `account_type`: `individual` or `company`
- `plan`: the user's current plan id, or `free`

---

## 7. Event catalogue

**Source:** `server` = emitted by `trackServer()` after the write; `client` = sent by the apps to `/v1/events`. A server event must never be sent by the apps.

### 7.1 Auth and session (P0)

| Event | Source | When | Properties |
|---|---|---|---|
| `signup_started` | client | Create-account flow opened | `method`: email / google / apple / phone |
| `signup_completed` | server | Account created | `method` |
| `login_succeeded` | server | Sign-in succeeded | `method` |
| `login_failed` | server | Sign-in rejected | `method`, `reason`: wrong_password / no_account / locked / other |
| `otp_sent` | server | OTP sent | `channel`: email / phone |
| `otp_verified` | server | OTP accepted | `channel` |
| `otp_failed` | server | Wrong or expired OTP | `channel`, `reason`: wrong / expired |
| `password_reset_requested` | server | Reset requested | `channel` |
| `password_reset_completed` | server | New password saved | — |
| `onboarding_interests_saved` | server | Topics chosen at signup | `topics` (array of topic ids), `count` |
| `onboarding_follows_saved` | server | Accounts followed at signup | `count` |
| `session_started` | client | App opened or brought to the front | `source`: cold / notification / deep_link / background_resume |
| `session_ended` | client | App sent to the background or closed | `duration_sec` |

### 7.2 Social feed and posts (P0)

| Event | Source | When | Properties |
|---|---|---|---|
| `feed_viewed` | client | Feed shown | `feed`: following / interests / trending / random |
| `feed_refreshed` | client | Pull to refresh | `feed` |
| `post_created` | server | Post published | `post_id`, `type`: text / image / video / quote, `is_thread`, `hashtag_count`, `mention_count` |
| `post_viewed` | client | Post at least 50% on screen for 1 second | `post_id`, `author_id`, `surface`: feed / profile / search / hashtag / thread |
| `post_liked` | server | Like saved | `post_id`, `author_id` |
| `post_unliked` | server | Like removed | `post_id`, `author_id` |
| `reply_created` | server | Reply published | `reply_id`, `post_id`, `parent_id`, `parent_author_id`, `is_reply_to_reply` |
| `post_reposted` | server | Repost saved | `post_id`, `author_id` |
| `post_unreposted` | server | Repost removed | `post_id`, `author_id` |
| `post_shared` | client | Share sheet or quote | `post_id`, `dest`: quote / external |
| `post_saved` | server | Bookmark added | `post_id` |
| `post_deleted` | server | Author deletes | `post_id`, `age_min` |
| `user_mentioned` | server | A post, reply or drop mentions a user | `source_type`: post / reply / drop, `source_id`, `mentioned_user_id` (one event per mentioned user) |
| `user_followed` | server | Follow saved | `target_user_id`, `source`: profile / suggestion / search / drop_header / other |
| `user_unfollowed` | server | Follow removed | `target_user_id` |

### 7.3 Clips (P0)

| Event | Source | When | Properties |
|---|---|---|---|
| `video_started` | client | Playback starts | `video_id`, `author_id` |
| `video_watched_3s` | client | 3 seconds watched | `video_id` |
| `video_completed` | client | Reached 95% or the end | `video_id`, `duration_sec` |
| `video_liked` | server | Like saved | `video_id`, `author_id` |
| `video_swiped` | client | Next or previous | `direction`: next / previous |

### 7.4 Drops (new, P0 unless marked)

| Event | Source | When | Properties |
|---|---|---|---|
| `drops_tab_opened` | client | Drops screen shown | `source`: tab / notification / deep_link / profile |
| `drop_ring_opened` | client | A ring opens in the viewer | `ring_type`: mine / person / event, `ring_id` (user id, or drop event id), `was_unseen`, `segment_count`, `source`: tray / people_grid / event_grid / event_search / event_chip / notification / profile |
| `drop_viewed` | client | A drop leaves the screen after at least 1 second on it | `drop_id`, `author_id`, `ring_type`, `drop_event_id` (if any), `kind`: photo / video, `watch_ms`, `completed` (true if it ran to the end), `exit`: auto_next / tap_next / tap_back / close / swipe_down / switch_ring, `position` (index in the ring) |
| `drop_composer_opened` | client | Composer opens | `entry`: tray_plus / event_header / event_empty_plus, `drop_event_id` (if any) |
| `drop_media_selected` | client | Photo or video picked | `kind`, `size_mb`, `duration_sec` (video) |
| `drop_media_rejected` | client | Picked file refused | `reason`: over_200mb / unreadable |
| `drop_posted` | server | Upload saved | `drop_ids` (one per 59-second segment), `kind`, `segment_count`, `duration_sec`, `size_mb`, `drop_event_id` (if any), `is_first_drop` |
| `drop_upload_failed` | client | Upload failed on the device | `kind`, `reason`: network / server / timeout, `size_mb` |
| `drop_liked` | server | Heart on | `drop_id`, `author_id`, `drop_event_id` |
| `drop_unliked` | server | Heart off | `drop_id`, `author_id` |
| `drop_reply_sent` | server | Reply sent to the drop's author | `drop_id`, `author_id`, `drop_event_id`, `reply_len` |
| `drop_deleted` | server | Author deletes a drop | `drop_id`, `drop_event_id`, `age_min` |
| `drop_event_created` | server | Drop event created | `drop_event_id`, `hours`: 12 / 18 / 24 / 36 / 48, `name_len`, `location_len` |
| `drop_event_create_failed` | client | Create refused | `reason`: validation / server |
| `drop_event_search_submitted` | client | Search run in "Drop in event" | `query_len`, `results_count`, `from_suggestion` |
| `drop_event_opened` | client | A drop event opens (with or without drops) | `drop_event_id`, `source`: tray / event_grid / search / event_chip / notification / deep_link, `drop_count`, `is_owner` |
| `drop_event_drop_in_tapped` | client | "Drop in" or the empty-state plus tapped | `drop_event_id`, `from`: header / empty_state |
| `drop_event_deleted` | server | Owner deletes the event | `drop_event_id`, `drop_count`, `age_hours` |
| `drop_event_ended` | server (scheduled job) | The event's period ends | `drop_event_id`, `hours`, `drop_count`, `contributor_count`, `view_count` |
| `drop_expired` | server (scheduled job) | Only if drops expire: a drop reaches its expiry | `drop_id`, `view_count`, `like_count` |
| `drops_people_expanded` (P2) | client | "More" tapped on people | `hidden_count` |
| `drop_event_search_cleared` (P2) | client | Cross tapped in event search | — |

Profile opens from "by @handle" in the viewer use `profile_viewed` with `source = drop_header` (section 7.9).

### 7.5 Opinions (new, P0 unless marked). Read the privacy rules in section 5 first

| Event | Source | When | Properties |
|---|---|---|---|
| `opinions_tab_opened` | client | Opinions page shown | `source`: tab / notification / deep_link / search |
| `opinion_topic_created` | server | Topic saved | `topic_id`, `name_len`, `desc_len` |
| `opinion_topic_create_failed` | client | Create refused | `reason`: exists / invalid_chars / name_too_long / desc_too_long / server |
| `opinion_topic_viewed` | client | Topic thread opened | `topic_id`, `source`: feed / notification / search / my_opinions / share_link, `opinion_count`, `is_owner` |
| `opinion_composer_opened` | client | Compose opened | `topic_id`, `entry`: topic_card / thread |
| `opinion_posted` | server | Opinion saved | `opinion_id`, `topic_id`, `length_bucket`: under_50 / 50_280 / 280_1000 / over_1000, `is_topic_owner`, `is_first_opinion` |
| `opinion_voted` | server | Vote set, changed or cleared | `opinion_id`, `topic_id`, `vote`: up / down / clear, `previous`: up / down / none |
| `opinion_viewed` | client | Opinion card 50% on screen for 1 second | `opinion_id`, `topic_id`, `position`, `surface`: topic_preview / thread |
| `opinion_shared` | client | Share tapped | `topic_id`, `opinion_id` (if an opinion, not the topic, is shared), `dest`: external / copy_link |
| `opinion_saved` | server | Saved | `opinion_id`, `topic_id` |
| `opinion_unsaved` | server | Unsaved | `opinion_id`, `topic_id` |
| `my_opinions_opened` | client | My Opinions page shown | `opinion_count` |
| `opinion_deleted` (P1) | server | Only if deleting is supported | `opinion_id`, `topic_id` |

Never add `author_id`, the anonymous ID, or any text to these events.

### 7.6 Messages (new, P0)

| Event | Source | When | Properties |
|---|---|---|---|
| `message_sent` | server | DM saved | `conversation_id`, `is_request`, `has_media`, `length_bucket` |
| `message_request_accepted` | server | Request accepted | `conversation_id` |
| `conversation_opened` | client | Chat opened | `conversation_id`, `unread_count` |

### 7.7 Web Network (P0)

| Event | Source | When | Properties |
|---|---|---|---|
| `wn_search_submitted` | server | Search API called | `query_id`, `query_len`, `has_media`: none / link / image / video |
| `wn_insight_shown` | client | AI insight rendered | `query_id`, `category_count` |
| `wn_guidance_shown` | client | Guidance rendered | `query_id`, `step_count` |
| `wn_tool_impression` | client | Tool card seen | `tool_id`, `position`, `source`: search / recommended / promoted |
| `wn_tool_clicked` | client | Tool card tapped | `tool_id`, `position`, `source` |
| `wn_tool_opened` | client | Tool page opened | `tool_id` |
| `wn_tool_uploaded` | server | Tool or project uploaded | `tool_id`, `visibility`: network / private, `size_mb` |
| `wn_collaboration_requested` | server | Collab request sent | `tool_id`, `target_user_id` |
| `wn_collaboration_accepted` | server | Collab accepted | `tool_id` |
| `wn_library_opened` | client | Code library viewed | `tool_id` |

### 7.8 Global search (P1)

| Event | Source | When | Properties |
|---|---|---|---|
| `search_page_opened` | client | Search screen opened | — |
| `global_search_submitted` | client | Query run | `query_len`, `tab` (use the tab ids that exist, for example posts / people / web_network / opinions / drop_events) |
| `search_tab_changed` | client | Tab switched | `from_tab`, `to_tab` |
| `search_result_clicked` | client | Result opened | `tab`, `object_id`, `position` |

### 7.9 Profile (P1)

| Event | Source | When | Properties |
|---|---|---|---|
| `profile_viewed` | client | Profile opened | `self`, `viewed_user_id`, `source`: feed / search / drop_header / notification / followers / other |
| `profile_updated` | server | Profile saved | `fields` (names of changed fields only) |

### 7.10 Notifications (P0). Server events feed the notification engine's reports

| Event | Source | When | Properties |
|---|---|---|---|
| `notification_created` | server | A notification row is written (in-app list) | `notification_id`, `type`, `category`: exempt / capped_activity / capped_nudge / capped_reengage / transactional / inapp, `actor_is_bot` |
| `notification_sent` | server | Push handed to APNs or FCM | `notification_id`, `type`, `category`, `variant`: A / B / grouped, `grouped_count`, `dry_run` |
| `notification_suppressed` | server | Push not sent | `notification_id`, `type`, `category`, `reason`: daily_cap / nudge_cap / reengage_cap / cooldown / quiet_hours / user_pref / muted / blocked / self_action / internal_or_bot / object_deleted / no_device_token / duplicate |
| `notification_received` | client | Push arrived while the app was open, or the in-app list was shown | `notification_id`, `type` |
| `notification_opened` | client | Notification tapped | `notification_id`, `type`, `variant`, `channel`: push / in_app |
| `notification_settings_changed` | server | A notification preference saved | `setting`, `value` |
| `push_permission_prompted` | client | OS permission dialog shown | — |
| `push_permission_result` | client | User answered | `result`: granted / denied |

### 7.11 Money and Developer Help (P0)

| Event | Source | When | Properties |
|---|---|---|---|
| `paywall_viewed` | client | Plans screen shown | `source`, `suggested_plan` |
| `subscription_started` | server | Paid plan active | `plan`, `amount`, `period` |
| `subscription_cancelled` | server | Plan cancelled | `plan` |
| `devhelp_booking_started` | client | Developer Help form opened | — |
| `devhelp_booking_submitted` | server | Booking saved | `booking_id`, `stack`, `has_screenshot` |
| `devhelp_call_connected` | server | Call started | `booking_id` |
| `devhelp_call_completed` | server | Call ended | `booking_id`, `duration_sec`, `amount` |

### 7.12 Ads and creators (P1). Keep only the parts that are live in the app

| Event | Source | When | Properties |
|---|---|---|---|
| `ad_impression` | client | Ad shown | `placement`: feed / clips / wn_search / wn_tool_page / drops / opinions, `ad_id` |
| `ad_clicked` | client | Ad tapped | `placement`, `ad_id` |
| `tool_promoted` | server | Promotion bought | `tool_id`, `duration`, `spend` |
| `creator_eligibility_reached` | server | Payout threshold reached | `tier` |
| `payout_requested` | server | Payout requested | `amount` |

### 7.13 Safety (P1, moved up from P2)

| Event | Source | When | Properties |
|---|---|---|---|
| `report_submitted` | server | Report saved | `target_type`: post / reply / user / message / drop / drop_event / opinion / opinion_topic, `reason` |
| `user_blocked` | server | Block saved | `target_user_id` |
| `user_unblocked` | server | Block removed | `target_user_id` |

### 7.14 Later (P2)

| Event | Source | When | Properties |
|---|---|---|---|
| `share_external` | client | Anything shared outside Lokips | `object_type`, `dest` |
| `app_opened_from_deep_link` | client | App opened from a link | `path` (route pattern only, no ids or query strings) |
| `api_error` | client | Error shown to the user | `screen`, `code` |

---

## 8. Funnels

| Funnel | Steps |
|---|---|
| Signup | `signup_started` → `signup_completed` → `onboarding_interests_saved` → first `feed_viewed` |
| First drop | `drops_tab_opened` → `drop_composer_opened` → `drop_media_selected` → `drop_posted` |
| Event drop | `drop_event_opened` → `drop_event_drop_in_tapped` → `drop_posted` with the same `drop_event_id` |
| Drop watching | `drop_ring_opened` → `drop_viewed` with `completed = true` → `drop_liked` or `drop_reply_sent` |
| First opinion | `opinions_tab_opened` → `opinion_topic_viewed` → `opinion_composer_opened` → `opinion_posted` |
| Topic take-off | `opinion_topic_created` → 3 `opinion_posted` from other users within 24 hours |
| Web Network | `wn_search_submitted` → `wn_tool_clicked` → `wn_tool_opened` |
| Developer Help | `devhelp_booking_started` → `devhelp_booking_submitted` → `devhelp_call_connected` → `devhelp_call_completed` |
| Notification return | `notification_sent` → `notification_opened` → `session_started` with `source = notification` |
| Pay | `paywall_viewed` → `subscription_started` |

---

## 9. Reporting views

Create SQL views (or materialised views refreshed hourly, if the dataset is large). Every view filters `is_internal = false AND is_bot = false`.

| View | Contents |
|---|---|
| `rpt_daily_active` | Per IST day: DAU (users with `session_started`), new signups |
| `rpt_retention` | D1, D7 and D30 return rates by signup week |
| `rpt_drops_daily` | Per IST day: drops posted, % of DAU who posted a drop, drop views, completion rate (`completed` share of `drop_viewed`), likes, replies, drop events created, drops posted into events |
| `rpt_opinions_daily` | Per IST day: topics created, opinions posted, votes, % of new topics with at least 3 opinions from others within 24 hours. **Counts only, no user ids** |
| `rpt_notifications_daily` | Per IST day and `type`: created, sent, suppressed by reason, opened, open rate, open rate per variant |
| `rpt_web_network` | Searches, search-to-click rate, uploads |
| `rpt_devhelp` | Bookings started, submitted, connected, completed, revenue |

Weekly report (sent to Bapu): signups, DAU and WAU, D1 and D7 return, drops per DAU, opinions per DAU, % of new topics that take off, notification open rate by type, Web Network search-to-click rate, Developer Help bookings.

---

## 10. Rules for the apps

- Use these exact snake_case names on iOS, Android and web. No `DropLiked` on one platform and `drop_liked` on another.
- One user action fires one tracked event. Fix any double-fire before shipping.
- The apps never send a server event. The API returns 400 `server_only` if they do.
- View events (`post_viewed`, `drop_viewed`, `opinion_viewed`) fire once per item per screen visit, not on every scroll back and forth.

---

## 11. Tests (write these and run them)

1. Every server event in section 7 is emitted exactly once by its write path (unit or integration test per event, including Drops and Opinions).
2. A rolled-back transaction emits nothing.
3. `trackServer()` never throws and adds no more than 5 ms to a request (buffered).
4. `/v1/events`: unknown event is rejected with a reason, the rest of the batch is stored; a server-only event from the app is rejected with `server_only`; a body `user_id` is overwritten by the token's user; batch over 50 or 64 KB returns 413.
5. Duplicate `event_id` is stored once.
6. `is_internal` and `is_bot` come from the users table even if the app sends other values.
7. Opinions: no stored event contains the anonymous ID, opinion text, topic description or the opinion author's user id when another user acted. Assert this on the stored `props`.
8. No stored event contains post text, message text, reply text or search query text.
9. Reporting views exclude internal and bot users.
10. Monthly partition job creates the next partitions.

Manual QA before release: fire every P0 event once on web, iOS and Android, and check the row in `analytics_events`.

---

## 12. Removed tracked events (delete from code and the allowlist)

| Event | Reason |
|---|---|
| `corporate_view_opened`, `resume_uploaded`, `resume_parse_succeeded`, `resume_parse_failed`, `zadran_query_sent` | Corporate View removed from Lokips |
| `job_viewed`, `job_applied`, `hot_application_purchased`, `hot_job_purchased` | Jobs / Work removed |
| `club_opened`, `club_joined`, `club_post_created` | Clubs removed |
| `work` value of `global_search_submitted.tab` | Jobs / Work removed |

Lokips · Lenn Chartered Private Limited
