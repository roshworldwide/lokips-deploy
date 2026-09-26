# Bot house accounts — implementation notes (Phase 0)

What was built from [Lokips_Bot_System_AWS_Spec.md](Lokips_Bot_System_AWS_Spec.md)
and [personas.json](personas.json), where it follows the codebase instead of
the spec, and how to run it. **Status: Phase 0 (dry run) only.** Nothing can
publish until someone sets `bot_settings.enabled = 1` *and* `dry_run = 0`.

`personas.json` was recovered from the PDF the product owner shared. The PDF
clips long lines visually but its text layer holds the full strings; the 25
emoji, which the PDF embeds as images, were restored from those images by
position. It parses and matches the PDF exactly.

## Step 1 — the repo, as the kickoff prompt asked

| Question | Answer |
|---|---|
| Database | PostgreSQL (`pg`), reached through the `getDb()` facade in `src/db.ts`. Schema = `src/schema.pg.sql` (baseline, applied on every boot) + versioned TS migrations in `src/migrations/` (gated by `schema_version`). |
| Create a post / reply / like | Inline in the route handlers — there is no service layer: `POST /api/v1/posts` (`routes/posts.routes.ts`), `POST /api/v1/posts/:id/replies` (`routes/replies.routes.ts`), `POST /api/v1/posts/:id/like` (`routes/interactions.routes.ts`). |
| Notifications, counters, feed caches | Reply and like handlers insert `notifications` rows and queue batched pushes (`notifyAuthor`, `lib/engagementPush.ts`); creating a post notifies no one. Post counts come from plpgsql triggers. The feed is computed per request — no feed cache. No search index or embeddings for posts (only a tsvector for tools). |
| Infrastructure | Docker Compose on EC2 behind Caddy, deployed by `deploy/deploy.sh --pull`. Background jobs are `setInterval` timers in `server.ts`. (`deploy/aws/` holds Terraform that has not been applied; Fly is legacy.) No CDK/SAM/Serverless. |
| OpenAI today | The official `openai` SDK, `new OpenAI({ apiKey: env.OPENAI_API_KEY })`, Chat Completions (`lib/searchInsight.ts`, `lib/searchAnswer.ts`, `lib/webNetworkMedia.ts`). Key from the `OPENAI_API_KEY` env var. |

## Where the code follows the codebase, not the spec

