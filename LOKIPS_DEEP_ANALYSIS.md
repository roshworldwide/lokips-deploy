# Lokips — Deep Codebase Analysis

**Prepared for:** Bapu
**Date:** 2026-05-28
**Scope:** Web frontend (`src/`), iOS app (`ios/`), Node backend (`backend/`), Supabase folder (`supabase/`), project docs.
**Focus the user asked for:** architecture & code quality · product & feature gaps · security & data model · all three surfaces equally weighted · comprehensive deep dive · web/iOS parity.

---

## 0 · TL;DR — the four things to internalise before we ideate

1. **Your documentation lies about your architecture.** `README.md`, `PROJECT_OVERVIEW.md`, and `QUICK_START.md` describe a Supabase-backed app. The repo actually ships a **Fastify 4 + SQLite (`better-sqlite3`) + JWT** backend on port 4000 that *both* web and iOS clients talk to. Supabase is not used anywhere — `supabase/` is a near-empty edge-function stub, there is no `supabase-schema.sql`, no `supabaseClient.ts`, no `@supabase/*` dependency in `package.json`. This is the single most important thing to fix before anyone else touches this repo.

2. **The iOS app is the higher-quality codebase.** Tighter types, less dead state, Keychain-backed auth, actor isolation on networking, real (if light) test coverage. Web has 367 `console.*` calls, 373 `: any` type leaks, 8 overlapping post/feed contexts, and zero tests.

3. **The product surface is enormous and ambition outpaces infrastructure.** You have feed, threads, replies, clubs, AI tools marketplace, jobs board, companies, ads campaigns with impressions/clicks, premium subscriptions, payouts/banking, innovation ideas board, profile views, notifications, messages. That is roughly *six* products in one. SQLite + a single Fastify process cannot host this at any real scale — but the architecture is clean enough that the swap to Postgres is mostly mechanical when the time comes.

4. **You have working parity between web and iOS.** Commit log shows you ground through 8 phases (P1–P8) to ship iOS feature-complete. That is real. The remaining parity gaps are small and listed in §7.

---

## 1 · System map — what actually exists, on disk

```
deep_link_routing/
├── src/                    ← Web frontend (React 18 + Vite + TS), 243 files, ~74,133 LOC
│   ├── App.tsx             ← HashRouter, 9 context providers, 40+ routes
│   ├── lib/
│   │   ├── apiClient.ts    ← axios wrapper, JWT in localStorage, 401 event bus
│   │   └── api/*.ts        ← 16 typed REST modules (auth, posts, replies, …)
│   ├── pages/              ← 40+ page components (some 3000+ LOC each)
│   ├── components/         ← 80+ files, includes huge Cards.tsx (1647 LOC)
│   ├── contexts/           ← 8 contexts, 2,770 LOC total — over-decomposed
│   ├── hooks/              ← 19 custom hooks
│   └── mobile-*.css × 4    ← 32K+ LOC of bolted-on mobile responsive CSS
│
├── backend/                ← Fastify 4 + better-sqlite3 + JWT
│   ├── src/server.ts       ← bootstrap, plugins, error handler, ~4K LOC overall
│   ├── src/schema.sql      ← 491 lines, 35-ish tables, idempotent
│   ├── src/routes/         ← 22 route modules
│   └── data/lokips.db      ← SQLite file, WAL mode
│
├── ios/                    ← SwiftUI + iOS 17, 125 .swift files, ~15,732 LOC
│   ├── project.yml         ← XcodeGen spec (single source of truth)
│   └── LokipsiOS/
│       ├── App/            ← @main, RootView, MainTabView
│       ├── Networking/     ← actor HTTPClient, Keychain TokenStore
│       ├── Services/       ← 20 services, one per resource
│       ├── Stores/         ← 5 @Observable global stores
│       ├── Models/         ← 18 Codable structs
│       └── Features/       ← 19 feature folders, 52 view files
│
├── supabase/               ← NEARLY EMPTY. edge_function/ stub. No schema, no client.
│
├── README.md               ← claims Supabase. False.
├── PROJECT_OVERVIEW.md     ← claims Supabase + "15,000 LOC". Both false now.
├── BACKEND-DOCS.md         ← accurate description of the Fastify backend.
└── stress-test.sh          ← curl-based smoke test against the live backend
```

---

## 2 · The architecture as it really is

