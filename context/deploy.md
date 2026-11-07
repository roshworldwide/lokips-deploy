# Deployment & CI — `deploy/`, `.github/`

**Last verified:** 2026-09-27

Two separate deployment targets, and they are **not** what the root `README.md`
describes.

| Component | Where it runs | How |
|---|---|---|
| Web SPA | **Netlify** (config written 2026-10-14; **cut over — DNS-verified 2026-11-06**: `www.lokips.com` → `lokips.netlify.app`, apex → Netlify's `75.2.60.5`) | Netlify site with Base directory `web/`; `web/netlify.toml` (build, SPA fallback, CSP/headers, `VITE_API_URL`) |
| Web edge layer (`web/middleware.ts`, `web/api/og/*`) | **Nothing yet** | Vercel-only code; Netlify ignores it. Link previews + phone→store redirect are off until ported — see [edge.md](edge.md) |
| Backend API | **AWS EC2** | GitHub Actions → SSH → Docker Compose |
| Database | **AWS RDS Postgres** (previously Supabase) | Managed; not in the compose stack |
| Satellite sites | Netlify (config 2026-10-14) | One Netlify site per directory, each with its own `netlify.toml` and Base directory. `corporateview.lokips.com/api/*` is Vercel-only and unported |
| Search admin panel (`admin.lokips.com/`) | Netlify | `admin.lokips.com/netlify.toml`; only env var `VITE_LOKIPS_API_URL=https://api.lokips.com/api/v1` — see [admin.md](admin.md) |

> **Migration state (2026-10-14).** All `vercel.json` / `.vercelignore` files were
> deleted and replaced by `netlify.toml`, but the live sites were still on Vercel
> when this landed (`.vercel/project.json` dirs are local and gitignored). The
> Vercel CLI note that used to sit here (commit author email, working-tree
> upload) no longer applies. `stanhartley.com/` has no toml: it is plain static,
> publish dir = the folder. Netlify has no ignore file, so `downloads.lokips.com/*.md`
> are now publicly served.
>
> **Cutover confirmed 2026-11-06, by DNS rather than by the Netlify UI:** `www`
> and `about` are CNAMEs onto `*.netlify.app` and the apex is Netlify's load
> balancer, so Vercel no longer serves these hosts. The open question DNS cannot
> answer is whether each Netlify site is still **linked to the repo**: a
> repository ownership transfer invalidates the Netlify GitHub App installation,
> which stops push-triggered builds while the last successful deploy keeps
> serving. A site that looks "static and not updating" is that, not DNS.
>
> **Checked 7 Nov 2026: pushes to `main` are not reaching the web site.** Hours after
> `9c01f6c` changed the home title, lokips.com still served the old one and the same
> `index-*.js`, and commits carry no Netlify status. Re-link the repo in Netlify.
>
> **The EC2 box's `origin` is `lokipsmail-bot/lokips-official`** (`git@github-official:…`),
> as of 7 Nov 2026. `Deploy backend` still fails for want of secrets, so deploys are by hand.
>
> **`packageManager` decides the installer.** Netlify obeys a `packageManager`
> field in `package.json` through corepack, even if the folder has no lockfile for
> that tool. `web/` is npm (`package-lock.json`), so it has no such field. A stray
> `pnpm@11` entry broke the first Netlify build on 2026-10-20: pnpm 11 needs
> Node ≥ 22.13 and the site pins Node 20. `corporateview.lokips.com/` really is
> pnpm (`pnpm@10` with a `pnpm-lock.yaml`), and pnpm 10 runs on Node 20.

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

**The database is not in the compose file** — it's AWS RDS Postgres
(previously Supabase), reached via `DATABASE_URL`. To query it by hand, use
the running backend container (it has `pg` and the env); `docker run
--env-file .env.production` fails because the file holds a multi-line key. Storage resolves S3 → Supabase Storage → local disk, in that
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
| `ci.yml` | push to `main`/`production-hardening`, all PRs | backend typecheck + tests; web typecheck + build (which runs `check-seo-template`) + **tests** + **assert `dist/` < 15 MB** (fonts excluded) |
| `deploy-backend.yml` | push to `main` touching `backend/**` or `deploy/ec2/**`, or manual | Preflight the config, SSH to EC2, git reset to `origin/main`, run `01-deploy.sh`, then verify read-only. **Was broken 2026-10-14 → 2026-10-21** (`missing server host`); fixed — see "The backend deploy" below. Still needs `EC2_SSH_KEY` set by hand. |
| `ios.yml` | push/PR touching `ios/**` | Build + unit tests on Xcode 27; backend stress test against a live seeded server. No store upload. |
| `android.yml` | push to `main`/`android-app`, PRs touching `android/**` | assemble debug, **upload the debug APK** (`lokips-debug-apk`), unit tests, lint, upload reports. **Was broken 2026-10-10 → 2026-10-22**: `android-actions/setup-android@v3` died on `sdkmanager --licenses` before Gradle ran; now uses the runner's SDK — see [android.md](android.md) "CI". |

### The web job did not run its tests

Until 2026-10-21 the `web` job did typecheck + build + the size assert and
**never ran `npm test`** — so all 355 web tests were invisible to CI, including
the guards that stop the SEO work silently regressing (the feed's crawlable
`<a href>` links, the HTML escaping, the "never invent a canonical" rule).

`npm test` now runs, and deliberately **after** the build:
`src/seo/renderer.smoke.test.ts` drives the real Netlify function, which reads
`dist/index.html` at load time and skips itself when that file is absent.
Running tests first would leave the end-to-end renderer checks permanently
skipped — green, and meaningless.

The build step also gets `VITE_API_URL`, the same public value `netlify.toml`
uses, so the artifact the tests run against is representative.

## The backend deploy, and why it was broken

From ~2026-10-14 every run of `deploy-backend.yml` failed in about ten seconds
with `missing server host`: `secrets.EC2_HOST` was unset. The damage was not
the missing value, it was the **failure mode** — `appleboy/ssh-action` reports
that from inside the action, so the run read as a flaky deploy rather than a
missing setting, and it went unnoticed for a week while pushes to `main`
silently did not deploy the backend.

Three changes:

1. **The host no longer needs a secret.** It defaults to `api.lokips.com`,
   which is public — it is in DNS. `secrets.EC2_HOST` or `vars.EC2_HOST` still
   wins if set, so moving the box needs no code change. A deploy can no longer
   break because a non-secret value is missing.
2. **A preflight step** fails at the top, with the exact fix, if
   `EC2_SSH_KEY` is missing — the only genuine secret here.
3. **A read-only post-deploy verification**: `/health`, `/api/v1/feed` and
   `/api/v1/seo/home`. The last is the useful signal: those routes are
   key-gated, so **401 means deployed and correctly refusing an
   unauthenticated caller**, while **404 means the deploy did not land**. A
   silent no-op deploy now fails the run instead of reporting success.

**`deploy/ec2/smoke.sh` is deliberately NOT in the workflow.** It signs up a
real account and creates a real post against whatever it targets, so running it
on every deploy would litter production — and since profiles became indexable
(`docs/seo.md`), a smoke account with one post is an *indexable profile*. It
stays a manual tool, run deliberately.

### Two gaps left open on purpose

- **CI tests against `postgres:16`; production runs `18.3`** (verified on the
  box, 2026-10-21). Everything the SEO work uses is standard on both, but
  testing a different major than you run is a real gap. Bumping the service
  image is the fix — not done here because it cannot be verified locally (no
  Postgres on the dev machine), and a change whose only test is turning `main`
  red is the wrong way round. Do it in a PR, where the run IS the test.
- **`EC2_SSH_KEY` must still be set by hand**: Settings → Secrets and variables
  → Actions → New repository secret. The value is the full `.pem` contents,
  `-----BEGIN/END-----` lines included, with a trailing newline. Until then the
  preflight fails fast and the manual path is
  `cd ~/lokips && bash deploy/ec2/01-deploy.sh --pull`.

### Backend tests in CI

The `backend` job runs a `postgres:16` service container (db `lokips_test`) and
passes `TEST_DATABASE_URL` to the test step; every test file resets that
schema. Added 2026-09-30 — before that the job had no database and all 40 test
files failed to connect. Not yet seen green: the first run with the service had
not executed at the time of writing.

## Production config

Required or the backend **exits on boot** (`backend/src/env.ts`): `JWT_SECRET`
(≥32), `DATABASE_URL`, and `BANKING_ENC_KEY` (≥32, production only). Each
`*_ENABLED` flag makes its provider's keys mandatory too — see the flag table in
[monorepo.md](monorepo.md).

`CORS_ORIGIN` is a comma-separated allowlist (`https://lokips.com,https://www.lokips.com`
in production). The Search admin panel needs `ADMIN_TOKENS` (one
`openssl rand -hex 32` per admin, `token:email`, kept in Secrets Manager) and
`ADMIN_ALLOWED_ORIGINS=https://admin.lokips.com` on the backend; both default
empty, which just refuses `/admin/*`. The Trending category labels reuse
`GROK_API_KEY` (optional; unset = keyword rules only). Message GIFs and the Drops sticker tray need
`GIPHY_API_KEY` as a secret on the deploy target (optional; unset = GIFs off, the
picker answers 503 "GIFs are not available") — the key lives only on the server.
`MAINTENANCE_MODE=true` is a kill switch that 503s everything but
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

## DB password rotation (added 2026-10-07, not yet applied)

On 2026-10-07 06:08 UTC RDS began rejecting the backend's `postgres` password
(28P01) while `.env.production` on the instance still held the old one, so every
DB-backed route 500'd. `deploy/ec2/sync-db-password.sh` (runs on the instance)
rewrites `DATABASE_URL` from Secrets Manager and recreates the backend;
`deploy/ec2/eventbridge-setup.sh` wires an EventBridge rule
(`RotationSucceeded` on the secret, via CloudTrail) to run it through SSM.
Requires an RDS-managed or self-made secret holding `{username,password}`;
neither script has been run yet.

`backend/update-rds-password.sh <secret-arn>` (or `RDS_SECRET_ID`) is the manual,
check-first entry point (2026-10-14): run it on the instance when the DB won't
connect. It compares the `DATABASE_URL` password with the secret (never printing
either), then calls `sync-db-password.sh` only on a mismatch; exit 0 + "already
matches" means look elsewhere (RDS status, security groups). Needs `aws` + `python3`
on the box and the executable bit (`git update-index --chmod=+x`), or run via `bash`.
