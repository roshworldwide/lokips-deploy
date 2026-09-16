# Lokips

A creator-economy super-app — X-style social feed + clubs + an AI-tools
marketplace + ads + premium/payouts — across three surfaces that all talk
to one backend. (The Work / jobs section was retired on 12 Sep 2026; hiring
status now lives on Corporate View only.)

> **Architecture note:** Lokips runs on a self-hosted **Fastify + SQLite**
> backend. An earlier Supabase migration was tried and reverted; any docs under
> [`docs/legacy/`](docs/legacy/) describing Supabase are historical. The source
> of truth is this README, [`BACKEND-DOCS.md`](BACKEND-DOCS.md), and the code.

## Surfaces

| Surface | Stack | Location |
|---|---|---|
| **Web** | React 18 + Vite + TypeScript + Tailwind v4 + shadcn, HashRouter | [`src/`](src/) |
| **Backend** | Fastify 4 + better-sqlite3 (WAL) + Zod + JWT (HS256, 7d) | [`backend/`](backend/) |
| **iOS** | Native SwiftUI (iOS 17), actor `HTTPClient`, Keychain JWT, XcodeGen | [`ios/`](ios/) |

All three call the backend at `/api/v1` (web + iOS send the JWT as
`Authorization: Bearer`). The web client lives in
[`src/lib/apiClient.ts`](src/lib/apiClient.ts) + typed modules in
[`src/lib/api/`](src/lib/api/).

## Backend

Fastify on port **4000**, prefix **`/api/v1`**. 38+ tables in
[`backend/src/schema.sql`](backend/src/schema.sql) (idempotent baseline) plus
ordered, idempotent migrations in
[`backend/src/migrations/`](backend/src/migrations/). Serializers in
[`backend/src/lib/serializers.ts`](backend/src/lib/serializers.ts). Provider
interfaces (Razorpay / MSG91 / Resend) with dev + real impls in
[`backend/src/providers/`](backend/src/providers/).

Security: bcrypt passwords, **server-side sessions** (the JWT embeds a `sid`;
logout revokes it), AES-256-GCM encryption for banking PII (masked on read),
per-route rate limits, and env-validated startup that **refuses to boot without
required secrets** in production.

```bash
cd backend
npm install
cp .env.example .env          # set JWT_SECRET + BANKING_ENC_KEY (>=32 chars each)
npm run seed                  # optional: dev fixtures (NEVER in production)
npm run dev                   # tsx watch on :4000
npm test                      # Vitest + app.inject (in-memory DB)
```

## Web

```bash
npm install
npm run dev                   # Vite on :8080
npm run typecheck             # tsc, 0 errors
npm run build                 # typecheck + vite build → dist/  (<15 MB, code-split)
npm test                      # Vitest smoke (apiClient, useAuth)
```

Set `VITE_API_URL` for non-local backends (e.g.
`https://api.lokips.com/api/v1`). A production build missing it fails loudly
rather than silently calling localhost. Security headers ship in
[`vercel.json`](vercel.json).

## iOS

Native SwiftUI app, generated with [XcodeGen](https://github.com/yonaskolb/XcodeGen).

```bash
cd ios
brew install xcodegen
xcodegen                      # generates LokipsiOS.xcodeproj from project.yml
open LokipsiOS.xcodeproj      # then ⌘R
```

Debug points at `http://localhost:4000/api/v1`; Release at
`https://api.lokips.com/api/v1` (see `ios/project.yml`). Fastlane lanes live in
`ios/fastlane/`.

## Deploy

Production runs on a small VPS with Docker Compose: **Caddy** (auto-HTTPS for
`api.lokips.com`, serves `/uploads`) → **backend** → SQLite on a volume, with an
optional **Litestream** S3 backup sidecar.

```bash
cp deploy/.env.production.example deploy/.env.production   # fill in secrets
docker compose -f deploy/docker-compose.prod.yml config    # validate
./deploy/deploy.sh                                         # build + start
./deploy/smoke.sh https://api.lokips.com/api/v1            # verify end-to-end
```

Full instructions (DNS, backups/restore drill, secret rotation, APNs, MSG91 DLT,
Razorpay webhook): [`deploy/RUNBOOK.md`](deploy/RUNBOOK.md).

## Repo layout

```
src/            web app (pages, components, hooks, lib/api adapters)
backend/        Fastify API (routes, migrations, providers, lib, schema.sql)
ios/            native SwiftUI app (project.yml, Features, Services, Stores)
deploy/         docker-compose.prod.yml, Caddyfile, RUNBOOK, smoke.sh
docs/legacy/    historical (pre-revert Supabase) docs — ignore
HARDENING_PROGRESS.md   production-hardening sprint checklist
```