### 2.1 Data flow
```
                     ┌──────────────────────────┐
                     │ Fastify (port 4000)      │
   Web (axios) ─────►│ + zod validation         │◄──── iOS (URLSession actor)
   localhost:8080    │ + JWT (7-day, HS256)     │      Debug: localhost:4000
                     │ + helmet + CORS + rate   │      Release: api.lokips.com
                     │ + multipart uploads      │
                     │                          │
                     │ better-sqlite3 (WAL)     │
                     │ data/lokips.db           │
                     │ uploads/ (static mount)  │
                     └──────────────────────────┘
                              │
                              ├── APNs (optional, no-ops if envs missing)
                              └── Logs: pino → stdout
```

### 2.2 Tech stack (real, not documented)

| Layer | Web | Backend | iOS |
|---|---|---|---|
| Language | TypeScript 5 (loose) | TypeScript 5 (strict) | Swift 5.10 |
| UI | React 18, shadcn/ui, Tailwind v4 | – | SwiftUI iOS 17 |
| Routing | react-router HashRouter v6 | Fastify route plugins | NavigationStack |
| HTTP client | axios | – | URLSession (actor) |
| State | 8 React contexts + zustand (added but ~unused) + TanStack Query (configured but selective) | – | 5 `@Observable` stores + `@Environment` |
| Auth storage | **localStorage** (`lokips_token`) | JWT plugin, 7d | **Keychain** (`KeychainAccess`) |
| Persistence | – | SQLite WAL | UserDefaults (cached user) |
| Validation | client-side ad-hoc | **zod everywhere** via `parseBody/parseQuery/parseParams` | Codable + custom decoders |
| Images | native `<img>` | – | **Nuke** (CDN cache) |
| Tests | **0 files** | **0 files** | 3 files (APIError, FeedStore, ModelDecoding) |
| Lint | ESLint 9 | – | (none configured) |
| Push | browser `Notification` API | APNs (jwt-signed, optional) | APNs via `@aps-environment` entitlement |

### 2.3 Key wiring confirmations

- **`src/lib/apiClient.ts:19-20`** — `API_BASE_URL` defaults to `http://localhost:4000/api/v1`. Production override via `VITE_API_URL`.
- **`src/lib/api/auth.ts:1`** — imports from `../apiClient`, *not* Supabase.
- **`ios/project.yml`** — Debug `API_BASE_URL: http://localhost:4000/api/v1`, Release `https://api.lokips.com/api/v1`.
- **`backend/src/server.ts:78`** — `GET /health` is the only unversioned route; everything else under `/api/v1/*`.
- **`package.json:14`** — `"test:edge-functions": "cd supabase/edge_function && deno task test"` is the lone Supabase reference, and even it is stubbed.

---

## 3 · Web frontend — line-level findings

### 3.1 What's good
- The API client (`src/lib/apiClient.ts`) is well-factored: typed `ApiError`, request interceptor for `Authorization`, central 401 handler that fires a `lokips-unauthorized` window event so any subscriber can react.
- `src/lib/api/*.ts` follows a clean pattern: `Api<Resource>` types mirror the backend serializer output, `adapt*` translators bridge to the legacy `User`/`Post` UI shapes (see `auth.ts:72` and `posts.ts:54`).
- `useAuth.ts:88-106` implements **proper hydrate dedupe** — a module-level inflight promise and 30 s debounce so 100+ component instances don't slam `/auth/me`. This is a senior-engineering touch.
- `useFeed.ts` cleanly separates `loadInitial` / `refresh` / `loadMore` / optimistic mutators (`prependPost`, `patchPost`, `removePost`).
- The error envelope contract is consistent: `{ error, message, details, requestId }` end-to-end.

### 3.2 What's wrong

