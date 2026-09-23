# MISSION 2: Finish the Hardening Tails (Phase 4 frontend + Phase 6 iOS)

You are continuing work in the Lokips monorepo on branch **`production-hardening`** (11 commits of completed hardening work — read `HARDENING_PROGRESS.md` first; it is the authoritative tracker and lists exactly what was deferred). `CLAUDE_CODE_PROMPT.md` was the original mission; its **Non-negotiables still apply in full**, especially:

- **DESIGN FREEZE**: no visual changes on web or iOS — no layout, color, typography, spacing, or navigation changes. You are wiring existing UI to existing APIs. The "Deferred / awaiting owner approval" visible-polish items (double-tap heart animation, shimmer skeletons, media viewer) remain DEFERRED — do not implement them.
- Never commit secrets. Don't break existing API contracts. Commit per workstream. Don't refactor god-files.
- All backend work is DONE. **Do not modify backend routes, migrations, or providers** unless you find an actual bug (if so, fix minimally + add a test).

Everything in this mission is mechanical wiring: the backends, migrations, and typed API modules already exist and are smoke-tested (14/14). Your job is to connect the remaining frontend surfaces and finish the iOS items that needed a compiling toolchain.

---

## Success criteria (verify all before declaring done)

1. `npx tsc --noEmit -p tsconfig.app.json` → 0 errors; `npm run build` green.
2. `cd backend && npm test` → all green (must not regress; currently 21/21).
3. `grep -rn "lokips_user_tools\|lokips_offline_tools\|lokips_version_updates" src/` → no remaining READ/WRITE usages that act as a source of truth (legacy one-time migration helpers are acceptable if clearly labeled).
4. End-to-end manual flows work against the local backend (`npm run backend` + `npm run dev`):
   - Publish a tool as user A → manage it in ManageProjects (edit, move live↔offline, delete) → it appears/disappears in Marketplace for user B.
   - User B requests collaboration on A's tool → A accepts in ManageProjects → B uploads a version in ToolDetail → A approves/rejects in ManageProjects → status visible to B.
   - Book each of the remaining 5 services → booking row exists via `GET /services/bookings/me`; paid ones go through the dev-mode order pipeline (auto-settles with `PAYMENTS_ENABLED=false`).
5. iOS: `cd ios && xcodegen && xcodebuild -project LokipsiOS.xcodeproj -scheme LokipsiOS -destination 'platform=iOS Simulator,name=iPhone 16 Pro' CODE_SIGNING_ALLOWED=NO build` succeeds (adjust simulator name to one available locally; list with `xcrun simctl list devices available`). If Xcode/simulators are genuinely unavailable in your environment, say so explicitly and output the exact commands for the owner — do NOT mark iOS items complete without a successful build.
6. iOS Razorpay checkout flow implemented and unit-buildable; native-feel polish applied (details below) with zero visual design changes.
7. `HARDENING_PROGRESS.md` updated: every `[~]` in this mission flipped to `[x]` (or `[!]` with a one-line reason).

---

## Workstream A — `ManageProjects.tsx` rewire (largest item)

Current state: the page (~1,196 lines, 5 tabs) reads/writes `lokips_user_tools`, `lokips_offline_tools`, `lokips_version_updates`, and `tool.collaborationRequests` in localStorage. All replacement APIs exist in `src/lib/api/tools.ts`.

Rewire tab by tab, preserving the existing UI exactly:

1. **Web Network tab** (live tools): source from `fetchTools({ ownerId: user.id })` filtered `isPublished === true`. Edit → existing `/edit-tool/:id` route (already API-wired). "Make private" → `updateTool(id, { isPublished: false })`. Delete → `deleteTool(id)` with the existing confirm dialog.
2. **Offline tab**: same source filtered `isPublished === false`; "Publish" → `updateTool(id, { isPublished: true })`.
3. **Collaboration Requests tab**: the backend exposes pending requests — check `backend/src/routes/tools.routes.ts` for the GET shape (requests for tools the viewer owns) and the existing `acceptCollaboration(toolId, requestId)` / `rejectCollaboration(toolId, requestId)` client fns. If no list endpoint exists for "all pending requests across my tools", aggregate client-side: fetch owner tools, then per-tool requests (acceptable N; owners have few tools). Accept/reject must drive the same toasts/UI as today.
4. **Version Updates tab**: `fetchToolVersions(toolId)` per owned tool → pending ones render in the existing list; Approve → `approveToolVersion`, Reject → `rejectToolVersion`. Version history section sources from the same call (approved versions, newest first).
5. **My Collaborations tab**: tools where the current user is an accepted collaborator. Check the backend for the cleanest source (e.g., accepted collaboration requests by requester); if needed, add ONE small read endpoint `GET /tools/collaborations/me` to `tools.routes.ts` + client fn + test — that is the only backend addition this mission may make.
6. Notifications: collaboration accept/reject already create backend notification rows — delete the local `lokips_notifications_${userId}` writes and DOM-toast hacks in this page; use the existing toast hook.

