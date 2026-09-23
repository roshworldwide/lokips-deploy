# MISSION: Lokips Production Hardening Sprint

You are working in the Lokips monorepo. Lokips is a creator-economy super-app (X-style social + clubs + tools marketplace + jobs + ads + premium/payouts) with three surfaces:

- **Web**: React 18 + Vite + TS + Tailwind v4 + shadcn, HashRouter, in `src/`. Talks to the backend via `src/lib/apiClient.ts` (axios, JWT in localStorage) and 16 typed modules in `src/lib/api/`.
- **Backend**: Fastify 4 + better-sqlite3 (WAL) + Zod + JWT(HS256, 7d) in `backend/`. 21 route modules in `backend/src/routes/`, schema in `backend/src/schema.sql` (38 tables, idempotent), serializers in `backend/src/lib/serializers.ts`. Port 4000, prefix `/api/v1`. Docker + compose already exist.
- **iOS**: currently an UNCOMMITTED WKWebView wrapper (4 files in `ios/LokipsiOS/App/`). The REAL native SwiftUI app (~125 files, feature-parity, tests, Fastlane, CI) exists at commit `9cf6128` ("Make the iOS app actually shippable") and has been deleted in the working tree but NOT committed as deleted.

**IMPORTANT GROUND TRUTH**: `README.md`, `PROJECT_OVERVIEW.md`, `QUICK_START.md` falsely describe a Supabase architecture. Supabase was migrated to and reverted (`7baae2d`). Ignore those docs; trust `BACKEND-DOCS.md` and the code.

The frontend domain `lokips.com` is already live (Vercel-style static deploy). `api.lokips.com` does NOT serve anything yet — the production backend does not exist. The committed `dist/` has `http://localhost:4000/api/v1` baked in.

---

## MISSION OBJECTIVE

Take Lokips from "deployable demo" to "production-ready" across backend, web, and iOS — WITHOUT breaking any existing API contract or rewriting working features. At the end, every success criterion below must pass.

### Success criteria (verify each before declaring done)

1. `npx tsc --noEmit -p tsconfig.app.json` → **0 errors** (currently 13).
2. `npm run build` succeeds AND build output (excluding fonts) is **< 15 MB** (currently 131 MB) AND the main JS chunk is code-split (no single 2.4 MB chunk).
3. `cd backend && npm test` → green suite covering auth, posts/feed, interactions, payments, OTP, sessions/revocation (currently 0 tests).
4. Backend boots with `NODE_ENV=production` and: refuses to start without all required secrets; returns NO `devToken`/`devCode` fields; never returns a full bank account number from any endpoint.
5. `grep -rn "123123" src backend/src` → no mock-OTP acceptance paths remain (dev fallback allowed ONLY behind `NODE_ENV !== 'production'` server-side).
6. Logout actually revokes the session server-side (a captured JWT stops working).
7. A complete, documented deploy stack exists: `docker-compose.prod.yml` + Caddy (auto-HTTPS for api.lokips.com) + Litestream backup sidecar + `deploy/RUNBOOK.md`, testable locally via `docker compose -f docker-compose.prod.yml config`.
8. Payments (Razorpay), SMS OTP (MSG91), and email (Resend) are integrated behind provider interfaces with sandbox/dev modes; all money-touching endpoints require verified payment before granting entitlements.
9. The 5 localStorage-only features are backend-wired (see Phase 4 inventory).
10. The native iOS app from `9cf6128` is restored, builds via `xcodegen` spec, points Release at `https://api.lokips.com/api/v1`, and the Fastlane/CI pipeline references targets that actually exist.
11. `README.md` rewritten to describe the real architecture; stale docs deleted or marked legacy.

### Non-negotiables

- **DESIGN FREEZE — iOS and web.** Do NOT change the visual design of the iOS app (or any web page): no layout changes, no color/typography/spacing changes, no navigation restructuring, no new screens beyond what a wired feature strictly requires, no re-theming. The restored native app's existing design IS the design. Hardening, wiring, and native feel only. Any change a user would *see* (beyond standard OS behaviors like pull-to-refresh) requires the owner's explicit approval first.
- **Never commit secrets.** All keys via env vars; update `.env.example` files for every new var.
- **Do not change existing API response shapes** consumed by `src/lib/api/*` adapters — extend, don't break. The native iOS app (restored in Phase 6) consumes the same endpoints.
- All schema changes go through a real migration mechanism (Phase 2), not silent edits to `schema.sql` semantics. Migrations must be idempotent and safe on the existing `backend/data/lokips.db`.
- Commit at the end of every phase with a descriptive message. Never force-push. Ask before any destructive git operation beyond what Phase 0 specifies.
- If a step is ambiguous, prefer the smallest change that satisfies the success criterion.

