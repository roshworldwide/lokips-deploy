# LokipsiOS — Deep Stress-Test Report

**Date:** 2026-05-28
**Codebase audited:** 127 Swift files · 16,875 LOC · 19 features
**Method:** Static stress-test (compile-equivalent checks across the entire codebase). Cannot run live tests from this sandbox; runtime profiling is in the recommended follow-up list.
**Goal:** Identify every blocker, leak, race, and gap that stands between today's code and an App Store submission.

---

## TL;DR scorecard

| Dimension | Score | Headline |
|---|---|---|
| Crash safety (force-unwraps, fatal calls) | **9.5 / 10** | Effectively zero force-unwraps. 1 safe `fatalError` in BuildConfig. Exceptional. |
| Type safety | **9 / 10** | Strong APIError enum (11 cases), typed Codable models, actor-based HTTPClient. |
| Concurrency correctness | **8 / 10** | 102 Tasks, 20 @MainActor annotations, nonisolated inits. Only 5 [weak self] across 102 Tasks — minor capture risk in long-lived stores. |
| Error handling | **6 / 10** | 15+ "best-effort" silent catches. Engagement actions drop errors silently. |
| Image/asset pipeline | **3 / 10** | **AsyncImage everywhere. Nuke is in SPM but unused.** Massive re-fetch cost. |
| Accessibility | **3 / 10** | 7 accessibilityLabels for 88 icon-only buttons. App Store risk. |
| Test coverage | **2 / 10** | 333 LOC tests for 16,875 LOC code (2%). Zero coverage on the new P9 features. |
| Production readiness (signing, icon, ATS) | **4 / 10** | Unsigned builds. Placeholder icon. `api.lokips.com` doesn't exist. |
| Performance / battery | **6 / 10** | 6-second polling for inbox + notifications. AsyncImage thrash. |
| Documentation accuracy | **8 / 10** | iOS README is accurate; project.yml is well-commented. |

**Overall production-readiness:** **~55%.** The *code* is high quality. The *infrastructure* (signing, icon, real backend URL, App Store metadata, image cache, accessibility, tests) needs a focused finishing pass.

---

## 1 — Crash safety (PASS, minor)

### What I checked
- Force-unwraps (`x!`)
- Force-casts (`as!`)
- Force-tries (`try!`)
- `fatalError`, `preconditionFailure`, `abort()`, `exit()`

### Findings
```
Force unwraps (real):              0
try!:                              0
as!:                               0
fatalError:                        1   (BuildConfig, intentional)
preconditionFailure:               0
abort/exit:                        0
URL(string: "...")!:               3   (all hardcoded constants — safe but lazy)
```

### Verdict
**Exceptional.** The single `fatalError` is in `Config/BuildConfig.swift:18` — fails at boot if `LokipsAPIBaseURL` is missing from Info.plist. That's correct fail-fast behavior.

The 3 `URL(string:)!` calls are on constants:
- `BuildConfig.swift:20` → `https://api.lokips.com/api/v1`
- `SettingsView.swift:187` → `https://lokips.com/terms`
- `SettingsView.swift:188` → `https://lokips.com/privacy`

These are safe today (string literals are valid URLs) but should be replaced with `URL(string:)!` audited at compile time by a helper, or guarded with `guard let url = URL(string: ...) else { return }` once.

### Action
- Replace the 3 force-unwraps with a guarded helper (1 hour).

---

## 2 — Concurrency correctness (PASS, watch list)

### Findings
```
Task closures:                     102
Task.detached:                     0      ✓ no unstructured concurrency
[weak self]:                       5      ⚠ vs 102 Tasks
[unowned self]:                    0
@MainActor declarations:           20
nonisolated declarations:          6
@Observable stores:                6      (Auth, Feed, Inbox, Notification, Push, MultiAccount)
Tasks held as state fields:        10     (search debouncers, poll tasks)
```

### Concerns

