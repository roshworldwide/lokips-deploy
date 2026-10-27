## 6. Deliberately NOT changing

Each line is a divergence that was raised and is being **rejected**, with the reason.

**Reference is wrong or self-inconsistent**
1. Availability-hint font 13pt → 12pt (B8-7) — Android renders the identical line at sans(13) in `SignupScreen.kt:423-431` and sans(12) in `CreateCompanyScreen.kt:734-770`; iOS is consistently 13 in both places.
2. SF Symbol sizes vs Material dp (`eye` 13pt vs 16.dp, audience `globe` 13pt vs 15.dp, attach toolbar 16pt vs 18.dp) — the project maps dp→pt at roughly **dp−2** (`SchedulePostDialog.swift:119-120` ↔ `SchedulePostDialog.kt:149`). "Fixing" these breaks the codebase's own convention.
3. `ClubAdminView` `requestRow` / `announcementCard` / `AdminMemberRow` at 12pt radius (B4-4) — web renders these at `rounded-lg` = 12px; Android's 16dp is the outlier.
4. `Job.locationLine` producing "Onsite" (B9-6) — Android's `locationLine` does the same lowercase/capitalize; only the filter chip diverges.
5. Step-4 password fields for an already-signed-in user (B8-3) — both references collect a password and then never use it; that half looks like reference drift, so port the re-verification without it.

**iOS is ahead — changing it would regress**
6. Jobs empty state "Clear filters" action (B9-9) — one-tap recovery neither reference offers; only the copy aligns.
7. `ProfileView.projectRow`'s navigation (B3-5) — Android's `ProjectRow` passes a no-op onClick.
8. iOS's "Checking whether…" wizard messages (B8-4) — Android's `stepBlocked` deliberately excludes CHECKING; keep the extra feedback.
9. `AIToolCard`'s built-in ShareLink (B16-1) — a superset of Android's `onShare = {}` no-op.
10. Inline unblock from the profile banner (`ProfileView.swift:235`, `:458-464`) — fewer taps than Android's route into Settings.
11. Reel caption block (B12-7) — a reasonable Instagram-style affordance; propose adding it to Android/web instead of stripping iOS.

**No iOS equivalent / platform-correct as-is**
12. Backspace-to-remove-last-skill-tag (B3-6) — hardware-keyboard idiom; the per-chip ✕ (`ProfessionalDetailsView.swift:580-587`) already covers removal.
13. VoiceOver label on the post-detail back arrow (B14-4) — stock `NavigationStack` back button is already labelled "Back" by UIKit.
14. A textual "Cancel" in the composer top bar (B5-8, sub-item) — the leading `xmark` is the iOS-idiomatic modal dismissal; optional at best.
15. Android's `hydrated` gate in Edit Company (B8-9) — iOS injects the Company via `init`, so there is nothing to wait for.
16. Voice overlay chrome (red 96dp mic + full-width Cancel pill) vs iOS's existing top-right ✕ / 84pt blue mic (B6-2) — reuse the iOS overlay as-is; pixel-matching Android's is a separate, lower-value item.
17. SwiftUI Menu rendering `Label` icons trailing rather than leading (B13-8) — system-controlled.

**Structural invariants that must survive the refactors**
18. `UserAvatar`'s default `size: 40` — correct for the feed card (`PostCardView.kt:152`) and every other caller; the composer passes 48 explicitly (B5-6).
19. `PostMediaGallery`'s own `.padding(.horizontal, 16)` (`:32/56/111`) — the 4pt step inside the text column is the intended spec, and the file is shared with PostDetailView (B15-2).
20. `FeedStore.prepend` — keep it for the composer's genuine "insert my new post at the top" (B3-1, B4-1 switch to `cache` only).
21. `JobApplicationStatus.label` for `.rejected` — shared by an applicant-facing and a publisher-facing site; rewrite `appliedLabel` instead (B9-5).
22. `ManageWorkView.swift:170`'s "⏳ Under Review" badge — correct for the applicant audience (B9-7 changes only the publisher pill).
23. `EnumTypes` raw values — the wire format; add `displayOrder`/`displayName` instead (B9-6, B9-10).
24. `.frame(maxWidth: .infinity)` in `LokipsPillButtonStyle` — load-bearing for full-width auth/premium CTAs (B18-6).
25. `Features/Notifications` must not reuse `FeedTabView`'s `CaughtUpSection` (B7-2) — a different, much larger component.
26. `PostDetailView.swift:1318`'s 96pt draft thumbnail keeps `scaledToFill` (B14-3) — Android crops there too.
27. `ClubDetailView.swift:429 ClubRoleBadge` (B4-2) — already matches Android's `RoleBadge`.
28. `ToolDetailView.swift:263 Text(status.capitalized)` (B6-5) — single lowercase words, equivalent to Android's `replaceFirstChar`.
29. `Features/Services/ServicesView.swift`'s `.navigationTitle("Services")` (B6-4) — it is the screen genuinely called Services.

**Deferred — correct but not worth the file contention now**
30. **Settings → Blocked accounts deep link.** Android has `SettingsRoute(section: String?)` (`Routes.kt:81`, `MainScaffold.kt:543-549/618`, `SettingsScreen.kt:91/101-103`); iOS's `MoreRoute.swift:43 case settings` carries no associated value and `MoreRouteView.swift:48` maps it with no section, so Settings always opens on its default category (`ProfileView.swift:233-235` admits it in a comment). **The user-facing goal is already served** — iOS unblocks inline from the banner and offers "Unblock @handle" in the overflow, both fewer taps than Android's route. Implementing it would touch five files across four batches (`MoreRoute.swift`, `MoreRouteView.swift`, `SettingsView.swift`, `NavDrawer.swift`, `MainTabView.swift`). **Schedule it single-threaded after all batches land**: change `case settings` to `case settings(section: String? = nil)`, map to `SettingsView(path:initialSection:)` seeding its `@State category` (the `.blocked` case already exists at `SettingsView.swift:16`, routed at `:85`), and update the call sites — the defaulted associated value keeps them source-compatible only if written as `.settings()`.

---
## 7. Product decisions required before implementation

Six items are behaviour changes that a code reviewer cannot settle. Get an answer before the owning batch starts; each has a safe "do nothing" default.

| # | Decision | Owning batch | Default if unanswered |
|---|---|---|---|
| 1 | **Company-registration gate:** does backing out sign the user out (Android) or drop them into the app with a skip (iOS)? The two clients currently disagree; whichever wins, the other must change. | B1-2 (iOS) or Android | Leave iOS as-is, file the Android change |
| 2 | **5-step wizard for signed-in owners:** port Android's re-verification step, but do we also port the password fields both references collect and never use? | B8-3 | Port re-verification only, skip the dead password fields |
| 3 | **"Profile views" count stat:** keep iOS's third stat + its extra network round-trip, or match the two-stat references? | B3-4 | Keep it, but rewrite the factually-wrong comment at `ProfileView.swift:333-334` |
| 4 | **Innovation create-idea form:** collapsing to the reference's single field deletes the body/tags capture only iOS has, which its own list row still renders. | B19-5 | Leave iOS's three-field form; file the divergence |
| 5 | **Reel caption overlay:** strip from iOS for strict parity, or add to Android/web? | B12-7 | Keep on iOS, propose to the other clients |
| 6 | **Profile-tab overflow menu:** keep the iOS-only nav menu (labels fixed) or delete it for strict Android parity? | B1-4 | Keep it; fix only the five drifting labels |

---
