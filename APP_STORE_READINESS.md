# Lokips iOS — App Store Readiness (v1.0.0)

Status as of the production-hardening pass. This is the submission checklist +
the list of actions that only you (the account holder) can complete.

---

## 1. Guideline compliance — resolved in-app

| Guideline | Risk | Resolution | Commit |
|---|---|---|---|
| **3.1.1** In-app purchase of digital goods | Razorpay for Premium / job credits / ad funding = **rejection** | `BuildConfig.purchasesEnabled = false` (Option B): those purchase CTAs are hidden on iOS; tiers/credits/campaigns are read-only; web-bought entitlements still apply. StoreKit 2 IAP is the planned fast-follow. | `036a809` |
| **3.1.5(a)** Physical services | — | Bookable **Services** (consultation, incorporation, dev, etc.) are real-world services → kept; booked in-app, paid offline/with the expert (no in-app digital charge). | `42c6444` |
| **5.1.1(v)** Account deletion | Required for account-creation apps | `DELETE /users/me` (soft-delete + anonymize + revoke all sessions; login rejects deleted) + Settings → **Delete account** + web parity. Backend test added (23/23 green). | `a72ae83` |
| **1.2** UGC moderation | Must offer report + block | Post `…` menu: **Hide**, **Block @user**, **Report** — each removes the content from the viewer's feed with confirmation. | `61262c8` |
| Account usability | Backend creates users unverified; iOS never prompted | **Email-verification gate** at signup (RootView, before onboarding). | `96145fd` |

---

## 2. Build / configuration — verified

- ✅ **Versioning**: `MARKETING_VERSION 1.0.0`, `CURRENT_PROJECT_VERSION 1`.
- ✅ **Bundle ID**: `com.lokips.ios`.
- ✅ **API base URL**: Debug → `http://localhost:4000/api/v1`; **Release → `https://api.lokips.com/api/v1`** (no localhost in Release).
- ✅ **ATS**: `NSAllowsArbitraryLoads = false`; only `localhost`/`127.0.0.1` HTTP exceptions (dev server) — never hit in Release (Release is HTTPS).
- ✅ **Privacy manifest**: `PrivacyInfo.xcprivacy` present.
- ✅ **App icon**: `icon-1024.png` is RGB, **no alpha** (Apple-safe).
- ✅ **Launch screen**: `UILaunchScreen` (LaunchBackground color).
- ✅ **Usage strings**: camera, photo library, photo add, contacts, microphone — all present with human copy.
- ✅ **Push**: `remote-notification` background mode + `aps-environment` entitlement.
- ✅ **Dev affordances**: dev OTP hints (“the code is 000000”) and any debug copy are `#if DEBUG`-gated → compiled out of Release. No debug menus.
- ✅ **Release archive**: builds with `-configuration Release archive CODE_SIGNING_ALLOWED=NO` (see §6).

---

## 3. Owner-only actions (cannot be done from code)

