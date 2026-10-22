# Lokips — Notifications v3 (backend implementation)

**For Claude Code.** You are working in the Lokips backend repository, which runs on AWS. This file replaces the current notification copy and rules, and adds notification triggers for Drops and Opinions, which have none today. Read the whole file before writing code. Match the existing backend stack. Push goes through the existing APNs and FCM setup (keep it; only replace what this file describes).

This builds on `Lokips_Event_Tracking_v3.md`: every trigger below listens to a **server** tracked event from that file (the in-process `eventBus` in its section 4.4). If tracking v3 is not built yet, build it first.

---

## 0. Your tasks, in order

1. **Delete the old copy.** Find every notification template, string, seed row and A/B variant (search the code, config files and the database for the words in section 8.3 and for emoji). Delete all of it: the Hinglish bodies, the roast-style copy and every emoji. Do not keep any of it as a fallback.
2. **Delete removed features' notifications:** Corporate View (resume, CV views, recruiters, Zadran / Jaggu AI), Jobs / Work and Clubs.
3. Replace the old caps and quiet hours (3 likes a day batched, 2 followers a day, 4 non-DM pushes a day, quiet 10 PM to 8 AM) with the rules in section 2.
4. Add the tables in section 4.
5. Build the engine in section 5.
6. Add every trigger in section 6, including the **new Drops and Opinions triggers**.
7. Add the scheduled jobs in section 7.
8. Load the templates from section 10 into `config/notification_templates.json` (or the existing template table). Every notification text comes from this file.
9. Write the tests in section 13. Run them.
10. Ship behind the flag in section 14.

---

## 1. Context

Lokips is a microblogging and AI platform for Gen Z in India (iOS, Android, web). Surfaces that notify: Social feed (posts, replies, likes, reposts, follows, mentions), Messages, Clips, **Drops** (stories-style moments, plus public **Drop events** like "IND vs AUS Wankhede" that anyone can post into, with likes and private replies), **Opinions** (topics named `L.Something`, with **anonymous** opinions, upvotes and downvotes), Web Network (AI tools), Developer Help, Premium. Clubs, Corporate View and Jobs have been removed from Lokips.

**Today:** push titles are English, bodies are Hinglish and roast the user ("Ghost mode activated?", "Retirement announce karna hai kya?"), with emoji. Drops and Opinions send nothing.

**After this change:** English only, no emoji, a friendly Gen Z India voice (section 8), and one daily cap of 5 engagement pushes, with the important people-to-people notifications unlimited.

---

## 2. Rules

### 2.1 Categories