---

## PHASE 0 — Checkpoint the repo (do this FIRST, carefully)

The working tree has ~35 modified, ~122 deleted, ~11 untracked files. The deletions are the entire native iOS app; the untracked files are the WKWebView wrapper.

1. `git add -A && git commit` everything as-is on a new branch `ios-webview-wrapper` (message: "Archive WKWebView wrapper iOS shell + May 29 web/backend changes"). This preserves the wrapper forever.
2. Create working branch `production-hardening` from that commit.
3. On `production-hardening`, restore the native iOS app: `git checkout 9cf6128 -- ios/` then delete the wrapper-only files that conflict (`ios/LokipsiOS/App/WebView.swift`, `BundledWebSchemeHandler.swift`, the bundled `ios/LokipsiOS/Web/` folder) so the tree matches the native app layout from `9cf6128`, BUT keep any wrapper-era icon/asset improvements if they don't conflict. Commit: "Restore native SwiftUI iOS app from 9cf6128".
4. Note: `temp_replace.txt`, `temp_tabs.txt`, and committed `dist/` should be deleted and `.gitignore`d (`dist/`, `*.log`, `backend/data/`, `backend/uploads/`).

## PHASE 1 — Correctness: make typecheck real and fix the 13 errors

1. Fix these exact errors (run `npx tsc --noEmit -p tsconfig.app.json` to confirm the list):
   - `src/lib/api/jobs.ts:100` and `src/lib/api/tools.ts:96` — query-param typing (`JobListQuery`/`ToolListQuery` not assignable to `Record<string, string|number>`).
   - `src/lib/apiClient.ts:85` — Axios headers typing.
   - `src/pages/AdsOffice.tsx` — 10 errors (lines ~1080–1123, 1288–1289): the campaigns list renders properties that don't exist on `ApiCampaign` (`totalCost`, `duration`, `durationUnit`, `selectedContent`) and references undefined names (`isBoost`, `currentUser`). `Cannot find name 'currentUser'` is a guaranteed runtime ReferenceError. Fix by deriving display values from the real `ApiCampaign` shape (`amount`, `durationDays`, `contentId`, `status`, `billing`) and the `useAuth()` user. Verify the campaigns dashboard renders with a created campaign.
2. Add `"typecheck": "tsc --noEmit -p tsconfig.app.json"` to root scripts and chain it into `"build": "npm run typecheck && vite build"`.
3. In `vite.config.ts` add `esbuild: { drop: ['console', 'debugger'] }` for production builds (there are 367 console statements).
4. Fail loudly on missing prod API URL: in `src/lib/apiClient.ts`, if `import.meta.env.PROD && !import.meta.env.VITE_API_URL`, `console.error` + visible toast/banner rather than silently calling localhost.

## PHASE 2 — Backend productionization (security + data integrity)

Work in `backend/`. Keep SQLite for launch; create `backend/src/migrations/` with a tiny ordered-migration runner (use the existing `schema_version` table; each migration = numbered SQL file + idempotent guard). All new tables below are migrations.

