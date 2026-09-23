# Lokips Backend — API & Operations Reference

This document describes the production backend that lives in [`backend/`](backend/) and powers the React + Vite + TypeScript frontend in this repository.

- **Stack**: Node.js 20 · Fastify 4 · TypeScript 5 (strict) · Zod · `better-sqlite3` · `bcryptjs` · JWT (HS256) · `@fastify/{cors,helmet,jwt,rate-limit,multipart,static}`
- **Port**: `4000` (configurable via `PORT`)
- **Base URL**: `http://localhost:4000/api/v1`
- **Auth**: `Authorization: Bearer <jwt>` (issued by `/auth/signup` and `/auth/login`, 7-day expiry)
- **Health**: `GET /health` → `{ ok: true, version, ts }`
- **Static uploads**: `GET /uploads/<filename>` (served from a mounted volume)

---

## 1. Quick start (Docker)

The only prerequisite is Docker + Docker Compose v2.

```bash
cd backend

# 1. Create a .env file with a 32+ character JWT secret (anything random will do).
cp .env.example .env
# then edit .env so JWT_SECRET is at least 32 characters

# 2. Build and start the container in the background.
docker compose up --build -d

# 3. Verify it's healthy.
curl http://localhost:4000/health
#   → {"ok":true,"version":"1.0.0","ts":...}

# 4. Tail logs (optional).
docker compose logs -f backend

# 5. Stop and clean up. Database and uploads survive.
docker compose down
```

Persistent data lives in `backend/data/lokips.db` (SQLite, WAL mode) and `backend/uploads/`. Both directories are bind-mounted into the container.

### Local dev without Docker

```bash
cd backend
npm install
npm run dev          # tsx-watch on src/server.ts
# or
npm run build && npm start
```

You'll need the same `.env` file. Set `NODE_ENV=development` to get verbose dev logs and `devToken`/`devCode` echoed back from the password-reset and email-verify flows.

---

## 2. Frontend integration (port 8080)

CORS is preconfigured to accept the Vite dev server (`http://localhost:8080` and `http://127.0.0.1:8080`). To override (e.g. for staging/production), set `CORS_ORIGIN` in `backend/.env` to a comma-separated allowlist.

The frontend currently persists state to `localStorage`. To wire it to this backend, swap each `lokips_*` `localStorage.getItem`/`setItem` call for an `axios` request to the corresponding endpoint listed below — `axios` is already in `package.json`. The JSON shapes returned here mirror the existing frontend types (`src/lib/index.ts`, `src/hooks/useAuth.ts`, `src/contexts/ReplyContext.tsx`) so no type rewrites are needed.

---

## 3. Endpoint reference

All routes are JSON in/out. Authenticated routes are marked **🔒** (require a valid JWT). Pagination uses an opaque `cursor` query param plus `limit` (default 20, max 100); the response includes `nextCursor: string | null`.

### Auth — `/api/v1/auth`
| Method | Path | Auth | Body / Notes |
|---|---|---|---|
| POST | `/signup` | – | `{ name, username, email, password, type?, interests?[] }` → `{ token, user }` |
| POST | `/login` | – | `{ identifier, password }` (email or username) → `{ token, user }` |
| POST | `/logout` | 🔒 | client drops the token; endpoint exists for symmetry |
| GET  | `/me` | 🔒 | → `{ user }` |
| POST | `/password-reset/request` | – | `{ identifier }` → `{ ok: true }` (token emitted in `devToken` outside production) |
| POST | `/password-reset/confirm` | – | `{ token, password }` |
| POST | `/email-verify/request` | – | `{ email }` (`devCode` outside production) |
| POST | `/email-verify/confirm` | – | `{ email, code }` |
| POST | `/onboarding` | 🔒 | `{ interests[], follow[] }` |

### Users — `/api/v1/users`
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET  | `/search?q=&limit=` | – | username / name search |
| PATCH | `/me` | 🔒 | partial profile update (any of: name, bio, avatar, banner, tagline, industry, companySize, country, city, description, currentRole, professionalCompany, companyLink, website, location, phone, openToWork, isHiring, allowMessages, interests[]) |
| POST | `/me/verify` | 🔒 | mock self-verify (sets `isVerified`, `verifiedAt`) |
| GET  | `/:id/profile-views` | 🔒 | only the user themselves may read |
| GET  | `/:username` | – | public profile lookup; logs a `profile_views` row when an authenticated viewer is different from the target |