| # | Issue | Where | Why it matters |
|---|---|---|---|
| W1 | **JWT in `localStorage`** | `apiClient.ts:16, 38–53`, `App.tsx:81` | Any XSS = full account takeover. iOS uses Keychain. Mismatch. |
| W2 | **8 overlapping state contexts (2,770 LOC)** | `src/contexts/` | `PostsContext`, `PostDistributionContext`, `FeedAlgorithmContext`, `SimpleFeedContext`, `UniversalPostActionsContext`, `UserInteractionsContext`, `ReplyContext`, `ReplyNotificationContext` — boundaries unclear, easy to introduce cache-divergence bugs. |
| W3 | **367 `console.*` calls left in code** | `grep -r "console\." src` | Production bundle ships them; Vite is not configured to drop them. `App.tsx:89` is a representative example. |
| W4 | **373 `: any` type leaks** | TypeScript files across the board | Lots of escape hatches; defeats the strict-TS premise. |
| W5 | **God-files** | `pages/Services.tsx` (3,430 LOC), `pages/Work.tsx` (2,733), `pages/EnhancedDashboard.tsx` (1,714), `components/Cards.tsx` (1,647) | Hard to test, hard to review, slow to compile, hard for fresh hires. |
| W6 | **Four parallel `mobile-*.css` files** | `mobile-critical-fixes.css`, `mobile-fixes.css`, `mobile-responsive-fix.css`, `mobile-responsive.css` (~32K LOC combined) | Bolted-on, not designed-in. Likely lots of `!important`. Suggests historical mobile pain. |
| W7 | **Zero tests** | `find src -name "*.test.*"` returns nothing | No safety net for refactors. |
| W8 | **`HashRouter` (`App.tsx:198`)** | – | Disables SEO, breaks deep-link sharing to non-fragment URLs. The README even calls this out as deliberate (no Vercel rewrites) — but it's a real product cost. |
| W9 | **`AuthGuard` reads `localStorage` directly inside an effect** | `App.tsx:80–97` | Race with the hook-based `useAuth` source of truth; also flashes the wrong screen briefly when localStorage is stale. |
| W10 | **Inline styles next to Tailwind** | `App.tsx:135–157` (the push banner) | Inconsistent styling discipline. Sticky bottom banner reimplements what shadcn `<Sheet>` or `<Drawer>` could do. |
| W11 | **`dangerouslySetInnerHTML` × 2** | – | Audit these two call sites for XSS-safe input only. (Low priority — only two.) |
| W12 | **Loose env handling** | `apiClient.ts:19–20` — falls back silently to localhost | Production deploy without `VITE_API_URL` set silently breaks at runtime. Should throw or log loudly. |
| W13 | **`temp_replace.txt` / `temp_tabs.txt` checked in** | repo root | Leftover scratch from edits — should be gitignored or deleted. |

### 3.3 Pages catalogue (40+ routes registered)

Auth surface: `/auth`, `/login`, `/signup`, `/onboarding`, `/create-company`.

Protected (everything under `XLayout`):
`/social` (feed) · `/videos` · `/work` (jobs) · `/clubs`, `/clubs/create`, `/clubs/:id` · `/ai-network` (marketplace) · `/profile`, `/profile/:username`, `/profile/:username/followers-following`, `/edit-profile` · `/messages` · `/publish`, `/manage-projects`, `/edit-tool/:id`, `/tool/:id`, `/services` · `/post/:id` · `/saved` · `/settings` · `/premium`, `/finance-office`, `/revenue-analytics`, `/ads-office` · `/analytics`, `/dashboard` · `/notifications` · `/search`, `/search-results`, hashtag search · `/help-centre`, `/contact-support` · `/mobile/create-post` · `/innovation` · `/collaboration/:id`.

Of these, the ones whose backing routes are **fully implemented in `backend/src/routes/`**: posts, replies, interactions, follows, users, messages, notifications, clubs, tools, jobs, companies, ads, analytics, premium, support, innovation, uploads, search, payouts, devices, auth — i.e. essentially all of them. The product is wired end-to-end, which is impressive scope.

### 3.4 Hooks catalogue

`useAuth`, `useChat`, `useClubs`, `useCommentInteractions`, `useDebounce`, `useDoubleClickRefresh`, `useFeed`, `useInbox`, `useJobs`, `useNotificationBell`, `usePostInteractions`, `useProfileData`, `usePublishOptions`, `usePullToRefresh`, `useReplySystem`, `useSwipeGesture`, `useTools`, `useVoiceSearch`, `use-mobile`, `use-toast`.

Good separation. One observation: hooks coexist with contexts that hold similar state (`useFeed` vs `SimpleFeedContext`, `useReplySystem` vs `ReplyContext`). Suggests an in-progress migration the codebase never finished.

---

## 4 · Backend — line-level findings

