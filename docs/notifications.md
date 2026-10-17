# Notifications (v3)

Implementation of `Lokips_Notifications_v3.md`. Companion to
[`tracking.md`](tracking.md) — every trigger here listens to a **server**
tracked event from Event Tracking v3, because that is emitted after the
transaction commits. A trigger wired straight into a route would fire for
writes that later rolled back.

## Where things live

| Piece | Path |
|---|---|
| Template deck (all notification words) | `backend/config/notification_templates.json` |
| Renderer, section 9 formatting | `backend/src/lib/notifications/render.ts` |
| Rule table: categories, caps, cooldowns, group keys, deep links | `.../rules.ts` |
| Engine: the section 5 flow | `.../engine.ts` |
| Triggers on the tracked-event bus | `.../triggers.ts` |
| Scheduled jobs | `.../jobs.ts` |
| Boot wiring | `.../install.ts` |
| Tables | migration `058_notifications_v3` |
| Preferences API | `GET`/`PATCH /api/v1/notifications/prefs` |
| Tests (no database) | `backend/test/notificationRules.test.ts`, `notificationTemplates.test.ts` |
| Tests (needs Postgres) | `backend/test/notifications.test.ts` |

## Rollout

`NOTIF_V3` (default **off**) gates every trigger and job. With it off, nothing
in this directory does anything and the v2 push path runs as before — now
reading v3 copy, so the Hinglish and the emoji are gone either way.

`NOTIF_V3_DRY_RUN` (default **on**) is section 14 step 2: the engine decides
and records everything, writes the in-app rows and emits `notification_sent`
with `dry_run: true`, but only `is_internal` accounts actually receive a push.
That lets a 48-hour rehearsal run against production traffic without a single
notification reaching a real user. Turn it off to go live.

## The four things worth knowing

**1. The daily counter is one statement.** `claimCappedSlot` is a single
`INSERT … ON CONFLICT … WHERE`, so ten capped events arriving at once send
exactly five. Any read-then-write would let all ten through, and this is the
one place where that race is guaranteed to happen (a viral post).

**2. A failed send gives the slot back.** If a push cannot be delivered —
usually no device token — the counter is decremented. Otherwise a user with a
dead token burns their five a day on pushes nobody receives, and the cap
quietly becomes a cap on *attempts*.

**3. Exempt is unlimited but grouped.** The first event for a `group_key`
pushes immediately; later ones inside the window collapse into one update that
replaces it on the phone (`apns-collapse-id` / Android `tag`). Nothing is
dropped and nothing is counted. Messages use a 10-second window, everything
else 60.

**4. Opinions carry no identity, enforced in two places.** The engine refuses
to store an `actor_id` for `topic_opinion` even when the caller passes one, and
the trigger never looks the author up. The deep link and the group key are
keyed on the topic, so neither leaks a person either.

## Categories

| Category | Capped | Quiet hours | In-app row |
|---|---|---|---|
| `exempt` | no | no | yes |
| `capped_activity` | yes | yes | yes |
| `capped_nudge` | yes (≤2/day) | yes | **no** |
| `capped_reengage` | yes (≤1/day) | yes | **no** |
| `transactional` | no | no | yes |
| `inapp` | n/a | n/a | yes, never pushed |

5 capped pushes per IST day. Nudges and re-engagement are push-only: suppressed
means dropped, not saved and shown later, which would turn a missed reminder
into clutter.

Quiet hours are **00:00–08:00 IST**, not v2's 22:00–08:00. Drops and Opinions
peak between 9 PM and midnight, so the old window silenced the app exactly when
it was liveliest.

## Wired triggers

| Type | Tracked event | Recipient |
|---|---|---|
| `new_follower` | `user_followed` | the followed user |
| `post_like` | `post_liked` | post author |
| `post_repost` | `post_reposted` | post author |
| `post_reply` | `reply_created` | `parent_author_id` |
| `message` / `message_request` | `message_sent` | other participants |
| `topic_opinion` | `opinion_posted` | topic creator, **no actor** |
| `mention` | `user_mentioned` | mentioned user |
| `wn_collab_request` | `wn_collaboration_requested` | `target_user_id` |
| `tx_password_changed` | `password_reset_completed` | the user |
| `tx_subscription_started` / `_cancelled` | `subscription_started` / `_cancelled` | the user |
| `tx_payout_processing` | `payout_requested` | the user |
| `tx_creator_payout_unlocked` | `creator_eligibility_reached` | the user |
| `tx_tool_promoted` | `tool_promoted` | the user |

### Scheduled

`nudge_first_post_d2/d5/d8`, `nudge_comeback_post_d5/d10/d15`,
`nudge_unread_messages`, `nudge_first_opinion_d3/d6`, `reengage_d3/d7/d21/d60`,
`profile_views_digest`, the daily cleanup, and the milestones:
`post_views_milestone`, `opinion_upvote_milestone`, `opinion_top`,
`topic_milestone`.

Milestones are a job rather than a trigger because "crossed 500 views" is a
property of a counter and nothing emits an event when one passes a number. The
threshold rides in `objectId` (`post_1#500`) so each milestone gets its own
cooldown key -- otherwise the first would block every later one for the same
post. All hourly ticks that no-op outside their IST window, and all safe to
run twice.

## Not wired yet

- **Everything Drops.** No tables, no routes, no code in this backend, so
  `drop_like`, `drop_reply`, `drop_event_*`, `following_dropped`,
  `mention_in_drop` and the drop nudges have nothing to listen to. Their rules
  and templates exist so the day Drops ships, `triggers.ts` and `jobs.ts` are
  the only files that need adding. `notificationRules.test.ts` asserts the
  `unwired` flag is only ever used for Drops.
- **Milestones** — `post_views_milestone`, `opinion_upvote_milestone`,
  `opinion_top`, `topic_milestone`. Each needs threshold-crossing detection
  against a counter, which is a job rather than a trigger.
- `following_new_clip`, `nudge_wn_*`, `nudge_devhelp_*`, `nudge_paywall_*`,
  `tx_devhelp_t30`/`t5`.
- **A/B winner review.** Variants are assigned 50/50 and stored on the row;
  the monthly 80/20 shift (section 11) is a reporting job that reads
  `rpt_notifications_daily`, deliberately not a live query on the push path.