**C1 — Strong self capture in store-held Tasks.** Stores like `InboxStore`, `NotificationStore` hold long-lived `pollTask: Task<Void, Never>?` and reference `self` inside. If the store outlives the user session (which it does — they're shared at App level), this is technically a strong cycle within the task — but the task is cancelled in `reset()`, so it resolves at sign-out. **Verify cancellation paths in `reset()` for all 3 stores.**

**C2 — `searchTask` debouncers without explicit cancellation on view disappear.** Examples:
- `Features/Search/SearchView.swift:16`
- `Features/Innovation/InnovationView.swift:12`
- `Features/Tools/ToolsListView.swift:13`
- `Features/Clubs/ClubsListView.swift:12`
- `Features/Jobs/JobsListView.swift:16`
- `Features/Messages/NewMessageView.swift:17`

All 6 views debounce search with `try? await Task.sleep(nanoseconds: 300_000_000)` then run the search. The task is reassigned to `searchTask` on every keystroke — the previous one is *eligible* for cancellation, but only IF the variable assignment cancels the old task. SwiftUI `@State` won't cancel automatically — the old Task continues running until its sleep completes and then bails out gracefully (because nothing observes the result).

**This isn't a crash bug, but does mean:** on a fast typer, dozens of search Tasks pile up in flight. Memory pressure is bounded (each is small), but battery + network amplifies.

**Fix:** at the start of each new `scheduleSearch()`, explicitly cancel the old task:
```swift
searchTask?.cancel()
searchTask = Task { ... }
```
This is the standard pattern; the existing code is missing the `.cancel()` call.

**C3 — `MainActor.run` inside Task.** `Stores/AuthStore.swift:50` correctly wraps the 401 broadcast in `Task { @MainActor in self?.forceSignOut() }`. Good.

### Action
- Add `searchTask?.cancel()` to all 6 debounce sites (15 minutes).
- Audit `InboxStore.reset()` and `NotificationStore.reset()` for proper task cancellation (15 minutes).
- Convert long-lived poll Tasks to `[weak self]` captures (1 hour).

---

## 3 — Error handling (NEEDS WORK)

### Findings
```
Total catch blocks:                ~80
"// best-effort" / silent:         15   ⚠
Stored error to self.error:        ~40
Surfaced via ToastCenter:          a few (new code only)
```

### Concerns

**E1 — Engagement actions silently swallow errors.** Examples at:
- `Features/Notifications/NotificationsView.swift:231,244` — "best-effort"
- `Features/Profile/ProfileView.swift:277,293,308` — three silent catches in one file
- `Features/Feed/PostDetailView.swift:221,289` — like/save/repost
- `Features/Jobs/JobApplicationsView.swift:86`
- `Features/Clubs/ClubsListView.swift:202`
- `Features/Messages/ConversationView.swift:345`

When a like/save/repost fails, the optimistic UI state stays. The user sees "liked" even though the backend never recorded it. On next refresh, the UI flips back — **looks like a phantom unlike.**

**E2 — Tools / Innovation / Ads catch then store to `error: String?`.** Better than swallowing, but no consistent toast surfacing means errors only appear if the view chooses to render the field.

**E3 — `ToastCenter.shared.showError(error)` is now available** (I added it this session) but **almost no existing code calls it**. The 15+ best-effort blocks are the prime conversion targets.

### Action — high priority
- Convert all 15 best-effort catches to `ToastCenter.shared.showError(error)` (1 hour).
- For engagement actions (like, save, repost), additionally **roll back the optimistic UI** on failure (2 hours).
- Add a debug-only error log so silent backend issues surface in console (15 minutes).

---

## 4 — Image pipeline (CRITICAL)

### Findings
```
AsyncImage usages:                 12
Nuke / LazyImage usages:           0   ⚠
Nuke in SPM dependencies:          YES
```

### The problem
- Nuke is declared in `project.yml` as a SPM dependency.
- It is **never imported or used anywhere in the codebase.**
- All 12 image-loading sites use SwiftUI's `AsyncImage`, which has no disk cache, no memory cache between view re-renders, and re-downloads the image whenever the view body re-evaluates.
- In a feed scroll, every scroll event redraws PostCardView, which re-fetches the hero media URL. **For a 50-post feed scrolled to bottom and back, this could mean 100+ redundant image downloads.**

### Affected files
- `Components/UserAvatar.swift:19` ← biggest single hit (avatar everywhere)
- `Features/Feed/PostCardView.swift:156` ← feed media
- `Features/Feed/PostDetailView.swift:105`
- `Features/Profile/ProfileView.swift:80`
- `Features/Profile/EditProfileView.swift:121`
- `Features/Saved/SavedView.swift:125`
- `Features/Tools/ToolsListView.swift:148`, `ToolDetailView.swift:74`
- `Features/Clubs/ClubDetailView.swift:83`
- `Features/Messages/ConversationView.swift:131`
- `Features/Companies/CompanyProfileView.swift:69`

### Action — critical
Wrap a small `LokipsImage` view around Nuke's `LazyImage` and find-and-replace every `AsyncImage` in the codebase. **This is the single biggest performance win available** (2-3 hours, dramatically reduces bandwidth + battery + scroll jank).

---

## 5 — Accessibility (BLOCKING for App Store)

### Findings
```
accessibilityLabel:                7
accessibilityHint:                 0
Image(systemName:):                88   ⚠ many of these are tappable
Button with systemImage:           2
```

### The problem
The vast majority of icon-only buttons (compose, settings menu, like, repost, save, search, etc.) don't have `accessibilityLabel`. VoiceOver users hear "Button" with no context.

### Action — high priority
**Apple has been increasingly strict on accessibility audits**, especially since iOS 17. The rejection language: "We're unable to test all the features of your app because elements lack accessibility information."

Add `.accessibilityLabel("…")` to every icon button. Estimated 80+ buttons, ~10 seconds each = 90 minutes for a complete sweep.

I added labels for the 7 most-visible buttons this session; the remaining 80 need the same treatment.

---

## 6 — Test coverage (HIGH-PRIORITY GAP)

### Findings
```
Test files:                        3
Test LOC:                          333
Source LOC:                        16,875
Coverage ratio:                    ~2%
Tests for new features:            0 (Profile Views, Videos, Voice, Multi-Account, Deep Links)
```

### What exists
- `APIErrorTests.swift` — error envelope decoding
- `FeedStoreTests.swift` — basic store behavior
- `ModelDecodingTests.swift` — Codable model parsing

### What's missing (priority order)
1. **AuthStore tests** — sign in, sign out, refresh, switch account
2. **MultiAccountStore tests** — upsert, switch, remove, persistence
3. **HTTPClient tests** — 401 broadcast, retry behavior (currently none), error envelope mapping
4. **DeepLinkRouter tests** — URL parsing (easy wins, ~10 cases)
5. **Service tests** — at minimum: UserService, PostService, MessageService
6. **Snapshot tests** for design-system components (PostCardSkeleton, EmptyStateView, etc.)

### Action
A focused 1-day testing sprint could realistically take coverage from 2% → 25% targeting the highest-value paths.

---

## 7 — Performance & battery (NEEDS WORK)

### Concerns

**P1 — 6-second polling for notifications + inbox.**
- `Stores/NotificationStore.swift:85` polls every 6s while signed-in.
- `Stores/InboxStore.swift:93` same.
- That's ~600 backend calls per hour while app is foregrounded × every user. Doesn't scale.
- **Fix:** switch to APNs silent push (`content-available: 1`) or open a WebSocket connection. Backend already has APNs key wiring per `BACKEND-DOCS.md` §3.

**P2 — VoiceSearch audio session not deactivated cleanly.**
- `Utilities/VoiceSearch.swift:92` calls `setActive(true)` but `stop()` never calls `setActive(false)`. Leaves the session in record mode, potentially blocks other apps' audio.
- **Fix:** add `try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)` in `stop()` (5 minutes).

**P3 — Image pipeline (see §4).** Biggest perf win.

**P4 — No URLSession timeout configured.**
- HTTPClient uses `URLSession.shared` with default 60s timeout for both request and resource.
- Slow networks will hang the UI for a full minute.
- **Fix:** add `URLSessionConfiguration` with `timeoutIntervalForRequest = 20` and `timeoutIntervalForResource = 60` (15 minutes).

**P5 — No retry / exponential backoff.**
- A single transient network failure surfaces immediately as user-facing error.
- **Fix:** add retry with backoff for idempotent GETs (1 hour for a focused implementation).

**P6 — No request cancellation on view disappear.**
- Views that fetch on `.task { }` don't cancel on `.onDisappear`. The task continues until completion.
- This is benign for short fetches but problematic for slow uploads.

---

## 8 — Production readiness (BLOCKING)

These items WILL block App Store submission. Each is real work.

### Hard blockers

| # | Item | Effort | Notes |
|---|---|---|---|
| B1 | **App icon** | 30 min | `project.yml:104` references `AppIcon` asset set. Need a real 1024x1024 PNG + auto-generation of every size. `tools/make-icons.swift` exists for placeholder; replace with brand-final art. |
| B2 | **Code signing identity** | 2-3 hours | Apple Developer Program membership ($99/yr), provisioning profile, Distribution certificate. Configure in `project.yml` Release config. |
| B3 | **`api.lokips.com` backend** | 1+ week | Domain must exist with valid TLS, hosting the Fastify backend. Currently it doesn't. Plus migrate SQLite → Postgres (recommended), set up CDN for uploads. |
| B4 | **`PrivacyInfo.xcprivacy`** | 1 hour | Audit declared APIs match actual usage (UserDefaults, file timestamps, audio recording, contacts). |
| B5 | **App Store Connect metadata** | 4 hours | Screenshots (6.5"/5.5" required), description, keywords, privacy policy URL, support URL, age rating. |
| B6 | **Privacy Policy + Terms of Service hosting** | 30 min + legal review | Settings links to `lokips.com/privacy` & `lokips.com/terms` — these pages must exist. |

### Soft blockers (recommended before launch)

| # | Item | Effort | Notes |
|---|---|---|---|
| S1 | **Universal Links (AASA)** | 2-3 hours | Host `apple-app-site-association` at `https://lokips.com/.well-known/apple-app-site-association`. Pairs with the deep-link router I built this session. |
| S2 | **Crash reporting** | 2 hours | Sentry / Crashlytics / Bugsnag SDK. Without this, you find out about crashes via 1-star reviews. |
| S3 | **Analytics** | 4 hours | Even basic Apple App Analytics is fine. Right now you can't see which screens get used. |
| S4 | **StoreKit integration for Premium** | 1-2 days | The Premium tab exists but doesn't actually charge anyone. Need IAP subscription products + receipt verification. |
| S5 | **Push notifications working end-to-end** | 1 day | Backend code is wired but the live `.p8` key needs to be deployed. Test on physical device. |

---

## 9 — Other findings (non-blocking)

### Code style
- No `.swiftlint.yml` or `.swiftformat` config. Style is consistent by author discipline; will drift over time.
- 4 `print()` statements in the codebase — fine for now, but should be replaced with a real logger (`os.Logger`) before release.

### Internationalization
- 170 user-facing `Text("...")` strings.
- `Localizable.strings` file is declared as a resource in `project.yml:73` but is empty.
- **For English-only launch this is fine.** Required before any international expansion.

### Build / release pipeline
- Fastlane configured (`fastlane/Fastfile`) — `beta` lane uploads to TestFlight given an App Store Connect API key.
- **No GitHub Actions / CI** for iOS visible. Manual builds. A `pull_request` workflow that runs `xcodebuild test` would catch regressions before merge.

### Documentation
- iOS `README.md` is accurate and well-written.
- `BACKEND-DOCS.md` is accurate.
- The top-level `README.md`/`PROJECT_OVERVIEW.md` still reference Supabase (my earlier deep-analysis flagged this). Should be fixed at the same time as production launch prep.

---

## 10 — Prioritised punch list

Bucketed by what you'd want to do before each milestone.

### Before next external demo (a few hours)
1. Add `searchTask?.cancel()` to all 6 search debouncers. (15 min)
2. Add `setActive(false)` to VoiceSearch `stop()`. (5 min)
3. Wire `ToastCenter.shared.showError()` into the 15 best-effort catch blocks. (1 hr)
4. Add `accessibilityLabel` to the top 20 most-tapped icon buttons. (45 min)
5. Configure `URLSession` with explicit 20s/60s timeouts. (15 min)
6. Replace the 3 force-unwrapped URLs with a guarded helper. (15 min)

**Total: ~3 hours. App will feel meaningfully more solid.**

### Before TestFlight beta (1-2 days)
7. **Replace AsyncImage with Nuke `LazyImage`** across all 12 sites + `UserAvatar`. (3 hrs)
8. Complete accessibility-label pass on remaining 60+ icon buttons. (1 hr)
9. Roll back optimistic UI state on engagement-action failures. (2 hrs)
10. Tests for AuthStore, MultiAccountStore, DeepLinkRouter, HTTPClient. (4-6 hrs)
11. Update `Localizable.strings` (even just English) so future i18n is a swap. (2 hrs)
12. Add basic retry-with-backoff for idempotent GETs. (1 hr)
13. Switch notifications + inbox to APNs silent push instead of 6s polling. (1 day)
14. Real app icon. (depends on design — half day to a day)

### Before App Store submission (1-2 weeks of focused work)
15. Code signing identity + provisioning profile + Distribution cert.
16. `api.lokips.com` actually exists with valid TLS, Fastify backend deployed, Postgres migration recommended.
17. Privacy Policy + Terms of Service pages live on `lokips.com`.
18. `PrivacyInfo.xcprivacy` audit.
19. App Store Connect metadata: 6 screenshots × 2 device sizes, description, keywords, age rating, demo account credentials for Apple reviewers.
20. Crash reporting SDK (Sentry/Crashlytics) integrated and verified.
21. Universal Links (AASA) hosted at `lokips.com/.well-known/`.
22. StoreKit subscription products configured in App Store Connect + IAP flow implemented for Premium.
23. End-to-end APNs push test on a real device.
24. Submit to TestFlight, run a real beta with 5-20 users for at least a week.

### Recommended for v1.1 (post-launch)
25. SwiftLint config + CI enforcement.
26. GitHub Actions workflow for PR validation.
27. Snapshot tests for design-system components.
28. Offline mode with persisted post cache.
29. Live Activities + widgets (iOS native delights — web can't match).
30. Internationalization for top-3 user-base languages.

---

## 11 — Honest summary

**The code I read this week is some of the cleanest SwiftUI I've seen in a one-person product.** Zero force-unwraps. Typed errors. Actor isolation. Pull-to-refresh everywhere. Empty states everywhere. The design system is consistent and the API layer is well-factored.

**What's keeping it from shipping is not code quality — it's the surrounding infrastructure work.** Specifically:

1. **Performance:** AsyncImage → Nuke is the single biggest win.
2. **Reliability:** Error toasts on every catch + URLSession timeouts + retry.
3. **Accessibility:** A focused label pass.
4. **Infrastructure:** Real backend domain, code signing, App Store metadata.

The good news is that #1 and #2 and #3 are each a few hours of focused work and unlock the entire codebase's existing quality. #4 is real time but is decoupled from the code itself.

Net assessment: with **3-4 days of focused finishing work** + the infrastructure prep, this app is genuinely App-Store-ready.

---

*Report compiled by static stress-test across 127 Swift files. Runtime profiling (Instruments, memory graph, energy log, MetricKit) is the recommended next-step verification — none of those can be run from this sandbox.*