| Spec | Implementation | Why |
|---|---|---|
| Lambda + EventBridge Scheduler (§3) | In-process schedulers in `src/bots/scheduler.ts`, started from `server.ts` like every other job. IST is computed in code (fixed +05:30, no DST). | The backend is long-lived containers on EC2; no Lambda/VPC/Secrets Manager setup exists to extend. |
| Reserved concurrency 1 | A Postgres advisory lock per job (`withSessionLock` in `db.ts`) plus an atomic per-row claim (`bot_schedule.claimed_at`). | Holds across any number of backend instances. |
| "Same internal service functions" (§3) | `src/bots/publisher.ts` drives the real HTTP routes in-process with `app.inject` and a server-side session for the bot. | Post/reply/like logic lives in the handlers, so this is the only way to get byte-identical behaviour (validation, reply permissions, notifications, counters) without refactoring those routes. |
| `profiles`, uuid, `boolean`, `timestamptz`, `text[]` (§4) | `users`, `makeId` text ids, 0/1 `integer`, epoch-ms `bigint`, `*_json` text. | The conventions `schema.pg.sql` uses everywhere. |
| "Migrations" | Idempotent DDL in `src/bots/schema.ts`, executed by `initDb()` on every boot. | The migration runner skips any version ≤ MAX(schema_version) — that once left a table missing in production and took sign-in down. |
| `bot_to_bot_max_share numeric` | `double precision` | `pg` returns `numeric` as a string. |
| `bot_activity_log.status` | Adds `'skipped'` (model skip, no target, overdue, distress, identity question). Also `published_reply_id` and `aux_tokens_json` (selection/check-model tokens per model). | Replies are their own table here; R6 wants every call's tokens. |
| Reply targets (§6.5, §6.7.4) | Bots reply only to posts, never to replies. The thread context for a reply is the post, the posts it continues, and the replies under it — an identity question anywhere there means no reply (R10). | Keeps bot conversations shallow by construction; it is also why §6.7.4's "never reply to a bot reply" can't arise. |
| Skip topics on likes (§7.9) | The labeller also tags each post with any persona skip topics it touches; a persona never replies to *or likes* such a post. | A like is an endorsement too. |
| Political replies (§7.3) | News and politics personas reply to a political post only when a matching source item exists. | "Only with neutral, sourced context." |
| Row-level security | Every bot table has RLS enabled at boot, as `schema.pg.sql` does for every other table. | Supabase exposes `public` through PostgREST; RLS with no policies serves nothing. |
| Extra tables | `bot_rules` (global/political rules, tunable without a deploy), `bot_post_labels` (one classification per post, shared by all personas), `bot_day_state` (India-match-day answer, planning stamp). `bot_sources` adds `leaning`, `last_fetched_at`, `last_error`. | `leaning` is what makes §7.13 checkable. |
| `max_bot_interactions_per_user_day` "today" | Counted over a rolling 24 hours. | A calendar day let a fifth interaction land at 00:00 on someone who took four at 23:40 — the full-night test caught exactly that. |
| §7.4 "numeric token" | Numbers are typed: ratio (`287/4`, `287-4`, `45 for 3`), percent, money (₹/Rs/INR, $, with magnitude — `$5 million` ≠ `$5 billion`), quantity (`450 crore`, `50K`), overs, time, ordinal, and *name* (digits inside a name: `T20I`, `U19`, `IPL2026`, `Nifty 50`, `Section 144`). Each must appear in the source as the same kind with the same value; a plain number may reuse a number the source states as a figure, never an ordinal or digits inside a name. Digits of every script are checked (`४५/३`), and spacing is collapsed first. The source's label counts as source ("per Inc42"); URLs are not counted. In `none` mode only a letters-first name/ticker copied from the title may carry digits (`Zee5`, not `25K`/`3M`/`Rs500`). | Comparing bare digits let `45/3` be assembled from "3rd" and "45". |
| §6.5 candidates | Posts over 1,200 characters are never targeted; labels are keyed to a SHA-256 of the post text, so an edit forces a relabel; posts go to the labeller as JSON under opaque refs. | Labels must describe the whole, current text, and one post must not be able to steer another's labels. |
| §7.4b claims check | Evidence is the source item only; the post being replied to is context, not evidence. | As the spec says; treating user posts as evidence let a reply restate a user's unverified claim as fact. |
| Ingester fetch | Streamed 3 MB cap, 15 s timeout, redirects followed manually (max 3) and every hop refused if it resolves to a private, loopback, link-local or metadata address; linear-time parsing. | The backend runs on EC2, where 169.254.169.254 serves instance credentials. |
| Neutrality target "Lambda ARN or HTTPS" (§7.10) | HTTPS only. An ARN fails closed (political output doesn't publish). | Invoking Lambda needs `@aws-sdk/client-lambda`, which isn't a dependency. Give the Lambda a Function URL. |
| `scripts/seed-bot-personas.ts` | Exists (dev, via tsx); the logic lives in `src/bots/seed.ts` and the compiled CLI `dist/bots/cli.js`. | The production image ships neither tsx, `scripts/` nor `docs/`. |

## Files, mapped to the spec

| Spec | Files |
|---|---|
| §3 architecture | `src/bots/scheduler.ts`, `src/server.ts` (starts it), `src/db.ts` (`withSessionLock`, boot DDL) |
| §4 data model | `src/bots/schema.ts`, `src/bots/store.ts` |
| §5 seeding | `src/bots/seed.ts`, `scripts/seed-bot-personas.ts`, `src/bots/cli.ts seed` |
| §6.1 ingester | `src/bots/ingester.ts`, `src/bots/feeds.ts` (RSS 2.0 / Atom / JSON Feed; no new dependency) |
| §6.2 planner | `src/bots/planner.ts`, `src/bots/rng.ts`, `src/bots/time.ts` |
| §6.3–6.5 runner, targets | `src/bots/runner.ts`, `src/bots/targets.ts`, `src/bots/sources.ts` |
| §6.6 cricket | `src/bots/sources.ts` (`indiaMatchDay`, match-day freshness), prompts |
| §6.7 bot-to-bot | `src/bots/botToBot.ts` (+ style check in `guardrails.ts`) |
| §7 guardrails | `src/bots/numbers.ts` (§7.4), `src/bots/guardrails.ts` (format, SEBI, human claims, duplicates), `src/bots/neutrality.ts` (§7.10), model checks in `runner.ts` |
| §8 prompts | `src/bots/prompts.ts` |
| §9 admin | `src/bots/cli.ts` (`status`, `add-source`, `plan`, `ingest`, `tick`, `sample`) + SQL below |
| tests | `test/bots-numbers`, `bots-guardrails`, `bots-b2b`, `bots-planner`, `bots-feeds`, `bots-runner`, `bots-night` |

Guardrail order for every generated text: format → placeholders → **numbers** →
human claims → SEBI (market 1) → duplicates → bot-to-bot style, all in code;
then moderation → claims/compliance model (§7.4b plus the model-side layer of
§7.3, 7.5, 7.9, 7.11, 7.12) → neutrality hook. A rejected output is never retried.

## Running Phase 0

Nothing below can publish: the defaults are `enabled = 0` and `dry_run = 1`,
and the seed creates no sources. But step 1 **creates 12 user rows**, which
every user count, signup chart and investor metric will include until the
analytics exclusion (R3, below) lands — so either run Phase 0 against a
staging copy of the database, or add the `is_bot` filters first.

```bash
# 1. Seed the 12 accounts (idempotent; add --update to overwrite persona text from the file)
docker compose -f deploy/docker-compose.prod.yml exec -T backend node dist/bots/cli.js seed < backend/docs/bots/personas.json

# 2. Add feeds (repeat per feed). Politics personas need ≥3 distinct news leanings + one 'official'.
docker compose -f deploy/docker-compose.prod.yml exec -T backend node dist/bots/cli.js add-source \
  --persona "cricket 1" --url https://www.espncricinfo.com/rss/content/story/feeds/0.xml --label ESPNcricinfo

# 3. Look before switching anything on
docker compose -f deploy/docker-compose.prod.yml exec -T backend node dist/bots/cli.js status

# 4. Sample: one post, reply and like per persona through the real path, FORCED dry-run
docker compose -f deploy/docker-compose.prod.yml exec -T backend node dist/bots/cli.js sample --out /tmp/bots-sample.md
docker compose -f deploy/docker-compose.prod.yml cp backend:/tmp/bots-sample.md ./bots-sample.md

# 5. Start the dry run (schedulers plan each day at 00:05 IST; bots act 08:00–23:59).
#    Edits to a persona's window, quotas or gaps take effect from the next 00:05 plan.
#    UPDATE bot_settings SET enabled = 1, dry_run = 1, updated_at = <now ms> WHERE id = 1;
```

Locally: `npx tsx --env-file=.env src/bots/cli.ts <command>`.

### SQL admin controls (§9 MVP)

```sql
UPDATE bot_settings SET enabled = 0 WHERE id = 1;                -- kill switch (stops within a minute)
UPDATE bot_settings SET political_pause = 1 WHERE id = 1;        -- election silence: politics 1–5 stop
UPDATE bot_settings SET dry_run = 0, require_approval = 1 WHERE id = 1;   -- Phase 1 (see prerequisites)
UPDATE bot_personas SET is_active = 0 WHERE persona_name = 'market 1';
UPDATE bot_personas SET numbers_mode = 'source_only' WHERE persona_name = 'market 1';  -- once a data feed exists
UPDATE bot_sources SET is_active = 0 WHERE url = '…';

-- tonight
SELECT bp.persona_name, s.action, to_timestamp(s.due_at/1000) AT TIME ZONE 'Asia/Kolkata' AS due_ist, s.outcome
  FROM bot_schedule s JOIN bot_personas bp ON bp.id = s.persona_id
 WHERE s.run_date = to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') ORDER BY s.due_at;

-- what happened, and why things were rejected
SELECT bp.persona_name, l.action, l.status, l.reject_reason, l.output_text
  FROM bot_activity_log l JOIN bot_personas bp ON bp.id = l.persona_id
 ORDER BY l.created_at DESC LIMIT 100;
SELECT reject_reason, COUNT(*) FROM bot_activity_log WHERE status IN ('rejected','skipped') GROUP BY 1 ORDER BY 2 DESC;
```

## Before Phase 1 (not built — the spec stops Phase 0 here)

All of these must land before `dry_run = 0`. Item 2 must land sooner — before the seed runs against production — because the 12 accounts count as users the moment they exist.

1. **Bot badge (R2).** Built 2026-09-25, then switched off on 2026-09-26 by product decision: `show_bot_badge` defaults to 0 and the clients no longer render a badge (see API_CHANGES.md §8). Original note: `show_bot_badge` exists; nothing renders a badge yet. The API needs to expose `isBot` on users and post authors, and iOS, Android and web need the badge. Badge wording is Bapu's call.
2. **Analytics exclusion (R3, §10).** Seeding adds 12 users; user counts, signups and engagement must filter `users.is_bot = 1` before seeding production (also `backend/scripts/prod_user_count.sh`).
3. **Identity questions sent to the bots.** Once bots publish, people will reply to their posts; replies asking "are you a bot?" must be surfaced to the team (R10). Today only threads the bots are about to join are checked.
4. **Approval queue.** `require_approval = 1` logs `pending_approval`, but nothing publishes an approved item yet (§9 Phase 2 admin page).
5. **Feed cap (§10):** bot posts ≤ 20–30% of any feed page.
6. **Balance report (§10)** from `parties_mentioned_json`, and CloudWatch-style alerts (runner errors, zero actions for an hour) — the runner logs `bot runner tick` / `bot runner failed` through the normal app logger.
7. A valid `OPENAI_API_KEY`. The runner stays idle without one.

## Answers to §14

1. Postgres; see Step 1. 2. Route handlers; see Step 1. 3. No post embeddings — the cheap-model classifier is used, cached per post. 4. Posts 5000 characters (route limit), replies 280 (spec; the route allows 2000). 5–7 are product decisions still open. On 7: the demo run found ESPNcricinfo, The Hindu and Indian Express cricket feeds live; PIB's RSS returns 403 to a non-browser user agent, so PIB needs another route in.