### 4.1 What's good
- **Security defaults are correct**: helmet, CORS allowlist (`server.ts:52-59`), JWT secret zod-enforced to ≥32 chars (per BACKEND-DOCS, §5), bcrypt cost 12, parameterised SQL throughout (`schema.sql` + every route uses `db.prepare(?).all(...)`).
- **Rate limiting**: 200 req/min/IP globally, tightened to 5–10/min on auth endpoints.
- **Error envelope discipline** (`server.ts:115-153`): every error path returns `{ error, message, details?, requestId }`. Stack traces only land in `pino` logs. `unhandledRejection` / `uncaughtException` logged-not-crashed.
- **Soft deletes** on posts (`schema.sql:97`).
- **Idempotent schema**: every `CREATE TABLE`/`CREATE INDEX` is `IF NOT EXISTS`, so first boot creates, later boots no-op.
- **Cursor pagination** (`lib/paginate.ts`) is consistent across resources.
- **APNs is optional and degrades gracefully** (no-ops if env missing).

### 4.2 What's risky

| # | Issue | Where | Why it matters |
|---|---|---|---|
| B1 | **SQLite is a single-machine, single-writer database** | `db.ts`, `schema.sql` | Caps you at one Fastify process. Cannot horizontally scale, cannot multi-region, cannot run on serverless. Fine for now; absolute blocker at scale. |
| B2 | **5 separate aggregate queries per feed page** | `posts.routes.ts:40-61` `loadCounts` | Each `/feed` call runs 5 `GROUP BY` queries plus a viewer-state query. At 20 posts × every page navigation, this is wasteful. Denormalise into `posts.likes_count`/`reposts_count`/… or use a single CTE. |
| B3 | **No tests at all** | `find backend -name "*.test.ts"` | Zero coverage. `stress-test.sh` is a curl-based smoke test, not unit tests. |
| B4 | **Uploads stored on local filesystem** | `server.ts:72-76`, `uploads/` mount | Lost on container replacement unless volume is right. No CDN. No image processing. No object storage. |
| B5 | **No background workers / queues** | – | Push notifications, ad-event roll-ups, payout processing all happen inline. The biggest is **post-impression writes** (`schema.sql:136-142`) — every viewer triggers an insert. With realistic feed scroll, this becomes a write hotspot. |
| B6 | **No migrations system, only idempotent CREATE IF NOT EXISTS** | `schema.sql` | Adding a column / changing a constraint requires careful hand-written `ALTER TABLE`. The `schema_version` table is there but unused. |
| B7 | **No structured audit log** | – | No way to see "who deleted this post, when, why" for support/abuse cases. |
| B8 | **Innovation, Support, Payouts, Banking are MVPs** | `routes/innovation.routes.ts` (94 LOC), `routes/support.routes.ts` (64 LOC), `routes/payouts.routes.ts` (113 LOC) | These are wired but minimal. Especially the banking flow (`schema.sql:479-491`) stores `account_number` (full) — sensitive PII; not encrypted, no KMS. |
| B9 | **`hashtags_json TEXT` instead of a `post_hashtags` table** | `schema.sql:90` | Can't index hashtag → posts efficiently; the `/posts/by-hashtag/:tag` route has to scan or use `LIKE`. |
| B10 | **Single global rate limit, no per-route nuance** | `server.ts:60-64` | Heavy reads share a budget with writes; one scraper can lock everyone out. |
| B11 | **`/auth/logout` is symbolic** | per BACKEND-DOCS | The 7-day JWT remains valid until expiry. No token revocation table. A stolen token cannot be forcibly invalidated. |
| B12 | **`@fastify/helmet` with CSP disabled** | `server.ts:51` | Because backend serves no HTML, this is reasonable — but worth a comment. CSP for the *web frontend* should be set at hosting (Vercel headers). |

### 4.3 Schema observations

35-ish tables, ~491 lines. Solid relational modelling. Notable design choices:
- Engagement tables (`post_likes`, `post_reposts`, `post_saves`) are pure join tables — clean. `post_shares` and `post_impressions` are append-only event logs with `AUTOINCREMENT` PKs. Sensible.
- `clubs`/`club_members`/`club_tags`/`club_post_reports` cleanly models the community side.
- `tools`/`tool_*` is parallel structure to posts — good consistency.
- `jobs` and `job_applications` model a real marketplace.
- `ad_campaigns` + `ad_events` is the right two-table pattern for ad analytics.
- `subscription_tier` is on `users` (`schema.sql:46`) — fine for now, will need a separate `subscriptions` table once you track history/refunds/proration.
- `banking_details.account_number TEXT` (`schema.sql:483`) — **encrypt at rest or never store it; today it's plaintext in a SQLite file. Real liability.**
- `profile_views` (`schema.sql:459-465`) without a uniqueness or rate constraint — this table grows fast and indefinitely.
- Missing: device sessions table (would let `/auth/logout` actually revoke), email/push deliverability tracking, abuse reports table beyond `club_post_reports`/`tool_reports`.