1. **Sessions / token revocation**: new table `sessions (id TEXT PK, user_id, created_at, last_seen_at, revoked_at, user_agent)`. Embed `sid` in the JWT payload. `requireUser` (in `backend/src/auth/middleware.ts`) additionally checks the session row is not revoked (prepare+cache the statement; this is hot-path). `POST /auth/logout` revokes. Add `POST /auth/logout-all`. Existing tokens without `sid` are treated as invalid after deploy (acceptable: 7-day max age; document in runbook).
2. **Banking PII**: encrypt `banking_details.account_number` (and `pan`) at rest with AES-256-GCM using `BANKING_ENC_KEY` env (32 bytes, required in production). Migration encrypts existing rows. `GET /payouts/banking` (in `payouts.routes.ts`) must return ONLY masked data (`accountLast4`, masked PAN) — currently it returns the full account number; fix that. Full number is write-only.
3. **Real email verification**: signup currently sets `email_verified=1` immediately (`auth.routes.ts` INSERT). Change: signup creates unverified users and triggers the email-verify flow; add migration marking all existing users verified. Frontend `src/components/EmailVerification.tsx` currently accepts hardcoded `123123` (lines ~94–116) — rewire it to call `requestEmailVerify`/`confirmEmailVerify` from `src/lib/api/auth.ts` for real.
4. **Real phone OTP**: new endpoints `POST /auth/phone-verify/request` + `/confirm` (rate-limited 3/min) using the SMS provider interface from Phase 3; store `phone` with a UNIQUE partial constraint on verified phones. Rewire `src/components/PhoneVerification.tsx` (currently hardcodes OTP `123123` and verifies via `updateProfile`) to the new endpoints. Keep the dev-mode fixed code working when `NODE_ENV=development` (server-side only).
5. **Remove mock self-verification**: `POST /users/me/verify` currently lets anyone grant themselves a verified badge. Gate it: only allowed when the account has a paid tier (or remove the frontend button + endpoint; pick one and be consistent).
6. **Feed performance**: add `likes_count, reposts_count, replies_count, shares_count, impressions_count` columns to `posts`, maintained by SQLite triggers on the engagement tables; rewrite `loadCounts` in `posts.routes.ts` to read them (keep function signature). Add `post_hashtags (post_id, tag)` table populated on create/update; rewrite `/posts/by-hashtag/:tag` and search hashtag mode to use it instead of `hashtags_json LIKE`.
7. **Abuse hardening**: per-route rate limits on `/posts/:id/impression`, `/posts/:id/share`, `/ads/events` (e.g., 60/min/IP); cap `profile_views` inserts to one per viewer/viewed per hour (INSERT ... WHERE NOT EXISTS recent row).
8. **CORS**: production allowlist from env must include `https://lokips.com`, `https://www.lokips.com` (native iOS uses URLSession — no CORS needed).
9. Helmet stays; add a comment explaining CSP-off rationale. Web CSP is delivered by hosting (Phase 5).

## PHASE 3 — Real money + real messaging rails (provider interfaces)

Create `backend/src/providers/` with three interfaces, each with a `dev` (logs/fixed codes, default) and a real implementation selected by env:

1. **Payments — Razorpay** (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `PAYMENTS_ENABLED`):
   - New tables: `orders (id, user_id, kind, ref_json, amount_inr, currency, provider, provider_order_id, status: created|paid|failed|refunded, created_at, paid_at)` + `payment_events` (webhook log).
   - Endpoints: `POST /payments/orders` (creates Razorpay order for a purchase kind), `POST /payments/webhook` (signature-verified; idempotent), `GET /payments/orders/:id`.
   - Wire entitlements to PAID orders only — these currently grant for free:
     a. `POST /premium/subscribe` (tiers: portfolio ₹499/mo, bureaucrat ₹999/mo; company ₹7,000/₹12,000 — read the UI in `src/pages/Premium.tsx` for exact yearly pricing) → becomes order → webhook flips `subscription_tier`.
     b. `POST /me/job-credits/buy` (hot job ₹499, hot app ₹199 — constants already in `jobs.routes.ts`) → order-gated.
     c. Ads campaign activation (`ads.routes.ts`): campaigns are created `draft` and only become `active` when their order is paid.
   - Frontend: integrate Razorpay Checkout (script include + thin wrapper in `src/lib/payments.ts`) into Premium, Work (credits), AdsOffice. With `PAYMENTS_ENABLED=false` (dev), the order auto-marks paid so flows remain testable.
2. **SMS — MSG91** (`MSG91_AUTH_KEY`, sender/DLT vars): used by phone OTP. Document DLT registration as a deploy prerequisite in the runbook.
3. **Email — Resend** (`RESEND_API_KEY`, `EMAIL_FROM`): email verification codes + password reset links (`/auth/password-reset/*` currently only returns devToken). Plain, clean HTML templates.

## PHASE 4 — Migrate localStorage-only features to the backend

These features look wired but silently persist only to the browser. Migrate each; preserve UX. Where backend routes already exist, USE them.

