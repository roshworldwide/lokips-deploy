# Internal accounts — what landed, and what is still open

5 Nov 2026. Written while implementing `Lokips_Internal_Accounts_Profiles.md`
(Bapu, 5 Nov 2026) and `personas_v3.json`.

## What landed

- **`docs/bots/personas.json` is now v3**: 10 accounts, the pack's display
  names, bios, beats and voices, plus `category`, `sort` and `like_keywords`.
  `@kishanbats` (cricket 2) and `@veduoptics` (politics 5) are gone from the
  file, and both were dropped from `political_rules.applies_to`.
- **Limits are the pack's section 3**: 4 posts, **0 replies**, 10 likes a day,
  per persona and in `defaults`.
- **Three new columns on `bot_personas`** (`src/bots/schema.ts`): `category`,
  `category_sort`, `like_keywords_json`.
- **`seed` carries them**, and gained `--deactivate-missing`.
- **`GET /admin/internal-accounts`** on the product API, in
  `src/routes/heroCards.routes.ts`.

Loading it, against the real database:

```bash
docker compose -f deploy/ec2/docker-compose.prod.yml exec -T backend \
  node dist/bots/cli.js seed --update --deactivate-missing < backend/docs/bots/personas.json
```

`--deactivate-missing` sets `is_active = 0` on any persona the file no longer
lists — the pack's section 1 step ("stop all their activity") for the two
removed accounts. It is opt-in because the default has to stay safe: seeding a
partial file would otherwise stop every other account. **It never deletes
anything.**

## Deviation you need to know about

The pack's checklist says "add its row to `internal_accounts`". **That table is
defined in `Lokips_Internal_Accounts_Dev_Handoff.md`, which was not in the
pack**, so its real shape is unknown. The five fields the profiles doc names —
category, position, beat, voice, like keywords — are on `bot_personas` instead,
where `beat` and `tone` already existed and already feed the writing prompt.

Two tables describing the same ten accounts would disagree the first time
someone edited one. If the handoff really wants a separate table, moving these
three columns into it is a small migration; inventing it now was the larger
risk. **Reconcile this before building anything else on it.**

## Still open

### 1. Deleting the two accounts — not done, and deliberately not automated

Section 1 says to use the app's normal account deletion so posts, replies,
likes and follows go too. That path is `scheduleDeletion()`
(`src/lib/accountActions.ts`) followed by `processPendingDeletions()`
(`src/lib/accountPurge.ts`), and it carries a **31-day grace period**
(`GRACE_PERIOD_DAYS`) — the accounts disappear from the product immediately but
the data is purged a month later.

This has to be run by a person against production, with the handles checked
twice, because it cannot be undone and there is no "delete this user" CLI
command — adding one would be a loaded gun sitting in the container. Before
running it, confirm with Bapu whether the 31-day grace is acceptable or the
purge should be forced immediately.

Order matters: **deactivate the personas first** (the seed command above), or
the runner can schedule an action against an account mid-deletion.

### 2. The likes window is not implemented

Section 3: likes are "10 a day, automatic, between 6:00 pm and 11:59 pm IST".
The count is set. The **window is not**: `bot_personas` has one window for all
actions (`active_start_ist` / `active_end_ist`), so narrowing it to 18:00 would
also stop posting before 6 pm. A likes-only window needs a planner/runner
change, and that is the dev handoff's territory (its section 7 covers how
likes pick targets). Left alone rather than guessed at.

### 3. Posts are not yet restricted to admin-scheduled content

Section 3: "Only the ones the team schedules in admin.lokips.com." Today the
planner still generates posts from news feeds. Same reason as above — the
handoff defines the new flow.

### 4. Photos are not uploaded

Nine JPEGs ship in the pack's `Lokips_Bot_Profile_Pics/`, named by username.
They are **not vendored here** — binaries in the repo for a one-off operational
step are not worth the diff. Upload each through the normal profile-photo flow
while signed in as that account, as the pack says.

`@reetucartel` has no photo yet; leave the default, and do **not** use
`spare_svpAJ.jpg`.

### 5. Checks the pack asks for, not yet run

- No badge or label on any of the 10, in iOS, Android and web. The mechanism is
  already right: `bot_settings.show_bot_badge` **defaults to 0**, and
  `src/bots/badge.ts` omits the fields entirely when it is off (never `false`
  or `null`), so a client cannot render a badge from them. **Confirm the
  production row is still 0** — it is data, and tunable without a deploy.
- Each profile compared against `Lokips_Internal_Accounts_Sheet.png`.
- `GET /admin/internal-accounts` returns exactly these 10 in the right
  categories.

### 6. The admin portal tab does not exist yet

The endpoint is served; nothing on `admin.lokips.com/` renders it. That is
front-end work in that directory.

## Why the endpoint is not on the adminras API

`adminras-api` connects as `lokips_admin_api`, which may read exactly five
columns of `users` (`id`, `is_bot`, `is_internal`, `status`, `deleted_at`) —
`scripts/admin-db-role.sql` asserts at setup time that it cannot read more, and
`users.email` is explicitly refused. Serving names, bios and photos from there
would have meant widening that grant **for every user on the platform**, real
ones included, to show ten house accounts. The product API's `/admin/*`
(ADMIN_TOKENS, the Search admin panel's own auth) has the access already, and
`admin.lokips.com` — the domain the pack names — is that panel.