| Category | Types | Daily cap | Quiet hours |
|---|---|---|---|
| **Exempt** (unlimited) | `new_follower`, `message`, `message_request`, `post_like`, `post_reply`, `post_repost`, `drop_like`, `drop_reply`, `topic_opinion` (an opinion posted on a topic **you created**) | **None. Never counted** | None (the phone's own Do Not Disturb applies) |
| **Capped: activity** | Mentions, milestones, Drop event activity, people you follow dropped, new clips, profile views, collab requests | Shares the **5 per day** | Yes |
| **Capped: nudge** | Reminders to post, drop, try Opinions or Web Network, finish a booking, Premium follow-ups | Shares the 5, and **at most 2** of the 5 | Yes |
| **Capped: re-engagement** | Dormant-user messages (3, 7, 21, 60 days) | Shares the 5, and **at most 1** of the 5 | Yes |
| **Transactional** | Security, payments, booking reminders, payouts | **None**. Not engagement | None |
| **In-app only** | Tips shown inside the app | Never pushed | — |

### 2.2 The daily cap

- **5 capped pushes per user per day**, counting activity + nudges + re-engagement together. Of those 5, nudges can use at most 2 and re-engagement at most 1, so activity about the user's own content and people is never crowded out by reminders.
- The day is the **IST calendar day** (00:00 to 23:59 Asia/Kolkata). If the users table has a time zone, use it; otherwise Asia/Kolkata.
- Exempt and transactional pushes are **never counted** and **never blocked** by the cap.
- The counter must be **atomic** (section 5.2): ten capped events arriving at once send exactly 5.
- Make the numbers config values: `CAPPED_PER_DAY = 5`, `NUDGES_PER_DAY = 2`, `REENGAGE_PER_DAY = 1`.

### 2.3 In-app notification list

- Every **exempt**, **activity** and **transactional** notification is written to the in-app list, even when its push is suppressed by the cap, quiet hours or a preference.
- **Nudges and re-engagement are push-only.** If suppressed, they are dropped, not saved and not retried later.
- The in-app list groups rows with the same `group_key` within 24 hours into one row with a count ("Aarav and 12 more liked your post").

### 2.4 Quiet hours

- Capped pushes are not sent from **00:00 to 08:00 IST** (`QUIET_START = 00:00`, `QUIET_END = 08:00`). Drops and Opinions are busiest from 9 PM to midnight, so pushes before midnight are allowed.
- A capped activity during quiet hours goes to the in-app list only (push suppressed with reason `quiet_hours`, not counted).
- Exempt and transactional ignore quiet hours.

### 2.5 Grouping exempt pushes (unlimited, but no phone explosion)

Exempt pushes are unlimited, but a viral post must not ring the phone 300 times in a minute:
- The first event for a `group_key` sends a push immediately.
- Later events with the same `group_key` within `GROUP_WINDOW_SEC = 60` (messages: `MESSAGE_GROUP_WINDOW_SEC = 10`) are collected, and **one** update is sent when the window closes, using the `grouped` template with the count. The update replaces the earlier push on the phone (iOS `apns-collapse-id` = group_key; Android notification `tag` = group_key with `setOnlyAlertOnce(true)`).
- After the window, the next event starts a new push that alerts again.
- Nothing is dropped and nothing is counted. Setting the window to 0 sends one push per event.

| Type | group_key |
|---|---|
| `post_like` | `like:post:{post_id}` |
| `post_reply` | `reply:post:{post_id}` |
| `post_repost` | `repost:post:{post_id}` |
| `drop_like` | `like:drop:{drop_id}` |
| `drop_reply` | `reply:drop:{drop_id}` |
| `topic_opinion` | `opinion:topic:{topic_id}` |
| `new_follower` | `follow:{recipient_id}` |
| `message` | `dm:{conversation_id}` |

### 2.6 Cooldowns and de-duplication (capped only)

- Same capped activity type to the same user: at most once every 4 hours. Exceptions: `mention` and `mention_in_drop` every 30 minutes; `drop_event_activity` once every 2 hours per Drop event.
- Each nudge step (for example `nudge_first_post_d2`) is sent at most once ever per user (`nudge_log`, section 4).
- At most one nudge series runs per user at a time. A dormant user (no session in 3 days) gets only re-engagement, not other nudges.
- Stop a nudge series as soon as the user does the thing (for example, any `post_created` cancels the first-post and comeback-post nudges).
- If an event already produced an exempt notification for a user, don't also send a mention for the same object (a reply that mentions you is one `post_reply`, not a reply plus a mention).

### 2.7 Never send

- To the user who did the action (no notification for liking your own post).
- To `is_bot` or `is_internal` accounts.
- When the recipient has blocked the actor, or muted the post, conversation, topic or Drop event.
- About an object that was deleted before the push went out.
- About a like, repost or follow that was undone before the push went out (cancel it inside the group window).

Actions **by** house accounts (`is_bot`) on real users' content still notify the real user, as they do today. Their `notification_created` events carry `props.actor_is_bot = true` so reports can separate them.

### 2.8 Preferences

Settings → Notifications. Preferences control **push**; the in-app list still shows exempt and activity rows.

| Setting | Types |
|---|---|
| Messages | `message`, `message_request` |
| Followers | `new_follower` |
| Likes | `post_like` |
| Replies | `post_reply` |
| Reposts | `post_repost` |
| Mentions | `mention`, `mention_in_drop` |
| Drops | `drop_like`, `drop_reply`, `drop_views_milestone`, `drop_event_first`, `drop_event_activity`, `drop_event_ending`, `drop_event_recap`, `following_dropped` |
| Opinions | `topic_opinion`, `opinion_upvote_milestone`, `opinion_top`, `topic_milestone` |
| Activity | `post_views_milestone`, `following_new_clip`, `profile_views_digest`, `wn_collab_request` |
| Suggestions and reminders | every `nudge_*` and `reengage_*` |
| Account and payments | every `tx_*`. Security (`tx_password_changed`) cannot be turned off |

---

## 3. Opinions are anonymous: rules for notifications

1. `topic_opinion` goes to the topic's creator. The push and the in-app row must **not** contain the opinion author's name, handle, user id, avatar or anonymous ID (`opnion…`). The row's `actor_user_id` is **NULL**.
2. Never notify anyone because someone they follow posted or voted on an opinion. Opinions never create follower notifications of any kind.
3. Upvote and top-opinion notifications go only to the opinion's own author, and say nothing about who voted.
4. Don't notify a topic owner about their own opinion in their own topic.
5. The opinion snippet in `topic_opinion` (variant A) is public text from the topic thread; that is allowed. Nothing else about the opinion is included.
6. Test 7 in section 13 checks this on the actual push payloads.

---

## 4. Tables

Adapt names to the existing schema. If a notifications table already exists, migrate it to this shape rather than adding a second one.

```sql
CREATE TABLE notifications (
  id                uuid PRIMARY KEY,
  user_id           uuid        NOT NULL,                -- recipient
  type              text        NOT NULL,                -- key from section 10
  category          text        NOT NULL CHECK (category IN
                    ('exempt','capped_activity','capped_nudge','capped_reengage','transactional','inapp')),
  actor_user_id     uuid,                                -- NULL for Opinions and system notifications
  object_type       text,                                -- post / drop / drop_event / opinion / topic / conversation / ...
  object_id         text,
  group_key         text,
  group_count       int         NOT NULL DEFAULT 1,
  variant           text,                                -- A / B / grouped
  title             text        NOT NULL,
  body              text        NOT NULL,
  deep_link         text        NOT NULL,
  push_status       text        NOT NULL DEFAULT 'pending' CHECK (push_status IN
                    ('pending','sent','updated','suppressed','inapp_only')),
  suppressed_reason text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  push_sent_at      timestamptz,
  read_at           timestamptz,
  opened_at         timestamptz
);
CREATE INDEX ON notifications (user_id, created_at DESC);
CREATE INDEX ON notifications (user_id, group_key, created_at DESC);

CREATE TABLE notification_daily_counters (
  user_id      uuid NOT NULL,
  ist_date     date NOT NULL,
  capped_total int  NOT NULL DEFAULT 0,
  nudges       int  NOT NULL DEFAULT 0,
  reengage     int  NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, ist_date)
);

CREATE TABLE notification_last_sent (       -- cooldowns
  user_id      uuid NOT NULL,
  cooldown_key text NOT NULL,               -- type, or type:object for per-object cooldowns
  last_sent_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, cooldown_key)
);

CREATE TABLE nudge_log (                    -- each nudge step once per user
  user_id   uuid NOT NULL,
  nudge_key text NOT NULL,
  sent_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, nudge_key)
);

CREATE TABLE notification_prefs (
  user_id    uuid PRIMARY KEY,
  messages   boolean NOT NULL DEFAULT true,
  followers  boolean NOT NULL DEFAULT true,
  likes      boolean NOT NULL DEFAULT true,
  replies    boolean NOT NULL DEFAULT true,
  reposts    boolean NOT NULL DEFAULT true,
  mentions   boolean NOT NULL DEFAULT true,
  drops      boolean NOT NULL DEFAULT true,
  opinions   boolean NOT NULL DEFAULT true,
  activity   boolean NOT NULL DEFAULT true,
  reminders  boolean NOT NULL DEFAULT true,
  account    boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

Device tokens: use the existing table. A token that APNs or FCM reports as invalid is deleted.

---

## 5. Engine

### 5.1 Flow for one notification

```text
notify(type, recipient, actor, object, vars):
  rule = RULES[type]                                  # category, pref key, cooldown, deep link, group key
  1. stop with no row and no push, and emit notification_suppressed with the reason:
       recipient == actor (self_action); recipient is_bot or is_internal (internal_or_bot);
       object deleted (object_deleted); recipient blocked actor (blocked) or muted the object (muted)
  2. choose variant (section 11) and render title/body from section 10 (section 9 formatting)
  3. write the in-app row unless category is capped_nudge or capped_reengage
     emit notification_created
  4. push gate:
       inapp           -> push_status = inapp_only
       pref off        -> suppressed(user_pref)
       exempt          -> grouping (2.5), then send
       transactional   -> send
       capped_*        -> quiet hours?            -> suppressed(quiet_hours)
                          cooldown active?         -> suppressed(cooldown)
                          nudge step already sent? -> suppressed(duplicate)
                          atomic counter (5.2) fails -> suppressed(daily_cap | nudge_cap | reengage_cap)
                          else send
  5. send: no valid device token -> suppressed(no_device_token)
           else APNs/FCM, push_status = sent, emit notification_sent
  6. every suppression: emit notification_suppressed with the reason
```

Nudge and re-engagement suppressions write no in-app row but still emit `notification_suppressed` (with `notification_id` = a generated id) so the reports can see them.

### 5.2 Atomic daily counter

Run in one statement. If it returns no row, the push is over a limit; work out which limit for the reason.

```sql
INSERT INTO notification_daily_counters (user_id, ist_date, capped_total, nudges, reengage)
VALUES ($user, $ist_date, 1, $is_nudge::int, $is_reengage::int)
ON CONFLICT (user_id, ist_date) DO UPDATE
   SET capped_total = notification_daily_counters.capped_total + 1,
       nudges       = notification_daily_counters.nudges   + EXCLUDED.nudges,
       reengage     = notification_daily_counters.reengage + EXCLUDED.reengage
 WHERE notification_daily_counters.capped_total < 5
   AND notification_daily_counters.nudges   + EXCLUDED.nudges   <= 2
   AND notification_daily_counters.reengage + EXCLUDED.reengage <= 1
RETURNING capped_total;
```

Use the config values from 2.2 instead of the literal 5, 2 and 1. If the push then fails to send (no token, provider error), decrement the counter so a failed push doesn't use a slot.

### 5.3 Push payload

```json
{
  "title": "...", "body": "...",
  "data": { "notification_id": "...", "type": "...", "deep_link": "lokips://...", "variant": "A" },
  "ios": { "thread_id": "<category>", "collapse_id": "<group_key or notification_id>", "sound": "lokips-notification.caf" },
  "android": { "channel_id": "<see section 12>", "tag": "<group_key or notification_id>" }
}
```

Grouped updates are sent without sound. iOS needs the sound as CAF, AIFF or WAV, not MP3.

---

## 6. Triggers

Every trigger listens to a server tracked event from `Lokips_Event_Tracking_v3.md`. Deep links use the app's existing routes if they exist; the `lokips://` paths here show what each must open.

### 6.1 Exempt (unlimited)

| Type | Tracked event | Recipient | Conditions | Opens |
|---|---|---|---|---|
| `new_follower` | `user_followed` | `target_user_id` | Cancel if unfollowed inside the group window | Follower's profile; grouped: your followers list |
| `message` | `message_sent` with `is_request = false` | The other member(s) of the conversation | Body is the first 60 characters of the message, or "Sent a photo" / "Sent a video" | `lokips://messages/{conversation_id}` |
| `message_request` | `message_sent` with `is_request = true` | Recipient | One per sender per 24 hours | `lokips://messages/requests` |
| `post_like` | `post_liked` | `author_id` | Cancel if unliked inside the window | `lokips://post/{post_id}` |
| `post_reply` | `reply_created` | `parent_author_id` | Not to yourself | `lokips://post/{post_id}?reply={reply_id}` |
| `post_repost` | `post_reposted` | `author_id` | Cancel if unreposted inside the window | `lokips://post/{post_id}` |
| `drop_like` | `drop_liked` | `author_id` | Cancel if unliked inside the window | `lokips://drops/mine?drop={drop_id}` |
| `drop_reply` | `drop_reply_sent` | `author_id` | Snippet is the first 70 characters of the reply | The conversation where drop replies appear (for example `lokips://messages/{conversation_id}`) |
| `topic_opinion` | `opinion_posted` with `is_topic_owner = false` | The topic's creator | **Section 3.** `actor_user_id` NULL | `lokips://opinions/topic/{topic_id}?opinion={opinion_id}` |

### 6.2 Capped: activity

| Type | Tracked event or job | Recipient | Conditions | Opens |
|---|---|---|---|---|
| `mention` | `user_mentioned` with `source_type` post or reply | `mentioned_user_id` | Skip if the same object already sent an exempt notification to them | The post or reply |
| `mention_in_drop` | `user_mentioned` with `source_type = drop` | `mentioned_user_id` | — | `lokips://drops/ring/{author_id}?drop={drop_id}` |
| `post_views_milestone` | Post view counter crosses 100, 500, 1,000, 5,000, 10,000 | Post author | Once per threshold per post | The post |
| `drop_views_milestone` | Drop view counter crosses 50, 100, 500, 1,000 | Drop author | Once per threshold per drop | `lokips://drops/mine?drop={drop_id}` |
| `opinion_upvote_milestone` | Opinion upvotes cross 10, 50, 100, 500 | Opinion author only | Section 3 | The opinion in its topic |
| `opinion_top` | `opinion_voted` makes it the highest-scored opinion in a topic with at least 10 opinions | Opinion author only | Once per opinion | The opinion in its topic |
| `topic_milestone` | Topic opinion count crosses 25, 100, 500, 1,000 | Topic creator | Once per threshold | `lokips://opinions/topic/{topic_id}` |
| `drop_event_first` | First `drop_posted` into a Drop event by someone other than its creator | Drop event creator | Once per event | `lokips://drops/event/{drop_event_id}` |
| `drop_event_activity` | Job, every 2 hours while the event is live | Drop event creator | At least 3 new drops by others since the last one; at most 2 per event per day | `lokips://drops/event/{drop_event_id}` |
| `drop_event_ending` | Job, 60 minutes before the event's period ends | Creator and everyone who dropped in it | Event has at least 1 drop; once per event per person | `lokips://drops/compose?event={drop_event_id}` |
| `drop_event_recap` | `drop_event_ended` | Drop event creator | At least 1 drop | `lokips://drops/event/{drop_event_id}` |
| `following_dropped` | Job, hourly 12:00 to 23:00 IST | Followers of people who posted their first drop of the day | Skip if the follower opened Drops in the last 60 minutes or already watched those drops; at most 2 per follower per day; grouped template when 2 or more creators | `lokips://drops` (or the first creator's ring) |
| `following_new_clip` | `post_created` with `type = video` | Followers who haven't opened the app in 24 hours | At most 1 per follower per day | The clip |
| `profile_views_digest` | Job, daily 20:00 IST | Users with at least 5 profile views from others that day | Once per day | Your profile |
| `wn_collab_request` | `wn_collaboration_requested` | `target_user_id` | One per sender per 24 hours | The collab request |

### 6.3 Capped: nudges (scheduled job, hourly)

Send nudges for Drops and Opinions between 19:30 and 21:30 IST, all others between 19:00 and 21:00 IST, with up to 20 minutes of random jitter. Each step goes once ever (`nudge_log`). Cancel the series when the user does the action.

| Type | When |
|---|---|
| `nudge_first_post_d2`, `_d5`, `_d8` | 2, 5 and 8 days after signup with no `post_created`. Stop after day 8 |
| `nudge_comeback_post_d5`, `_d10`, `_d15` | User has posted before, and 5, 10 and 15 days since the last `post_created`, while still opening the app. Stop after day 15 |
| `nudge_first_drop_d1`, `_d4` | 1 and 4 days after signup with no `drop_posted` |
| `nudge_comeback_drop_d3`, `_d7` | User has dropped before, and 3 and 7 days since the last `drop_posted`, while still opening the app |
| `nudge_first_opinion_d3` | 3 days after signup with no `opinion_posted` |
| `nudge_first_opinion_d6` | 6 days after signup with no `opinion_posted`. `{topic}` = the topic with the most opinions in the last 24 hours that has no open reports; skip if none has at least 10 |
| `nudge_wn_d3`, `nudge_wn_d10` | 3 and 10 days after signup with no `wn_search_submitted` |
| `nudge_wn_upload_tool` | 3 or more `wn_tool_clicked` in one category within 7 days and no `wn_tool_uploaded`. At most once every 30 days |
| `nudge_unread_messages` | A conversation has had unread messages for 24 hours. At most once every 72 hours |
| `nudge_devhelp_unfinished` | `devhelp_booking_started` with no `devhelp_booking_submitted` after 1 hour. Once per booking attempt (sent right away, not in the evening window) |
| `nudge_devhelp_rate` | 1 hour after `devhelp_call_completed` if not rated (sent right away) |
| `nudge_paywall_48h`, `nudge_paywall_7d` | 48 hours and 7 days after `paywall_viewed` with no `subscription_started` |

### 6.4 Capped: re-engagement (scheduled job, daily 19:30 IST)

| Type | When |
|---|---|
| `reengage_d3` | No `session_started` for 3 days |
| `reengage_d7` | 7 days |
| `reengage_d21` | 21 days |
| `reengage_d60` | 60 days. Last one; nothing after this |

### 6.5 Transactional (unlimited, not engagement)

| Type | Trigger | Opens |
|---|---|---|
| `tx_password_changed` | `password_reset_completed` | Settings → Security |
| `tx_subscription_started` | `subscription_started` | Premium |
| `tx_subscription_cancelled` | `subscription_cancelled` (in-app row and push) | Premium |
| `tx_devhelp_t30`, `tx_devhelp_t5` | 30 and 5 minutes before a booked call (from the bookings table) | The booking |
| `tx_payout_processing` | `payout_requested` | Payouts |
| `tx_creator_payout_unlocked` | `creator_eligibility_reached` | Payouts |
| `tx_tool_promoted` | `tool_promoted` | The tool |
| `tx_drop_upload_failed` | **Local notification sent by the app** when an upload fails while the app is in the background. The server never knows about it | The composer with the same media |

Keep only the money types for features that are live in the app.

### 6.6 In-app only (never pushed)

| Type | When |
|---|---|
| `inapp_wn_no_click` | Next session after a `wn_search_submitted` with no `wn_tool_clicked` |
| `inapp_clips_interests` | 5 or more `video_started` in a session with no `video_liked` |
| `inapp_low_reach` | 24 hours after `post_created` with no likes, replies or reposts. At most once a week |
| `inapp_notifications_tune` | The user ignored 3 capped pushes in a row (no `notification_opened`) |
| `inapp_drop_event_created` | `drop_event_created`, shown to the creator |

---

## 7. Scheduled jobs (all times IST)

| Job | Schedule | Does |
|---|---|---|
| `nudges` | Hourly | Section 6.3 |
| `reengage` | Daily 19:30 | Section 6.4 |
| `following_dropped` | Hourly 12:00 to 23:00 | Section 6.2 |
| `drop_event_activity` | Every 2 hours | Section 6.2 |
| `drop_event_ending` | Every 10 minutes | Events ending in 50 to 60 minutes |
| `drop_event_end` | Every 5 minutes | Ends events whose period is over, emits `drop_event_ended` (tracking file) |
| `profile_views_digest` | Daily 20:00 | Section 6.2 |
| `devhelp_reminders` | Every minute | `tx_devhelp_t30` and `tx_devhelp_t5` |
| `cleanup` | Daily 03:00 | Delete in-app rows older than 90 days and counters older than 7 days |

Use EventBridge Scheduler with the `Asia/Kolkata` time zone if the backend already uses it; otherwise the existing job runner. Every job must be safe to run twice (use `nudge_log`, cooldowns and per-event flags).

---

## 8. Voice and copy rules

### 8.1 Voice

Lokips talks like a sharp, friendly friend who is on the app every day. Gen Z India: casual, confident, warm, a little playful.
- Make the user feel seen, never judged. **No roasting, mocking, shaming or guilt.** No "ghost mode", no "where have you been", no jokes about being lazy or silent.
- Specific beats generic: name the person, the post, the topic or the event.
- Honest: no fake urgency, no "last chance" unless it really is the last one, no clickbait that the screen doesn't deliver.
- Gender neutral. No "bro", "dude", "guys", "sir".
- Light slang is fine, at most one phrase per notification, from words people actually use: take, timeline, main character, popping off, landing, catch up, slid into. Nothing that needs explaining.

### 8.2 Format

- **English only.** No Hindi or Hinglish words, in any script.
- **No emoji, no emoticons, no symbols used as decoration** (no tick marks, stars, arrows or hearts).
- Title at most 40 characters, body at most 90 characters, after variables are filled in (section 9).
- Sentence case. No ALL CAPS. No exclamation marks.
- Every notification opens the exact screen where the thing happened, never just the home screen.

### 8.3 Words that must not appear (delete old copy that uses them; the test in section 13 checks templates)

`bhai`, `yaar`, `kya`, `hai`, `hain`, `kar`, `karo`, `nahi`, `nahin`, `toh`, `abhi`, `chal`, `dekh`, `scene`, `wapas`, `aaja`, `kuch`, `bol`, `tera`, `mera`, `din`, `logon`, `sab`, `bhool`, `ji`, `na`, `bas`, `accha`, `achha`, `matlab`, `chalo`, `arre`, `arey`, `bro`. Match whole words, case-insensitive.

---

## 9. Variables and formatting

| Variable | Rule |
|---|---|
| `{name}` | Display first name; if empty, `@handle`. Truncate to 16 characters with "…" |
| `{count}` | 1 to 999 as is; 1,000+ as `1.2K`; 1,000,000+ as `1.2M` |
| `{topic}` | Full topic name with its `L.` prefix, for example `L.GenZvoice`. Truncate to 24 characters |
| `{event}` | Drop event name, truncate to 24 characters |
| `{tool}` | Truncate to 20 characters |
| `{post_snippet}`, `{reply_snippet}`, `{opinion_snippet}`, `{snippet}`, `{message_preview}` | Plain text: remove line breaks and links, collapse spaces, then truncate with "…" so the whole body fits in 90 characters |
| `{plan_name}`, `{price}`, `{amount}`, `{end_date}`, `{duration}`, `{drops}`, `{people}` | From the record. Money as `₹199`, dates as `12 Nov` |

If a filled title is still over 40 characters, shorten `{name}`, then `{topic}` and `{event}`, never the fixed words.

---

## 10. Templates

Save this as `config/notification_templates.json` (or load it into the existing template table). Keys are the notification `type`. `A` and `B` are A/B variants (section 11). `grouped` is used for grouped exempt updates and multi-creator digests. Types with only `A` have no test.

```json
{
  "version": 3,
  "language": "en-IN",
  "templates": {
    "new_follower": {
      "A": { "title": "{name} followed you", "body": "Your corner of Lokips just got bigger. Say hi?" },
      "B": { "title": "New follower: {name}", "body": "Someone liked what they saw. Check out their profile." },
      "grouped": { "title": "{name} and {count} more followed you", "body": "Your follower list is moving. See who joined." }
    },
    "message": {
      "A": { "title": "{name}", "body": "{message_preview}" },
      "grouped": { "title": "{name}", "body": "{count} new messages" }
    },
    "message_request": {
      "A": { "title": "{name} wants to chat", "body": "New message request. Open it or leave it, your call." },
      "B": { "title": "Message request from {name}", "body": "Someone slid into your requests. Take a look." }
    },
    "post_like": {
      "A": { "title": "{name} liked your post", "body": "\"{post_snippet}\" is getting love." },
      "B": { "title": "{name} liked your post", "body": "Good take. People are noticing." },
      "grouped": { "title": "{name} and {count} more liked your post", "body": "\"{post_snippet}\" is picking up. Go look." }
    },
    "post_reply": {
      "A": { "title": "{name} replied to you", "body": "\"{reply_snippet}\"" },
      "B": { "title": "{name} has thoughts on your post", "body": "\"{reply_snippet}\"" },
      "grouped": { "title": "{count} new replies on your post", "body": "The conversation is going without you. Jump in." }
    },
    "post_repost": {
      "A": { "title": "{name} reposted you", "body": "Your post is on their timeline now. More eyes on it." },
      "B": { "title": "Your post got reposted", "body": "{name} put it on their timeline. It's travelling." },
      "grouped": { "title": "{name} and {count} more reposted you", "body": "Your post is travelling. See where it went." }
    },
    "drop_like": {
      "A": { "title": "{name} liked your drop", "body": "Your moment hit. See who else watched." },
      "B": { "title": "Your drop got a like", "body": "{name} liked it. Your drop is doing its thing." },
      "grouped": { "title": "{name} and {count} more liked your drop", "body": "Your drop is having a moment. See who's watching." }
    },
    "drop_reply": {
      "A": { "title": "{name} replied to your drop", "body": "\"{reply_snippet}\"" },
      "B": { "title": "{name} has something to say", "body": "On your drop: \"{reply_snippet}\"" },
      "grouped": { "title": "{count} replies on your drop", "body": "People are talking about your drop. Open your messages." }
    },
    "topic_opinion": {
      "A": { "title": "New take on {topic}", "body": "\"{opinion_snippet}\"" },
      "B": { "title": "{topic} got a new opinion", "body": "Someone just said what they really think. Go read it." },
      "grouped": { "title": "{count} new opinions on {topic}", "body": "Your topic has people talking. See where it's heading." }
    },

    "mention": {
      "A": { "title": "{name} mentioned you", "body": "\"{snippet}\"" },
      "B": { "title": "You got tagged by {name}", "body": "They brought you into it. See what they said." }
    },
    "mention_in_drop": {
      "A": { "title": "{name} mentioned you in a drop", "body": "You're in their moment. Take a look." },
      "B": { "title": "You're in {name}'s drop", "body": "They tagged you. Go see it." }
    },
    "post_views_milestone": {
      "A": { "title": "{count} views on your post", "body": "\"{post_snippet}\" is getting around. Sequel when?" },
      "B": { "title": "Your post hit {count} views", "body": "That one travelled. You might be onto something." }
    },
    "drop_views_milestone": {
      "A": { "title": "{count} people watched your drop", "body": "Your moment is getting seen. Drop another while it's hot." },
      "B": { "title": "Your drop hit {count} views", "body": "People are tuning in. What's next?" }
    },
    "opinion_upvote_milestone": {
      "A": { "title": "Your take hit {count} upvotes", "body": "People agree with you on {topic}. Main character energy." },
      "B": { "title": "{count} upvotes on your opinion", "body": "Your take on {topic} is landing. See where it ranks." }
    },
    "opinion_top": {
      "A": { "title": "Your opinion is #1 on {topic}", "body": "Top take right now. Enjoy the view from up there." },
      "B": { "title": "You're leading {topic}", "body": "Your opinion is the most upvoted one. Respect." }
    },
    "topic_milestone": {
      "A": { "title": "{topic} crossed {count} opinions", "body": "You started this conversation. People did not hold back." },
      "B": { "title": "Your topic is popping off", "body": "{topic} has {count} opinions now. Go see the top takes." }
    },
    "drop_event_first": {
      "A": { "title": "First drop in {event}", "body": "Someone just dropped in your event. It's officially on." },
      "B": { "title": "{event} has its first drop", "body": "Your event is live with moments. Go watch." }
    },
    "drop_event_activity": {
      "A": { "title": "{count} people dropped in {event}", "body": "Your event is filling up. Go see the moments." },
      "B": { "title": "{event} is buzzing", "body": "{count} new drops since you last looked." }
    },
    "drop_event_ending": {
      "A": { "title": "{event} closes in 1 hour", "body": "Last call for drops. Add yours before it wraps." },
      "B": { "title": "One hour left on {event}", "body": "Drop one more before it ends?" }
    },
    "drop_event_recap": {
      "A": { "title": "{event} wrapped", "body": "{drops} drops from {people} people. That was a whole moment." },
      "B": { "title": "Your event recap is ready", "body": "{event}: {drops} drops, {people} people. Not bad at all." }
    },
    "following_dropped": {
      "A": { "title": "{name} just dropped", "body": "Fresh moment from {name}. Tap to watch." },
      "B": { "title": "New drop from {name}", "body": "See what {name} is up to today." },
      "grouped": { "title": "{name} and {count} more dropped", "body": "People you follow posted their moments. Catch up." }
    },
    "following_new_clip": {
      "A": { "title": "{name} posted a new clip", "body": "Fresh one from someone you follow. Watch it first." },
      "B": { "title": "New clip from {name}", "body": "It's on your feed now. Tap to watch." }
    },
    "profile_views_digest": {
      "A": { "title": "{count} people checked your profile", "body": "You're on people's radar. Post something good." },
      "B": { "title": "Your profile got {count} visits today", "body": "People are curious about you. Give them something to read." }
    },
    "wn_collab_request": {
      "A": { "title": "{name} wants to collab", "body": "They sent a collab request on {tool}. Reply when you can." },
      "B": { "title": "Collab request from {name}", "body": "On {tool}. Say yes, no, or let's talk." }
    },

    "nudge_first_post_d2": {
      "A": { "title": "Your first post is waiting", "body": "Say anything. A hot take, a random thought, a question." },
      "B": { "title": "The timeline wants your take", "body": "Two days in and still quiet. Post your first one." }
    },
    "nudge_first_post_d5": {
      "A": { "title": "Break the silence", "body": "Everyone starts somewhere. One line is enough." },
      "B": { "title": "What's on your mind today?", "body": "Your first post doesn't need to be perfect. Just post it." }
    },
    "nudge_first_post_d8": {
      "A": { "title": "Last nudge, we promise", "body": "Your first post could be the one. We'll stop asking after this." },
      "B": { "title": "Still thinking about it?", "body": "No pressure. Whenever you're ready, the post button is right there." }
    },
    "nudge_comeback_post_d5": {
      "A": { "title": "Got something to say?", "body": "It's been five days. Share a post and get back in the conversation." },
      "B": { "title": "What have you been up to?", "body": "Five days without a post. Tell the timeline." }
    },
    "nudge_comeback_post_d10": {
      "A": { "title": "The timeline is quiet without you", "body": "Ten days off. Come back with a take." },
      "B": { "title": "Back with a new post?", "body": "Your last post was a while ago. Pick up where you left off." }
    },
    "nudge_comeback_post_d15": {
      "A": { "title": "We'll stop asking after this", "body": "Two weeks since your last post. One post and you're back." },
      "B": { "title": "Your spot is still here", "body": "Post whenever you want. This is our last reminder." }
    },
    "nudge_first_drop_d1": {
      "A": { "title": "Drop your first moment", "body": "What did today look like? Share one photo or clip." },
      "B": { "title": "Today deserves a drop", "body": "Post a moment from your day. It takes ten seconds." }
    },
    "nudge_first_drop_d4": {
      "A": { "title": "Your Drops tray is empty", "body": "Show people your day. One drop is all it takes." },
      "B": { "title": "What are you up to tonight?", "body": "Drop a moment and see who watches." }
    },
    "nudge_comeback_drop_d3": {
      "A": { "title": "No drops in 3 days", "body": "Share what today looked like. Your followers see it first." },
      "B": { "title": "Your tray is looking empty", "body": "Drop something from today. Even a sunset counts." }
    },
    "nudge_comeback_drop_d7": {
      "A": { "title": "Back with a drop?", "body": "A week without one. Share a moment whenever you're ready." },
      "B": { "title": "One drop and you're back", "body": "It's been a week. Show people what you've been up to." }
    },
    "nudge_first_opinion_d3": {
      "A": { "title": "Say it anonymously", "body": "Opinions keep you anonymous. No names, just your honest take." },
      "B": { "title": "Got an honest take?", "body": "Post it in Opinions. Your name never shows." }
    },
    "nudge_first_opinion_d6": {
      "A": { "title": "{topic} is heating up", "body": "{count} opinions and counting. Add yours, anonymously." },
      "B": { "title": "Weigh in on {topic}", "body": "Everyone else has. Your take stays anonymous." }
    },
    "nudge_wn_d3": {
      "A": { "title": "Tried Web Network yet?", "body": "Tell it what you want to make. It finds the AI tools for you." },
      "B": { "title": "Find the right AI tool in one search", "body": "Describe your task. Web Network does the digging." }
    },
    "nudge_wn_d10": {
      "A": { "title": "There's an AI tool for that", "body": "Whatever you're working on, ask Web Network. It's free." },
      "B": { "title": "Stop googling AI tools", "body": "One search on Web Network gets you the whole stack." }
    },
    "nudge_wn_upload_tool": {
      "A": { "title": "Built something cool?", "body": "Upload your tool to Web Network and let people find it." },
      "B": { "title": "Your tool belongs on Web Network", "body": "You've explored plenty. Now show yours." }
    },
    "nudge_unread_messages": {
      "A": { "title": "You have unread messages", "body": "{count} messages waiting. Might be important." },
      "B": { "title": "{count} unread messages", "body": "Someone's waiting on a reply." }
    },
    "nudge_devhelp_unfinished": {
      "A": { "title": "Still stuck on that bug?", "body": "Finish your Developer Help booking. An expert can jump on a call." },
      "B": { "title": "Your booking isn't done yet", "body": "One step left. Get a developer on a call today." }
    },
    "nudge_devhelp_rate": {
      "A": { "title": "How was your call?", "body": "Rate your Developer Help session. It takes ten seconds." },
      "B": { "title": "Rate your Developer Help call", "body": "Your rating helps the expert and the next person." }
    },
    "nudge_paywall_48h": {
      "A": { "title": "Still thinking about Premium?", "body": "{plan_name} is {price} a month. Cancel anytime." },
      "B": { "title": "Premium is one tap away", "body": "Unlock more on Lokips for {price} a month." }
    },
    "nudge_paywall_7d": {
      "A": { "title": "Last reminder about Premium", "body": "No pressure. {plan_name} is here whenever you want it." },
      "B": { "title": "Premium, whenever you're ready", "body": "We won't bring it up again for a while." }
    },

    "reengage_d3": {
      "A": { "title": "Three days without you", "body": "The timeline kept moving. Catch up in two minutes." },
      "B": { "title": "You're missing some good takes", "body": "Come see what people are talking about today." }
    },
    "reengage_d7": {
      "A": { "title": "A week off? Fair.", "body": "Here's what you missed: new drops, new topics, new takes." },
      "B": { "title": "Lots happened this week", "body": "Come see what's trending on Lokips." }
    },
    "reengage_d21": {
      "A": { "title": "New on Lokips since you left", "body": "Drops, Opinions and more AI tools on Web Network. Take a look." },
      "B": { "title": "It's been a while", "body": "Lokips has new things to try. Come back and look around." }
    },
    "reengage_d60": {
      "A": { "title": "One last hello from Lokips", "body": "We'll stop sending these. Your account is here when you want it." },
      "B": { "title": "We'll stop the reminders", "body": "If you ever want back in, your profile is waiting." }
    },

    "inapp_wn_no_click": {
      "A": { "title": "Didn't find it?", "body": "Try rephrasing, or search with a photo or a link." }
    },
    "inapp_clips_interests": {
      "A": { "title": "Not feeling your clips?", "body": "Update your interests and your feed gets better." }
    },
    "inapp_low_reach": {
      "A": { "title": "Not every post pops", "body": "Try a hashtag or a different angle next time." }
    },
    "inapp_notifications_tune": {
      "A": { "title": "Too many notifications?", "body": "Choose what you hear about in Settings." }
    },
    "inapp_drop_event_created": {
      "A": { "title": "{event} is live", "body": "Share it so people can drop in." }
    },

    "tx_password_changed": {
      "A": { "title": "Your password was changed", "body": "If this wasn't you, contact support right away." }
    },
    "tx_subscription_started": {
      "A": { "title": "Welcome to {plan_name}", "body": "Your new features are unlocked. Go explore." }
    },
    "tx_subscription_cancelled": {
      "A": { "title": "Your plan is cancelled", "body": "You keep access until {end_date}. Come back anytime." }
    },
    "tx_devhelp_t30": {
      "A": { "title": "Your call starts in 30 minutes", "body": "Keep your code open and screen share ready." }
    },
    "tx_devhelp_t5": {
      "A": { "title": "Your call starts in 5 minutes", "body": "Join now so you get the full session." }
    },
    "tx_payout_processing": {
      "A": { "title": "Payout on the way", "body": "{amount} should reach your bank in 3 to 5 days." }
    },
    "tx_creator_payout_unlocked": {
      "A": { "title": "Creator payouts unlocked", "body": "Your content qualified. Claim your payout in Settings." }
    },
    "tx_tool_promoted": {
      "A": { "title": "Your tool boost is live", "body": "{tool} is promoted for {duration} days." }
    },
    "tx_drop_upload_failed": {
      "A": { "title": "Your drop didn't upload", "body": "Check your connection and tap to try again." }
    }
  }
}
```

---

## 11. A/B testing

- For types with `A` and `B`: split 50/50 until each variant has 500 sends, then send 80% to the variant with the higher open rate and keep 20% on the other.
- Open rate = `notification_opened` / `notification_sent`, per type and variant (tracking v3).
- Re-check the winner monthly. Store the variant on the notification row.

---

## 12. App work (send to the iOS, Android and web developers)

- Handle every deep link in section 6, including the new Drops and Opinions screens.
- Settings → Notifications: one toggle per row in section 2.8, saved through an API that writes `notification_prefs`.
- Android channels: `messages` (high importance), `social` (followers, likes, replies, reposts, mentions), `drops`, `opinions`, `reminders` (nudges and re-engagement), `account` (transactional).
- iOS: use `thread_id` and `collapse_id` from the payload; replace the notification sound with a CAF version of `lokips-notification.mp3`.
- Send `notification_opened` (with `notification_id`, `type`, `variant`, `channel`) when a notification is tapped, and `notification_received` when one arrives while the app is open. Send `push_permission_prompted` and `push_permission_result`.
- Show the in-app list grouped by `group_key`. Opinions rows have no avatar or name: show the topic instead.
- `tx_drop_upload_failed` is a local notification from the app itself.

---

## 13. Tests (write these and run them)

1. **Cap:** the 6th capped push in one IST day is suppressed with `daily_cap`, and the activity still appears in the in-app list.
2. **Split:** a 3rd nudge in one day is suppressed with `nudge_cap`; a 2nd re-engagement with `reengage_cap`; activity can still use the remaining slots.
3. **Exempt is unlimited:** 200 `post_liked` events to one user produce grouped pushes, none suppressed by `daily_cap`, and the capped counter stays at 0. Same for follows, messages, replies, reposts, drop likes, drop replies and opinions on the user's topics.
4. **Concurrency:** 10 capped events fired in parallel for one user send exactly 5.
5. **Reset:** the counter resets at 00:00 IST, not 00:00 UTC.
6. **Quiet hours:** a capped activity at 01:00 IST is in-app only; an exempt like at 01:00 IST pushes.
7. **Opinions anonymity:** for `topic_opinion`, `opinion_upvote_milestone` and `opinion_top`, the push payload and the notifications row contain no name, handle, user id or anonymous ID of anyone except the recipient, and `actor_user_id` is NULL.
8. **Never send:** no notification to the actor, to `is_bot` or `is_internal` accounts, after a block, or for a deleted object; an unlike inside the group window cancels the pending like push.
9. **Templates:** every title is at most 40 characters and every body at most 90 with sample values; no template contains emoji (Unicode ranges U+1F000–U+1FAFF, U+2600–U+27BF, U+2B00–U+2BFF, U+FE0F, U+200D) or a word from section 8.3; no template has an exclamation mark; every `{variable}` used is in section 9.
10. **Old copy is gone:** a repository-wide search finds none of the section 8.3 words or emoji in notification code, config or seed files, and the template table has no rows outside section 10.
11. **Nudges:** each step sends once; a `post_created` cancels the post nudges; a dormant user gets only re-engagement.
12. **Tracking:** every send emits `notification_created` and `notification_sent`; every suppression emits `notification_suppressed` with the right reason.
13. **Jobs:** running any scheduled job twice in a row sends nothing extra.

Manual QA on iOS, Android and web: every type opens the right screen; grouped pushes replace the earlier one; settings toggles stop pushes of that kind.

---

## 14. Rollout

1. Flag `NOTIF_V3`. With it off, nothing changes.
2. Dry run for 48 hours: the engine decides and logs everything (rows, `notification_sent` marked `dry_run = true`) but sends pushes only to `is_internal` accounts. Check `rpt_notifications_daily`: average capped pushes per user per day at or under 5, no suppression reason above 30% except `daily_cap`.
3. Turn on for all users. Old templates must already be deleted (task 1), so there is nothing to fall back to.

---

## 15. Removed (delete)

| What | Why |
|---|---|
| Every Hinglish body and roast line from the v2 copy deck, including "Ghost mode activated?", "Retirement announce karna hai kya?", "Muting us?", "Silent scroller mode", "Where's the content bhai?" | Replaced by English copy in section 10 |
| Every emoji in notification copy (v2 allowed five: fire, skull, eyes, salute, handshake) | No emoji |
| Corporate View: "Corporate View is empty", "Recruiters are searching", "Resume didn't parse", "A company checked your CV", Zadran tips | Corporate View removed |
| Jobs / Work notifications | Removed |
| Clubs: "{club} is buzzing" digests and "Chup-chap in the club" nudges | Clubs removed |
| `api_error` push | Errors are shown on screen, not pushed |
| "Reach was low" push | Now in-app only (`inapp_low_reach`) |
| v2 caps: 3 likes, 3 replies, 3 reposts and 2 followers a day, 4 non-DM pushes a day, quiet 10 PM to 8 AM for all | Replaced by section 2 |
| v2 localisation plan for Hinglish and regional mixes | English only |

Lokips · Lenn Chartered Private Limited
