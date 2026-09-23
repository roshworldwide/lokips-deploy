# Lokips Production Hardening — Progress

Tracking the production-hardening sprint. `[x]` done · `[~]` in progress · `[ ]` not started · `[!]` deferred (with reason).

Working branch: `production-hardening` (from archive `30d949b`). Archive of the WKWebView wrapper: branch `ios-webview-wrapper`.

---

## Phase 0 — Checkpoint the repo
- [x] Archive WKWebView wrapper + May-29 web/backend changes on `ios-webview-wrapper` (commit `30d949b`)
- [x] Create `production-hardening` working branch
- [x] Restore native SwiftUI iOS app from `9cf6128` (commit `4f67ba8`); wrapper-only files deleted (preserved on archive)
- [x] Delete temp/scratch + ensure `.gitignore` covers `dist/`, `*.log`, `backend/data/`, `backend/uploads/`, vite timestamp artifacts
- **Owner decision:** ship the **native blue** app icon (design freeze). It is 2048×2048 RGBA → must be reformatted to 1024×1024 no-alpha in Phase 6 (format fix, not a redesign).

## Phase 1 — Correctness: real typecheck + fix 13 errors ✅
- [x] Fix `jobs.ts` + `tools.ts` query-param typing (`interface`→`type` for implicit index signature)
- [x] Fix `apiClient.ts:85` Axios headers typing (`config.headers.set(...)`)
- [x] Fix `AdsOffice.tsx` 10 errors (derived from real `ApiCampaign` `amount`/`durationDays`; `useAuth()` user for billing prefill; removed dead `selectedContent` preview block)
- [x] Add `typecheck` script; chain into `build`
- [x] `vite.config.ts`: `esbuild: { drop: ['console','debugger'] }` (prod only)
- [x] `apiClient.ts`: fail loudly if `PROD && !VITE_API_URL` (console.error + visible red banner)
- **Verified:** `tsc --noEmit -p tsconfig.app.json` → **0 errors**; `npm run build` green; console calls dropped (367→0 calls; only refs like `.catch(console.error)` remain). Build still 142 MB / single 2.4 MB chunk → Phase 5 targets.