## Workstream B — `ToolDetail.tsx` version upload + collab wiring

1. **Collaborators tab**: "Request to collaborate" → `requestCollaboration(toolId, message)` (verify — may already be wired). Collaborator list and pending state from the API tool object, not `tool.collaborationRequests` localStorage.
2. **Version upload** (collaborators only): file → existing `uploadFile()` (`src/lib/api/users.ts`, multipart `/uploads`) → `createToolVersion(toolId, { version, notes, fileUrl })`. Show the existing "Upload Pending Review" badge from the API status. Keep all current UI.
3. Remove `lokips_version_updates` reads; version history from `fetchToolVersions`.
4. While in the file: if the Comments tab still uses localStorage anywhere, wire it to `fetchToolComments`/`postToolComment` (endpoints exist). Do not touch the comment UI.

## Workstream C — Remaining 5 service modals (`src/pages/Services.tsx`)

The 5 modals that were validation-only (AI for Everyone, Mock Startup Pitch, Pitch Your Project, A Day Before Interview, Mental Health Consultation) must submit for real, exactly like the 5 already-wired ones (incorporation/startup/consultation/web-dev/mobile-app — copy their pattern in the same file):

1. Submit → `createServiceBooking(serviceId, formJson)` (`src/lib/api/services.ts`).
2. Paid services: drive the returned order through `src/lib/payments.ts` (same checkout + poll-until-settled used by Premium). Prices are server-side in `SERVICE_PRICES` — never send amounts from the client. With `PAYMENTS_ENABLED=false` the order auto-settles; the existing success modal must appear only after settlement.
3. ₹0 services complete immediately (existing behavior of the wired ones).
4. Keep every form field, step, and success screen visually identical.

## Workstream D — iOS: Razorpay checkout + native-feel polish (build-verified)

Base: native SwiftUI app under `ios/` (restored from 9cf6128, phone-OTP already rewired, icon fixed). First run `cd ios && xcodegen` and a baseline `xcodebuild` (command in criterion 5) so you know the project compiles BEFORE your changes.

1. **Razorpay checkout (new `PaymentsService` + small checkout flow):**
   - Backend contract (already live): `POST /payments/orders { kind, ref }` → order with `providerOrderId` + amounts; `GET /payments/orders/:id` → status `created|paid|failed`. Web reference implementation: `src/lib/payments.ts`.
   - iOS flow: create order → open Razorpay's standard checkout link in `SFSafariViewController` → on dismiss (and on a timer while presented), poll `GET /payments/orders/:id` until `paid`/`failed`/timeout (~2 min) → then refresh the relevant store (premium status / job credits / campaigns).
   - Wire into the EXISTING purchase buttons on the iOS Premium, Work-credits, and Ads screens — same screens, same buttons, no new UI beyond the system Safari sheet and existing loading/success states. In dev (`PAYMENTS_ENABLED=false` backend), orders auto-settle, so polling succeeds without opening Safari — handle that path (skip the sheet when the order returns already `paid`).
2. **Native-feel polish (invisible / standard-OS only, per design freeze):**
   - Haptics: `UIImpactFeedbackGenerator` (light) on like, repost, follow actions.
   - Nuke prefetching for next-page feed images (`ImagePrefetcher` fed from the feed store's upcoming page).
   - `.refreshable` on any List/ScrollView lists that lack pull-to-refresh.
   - Nothing else. No visible additions.
3. Re-run `xcodebuild` after each sub-item; run the existing unit tests (`fastlane test` or the xcodebuild test invocation in `.github/workflows/ios.yml`).

---

## Execution order & hygiene

1. A → B → C (web, each its own commit) → D (iOS, two commits: payments, polish).
2. After A–C: run criteria 1–4. After D: criterion 5–6.
3. Update `HARDENING_PROGRESS.md` checkboxes + the "Deferred" section as you go; keep the visible-polish items listed as awaiting approval.
4. Do not push to any remote without asking.

Begin by reading `HARDENING_PROGRESS.md`, `src/lib/api/tools.ts`, `src/lib/api/services.ts`, and `src/lib/payments.ts`, then start Workstream A.