### Follows — `/api/v1/follows`, `/users/:id/{followers,following}`
| Method | Path | Auth |
|---|---|---|
| POST | `/follows/:userId` | 🔒 |
| DELETE | `/follows/:userId` | 🔒 |
| GET | `/users/:userId/followers` | – |
| GET | `/users/:userId/following` | – |

### Posts — `/api/v1/posts` & `/api/v1/feed`
| Method | Path | Auth |
|---|---|---|
| POST | `/posts` | 🔒 — `{ content, media[], mediaType?, clubId?, threadId?, parentId?, isThreadHead?, replyPermission? }` |
| GET  | `/posts/:id` | – |
| PATCH | `/posts/:id` | 🔒 — author only |
| DELETE | `/posts/:id` | 🔒 — author only (soft delete) |
| GET | `/feed?cursor=&limit=` | – — global timeline (no club posts) |
| GET | `/feed/following?cursor=&limit=` | 🔒 |
| GET | `/feed/trending?limit=` | – — engagement-weighted last 48 h |
| GET | `/posts/by-user/:userId?cursor=` | – |
| GET | `/posts/by-hashtag/:tag?limit=` | – |
| GET | `/posts/saved?limit=` | 🔒 |

### Replies — `/api/v1/posts/:id/replies` & `/api/v1/replies/:id/...`
| Method | Path | Auth |
|---|---|---|
| GET | `/posts/:id/replies` | – |
| POST | `/posts/:id/replies` | 🔒 — `{ content, parentReplyId?, mentionedUsers? }` (enforces `replyPermission`) |
| POST | `/replies/:id/like` | 🔒 — toggles |
| POST | `/replies/:id/repost` | 🔒 — toggles |
| POST | `/replies/:id/hide` | 🔒 — post author only |

### Interactions — `/api/v1/posts/:id/...`
| Method | Path | Auth |
|---|---|---|
| POST / DELETE | `/posts/:id/like` | 🔒 |
| POST / DELETE | `/posts/:id/save` | 🔒 |
| POST / DELETE | `/posts/:id/repost` | 🔒 |
| POST | `/posts/:id/share` | – (anonymous shares allowed) |
| POST | `/posts/:id/impression` | – |

### Messages — `/api/v1/conversations`
| Method | Path | Auth |
|---|---|---|
| GET | `/conversations` | 🔒 |
| POST | `/conversations` | 🔒 — `{ targetUserId }` (find-or-create; respects `allow_messages`) |
| GET | `/conversations/:id/messages?cursor=` | 🔒 — participant only |
| POST | `/conversations/:id/messages` | 🔒 — `{ body, mediaUrl?, document?, replyTo? }` |
| POST | `/conversations/:id/read` | 🔒 |

### Notifications — `/api/v1/notifications`
| Method | Path | Auth |
|---|---|---|
| GET | `/?filter=all\|interactions\|comments\|follows\|messages` | 🔒 |
| GET | `/unread-count` | 🔒 |
| POST | `/:id/read` | 🔒 |
| POST | `/read-all` | 🔒 |

### Clubs — `/api/v1/clubs`
| Method | Path | Auth |
|---|---|---|
| POST | `/` | 🔒 |
| GET | `/?category=&q=&limit=` | – |
| GET | `/:id` | – (`id` may be the club id or its slug) |
| PATCH | `/:id` | 🔒 — admin only |
| POST | `/:id/join` | 🔒 |
| POST | `/:id/leave` | 🔒 |
| GET | `/:id/members` | – |
| POST | `/:id/members/:userId/approve` | 🔒 — admin only |
| POST | `/:id/members/:userId/admin` | 🔒 — owner only |
| GET | `/:id/posts` | – |
| POST | `/:id/posts/:postId/report` | 🔒 |

### Tools — `/api/v1/tools`
| Method | Path | Auth |
|---|---|---|
| POST | `/` | 🔒 |
| GET | `/?q=&category=&ownerId=&limit=` | – |
| GET | `/:id` | – |
| PATCH | `/:id` | 🔒 — owner only |
| DELETE | `/:id` | 🔒 — owner only |
| POST / DELETE | `/:id/like` | 🔒 |
| POST / DELETE | `/:id/save` | 🔒 |
| POST | `/:id/report` | 🔒 |
| GET | `/:id/comments` | – |
| POST | `/:id/comments` | 🔒 |
| POST | `/:id/collaborate` | 🔒 |
| POST | `/:id/collaborate/:requestId/accept` | 🔒 — owner only |