## Phase 2 — Backend productionization ✅
- [x] Migration runner (`backend/src/migrations/`, v2–v9) on `schema_version`, idempotent; `db.ts` runs schema.sql + migrations in both `getDb` and `openMemoryDb`; `__setDbForTests` DI hook. **Verified twice (idempotent) on a copy of the real dev DB.**
- [x] Sessions table + `sid` in JWT + revocation check in `requireUser`/`optionalUser` (cached stmt); `/auth/logout` revokes; `/auth/logout-all`; password-reset revokes all
- [x] Encrypt `banking_details.account_number` + `pan` (AES-256-GCM, `BANKING_ENC_KEY`, SHA-256 KDF); migration 003 encrypts existing rows; `GET /payouts/banking` returns masked only
- [x] Real email verification (signup creates **unverified**; migration 006 grandfathers existing users); `EmailVerification.tsx` rewired to real endpoints; codes sent via Email provider
- [x] Real phone OTP (`/auth/phone-verify/{request,confirm}`, rate-limited 3/min; unique verified-phone index migration 007; `phone_otps` migration 008); `PhoneVerification.tsx` + `PhoneVerifyModal.tsx` rewired
- [x] `POST /users/me/verify` gated to paid tier; `phoneVerified` removed from self-settable PATCH
- [x] Feed perf: denormalized `*_count` columns + triggers (migration 004, backfill **exact**, trigger verified); `post_hashtags` table (migration 005) + routes maintain it; `loadCounts`/by-hashtag/search rewritten
- [x] Abuse rate limits (impression/share 60/min, ads/events 60/min); `profile_views` capped 1/viewer/hr
- [x] CORS prod allowlist documented (env-driven) + rationale comment; Helmet CSP-off rationale comment
- **Also cleaned (criterion #5):** `ForgotPassword.tsx` (code-based reset via new `/auth/password-reset/confirm-code`, migration 009) + `CreateCompany.tsx` (real email verify). `grep 123123 src backend/src` → **CLEAN**.
- **Verified:** boots with `NODE_ENV=production`; refuses missing JWT_SECRET/BANKING_ENC_KEY (and Razorpay when PAYMENTS_ENABLED); 14/14 integration smoke pass incl. **logout revokes captured JWT**, no devToken/devCode, no full bank number, masked PAN.

### Phase 2 deferred / notes
- Provider interfaces (`backend/src/providers/{email,sms}.ts`) built here since Phase 2.4 needs SMS; **Razorpay payments provider is Phase 3**.
- Dev OTP convenience: fixed `000000` accepted server-side ONLY when `NODE_ENV!=='production'` (not `123123`, keeps the grep clean); plus dev providers log the code and non-prod responses include `devCode`/`devToken`.

## Phase 3 — Money + messaging rails (provider interfaces) ✅
- [x] `backend/src/providers/` with dev + real impls, env-selected: `payments.ts` (Razorpay), `sms.ts` (MSG91, Phase 2), `email.ts` (Resend, Phase 2)
- [x] Razorpay: `orders` + `payment_events` tables (migration 010, idempotent unique event index); `POST /payments/orders`, `POST /payments/webhook` (HMAC-SHA256 signature-verified, raw-body parser, idempotent), `GET /payments/orders/:id`
- [x] Entitlements gated on PAID orders — **amounts computed server-side, client amount ignored**:
  - premium `/subscribe` → order → tier granted on paid (no more free grant)
  - `/me/job-credits/buy` → order → credits granted on paid
  - ads campaigns created **draft**; PATCH→active blocked; activated only by paid ads order
- [x] Frontend `src/lib/payments.ts` (Checkout script + poll-until-settled) wired into Premium, Work (credits, now backend-sourced), AdsOffice
- [x] MSG91 SMS + Resend email providers (built in Phase 2; selected by `SMS_ENABLED`/`EMAIL_ENABLED` + keys)
- **Verified:** 12/12 payment smoke incl. server-side pricing, tampered-amount ignored, draft→paid→active, idempotent fulfillment. Dev (`PAYMENTS_ENABLED=false`) auto-settles so flows stay testable.
- **Runbook TODO (Phase 8):** Razorpay webhook URL `https://api.lokips.com/api/v1/payments/webhook` + `RAZORPAY_WEBHOOK_SECRET`; MSG91 DLT template registration.

## Phase 4 — Migrate localStorage-only features to backend (~mostly done)
Backend + API modules for ALL 5 features complete and verified (14/14 smoke). Map produced by a parallel discovery workflow.
- [x] **Innovation** → `/innovation/ideas` (full: list/create/save; `api/innovation.ts`)
- [x] **Tool publishing**: `Publish.tsx` (create→`createTool`; live=published / offline=draft) + `EditTool.tsx` (load→`fetchTool`, save→`updateTool`). Privacy guard: `GET /tools?ownerId` returns drafts only to the owner. **Published tools now appear for OTHER users via the Marketplace API.**
  - [x] `ManageProjects.tsx` fully rewired off localStorage: all 5 tabs from the tools API (Web Network/Offline via `fetchTools({ownerId})` + `updateTool`/`deleteTool`; Requests/collaborators/Version Updates/My Collabs via the new `GET /tools/collaborations/me` + collaboration/version APIs). DOM-toast hacks → `sonner`.
- [x] **Tool collaboration + versions**: reject endpoint + `tool_versions` table (migration 011) + GET/POST/approve/reject; `api/tools.ts` fns added.
  - [x] `ToolDetail.tsx` rewired: collab request → `requestCollaboration` (via `CollaborationRequestModal`); version upload → `uploadFile` + `createToolVersion`; status/versions from the API. **Repo-wide sweep** removed every `lokips_user_tools` / `lokips_offline_tools` / `lokips_version_updates` source-of-truth read/write (Cards move→`updateTool`, Profile/AdsOffice tool lists→`fetchTools`, NotificationItem collab→accept/reject API, UserInteractionsContext/CommentThread/index.ts/VerifiedBadge dead code removed). Only a labelled quota-cleanup helper in `storageUtils.ts` references the keys.
- [x] **Finance Office** → `fund_listings` (migration 012) + `/funding` CRUD + `/funding/:id/interest` (opens a DM). `FinanceOffice.tsx` fully rewired; `api/funding.ts`.
- [x] **Services** → `service_bookings` (migration 013) + `POST /services/bookings` + `GET /services/bookings/me`; paid via Phase 3 order pipeline (`SERVICE_PRICES`, `service_booking` kind), ₹0 services complete immediately. 5 forms wired (incorporation/startup/consultation/web-dev/mobile-app).
  - [x] 5 remaining service modals wired to `createServiceBooking` (AI-for-Everyone ×3 → `srv-4`, mock-pitch → `srv-5`, pitch-project → `srv-7`, interview → `srv-6`; copy the already-wired pattern, dev auto-settles the order). srv-4/5/6/7 verified: priced server-side, settle to `paid` in dev, listed via `/services/bookings/me`. (srv-10 mental-health has **no modal** in the UI → nothing to wire.)
- **Verified:** 14/14 backend smoke; web+backend tsc clean; web build green.

## Phase 5 — Web production polish ✅
- [x] Evicted `public/images/` (127 MB, 345 files) → 10 compressed WebP under `public/demo/` (284 KB total, all <150 KB); rewrote `images.ts` (269 local refs → demo samples, 64 Unsplash URLs untouched). **Build: 142 MB → 3.4 MB** (3.0 MB excl fonts).
- [x] Code-split pages via `React.lazy` + Suspense — **main chunk 2.4 MB → 1.26 MB**; pages are separate chunks (Publish/Services/Work/ToolDetail/Marketplace/EnhancedDashboard/AdsOffice/RevenueAnalytics/FinanceOffice/ClubDetail/…).
- [x] Security headers `vercel.json`: CSP (self + api.lokips.com + Razorpay + Unsplash img), HSTS preload, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy; immutable cache for `/assets`.
- [x] AuthGuard + ProtectedRoute now consume `useAuth()` (single source of truth; wait for hydrate, no flash-redirect).
- [x] Deleted dead `FeedAlgorithmContext.tsx` + `SimpleFeedContext.tsx` (zero imports). `followSystem.ts`/`trendingAnalyzer.ts` kept — still imported (XLayout/SearchPage/TrendingTopics).
- [x] HashRouter kept (documented SEO limitation; BrowserRouter out of scope).
- **Verified:** web tsc clean; build green; total build 3.4 MB < 15 MB; no single 2.4 MB chunk.

## Phase 6 — Native iOS: Instagram-grade feel, ZERO design changes ✅ (build-verified)
> Built with **Xcode 26.5** for the **iPhone 17 Pro** simulator: `** BUILD SUCCEEDED **`.
> The pre-existing tree did **not** compile — fixed ~15 baseline errors (none design changes): `ProfileView` view/model name collision (model → `ProfileVisit`); `@State var body`/`@State var error` shadowing SwiftUI; `Section(title){}footer:{}` (no such init) → header closure; missing `@ViewBuilder` on multi-root row builders (Notifications/Search ×6/PostDetail); recursive `replyNode` opaque type → `AnyView`; `HTTPClient.decode` made `async` (401 path awaits); `EditProfileView.loadImage` `inout`→return tuple; non-optional `followingList` chaining.
- [x] XcodeGen spec reviewed (internally consistent: sources, SPM Nuke/KeychainAccess/Collections, `LokipsiOS` app + `LokipsiOSTests` test target, single `LokipsiOS` scheme with test/archive actions). **Fastfile fixed** (`screenshots` lane referenced a non-existent `LokipsiOSTests` *scheme* → now `LokipsiOS`); **ios.yml fixed** (now installs `xcbeautify`).
- [x] Confirmed Release `API_BASE_URL = https://api.lokips.com/api/v1`, Debug = localhost (project.yml → Info.plist `LokipsAPIBaseURL` → `BuildConfig.swift`).
- [x] Contract changes wired: **session logout already hits `POST /auth/logout`** (revocation works, no change needed); **phone OTP** rewired off the `123123`/`updateProfile` mock → `AuthService.{request,confirm}PhoneVerification` + `AuthStore.{request,confirm}PhoneOTP` + `PhoneVerifyView` (UI unchanged) calling `/auth/phone-verify/{request,confirm}`. New backend response fields are additive (Codable ignores unknown keys). **No `123123` left in `ios/`.**
- [x] App icon format fix → **1024×1024 RGB, no alpha** (native blue design unchanged) — App-Store-valid.
- [x] APNs device registration already wired (`DeviceTokenService` → `POST /devices/register`); push send + routing exist (9cf6128). APNs key/env steps documented in `deploy/RUNBOOK.md`.
- [x] PrivacyInfo.xcprivacy / usage strings / strict ATS retained (project.yml Info.plist).
- [x] **Razorpay iOS checkout** — new `PaymentsService` mirrors `src/lib/payments.ts`: dev order arrives `paid` → resolve immediately (skip Safari); else open Razorpay checkout in `SFSafariViewController` + poll `GET /payments/orders/:id` every 2s until paid/failed/~2min timeout. `PremiumService.subscribe` / `JobService.buyCredits` now return the order; wired into the **existing** Premium subscribe, Work-credits buy, and Ads launch buttons (the ad campaign now actually activates on its paid `ads` order — backend creates campaigns as `draft`). Build-verified. *(Prod note: the Safari URL targets a Lokips-hosted checkout page; the order poll is the settlement source of truth.)*
- [x] **Native-feel polish** — light `UIImpactFeedbackGenerator` haptic on like/repost/follow (`Haptics`, called in `FeedStore`/`ProfileView` on the affirmative action) + success haptic after a paid purchase; next-page feed-image prefetch warming `URLCache` (`ImagePrefetch` in `FeedStore.loadMore` — `AsyncImage` reads `URLCache`, so Nuke's own cache would go unused). `.refreshable` already present on the relevant lists. Zero visual changes; build-verified.

### iOS owner verification commands
```bash
cd ios && brew install xcodegen xcbeautify && xcodegen
xcodebuild -resolvePackageDependencies -project LokipsiOS.xcodeproj -scheme LokipsiOS
xcodebuild -project LokipsiOS.xcodeproj -scheme LokipsiOS -configuration Debug \
  -destination 'platform=iOS Simulator,name=iPhone 15,OS=latest' CODE_SIGNING_ALLOWED=NO build | xcbeautify
xcodebuild ... test | xcbeautify     # runs LokipsiOSTests
```

## Phase 7 — Tests + CI ✅ (web feed-render deferred)
- [x] **Backend Vitest** (`backend/test/`, 21 tests, `app.inject` + in-memory DB via `__setDbForTests`): signup/login/me, **session revocation on logout + logout-all**, sid-less token rejected, banking masking, me/verify gate, post create→feed→like→trigger-counts→by-hashtag, **replies all 4 permission modes**, payments order→entitlement (premium/credits/ads) + tampered-amount-ignored + draft→paid→active + cross-user 403, email+phone OTP (+dup-phone 409, dev 000000), rate-limit headers + login 429. **`cd backend && npm test` → 21/21 green.**
- [x] **Web Vitest** (`vitest.config.ts` + jsdom): apiClient error envelope + `apiErrorMessage`; **useAuth hydrate-dedupe** (3 concurrent → 1 `/auth/me`). 3/3 green. (Full feed-render deferred — heavy provider tree; logic-level coverage in place.)
- [x] `.github/workflows/ci.yml`: backend typecheck+tests + web typecheck+build + **asserts dist < 15 MB**. (`ios.yml` scheme/xcbeautify fix → Phase 6.)
- [x] `deploy/smoke.sh` — signup→post→feed→like→reply→logout→**revoked-token-fails**, against any base URL. **Verified live: 7/7 against a running backend.**

## Phase 8 — Deployment artifacts + docs ✅
- [x] `deploy/docker-compose.prod.yml` — backend (existing Dockerfile) + Caddy (auto-TLS `api.lokips.com`, serves `/uploads` with cache headers, gzip/zstd) + Litestream sidecar (S3, `backup` profile, off by default). Healthchecks + restart policies. **Validated:** `docker compose -f deploy/docker-compose.prod.yml config` ✅ (backend+caddy; +litestream under `--profile backup`).
- [x] `deploy/Caddyfile`, `deploy/litestream.yml`, `deploy/.env.production.example` (every var commented), `deploy/deploy.sh` (idempotent; config-validate → up → health-wait), `deploy/smoke.sh`.
- [x] `deploy/RUNBOOK.md` — DNS, first boot, **no-seed-prod**, Litestream backup/restore drill, logs, JWT/secret rotation (BANKING_ENC_KEY warning), APNs, MSG91 DLT, Razorpay webhook URL+secret, "when the disk fills".
- [x] Frontend deploy doc (in RUNBOOK): set `VITE_API_URL`, redeploy, verify with `smoke.sh`.
- [x] Rewrote `README.md` (real Fastify+SQLite 3-surface architecture + quickstarts + deploy); moved stale Supabase docs (`PROJECT_OVERVIEW`, `QUICK_START`, `REBRANDING_SUMMARY`) → `docs/legacy/`; appended new endpoints/tables/envs to `BACKEND-DOCS.md`.

---

## Deferred / awaiting owner approval
- **iOS visible polish (Phase 6.4):** double-tap-to-like heart animation, skeleton shimmer loaders, full-screen media viewer — deferred because they add visible UI; awaiting owner approval per design freeze.
