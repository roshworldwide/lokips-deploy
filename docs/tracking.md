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
| `post_created` | `posts.routes.ts:768` | After the create transaction commits |
| `user_mentioned` | `posts.routes.ts:786` | Once per resolved `@handle` in a new post, excluding self-mentions |
| `post_liked` | `interactions.routes.ts:81` | Only when a like row is actually inserted |
| `post_unliked` | `interactions.routes.ts:91` | After the delete |
| `post_saved` | `interactions.routes.ts:102` | After the upsert |
| `post_reposted` | `interactions.routes.ts:122` | Only when a repost row is actually inserted |
| `post_unreposted` | `interactions.routes.ts:132` | After the delete |
| `reply_created` | `replies.routes.ts:227` | After the reply row is read back; `parent_author_id` resolves to the parent reply's author, or the post's author for a top-level reply |
| `user_followed` | `follows.routes.ts:127` | Public follow, only when the insert returns a row |
| `user_followed` | `follows.routes.ts:165` | Private account: when the request is **accepted**, because that is when the follow row is created. Attributed to the requester |
| `user_unfollowed` | `follows.routes.ts:201` | Unfollow, and withdrawing a pending request |
| `opinion_posted` | `opinions.routes.ts:376` | After commit. Carries a length bucket only -- never the text, never an author |

### Not yet wired

These are in the catalogue (so the names and shapes are fixed) but nothing
emits them yet. Each is a straightforward addition at its write path.

- **Drops: all 22 events.** Drops does not exist in this backend -- no tables,
  no routes, no code. Every Drop event is flagged `unwired` in the catalogue
  with that reason, and `test/analyticsCatalogue.test.ts` asserts that the
  flag is only ever used for Drops. Wire them when Drops ships.
- Auth and session: `signup_completed`, `login_succeeded`, `login_failed`,
  `otp_*`, `password_reset_*`, `onboarding_*`.
- `post_deleted`, `video_liked`, `opinion_voted`, `opinion_saved`,
  `opinion_unsaved`, `opinion_topic_created`, `opinion_deleted`.
- Messages: `message_sent`, `message_request_accepted`.
- Web Network: `wn_search_submitted`, `wn_tool_uploaded`,
  `wn_collaboration_requested`, `wn_collaboration_accepted`.
- Money: `subscription_started`, `subscription_cancelled`, `devhelp_*`,
  `tool_promoted`, `creator_eligibility_reached`, `payout_requested`.
- Safety: `report_submitted`, `user_blocked`, `user_unblocked`.
- Profile: `profile_updated`.
- Notifications: the four server-side notification events are emitted by the
  notification engine (Notifications v3), not by a route.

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