### Web Network media analysis — `/api/v1/web-network`
Not built yet — this is the contract the web client already calls
(`src/lib/api/mediaAnalysis.ts`). Pipeline: upload → Grok 4.3 media analysis →
GPT-4o-mini insight → tool match → 24 h auto-delete.

| Method | Path | Auth |
|---|---|---|
| POST | `/web-network/upload-media` | 🔒 — multipart `file` → `{ mediaUrl, expiresAt }`; bucket auto-deletes after 24 h |
| POST | `/web-network/analyze-media` | 🔒 — `{ mediaUrl, mediaType: 'image'\|'video', userQuery? }` |

`analyze-media` returns `{ success, aiInsight, difficultyRealityCheck?,
guidance: [{ step, phase?, title, description, category? }], tools: [{ id, name,
category, tier?, description?, logo_url?, website?, matchReason? }],
beginnerFriendlyStartingPoint?, usageRemaining: { videos, images } }`.

The caller is identified by the JWT — the client deliberately does **not** send a
`userId`. Monthly limits (free 5/10, portfolio 15/50, bureaucrat 50/200) are
enforced server-side; over-limit must return **403** with a user-safe `message`
(the web UI shows it verbatim with an Upgrade button). Unanalysable content must
return **400**. Client already rejects >5 MB images, >25 MB / >60 s videos and
non JPG/PNG/WebP / MP4/MOV files before uploading, but the server must re-check.

### Jobs — `/api/v1/jobs`
| Method | Path | Auth |
|---|---|---|
| POST | `/jobs` | 🔒 |
| GET | `/jobs?q=&mode=&type=&publisherId=&limit=` | – |
| GET | `/jobs/:id` | – |
| PATCH | `/jobs/:id` | 🔒 — publisher only |
| DELETE | `/jobs/:id` | 🔒 — publisher only |
| POST | `/jobs/:id/promote` | 🔒 — consumes 1 hot-job credit |
| GET | `/me/job-credits` | 🔒 |
| POST | `/me/job-credits/buy` | 🔒 — `{ kind: 'hot_job'\|'hot_app', quantity }` |

### Companies — `/api/v1/companies`
| Method | Path | Auth |
|---|---|---|
| POST | `/` | 🔒 |
| GET | `/:id` | – |
| PATCH | `/:id` | 🔒 — owner only |

### Ads — `/api/v1/ads`
| Method | Path | Auth |
|---|---|---|
| POST | `/campaigns` | 🔒 |
| GET | `/campaigns` | 🔒 — caller's campaigns |
| PATCH | `/campaigns/:id` | 🔒 — owner only |
| POST | `/events` | – — batch impression/click ingest |
| GET | `/campaigns/:id/summary` | 🔒 — owner only — `{ impressions, clicks, ctr }` |

### Analytics — `/api/v1/analytics`
| Method | Path | Auth |
|---|---|---|
| GET | `/dashboard` | 🔒 |
| GET | `/revenue` | 🔒 |

### Premium — `/api/v1/premium`
| Method | Path | Auth |
|---|---|---|
| GET | `/me` | 🔒 |
| POST | `/subscribe` | 🔒 — `{ tier: 'portfolio'\|'bureaucrat' }` |
| POST | `/cancel` | 🔒 |

### Support — `/api/v1/support`
| Method | Path | Auth |
|---|---|---|
| POST | `/tickets` | optional |
| GET | `/tickets/me` | 🔒 |
| POST | `/callback` | optional |

### Innovation — `/api/v1/innovation`
| Method | Path | Auth |
|---|---|---|
| POST | `/ideas` | 🔒 |
| GET | `/ideas?q=&limit=` | – |
| POST | `/ideas/:id/save` | 🔒 — toggles |

### Uploads — `/api/v1/uploads`
| Method | Path | Auth |
|---|---|---|
| POST | `/` | 🔒 — `multipart/form-data` (single file ≤ 10 MB) → `{ url, filename, mimeType }` |

Allowed extensions: `.png .jpg .jpeg .gif .webp .svg .mp4 .webm .mov .pdf .txt .md .csv`.

### Search — `/api/v1/search`
| Method | Path | Auth |
|---|---|---|
| GET | `/?q=&type=all\|users\|posts\|tools\|hashtags\|clubs\|jobs&limit=` | – |

---

## 4. Database schema

SQLite, foreign keys ON, WAL mode. Full DDL: [`backend/src/schema.sql`](backend/src/schema.sql).