---

## 5 · iOS app — line-level findings

### 5.1 What's good
- **Actor-based HTTPClient** (`Networking/HTTPClient.swift:12`) — concurrency-safe by construction.
- **Keychain for JWT** via `KeychainAccess` SPM package (`project.yml:51`). Right call. Survives reinstalls only if you opt in, but is XSS-immune by definition.
- **Typed errors**: `APIError.unauthorized/forbidden/conflict/validation/rateLimited/server/decoding/invalidCredentials/network` (`HTTPClient.swift:146-183`). Decoded from the same backend envelope as web. Solid parity.
- **`@Observable` macro + `@Environment` injection** (`Stores/AuthStore.swift:15-17, 229-238`) — idiomatic modern SwiftUI, no third-party state library required.
- **Clean feature separation**: `Features/<Area>/<View>.swift` × 19 areas. Easy to find.
- **`XcodeGen` `project.yml`** as single source of truth — no more pbxproj merge wars.
- **Fastlane** + App Store Connect API key integration for TestFlight pipelines (`fastlane/Fastfile`).
- **NavigationPath-based routing** (`MainTabView.swift:14, 92`) with typed `Route`/`MoreRoute` enums — deep-link safe.
- **Push payload routing** (`MainTabView.swift:241-256`) maps notification taps to the right tab.
- **3 unit-test files** (APIError mapping, FeedStore behaviour, model decoding) — the only tests in the repo.

### 5.2 What's risky

| # | Issue | Where | Why it matters |
|---|---|---|---|
| I1 | **Cached user in `UserDefaults`** | `AuthStore.swift:32-33, 199-208` | Cached user (non-secret) in UserDefaults is fine, but a logout race that fails to clear it can leak last-user PII to next user on a shared device. Mitigated by `forceSignOut` (`AuthStore.swift:151-155`). |
| I2 | **Release base URL points at `https://api.lokips.com`** | `project.yml:43` | That domain must exist with valid TLS before App Store submission. App Store review will reject otherwise. ATS exceptions only allow `localhost`/`127.0.0.1`. |
| I3 | **No SwiftLint / SwiftFormat config** | – | Style consistency is by convention. Worth adding `.swiftlint.yml`. |
| I4 | **`SWIFT_STRICT_CONCURRENCY: minimal`** | `project.yml:30` | You're not getting Swift 6 actor isolation checking. Worth upgrading to `targeted` then `complete` over time. |
| I5 | **`UserDefaults` Codable round-trip ignores schema evolution** | `AuthStore.swift:199-208` | If the `User` model gains a required field, cached-user decode silently fails and you fall back to network. OK today; document or use migration. |
| I6 | **Test coverage is tiny** | 3 files vs 125 source files | Most stores, services, view models untested. Adding even snapshot tests on key flows would catch regressions cheaply. |
| I7 | **`Resources/PrivacyInfo.xcprivacy` exists — confirm it's populated** | `project.yml:74` | Required by App Store now; ensure declared APIs (UserDefaults, file timestamp, etc.) match what you call. |

### 5.3 Architecture pattern
- 1 actor `HTTPClient` (singleton, but stateless past coders/baseURL).
- 20 `Service`s — one per backend resource, each owns its endpoints.
- 5 `Store`s — global state: Auth, Feed, Inbox, Notification, PushToken.
- 19 `Feature` groups — view containers that depend on stores and services via `@Environment`.
- 18 `Model`s — Codable structs aligned to backend serializer output.

This is the right shape. The split-by-resource service layer mirrors the backend's split-by-resource route layer, which is exactly the symmetry you want for parity work.

---

## 6 · Security & data-model risks, consolidated