1. **Tool publishing** (biggest one): `src/pages/Publish.tsx` writes to `lokips_user_tools`/`lokips_offline_tools` localStorage instead of calling `createTool` (`POST /tools` exists and works, including `isPublished` for live-vs-offline). Rewire Publish, `src/pages/EditTool.tsx` (currently localStorage-only), and `src/pages/ManageProjects.tsx` to the tools API (`fetchTools({ownerId})`, `updateTool`, `deleteTool`). Marketplace already reads from the API via `RefreshContext` — after this, published tools finally appear for OTHER users.
2. **Tool collaboration + version updates**: `ManageProjects.tsx` and `ToolDetail.tsx` manage collab requests/approvals/version uploads in localStorage. Backend already has `POST /tools/:id/collaborate` + accept; ADD reject endpoint + a `tool_versions` table (id, tool_id, uploader_id, version, notes, file_url, status pending|approved|rejected) with endpoints, and wire the existing UI. File uploads go through existing `POST /uploads`.
3. **Innovation**: `src/pages/Innovation.tsx` uses `lokips_innovation_ideas` localStorage although `/innovation/ideas` routes exist and work. Rewire (list/create/save-toggle).
4. **Finance Office**: `src/pages/FinanceOffice.tsx` funding listings are localStorage (`lokips_fund_listings`). Add `fund_listings` table + CRUD routes (`/funding`), mirroring the page's existing field set, plus an interest/contact action that opens a conversation via existing messages API. Wire the page.
5. **Services**: `src/pages/Services.tsx` bookings/forms go to localStorage. Add `service_bookings` table (id, user_id, service_id, form_json, amount_inr, order_id, status) + `POST /services/bookings`, `GET /services/bookings/me`. Paid services flow through the Phase 3 order pipeline; ₹0 services (incorporation) just create a booking. Wire all 10 service forms.
6. Leave purely-cosmetic localStorage (theme, muted words, dismissed banners) alone.

## PHASE 5 — Web production polish

1. **Evict the 128 MB**: `public/images/` ships ~270 raw screenshots/WhatsApp photos into every build, referenced only by demo data via `src/assets/images.ts` (used by ClubDetail, Home, Marketplace, Profile, ToolDetail). Replace with at most ~10 compressed WebP samples (<150 KB each) under `public/demo/`; update `images.ts`; delete the rest. Build output must drop below 15 MB.
2. **Code-split**: convert page imports in `src/App.tsx` to `React.lazy` + Suspense (at minimum: Services, Work, AdsOffice, EnhancedDashboard, RevenueAnalytics, FinanceOffice, ToolDetail, ClubAdminDashboard).
3. **Security headers**: add `vercel.json` (or equivalent for the current host) with CSP (allow self + api.lokips.com + Razorpay checkout domains), HSTS, X-Frame-Options, Referrer-Policy.
4. **AuthGuard cleanup**: `src/App.tsx` AuthGuard/ProtectedRoute read `lokips_current_user` from localStorage directly, racing `useAuth`. Make them consume `useAuth()` as the single source of truth.
5. Delete dead code: `src/contexts/FeedAlgorithmContext.tsx`, `src/contexts/SimpleFeedContext.tsx` (verify zero imports first), `src/lib/followSystem.ts`, `src/lib/trendingAnalyzer.ts` stubs if unused. Do NOT refactor the live contexts in this sprint.
6. Keep HashRouter for now (document as known SEO limitation; switching to BrowserRouter is out of scope).

## PHASE 6 — Native iOS app: Instagram-grade FEEL, zero design changes

The restored native app (SwiftUI, iOS 17, actor HTTPClient, Keychain JWT, 5 @Observable stores, 19 feature areas, XcodeGen `project.yml`, Fastlane) is the base. The owner's bar: "feels like Instagram's native app" — **but the visual design is frozen** (see Non-negotiables). Everything in this phase must preserve the app's existing screens, layouts, colors, and navigation exactly as they are.

1. Verify `cd ios && xcodegen` spec is internally consistent (sources, SPM packages: Nuke, KeychainAccess, swift-collections; test target exists). Fix `fastlane/Fastfile` + `.github/workflows/ios.yml` so referenced schemes/targets exist. (You may not be able to run xcodebuild in this environment — make the spec and code review rigorous, and provide exact local verification commands for the owner.)
2. Confirm Release `API_BASE_URL = https://api.lokips.com/api/v1` and Debug = localhost (already in project.yml from 9cf6128).
3. Wire the Phase 2/3 contract changes into the iOS services: session-based logout, new phone/email OTP endpoints, Razorpay (use checkout inside SFSafariViewController or order-status polling — choose simplest robust path), and any response fields added.
4. Native-feel polish pass — invisible or standard-OS-behavior items ONLY, applied within the existing design:
   - Haptics on like/repost/follow (UIImpactFeedbackGenerator) — no visual change.
   - Nuke image prefetching for next-page feed media; smooth 60/120Hz scrolling (fix any main-thread decode/layout stalls) — no visual change.
   - Pull-to-refresh on every list that lacks it (standard `.refreshable`) — standard OS control, allowed.
   - Verify (do not alter) dark mode, app icon, and launch screen render correctly.
   - The following are EXPLICITLY DEFERRED because they add visible elements: double-tap-to-like heart animation, skeleton shimmer loaders, new full-screen media viewer. List them in `HARDENING_PROGRESS.md` under "Proposed visible polish — awaiting owner approval" instead of implementing.