| Table | Purpose |
|---|---|
| `users` | accounts (individual / company / club) and profile fields |
| `user_interests` | per-user interest tags from onboarding |
| `email_verifications`, `password_resets` | one-time codes / tokens |
| `follows` | directed (follower → followed) edges |
| `posts` | feed posts (also the table that holds club posts via `club_id`) |
| `post_likes`, `post_saves`, `post_reposts`, `post_shares`, `post_impressions` | engagement |
| `replies`, `reply_likes`, `reply_reposts` | nested comments |
| `conversations`, `conversation_participants`, `messages` | DMs |
| `notifications` | per-user notification feed |
| `clubs`, `club_members`, `club_tags`, `club_post_reports` | clubs |
| `tools`, `tool_tags`, `tool_likes`, `tool_saves`, `tool_comments`, `tool_reports`, `tool_collaboration_requests` | AI tool listings |
| `jobs`, `job_credits` | work board + hot-job/app credit ledger |
| `companies` | company profiles |
| `ad_campaigns`, `ad_events` | promoted content + impression/click logs |
| `support_tickets`, `support_callbacks` | help centre |
| `innovation_ideas`, `innovation_saves` | ideas board |
| `profile_views` | who viewed a profile |
| `payouts`, `banking_details` | finance office |
| `schema_version` | migration sentinel |

Indexes are declared on every foreign key plus the hot read paths: `posts(created_at DESC)`, `posts(user_id, created_at DESC)`, `messages(conversation_id, created_at)`, `notifications(user_id, is_read, created_at DESC)`, `ad_events(campaign_id, ts)`, `profile_views(viewed_id, ts DESC)`.

---

## 5. Bulletproof guarantees

| Constraint | Implementation |
|---|---|
| **Strict validation** | Every route parses `body` / `query` / `params` through a Zod schema via [`src/lib/validate.ts`](backend/src/lib/validate.ts). Failures throw `AppError(400)` with a `details: [{path,message}]` array — no route reads raw `req.body`. |
| **Global error handler** | [`src/server.ts`](backend/src/server.ts) `setErrorHandler` maps `AppError` → its status, `ZodError` → 400, anything else with `statusCode<500` → that code, otherwise a generic 500 `{ error:'InternalServerError', requestId }`. Stack traces only land in `pino` logs, never in responses. `unhandledRejection` and `uncaughtException` are logged but never crash the process. |
| **CORS** | `@fastify/cors` allowlists only the configured origins (defaults to the Vite dev server on `:8080`); rejects anything else. `credentials: true`. |
| **Security headers** | `@fastify/helmet` (CSP off because we serve no HTML). |
| **Rate limiting** | `@fastify/rate-limit` global `200 req/min/IP`; `/auth/signup`, `/auth/login`, `/auth/password-reset/request`, `/auth/email-verify/request` are tightened to `5–10 req/min`. |
| **SQL injection** | Every query uses `db.prepare(...).run/get/all(?, ?)` parameterised statements. Zero string interpolation into SQL anywhere. |
| **Password storage** | `bcryptjs` with 12 rounds; passwords never echoed back. |
| **JWT secrets** | Server refuses to boot if `JWT_SECRET` is missing or under 32 chars (validated by Zod in [`src/env.ts`](backend/src/env.ts)). |
| **Body limits** | 12 MB JSON limit; multipart per-file limit 10 MB; max 4 files per request. |
| **State management** | `getDb()` (in [`src/db.ts`](backend/src/db.ts)) opens the DB lazily, sets `journal_mode=WAL`, `foreign_keys=ON`, `synchronous=NORMAL`, then runs `migrate()`. Every `CREATE TABLE` and `CREATE INDEX` is `IF NOT EXISTS`, so the first boot creates the schema and subsequent boots are no-ops. |

---

## 6. Environment variables

| Var | Default | Purpose |
|---|---|---|
| `JWT_SECRET` | – (required, ≥32 chars) | HS256 signing key |
| `CORS_ORIGIN` | `http://localhost:8080,http://127.0.0.1:8080` | comma-separated allowlist |
| `PORT` | `4000` | listen port |
| `HOST` | `0.0.0.0` | listen address |
| `NODE_ENV` | `production` | `development` enables verbose logs and dev tokens |
| `DB_PATH` | `./data/lokips.db` (`/app/data/lokips.db` in Docker) | SQLite file path |
| `UPLOAD_DIR` | `./uploads` (`/app/uploads` in Docker) | static-file root |

---

## 7. Project layout