| Severity | Risk | Surface | Mitigation |
|---|---|---|---|
| **HIGH** | Plaintext bank account numbers in SQLite | Backend `banking_details.account_number` (`schema.sql:483`) | Either store only last4 + a tokenised reference from a real payments processor (Razorpay/Stripe), or encrypt at rest with a KMS-held key. Today this is a real PII exposure. |
| **HIGH** | JWT in `localStorage` (web) | `apiClient.ts:16` | Move to httpOnly cookie (requires backend cookie support and CSRF discipline) OR accept the risk consciously and add strict CSP + Trusted Types. iOS already uses Keychain — close the gap. |
| **HIGH** | `/auth/logout` cannot revoke a stolen JWT | `routes/auth.routes.ts` | Add a `revoked_tokens` table (or `sessions` table with active flag) and gate `requireUser` on it. 7 days is a long blast radius. |
| **MED** | No rate limit on `/posts/:id/impression`, `/share`, ad-event ingest | `posts.routes.ts`, `ads.routes.ts` | Easy DoS / fake-engagement vector. Per-IP + per-content rate budgets. |
| **MED** | XSS via `dangerouslySetInnerHTML` × 2 | Web | Audit both sites; if used for user content, switch to DOMPurify or render as text. |
| **MED** | No abuse audit trail | Backend | Add `moderation_actions` table for any state-changing admin action. |
| **MED** | `profile_views` grows unbounded | `schema.sql:459` | Add a TTL job or rollup. |
| **MED** | iOS Release relies on `api.lokips.com` | `project.yml:43` | Make the domain real before submission. |
| **LOW** | CORS `credentials: true` paired with an allowlist | `server.ts:57` | OK because allowlist is strict, but document the requirement: never add `*` here. |
| **LOW** | No CSP headers from Vite build | – | Set CSP in Vercel project config. |
| **LOW** | `dist/` is committed | repo root | Old build artefacts in git; should be `.gitignore`d. |

---

## 7 · Web ↔ iOS parity matrix

Reading from `BACKEND-DOCS.md` endpoint list and matching against the iOS service files + web `lib/api` files:

| Capability | Web | iOS | Notes |
|---|---|---|---|
| Auth signup/login/logout | ✅ | ✅ | – |
| `/auth/me` hydrate | ✅ | ✅ | iOS adds optimistic cache-first display before refresh (`AuthStore.swift:62-69`); web has hydrate dedupe (`useAuth.ts:88`). |
| Password reset | ✅ | ✅ (per service file) | – |
| Email/phone verify | ✅ | ✅ | – |
| Onboarding | ✅ | ✅ | – |
| Feed: for-you / following / trending | ✅ | ✅ | – |
| Compose post + media | ✅ | ✅ | iOS uses native multipart upload via `HTTPClient.upload`. |
| Threads / nested replies | ✅ | ✅ | – |
| Like / save / repost / share | ✅ | ✅ | – |
| Impressions logging | ✅ | ✅ | – |
| Profiles + edit profile | ✅ | ✅ | – |
| Follow / unfollow | ✅ | ✅ | – |
| Profile views | ✅ | – | iOS service has no `ProfileViews` reference visible. Verify. |
| Messages inbox + conversation | ✅ | ✅ | – |
| Notifications + bell | ✅ | ✅ | – |
| Push notifications | Browser `Notification` (limited) | APNs full | Asymmetric by platform reality. |
| Clubs (browse, create, join, admin, posts, reports) | ✅ | ✅ | – |
| Tools marketplace (publish, like, save, comment, collaboration) | ✅ | ✅ | – |
| Jobs (post, browse, promote with credits, applications) | ✅ | ✅ | – |
| Companies | ✅ | ✅ | – |
| Ads (campaigns, summary) | ✅ | ✅ | – |
| Premium subscribe/cancel | ✅ | ✅ | – |
| Analytics / Revenue Analytics | ✅ | ✅ | iOS landed in P7. |
| Saved | ✅ | ✅ | – |
| Search (multi-type) | ✅ | ✅ | – |
| Hashtag feed | ✅ | ✅ | – |
| Help / Support | ✅ | ✅ | – |
| Innovation Ideas | ✅ | ✅ | – |
| Payouts / Banking | ✅ | ✅ | – |
| Deep links | – | `lokips://` scheme registered (`project.yml:96-100`) | Web has nothing equivalent (HashRouter blocks normal HTTPS deep links). |
| Universal Links | – | Not configured (no `apple-app-site-association`) | Big opportunity: register and host an AASA so links in mail/messages open the iOS app. |
| Multi-account switching | `multiAccountStore.ts` exists | Not visible in iOS | Web feature. Worth deciding if iOS gets it. |
| Voice search | `useVoiceSearch.ts` | Not visible in iOS | Native iOS could be far better (Speech framework). |
| PWA support | Claimed in docs; verify `manifest.json` | n/a | – |

