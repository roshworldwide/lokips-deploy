# MISSION 5: iOS Feature-Gap Closure + App Store Production Readiness

Continuation on branch `production-hardening`. The owner approved the design-parity work (header, drawer, feed). This mission has three parts, in order:

1. **Feature-gap audit + implementation** — anything live on web but absent on iOS gets implemented (in the web's design).
2. **UI/UX defect sweep** — fix anything ugly/broken, with zero deviation from the web design.
3. **App Store production readiness** — compliance, configuration, and an archive-able Release build.

Standing rules (unchanged): **the web app is the design canon — iOS must look exactly like the web mobile version**; logic/services minimal-touch; backend untouched except proven bugs (+test); commit per workstream; `xcodebuild` green after every workstream; owner reviews at the checkpoints.

---

## PART 1 — Feature-gap audit, then close the gaps

### Method
Enumerate every web route in `src/App.tsx` (~40 routes) and every major component flow. For each: find the iOS equivalent → classify **Present / Partial / Missing** → record in `FEATURE_PARITY_AUDIT.md` (web route → web source file → iOS view → status → action). Audit FIRST, present the table, then implement Missing/Partial items in priority order below. Use the same seeded backend on both to compare behavior, not just code.

### Known suspects — verify these first (recent backend work that iOS may never have received)
1. **Email verification at signup** — the backend now creates users UNVERIFIED (Mission 1 change); web signup has a verify-code step (`EmailVerification.tsx`). Does iOS signup have the email-code step? If missing, signup on iOS produces stuck unverified accounts → implement the step (web design).
2. **Password reset via code** — web `ForgotPassword.tsx` uses `/auth/password-reset/confirm-code` (migration 009). Verify the iOS forgot-password flow matches; implement if missing.
3. **Finance Office (funding listings)** — `fund_listings` backend + web page (`FinanceOffice.tsx`) were added in Mission 2. The drawer has a "Finance Office" item — does it lead to a real listings screen (browse, detail, post listing, "I'm interested" → DM)? Likely MISSING on iOS entirely → implement.
4. **Services bookings** — web `Services.tsx` has 10 bookable services through `service_bookings` + the order pipeline. Does iOS Services show the same 10 services with working booking forms? Implement gaps (web design, exact prices from server).
5. **Tool versions + collaboration** — web ToolDetail/ManageProjects now support collab request/accept/reject and version upload/approve/reject (`tool_versions`). Verify iOS ToolDetail + management screens expose the same; implement gaps.
6. **Paid-gated verified badge** — `/users/me/verify` is now paid-tier-gated. Ensure the iOS profile/settings reflects web behavior (no free self-verify button).
7. **Multi-account switching** — web drawer has Switch Account / add account. Confirm the iOS drawer account section is fully functional (switch persists tokens like web's `multiAccountStore`).
8. **Web surfaces to re-verify exist & work on iOS**: Videos (reels), Saved (posts + tools tabs like web), Hashtag search, Trending, Profile Views, Analytics + Revenue Analytics + payouts/banking (masked), Ads campaign wizard (all steps), Clubs admin (member approval, promote admin, reports), Jobs (post/promote-hot/apply-hot/applications review with status changes), Companies (create company 5-step), Innovation, Help Centre/Contact Support, Onboarding (interests + follow ≥3), Settings parity (only settings that exist on web).
9. **Web-only mock features** (AI insights cards, NLP "coming soon" search, image-upload search) — mirror what web shows (including its "coming soon" states); do NOT invent functionality web doesn't have.

Implement every Missing/Partial item using the corresponding web page as the design + behavior spec (parity method from Mission 4: 390×844 web screenshot vs simulator screenshot, logged in `DESIGN_PARITY.md`).

## PART 2 — UI/UX defect sweep (design = web, exactly)

Walk every screen with seeded data and fix defects — within web's design language only:
- Truncation/overflow (long names, long posts, big numbers), empty states (match web's empty-state copy), loading states, keyboard avoidance/dismissal on every form, safe-area issues (top/bottom intrusions), dark mode on every screen (web `.dark` tokens), Dynamic Type at one size up (nothing breaks), tap targets ≥44pt, stale-data refreshes after actions (e.g., follow → profile count updates).
- Screenshot anything ambiguous and present options rather than inventing.
- Log each fix in `IOS_REVIEW_LOG.md`.

## PART 3 — App Store production readiness

### 3.1 ⚠️ CRITICAL — Apple Guideline 3.1.1 (in-app purchases)
Razorpay checkout for **digital goods** inside the iOS app = guaranteed App Review rejection. Affected: Premium subscriptions, job credits (hot job/app), ads campaign funding. **Decision (default, owner confirms at checkpoint): Option B — remove/disable the purchase actions on iOS for digital goods in v1.**
- iOS shows tiers/credits/campaign status read-only with web-purchase messaging ONLY in the neutral form Apple permits (no "go to our website to buy" link-outs — show e.g. "Not available in this version" / manage-state without purchase CTA; mirror how Spotify/Kindle handle it).
- Entitlements purchased on web still WORK in the app (tier badge, credits balance, active campaigns) — only the buying is removed.
- **Paid SERVICES that are consumed offline/in-person (consultations, incorporation, dev services) are physical-world services → Razorpay/external payment is ALLOWED (Guideline 3.1.5(a)). Keep those flows.** Document the per-flow classification in `APP_STORE_READINESS.md`.
- Implement behind a single `PurchasesEnabled` flag so StoreKit IAP can replace it as a fast-follow. List "StoreKit 2 IAP for premium + credits" in the deferred section.

### 3.2 Configuration & compliance checklist (do + verify each, record in `APP_STORE_READINESS.md`)
- Release config: `API_BASE_URL = https://api.lokips.com/api/v1`; **no localhost/dev URLs reachable in Release**; ATS strict (localhost exceptions are fine to keep but verify they gate nothing in Release).
- No dev affordances in Release builds (`#if DEBUG` audit: dev OTP hints, debug menus, simulator-only scripts).
- Versioning: `MARKETING_VERSION 1.0.0`, build `1`; bundle `com.lokips.ios`.
- Icons: full AppIcon set valid (1024 no-alpha already fixed) + launch screen correct on notched + non-notched sizes.
- `PrivacyInfo.xcprivacy` matches reality post-changes (data types collected, required-reason APIs); usage strings still accurate.
- Push: verify `aps-environment` entitlement + registration path; if push entitlement requires the paid Apple Developer account setup, document the owner step.
- Account deletion: **Apple REQUIRES in-app account deletion (Guideline 5.1.1(v)) for apps with account creation.** If the backend lacks a delete-account endpoint, this is the ONE allowed backend addition: `DELETE /users/me` (soft-delete + session revoke + test) + an iOS Settings entry (and add to web Settings for parity).
- Content moderation hooks Apple checks for UGC apps (Guideline 1.2): report post/user must be reachable (web has report flows — ensure iOS exposes them), blocked-user capability at minimum client-side mute like web.
- Run the full unit test suite + the Mission 3 self-QA flows.
- **Archive proof**: `xcodebuild -project LokipsiOS.xcodeproj -scheme LokipsiOS -configuration Release archive CODE_SIGNING_ALLOWED=NO` (signing-less archive proves Release compiles; actual signed archive needs the owner's Apple Developer team — document the exact owner steps: team ID into project.yml, `fastlane beta` with App Store Connect API key, TestFlight).
- Draft `APP_STORE_READINESS.md` ending with: App Store Connect metadata checklist (name, subtitle, description, keywords, screenshots required sizes, privacy questionnaire answers derived from PrivacyInfo, demo reviewer account credentials — create a dedicated `appreview` user on production with instructions).

### Checkpoints
- **Checkpoint 1** after the audit table (before implementing) — owner confirms priorities + the 3.1.1 Option-B default.
- **Checkpoint 2** after Part 1+2 — owner re-reviews the app in Simulator.
- **Checkpoint 3** — `APP_STORE_READINESS.md` + Release archive result + the owner-action list (Apple account steps).

Begin with the Part 1 audit now; do not implement until Checkpoint 1 is acknowledged.