1. **Apple Developer Program** — enrolled account + App Store Connect app record for `com.lokips.ios`.
2. **Signing** — distribution certificate + App Store provisioning profile; set `DEVELOPMENT_TEAM` (archive here is signing-less for CI proof only).
3. **Push production cert** — flip `aps-environment` to `production` (Xcode does this automatically when archiving with a distribution profile) + APNs key in App Store Connect.
4. **Production `appreview` user** — create on the production backend so Apple can sign in (credentials in §5).
5. **Production API** — `https://api.lokips.com/api/v1` reachable, TLS valid, seeded enough that the reviewer sees content (feed, Web Network, Services, Finance Office).
6. **Screenshots** — 6.7" + 6.5" (+ 5.5" if supporting) for: Feed, Web Network, Profile, Messages, Services, Finance Office, Videos.
7. **Privacy questionnaire** in App Store Connect — must match `PrivacyInfo.xcprivacy` (data types collected: account, content, contact info, identifiers; not used for tracking).
8. **Privacy Policy URL** + **Support URL** (required fields).

---

## 4. App Store metadata — draft

- **Name**: Lokips
- **Subtitle** (30 chars): “Build, share, fund, get hired”
- **Primary category**: Business · **Secondary**: Social Networking
- **Age rating**: 17+ (UGC) — confirm in the questionnaire.
- **Keywords**: developer,startup,founder,jobs,funding,tools,network,portfolio,clubs,services
- **Description**: a professional network for builders — post + share, publish tools to the Web Network, get hired (Work), raise funds (Finance Office), book services, run clubs, and message peers.
- **What's New (1.0.0)**: First release.
- **Demo account**: see §5. **Notes for reviewer**: “Some purchases (Premium, job credits, ad funding) are managed on the web and shown read-only in the app per Guideline 3.1.1. Services are physical/in-person and are booked in-app, paid offline.”

---

## 5. Reviewer (demo) account

Create this on the **production** backend before submitting:

```
username: appreview
email:    appreview@lokips.com
password: <set a strong password; put it in App Store Connect → App Review Information>
```

Seed it onboarded + email-verified so the reviewer lands straight in the feed (no gate). Pre-follow a few accounts so the feed isn't empty.

---

## 6. Release archive result

See the bottom of this file — appended by the archive run (`ARCHIVE SUCCEEDED` + path).

---

## 7. Deferred to fast-follow (tracked from FEATURE_PARITY_AUDIT.md)

Not blockers; ordered by priority. None affect compliance or the build.

**P1 features — DONE in this pass** (commit refs)
- ✅ Tool management `ManageProjects` (collab accept/reject, version approve/reject, collaborator upload) — `dea17c1`
- ✅ Multi-account switching in the drawer — `3a23062`
- ✅ Jobs applicant status changes (shortlist/accept/reject) — `594840e`
- ✅ Edit-profile professional fields — `7e77213`
- ✅ Profile **Projects** tab shows real data — `77e6aae`

**Deferred items — ALL now completed** (second pass)
- ✅ Profile **Reposts/Clubs** tabs — backend `GET /posts/reposts-by-user/:id` + `GET /clubs/by-member/:id` (existing tables, +tests) + iOS tabs — `b6c3fd1`
- ✅ **Follow-requests + private accounts** — migration 015 (`is_private` + `follow_requests` table), private-aware follow + accept/decline/requests endpoints (+tests, backend 28/28), iOS Notifications section + Settings toggle, web stubs wired — `67df036`
- ✅ **Company create** stepped wizard — `9f67143`
- ✅ Service-aware booking forms (per-category fields + pickers) — `bf8212d`
- ✅ Compose **video upload** — `43a52b3`
- ✅ Settings **interests editor + muted words** — `4e167ab`
- ✅ Premium **monthly/yearly toggle** — `99298a4`

**Intentionally not built** (would be inventing functionality the web doesn't actually have)
- Compose **polls / code snippets / scheduling**: the web has the UI but there are **no backend columns** for them (web-only localStorage mocks). Per "don't invent functionality web doesn't have," these are not added on iOS.
- Compose **threads** (multi-post chains) and per-service **PDF uploads**: lower-value polish, not yet ported.
- In-app **change password**: no authenticated backend endpoint; the existing forgot-password code flow covers credential reset.

**P2 polish**
- Settings sub-sections (muted words, blocked list, interests editor, change password, display-name edit).
- Analytics/Dashboard detail charts; Premium billing-cycle + subscription-type toggles (read-only under IAP gating).
- Compose: video upload, threads, polls, code snippets, scheduling.

**Part 2 (UI/UX defect sweep)** — dark-mode every screen, Dynamic Type one-size-up, ≥44pt tap targets, keyboard avoidance, stale-data refresh — to be logged in `IOS_REVIEW_LOG.md`.

---

### Archive run (verified)

```
$ xcodebuild -scheme LokipsiOS -configuration Release -destination 'generic/platform=iOS' \
    -archivePath build-archive/Lokips.xcarchive archive CODE_SIGNING_ALLOWED=NO

** ARCHIVE SUCCEEDED **
```
- Archive: `ios/build-archive/Lokips.xcarchive`
- App payload: **6.9 MB**
- Release `LokipsAPIBaseURL` in the built Info.plist: **`https://api.lokips.com/api/v1`** (no localhost in Release — confirmed).

Signing-less (CI proof). To produce a `.ipa` for upload, re-archive with a
distribution signing identity + team, then Organizer → Distribute App.