**Headline:** parity is real. The two-three gaps that matter are universal-links, multi-account, and voice search.

---

## 8 · Product-level observations

### 8.1 You have built ~6 products in one
1. **Twitter-style social** (feed, threads, replies, likes/reposts/saves, search, hashtags, notifications).
2. **Reddit-style communities** (Clubs with owner/admin/member roles, approval workflows, post reports).
3. **Product Hunt-style marketplace** (Tools listing, categories, likes/saves, collaboration requests).
4. **LinkedIn-style work surface** (Jobs board with hot/promote credits, applications, companies, premium tiers).
5. **Ad platform** (Campaigns with billing, impressions, clicks, CTR analytics).
6. **Creator economy** (Premium subscriptions, payouts, banking details, revenue analytics, innovation ideas board).

Each of these alone is a startup. Together it's a lot of surface to keep coherent.

### 8.2 What's truly wired vs visual
Based on backend routes existing for almost all of these, the answer is: **everything is wired** end-to-end. There are no obvious "placeholder mock" pages that don't talk to a real endpoint. That's rare and impressive. The trade-off is depth: every flow exists, but each is roughly one happy-path deep. The "Feed Algorithm" promised in `PROJECT_OVERVIEW.md` is engagement-weighted last-48h trending in `posts.routes.ts:fetchTrendingFeed`, not a personalised ranker.

