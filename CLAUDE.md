# Lokips — working agreement

Lokips is a creator-economy super-app: an X-style social feed + anonymous
Opinions + an AI-tools marketplace + ads + premium/payouts, served to four
clients from one backend. ~349k lines across 15 sub-projects in this monorepo.

## The context rule

**`context/` is the map of this repo. It is the first thing you read and the
last thing you update.**

### 1. Read before you implement

Before writing or changing any code, read `context/monorepo.md` **and** the
`context/*.md` file for every sub-project you are about to touch. They are
short by design — reading two of them costs less than one wrong assumption.

Do this even when the task looks like a one-line change. The context files
exist specifically to capture the things that are *not* visible from the file
you happen to have open: which database the backend really uses, which features
are behind a flag, which directories are scaffold leftovers, which invariants
break silently.

Do not substitute `README.md` for this. See "Why this rule exists" below.

### 2. Update after you change

When a change lands, update the context file for each sub-project it touched,
in the same commit as the code. A change needs a context update when it alters
anything another contributor would be wrong about afterwards:

| Update the context file when you… | Example |
|---|---|
| Add, remove, or rename a route, screen, or page | new `/api/v1/*` endpoint; new SwiftUI feature |
| Change the data model | new table, new migration, changed column semantics |
| Add, remove, or swap a dependency or provider | replace Razorpay; drop a library |
| Add or flip a feature flag / env var | new `*_ENABLED`; new required secret |
| Change how something is built, tested, or deployed | new CI job; new deploy target |
| Change a cross-client contract | anything in the JSON the web/iOS/Android clients share |
| Discover that a documented fact is wrong | you found a stale claim — fix it, don't route around it |

You do **not** need a context update for: internal refactors with no contract
change, copy/styling tweaks, dependency patch bumps, or test-only changes.

If a change makes a context file wrong, fixing that file is part of the change,
not follow-up work.

### 3. When context and code disagree, the code wins — then fix the context

The context files are a cache, not an authority. If you find a discrepancy,
trust what you read in the code, correct the context file, and say so in your
response. Silently working around a stale doc is how the `README.md` below got
into the state it is in.

> This rule is advisory — nothing in CI or any hook enforces it. It holds only
> because each contributor honours it. If you notice context drifting behind the
> code repeatedly, propose promoting this to an enforced check rather than
> letting the files rot.

## Why this rule exists

As of 2026-09-27 the root `README.md` — which calls itself the source of truth —
is wrong about the single most important fact in the repo, plus four more:

| `README.md` claims | Reality |
|---|---|
| "self-hosted Fastify + **SQLite**"; the Supabase migration "was tried and reverted" | The backend runs on **Postgres** (`pg`, Supabase-compatible). `DATABASE_URL` is required or the process exits. See `backend/src/db.ts:1`. |
| **HashRouter** | `BrowserRouter` — `web/src/App.tsx:249` |
| `backend/src/schema.sql` | Renamed to `backend/src/schema.pg.sql` |
| `BACKEND-DOCS.md` at the root | Lives at `docs/BACKEND-DOCS.md` — the README link is broken |
| `deploy/RUNBOOK.md`; Litestream S3 backups | No such file. Litestream was dropped; Supabase manages backups |

A contributor who trusted the README would have written SQLite code against a
Postgres database. `context/` exists so that stops happening. Treat `README.md`
as marketing prose and `context/` + the code as fact.

## Non-negotiable invariants

These break quietly — no compiler error, no failing test. Verify against
`context/` before you touch the surrounding code.

- **The DB facade is async.** `backend/src/db.ts` mimics the old synchronous
  better-sqlite3 API (`.prepare().get()/.all()/.run()`) but every method returns
  a Promise. A missing `await` yields a truthy Promise object instead of a row,
  so `if (row)` passes and the bug surfaces far away. ~429 call sites rely on
  this discipline.
- **Opinions are pseudonymous; never pair an Opinion ID with an account.**
  (Switched off since 2026-10-22 — `OPINIONS_ENABLED`, default off; removed
  from Android and web, data kept. The rule still holds for that data.) Each
  opinion is published with its author's `users.opinion_id` (migration 044) — a
  stable per-account handle, `authorOpinionId` in `serializeOpinion`
  (`routes/opinions.routes.ts`) — and never with the user id, a username or an
  avatar. That pseudonym is worth something only while the mapping back to an
  account stays server-side: `opinionId` appears in `selfUser()` and must never
  reach `publicUser()`, a profile, search, follower or mention response, and no
  endpoint may list a given user's opinions or put an opinion count on a
  profile. One leak is retroactive and total — it attributes every opinion that
  account has already written, and you cannot un-publish an association a client
  has cached. L.Topics are the opposite — attributed on purpose, shown on the
  creator's profile.
- **One JSON contract, four clients.** Web, iOS, and Android all consume
  `/api/v1`. A response-shape change is a breaking change for two shipped mobile
  apps that cannot be redeployed with the web app. Change serializers additively.
- **Jobs/Work is sunset, not deleted.** `WORK_ENABLED` defaults to `false` and
  gates route registration (`backend/src/server.ts:302`). Rows are retained
  pending product sign-off. Don't "fix" the dead-looking code, and don't
  reintroduce jobs into user-facing surfaces.
- **Secrets gate startup.** `backend/src/env.ts` validates config and calls
  `process.exit(1)` on failure. In production `BANKING_ENC_KEY` is mandatory, and
  each `*_ENABLED` flag makes its provider's keys mandatory.
- **Banking PII is encrypted at rest** (AES-256-GCM, `backend/src/lib/crypto.ts`)
  and masked on read. Never log, return, or copy it in plaintext.

## Orientation

| Where | What |
|---|---|
| `context/` | **Start here.** One file per sub-project, plus `monorepo.md` |
| `web/` | The web SPA (Netlify) and its dormant Vercel edge files — everything that used to sit at the root |
| `docs/BACKEND-DOCS.md` | Long-form backend reference |
| `docs/` | Parity audits, roadmaps, sprint checklists, stress-test reports |
| `docs/legacy/` | Pre-revert historical docs — ignore |
| `README.md` | Stale in the specific ways tabled above |

## Local setup

Dependencies are not vendored; a fresh clone installs nothing. The backend
needs a real Postgres — there is no in-memory or SQLite fallback any more.

```bash
cd backend && npm install
cp .env.example .env             # set JWT_SECRET + DATABASE_URL (>=32 char secret)
npm run dev                      # backend on :4000
cd ../web && npm install         # web app lives in web/
npm run dev                      # web on :8080
```

Full per-project instructions live in each `context/*.md`.