```
backend/
├── Dockerfile               # multi-stage build, non-root, tini, wget healthcheck
├── docker-compose.yml       # 1 service, 2 volumes, healthcheck, restart policy
├── package.json             # npm scripts: dev / build / start / test
├── tsconfig.json
├── .env.example
├── data/                    # ← persisted SQLite (volume mount)
├── uploads/                 # ← persisted uploads (volume mount)
└── src/
    ├── server.ts            # bootstrap: helmet, cors, jwt, rate-limit, multipart, static, error handler, route mount
    ├── db.ts                # better-sqlite3 singleton + migrate()
    ├── schema.sql           # all CREATE TABLE / CREATE INDEX (idempotent)
    ├── env.ts               # Zod-validated process.env
    ├── auth/                # bcrypt + JWT helpers + middleware
    ├── lib/                 # errors, paginate, validate, serializers
    └── routes/              # 19 route modules (auth, users, follows, posts, replies,
                             #   interactions, messages, notifications, clubs, tools,
                             #   jobs, companies, ads, analytics, premium, support,
                             #   innovation, uploads, search)
```

---

## 8. Smoke-test the running container

```bash
# After `docker compose up -d`:

# 1) Signup
TOKEN=$(curl -s -X POST http://localhost:4000/api/v1/auth/signup \
  -H 'content-type: application/json' \
  -d '{"name":"Demo","username":"demo","email":"demo@example.io","password":"password123"}' \
  | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')

# 2) Create a post
curl -s -X POST http://localhost:4000/api/v1/posts \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"content":"hello #world from the backend"}'

# 3) Read the public feed
curl -s http://localhost:4000/api/v1/feed | head

# 4) Verify state survives a restart
docker compose down && docker compose up -d
curl -s -X POST http://localhost:4000/api/v1/auth/login \
  -H 'content-type: application/json' \
  -d '{"identifier":"demo","password":"password123"}'
```

---

# Production-hardening additions

## Migrations
Schema changes go through `backend/src/migrations/` (numbered, idempotent, gated
by `schema_version`). Both `getDb()` and `openMemoryDb()` apply schema.sql
(v1 baseline) + migrations. v2 `sessions`, v3 encrypt banking PII, v4 post
denormalized counts + triggers, v5 `post_hashtags`, v6 grandfather email-verified,
v7 unique verified phone, v8 `phone_otps`, v9 password-reset code, v10 `orders` +
`payment_events`, v11 `tool_versions`, v12 `fund_listings`, v13 `service_bookings`.

## New / changed endpoints
- **Auth/sessions:** `POST /auth/logout` now revokes the session (JWT embeds
  `sid`); `POST /auth/logout-all`; `POST /auth/phone-verify/{request,confirm}`
  (rate-limited); `POST /auth/password-reset/confirm-code` (6-digit code path).
  Signup creates **unverified** users. Email/phone verify send via providers;
  non-prod returns `devCode`/`devToken`.
- **Payments:** `POST /payments/orders`, `GET /payments/orders/:id`,
  `POST /payments/webhook` (Razorpay HMAC-verified, idempotent). Entitlements
  (`/premium/subscribe`, `/me/job-credits/buy`, ads activation, paid services)
  are granted only on a **paid** order. Amounts are computed server-side.
- **Tools:** `POST /tools/:id/collaborate/:requestId/reject`; tool versions
  `GET/POST /tools/:id/versions`, `POST /tools/:id/versions/:versionId/{approve,reject}`.
  `GET /tools?ownerId=` returns drafts only to the owner.
- **Funding:** `/funding` CRUD + `POST /funding/:id/interest` (opens a DM).
- **Services:** `POST /services/bookings`, `GET /services/bookings/me` (paid →
  order pipeline; ₹0 → completes immediately).
- **Payouts:** `GET /payouts/banking` returns masked data only — never the full
  account number; PAN masked.

## Environment variables
Required in production (boot refuses otherwise): `JWT_SECRET`, `BANKING_ENC_KEY`
(both ≥32 chars). Feature-gated (required only when their flag is on):
`PAYMENTS_ENABLED` + `RAZORPAY_KEY_ID/KEY_SECRET/WEBHOOK_SECRET`; `SMS_ENABLED` +
`MSG91_AUTH_KEY/SENDER_ID/DLT_TEMPLATE_ID`; `EMAIL_ENABLED` + `RESEND_API_KEY` +
`EMAIL_FROM`. Also `CORS_ORIGIN`, `APP_BASE_URL`, `APNS_*`, `LITESTREAM_*`. Full
list with comments: `backend/.env.example` and `deploy/.env.production.example`.

See [`deploy/RUNBOOK.md`](deploy/RUNBOOK.md) for the production stack.