### 8.3 Where the product reads as overbuilt vs underbuilt
- **Overbuilt:** Innovation ideas board (separate noun for what could be a tagged post), Premium tiers + ads + payouts + banking in v1 (heavy monetisation infra without proven engagement first), 8 React contexts (state shape grew faster than the product itself), 4 mobile CSS files (mobile responsiveness ought to be designed once, not patched four times).
- **Underbuilt:** moderation tooling (basic reports table only), notification preferences (granularity), spam/abuse detection (none), search relevance (LIKE-based), accessibility (no audit visible), internationalisation (English only — there's `Localizable.strings` on iOS but the web has no i18n framework).

---

## 9 · Recommendations, ranked by ROI

### Tier 1 — Do this month
1. **Fix the documentation.** Rewrite `README.md`, `PROJECT_OVERVIEW.md`, `QUICK_START.md` to describe the *actual* Fastify+SQLite+iOS architecture. Delete or clearly mark "legacy/aspirational" the Supabase references. Onboarding any new developer is currently a trap. (Half a day.)
2. **Move web JWT out of `localStorage`.** Either:
   - cheap path: keep `localStorage` but add a strict CSP and a Trusted Types policy on the Vercel deploy and explicitly document the residual risk, or
   - real path: add an httpOnly refresh cookie in the backend, keep short-lived access tokens in memory only. iOS is unaffected. (1–2 weeks.)
3. **Lock down `banking_details`.** Decide: do not store full account numbers at all (use Razorpay/Stripe/UPI as the system of record), or wrap them with an envelope-encryption pattern using a KMS-held key. Today, this is the single biggest legal liability in the repo. (1 week to scope, 2 weeks to ship cleanly.)
4. **Strip `console.*` in the prod build.** Add Vite's `esbuild.drop: ['console', 'debugger']` in `vite.config.ts`. Verify build size shrinks. (1 hour.)
5. **Pick a primary state model and migrate.** Either TanStack Query for server cache + zustand for UI state, OR one Redux-toolkit. Then deprecate 5 of the 8 contexts. (2 sprints.)

### Tier 2 — Do this quarter
6. **Add tests.** Targets that pay off most: backend routes (Vitest + supertest against an in-memory SQLite), iOS Stores/Services (XCTest), web hooks (Vitest + React Testing Library). Start with auth, feed, and posts. (3-4 weeks parallel to feature work.)
7. **Denormalise post counts.** Add `likes_count`, `reposts_count`, `replies_count`, `shares_count` to `posts`, maintained by triggers. Drop the 5-query-per-page roundtrip. (Few days, big perf win.)
8. **Convert `hashtags_json` to a `post_hashtags` table.** Then `/posts/by-hashtag/:tag` becomes an index seek instead of a scan. (Few days.)
9. **Add a `sessions` / `revoked_tokens` table** so `/auth/logout` actually invalidates server-side. Halves the blast radius of stolen tokens. (1 week.)
10. **Universal Links on iOS.** Host `apple-app-site-association`, link `lokips://` and `https://lokips.com/...` to the same routes. Every shared link in messages/email opens the app. (1 week.)
11. **Refactor the four god-files** (`Services.tsx`, `Work.tsx`, `EnhancedDashboard.tsx`, `Cards.tsx`). Each can be split into 5-10 cohesive subcomponents. (2 sprints.)
12. **Consolidate `mobile-*.css` into Tailwind responsive utilities** and a `mobile-overrides.css` for the genuine exceptions. (1 sprint.)

### Tier 3 — Do this half
13. **Plan the SQLite → Postgres swap.** Not yet — but write the migration plan so you know the trigger conditions (sustained > 200 concurrent writers? > 5 GB data? > P95 100ms reads?). Use `pg` via the same query shapes; `better-sqlite3` style maps 1:1 to `pg-promise`. The schema is portable; the routes are not coupled to SQLite specifics.
14. **Move uploads to S3/R2 + CloudFront.** Once you have user-generated media at scale, local FS will pinch fast. (1 month including image-pipeline.)
15. **Replace the inline impression-write hot path** with a Redis or BullMQ buffered ingest. Backend stays the same; you add a worker. (2 weeks.)
16. **Add a moderation surface**: admin app, abuse review queue, account suspension, audit log table. (1 month.)
17. **Add personalised ranking to the feed.** Right now "For You" and "Trending" share most logic. Engagement features + a simple learned ranker (or even a heuristic with decay/interest weights) is a step change in retention. (1 month for a first cut.)

### Tier 4 — Speculative product moves
18. **Pick a wedge.** You have six products. Real growth comes from one product being undeniably the best at one thing. Look at retention by surface and lean into the surface where DAU/MAU is highest. The marketplace and clubs feel like sharper wedges than the generic social feed.
19. **Creator monetisation as the headline feature.** Payouts + Premium + Ads + Tools-Marketplace + Jobs together imply "creators get paid here." Lean into that. Most social platforms bolt this on years late; you have it in v1.
20. **Native iOS-only delights.** Live activities, widgets, Apple Intelligence summarisation of long threads, Vision Pro layout for messages. These are differentiators web can't match.

---

## 10 · Things I want to confirm with you in our next exchange

1. **Is the long-term plan to keep Fastify+SQLite, or migrate to Postgres / a managed backend?** Several recommendations branch on this.
2. **Which of the six "products" is the actual wedge?** You don't have to answer now, but our ideation will be far sharper once we agree.
3. **What's the user base today?** Tens, hundreds, thousands? SQLite makes sense up to ~1k DAU; the architecture pressure starts well before that.
4. **Is there an Android app planned?** If yes, the iOS service-layer pattern is portable to Kotlin/KMP.
5. **Compliance posture?** GDPR / DPDP (India) / CCPA — banking details + EU users could change priorities.
6. **What's your build/release cadence today?** No CI/CD config is visible at the repo root (other than a `.github/` dir I didn't open). If shipping is friction, that should be Tier 1.

---

## 11 · Code-quality scoreboard

| Dimension | Web | Backend | iOS |
|---|---|---|---|
| Architecture clarity | 6 / 10 | 8 / 10 | 9 / 10 |
| Type safety in practice | 5 / 10 | 9 / 10 (strict + zod) | 9 / 10 |
| Test coverage | 0 / 10 | 0 / 10 | 3 / 10 |
| Security posture | 5 / 10 (localStorage JWT, no CSP) | 7 / 10 (good defaults, gaps in PII handling, no token revoke) | 8 / 10 (Keychain, ATS sane) |
| Scalability readiness | 6 / 10 | 4 / 10 (SQLite ceiling) | 8 / 10 |
| Documentation accuracy | 3 / 10 (stale) | 8 / 10 (BACKEND-DOCS accurate) | 7 / 10 |
| Build / release tooling | 7 / 10 | 7 / 10 | 9 / 10 (XcodeGen + Fastlane) |
| Refactoring safety net | 1 / 10 (no tests) | 2 / 10 (no tests, but type safety is high) | 5 / 10 |

**Overall:** iOS > Backend > Web in quality. Web carries most of the technical debt by volume but the worst single risks (banking PII, JWT revocation) live in the backend.

---

*Prepared as a working document — ready for your push-back, clarifications, and product-direction conversation.*