5. Push: APNs end-to-end — app registers token to existing `POST /devices/register`; backend `lib/pushNotify.ts` already sends when `APNS_*` env set; add `apn` package install note + runbook steps. Tapping a push routes to the right screen (router exists in MainTabView from 9cf6128).
6. Keep `PrivacyInfo.xcprivacy`, usage strings, strict ATS (already good).

## PHASE 7 — Tests + CI

1. **Backend (priority)**: Vitest + light HTTP injection (`app.inject` from Fastify) against `openMemoryDb()` (already exists in `db.ts` — you'll need to thread a test DB through `getDb`, e.g., env-switched path or DI). Cover: signup/login/me, session revocation on logout, post create→feed→like→counts, reply permissions (all 4 modes), payments order→webhook→entitlement (mock provider), OTP request/confirm, banking masking, rate-limit headers present.
2. **Web**: Vitest + RTL smoke tests for `apiClient` error envelope, `useAuth` hydrate dedupe, and one feed render with mocked API.
3. **CI**: `.github/workflows/ci.yml` running backend tests + web typecheck/build on push/PR; fix `ios.yml` per Phase 6.
4. Extend `stress-test.sh` into `deploy/smoke.sh`: signup → post → feed → like → reply → logout → confirm revoked token fails, runnable against any base URL.

## PHASE 8 — Deployment artifacts + docs

Recommended target (encode as default, with rationale in runbook): **a small VPS (Hetzner CX22 / DigitalOcean) running Docker Compose**, because the repo already has a working Dockerfile/compose, SQLite needs a single persistent node, and it's the cheapest path to `api.lokips.com`. Note alternatives (Fly.io/Railway with volume) in one paragraph; design nothing that precludes the later Postgres move.

1. `deploy/docker-compose.prod.yml`: backend (existing Dockerfile, prod env), Caddy (reverse proxy, auto-TLS for `api.lokips.com`, serves `/uploads` with sane cache headers, gzip), Litestream sidecar replicating `lokips.db` to S3-compatible storage (env-gated; off if no creds). Healthchecks + restart policies.
2. `deploy/Caddyfile`, `deploy/.env.production.example` (every required var with comments: JWT_SECRET, BANKING_ENC_KEY, CORS_ORIGIN, RAZORPAY_*, MSG91_*, RESEND_*, APNS_*, LITESTREAM_*), `deploy/deploy.sh` (rsync/ssh or git-pull based; idempotent).
3. `deploy/RUNBOOK.md`: DNS steps (A record api.lokips.com), first boot, seeding policy (do NOT seed prod), backup/restore drill, log access, JWT/secret rotation, APNs key setup, MSG91 DLT registration, Razorpay webhook URL + secret setup, "what to do when disk fills."
4. Frontend deploy doc: set `VITE_API_URL=https://api.lokips.com/api/v1` in the host's env, redeploy, verify with `deploy/smoke.sh`.
5. Rewrite `README.md` (real architecture, real quickstart for all three surfaces); delete or move stale Supabase docs to `docs/legacy/`; update `BACKEND-DOCS.md` with new endpoints/tables/envs.

---

## Execution notes

- Work phase by phase in order; phases 1–2 unlock everything else. After each phase: run the relevant verification (typecheck/build/tests), then commit.
- Backend currently has a seeded dev DB at `backend/data/lokips.db` (~1.5 MB) — migrations must not corrupt it; test against a copy first.
- When you touch a frontend page, do the minimal rewiring — do NOT redesign UI or refactor the god-files (Services.tsx 3,430 lines etc.) in this sprint.
- Maintain a `HARDENING_PROGRESS.md` checklist at repo root, updated as you complete items, including anything you consciously deferred with a one-line reason.
- Out of scope (do not do): Postgres migration, BrowserRouter/SEO, moderation/admin app, feed ranking algorithm, Android, web push (VAPID), i18n, context-architecture refactor.

Begin with Phase 0. Before destructive steps in Phase 0 step 3, show me the file list you intend to restore/delete and proceed after my confirmation.
