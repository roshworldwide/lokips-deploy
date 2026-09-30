# Deployment & CI — `deploy/`, `.github/`

**Last verified:** 2026-09-27

Two separate deployment targets, and they are **not** what the root `README.md`
describes.

| Component | Where it runs | How |
|---|---|---|
| Web SPA + edge functions | **Vercel** | Git push; `vercel.json` + `.vercelignore` |
| Backend API | **AWS EC2** | GitHub Actions → SSH → Docker Compose |
| Database | **Supabase Postgres** | Managed; not in the compose stack |
| Satellite sites | Vercel | Independently, per directory |

## ⚠️ There are two parallel deploy configs

```
deploy/           Caddyfile, docker-compose.prod.yml, deploy.sh, smoke.sh, .env.production.example
deploy/ec2/       Caddyfile, docker-compose.prod.yml, 00-provision.sh, 01-deploy.sh, smoke.sh, .env.production.example, EC2_DEPLOY.md
```

**`deploy/ec2/` is the live one** — `.github/workflows/deploy-backend.yml` calls
`deploy/ec2/01-deploy.sh`. The top-level `deploy/` set is the older generic
variant. Changing only one of the two Caddyfiles or compose files is an easy and
silent mistake; know which you're editing, and consider consolidating.

Documented instructions live in **`deploy/ec2/EC2_DEPLOY.md`** (t4g.small,
Elastic IP, security groups, Supabase connection).

> `README.md` points at **`deploy/RUNBOOK.md`, which does not exist.** It also
> describes a Litestream S3 backup sidecar — dropped, because Supabase now owns
> backups (daily + PITR). See the note in `deploy/.env.production.example:67`.

## The stack on the box

`docker-compose.prod.yml`: **Caddy** (auto-HTTPS for `api.lokips.com`, serves
`/uploads` with long cache headers, HSTS + `nosniff` + referrer policy, no
`Server` header) reverse-proxying **backend** on :4000. Volumes for uploads and
Caddy's cert data.

**The database is not in the compose file** — it's Supabase, reached via
`DATABASE_URL`. Storage resolves S3 → Supabase Storage → local disk, in that
order, so dev needs no cloud account.

```bash
cp deploy/ec2/.env.production.example deploy/ec2/.env.production   # fill secrets
docker compose -f deploy/ec2/docker-compose.prod.yml config        # validate
./deploy/ec2/01-deploy.sh
./deploy/ec2/smoke.sh https://api.lokips.com/api/v1
```

`smoke.sh` is a real end-to-end check — signup, post, like, reply, logout, and
confirming the revoked token is rejected. Run it after every backend deploy.

`stress-test.sh` (repo root) load-tests 12 endpoint groups: 50 parallel `/feed`
reads, 25 sequential like/unlike toggles. Needs `npm run seed` first — it logs in
as the seeded `alex_johnson`.

## GitHub Actions — `.github/workflows/`

| Workflow | Trigger | Does |
|---|---|---|
| `ci.yml` | push to `main`/`production-hardening`, all PRs | backend typecheck + tests; web typecheck + build + **assert `dist/` < 15 MB** (fonts excluded) |
| `deploy-backend.yml` | push to `main` touching `backend/**` or `deploy/ec2/**`, or manual | SSH to EC2, git pull, run `01-deploy.sh` |
| `ios.yml` | push/PR touching `ios/**` | Build + unit tests on Xcode 27; backend stress test against a live seeded server. No store upload. |
| `android.yml` | push to `main`/`android-app`, PRs touching `android/**` | assemble debug, unit tests, lint, upload reports |

### 🔴 Known break: backend tests don't actually run

`ci.yml` provisions **no Postgres service container**, but
`backend/vitest.config.ts` connects to `postgresql://postgres@localhost:5432/lokips_test`
and every test file resets a real schema. On a GitHub runner, Postgres is
installed but **not running**, so all 40 backend test files fail to connect.

The step is still labelled *"Vitest + app.inject against in-memory DB"* — a
leftover from the SQLite era that makes the failure look like a config quirk
rather than "the backend is untested in CI".

Fix is small — add a service container to the `backend` job:

```yaml
services:
  postgres:
    image: postgres:16
    env: { POSTGRES_PASSWORD: postgres, POSTGRES_DB: lokips_test }
    ports: ['5432:5432']
    options: >-
      --health-cmd pg_isready --health-interval 10s
      --health-timeout 5s --health-retries 5
```

…plus `TEST_DATABASE_URL` on the test step, and correct the step name.

## Production config

Required or the backend **exits on boot** (`backend/src/env.ts`): `JWT_SECRET`
(≥32), `DATABASE_URL`, and `BANKING_ENC_KEY` (≥32, production only). Each
`*_ENABLED` flag makes its provider's keys mandatory too — see the flag table in
[monorepo.md](monorepo.md).

`CORS_ORIGIN` is a comma-separated allowlist (`https://lokips.com,https://www.lokips.com`
in production). `MAINTENANCE_MODE=true` is a kill switch that 503s everything but
`/health` — it takes a restart, not a redeploy.

## Gotchas

- **Only one backend instance.** All background jobs run in-process via
  `setInterval` (`backend/src/server.ts`), so a second instance double-fires
  every cron: duplicate notifications, duplicate bot posts. Horizontal scaling
  needs a real scheduler first.
- **`trustProxy` is exactly 1 hop** in production. Adding another proxy in front
  of Caddy makes client IPs (and therefore rate limiting) wrong.
- **Production without Razorpay keys gives paid subscriptions away free** — the
  dev payment provider auto-confirms orders and boot is not blocked. See
  [backend.md](backend.md).
- **`npm run build` copies `schema.pg.sql` into `dist/`.** A new or renamed
  `.sql` file that isn't copied means production boots with no schema.
- `deploy/` vs `deploy/ec2/` — edit the right one (see above).
- Leftover `backend/DEPLOY_FLY.md` documents a Fly.io target that isn't current.
  Useful only for the `APNS_KEY` / `FCM_PRIVATE_KEY_B64` secrets-as-values notes.
