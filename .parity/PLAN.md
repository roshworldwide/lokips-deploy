web Post-a-Job form"). Display-parity only.

**B17-3 · Post a job: "Application" section (deadline / contact email / website) is missing — MEDIUM**
- **Reference:** Android `FormSection("Application", footer = "https:// is added automatically.")` with three `capitalize = false` fields — "Application deadline (e.g. 2026-08-31)", "Contact email", "Company website (company.com)". Web has Application Deadline (`type="date"`), Contact Email (prefilled `currentUser?.email`), and Company Website with the hint "https:// will be added automatically" plus an onBlur that prepends it.
- **iOS now:** `PostJobView` collects none of these; the last input section is the skills TextField with footer "Up to 30 skills.", then the error section.
- **Fix:** add `Section { … } footer: { Text("https:// is added automatically.") }` with three fields: deadline (a `DatePicker` is the iOS-idiomatic equivalent of web's date input), contact email (`.keyboardType(.emailAddress)`, prefill from `authStore.user?.email`), and website (`.textInputAutocapitalization(.never)`, prepend `https://` on commit). **Same caveat as B17-2: do NOT extend `CreateJobPayload`** — the backend body schema is `.strict()` and Android deliberately keeps these client-side only.

**B17-4 · Apply payload copies "why interested" into `coverNote`, duplicating the answer for publishers — MEDIUM**
- **Reference:** `ApplyJobScreen.kt:167-178` sends two distinct fields: `coverNote = coverLetter.trim()` (empty string when no letter) and `whyInterested = whyInterested.trim().ifEmpty { null }`. Web sends `coverNote: application.coverLetter || undefined` (`Work.tsx:2361`). Backend `coverNote: z.string().max(2000).optional()` (`jobs.routes.ts:281`), so omitting is legal. Publishers render both unguarded — Android `AnswerBlock("Why are you interested?", app.whyInterested)` + `AnswerBlock("Cover letter", app.coverNote)` (`JobApplicationsScreen.kt:405-406`), web `Work.tsx:1513-1527` — the block simply doesn't render when blank.
- **iOS now:** `ApplyJobView.swift:157` sends `coverNote: letter ?? why ?? ""`, so a candidate who leaves the optional cover letter blank has their required why-interested paragraph **persisted as the cover note as well**. iOS masks it locally with the `note != app.whyInterested` guard at `JobApplicationDetailView.swift:146`, but Android and web have no such guard — publishers there see the identical paragraph twice. This is written to the database, so it is not fixable on the read side.
- **Fix:** `ApplyJobView.swift:157` → `coverNote: letter ?? ""` (drop the `?? why` fallback) and delete the now-misleading comment at `:154-156`. `ApplyJobPayload.coverNote` already defaults to `""` (`Job.swift:181`, owned by B9 — read-only here) and the backend accepts empty. Keep the `note != app.whyInterested` guard at `JobApplicationDetailView.swift:146` purely as defensive cover for already-stored legacy rows.

**B17-5 · Post a job: "✨ Ask AI" JD-generation affordance is missing — LOW**
- **Reference:** Android puts a right-aligned HotOrange capsule (`Icons.Outlined.AutoAwesome` 14dp + "Ask AI" 13sp bold white, 12dp/6dp, fully rounded) on the same row as the 13sp muted "Job description" label; tapping toasts "AI JD generation is coming soon" with the sparkle tinted HotOrange. Web has "✨ Ask AI" next to the Job Description label. **Both are non-functional coming-soon affordances.**
- **iOS now:** `PostJobView`'s `Section("Description")` is just the TextField. iOS has the sibling affordance — `JobApplicationsView.swift:50-65` renders exactly this capsule in the toolbar with toast "AI screening is coming soon" — so only the Post-a-Job instance is missing.
- **Fix:** give the Description section a custom header: `Section { TextField(…) } header: { HStack { Text("Description"); Spacer(); Button { ToastCenter.shared.show("AI JD generation is coming soon", systemImage: "sparkles", tint: .orange) } label: { HStack(spacing: 4) { Image(systemName: "sparkles"); Text("Ask AI") }.font(LokipsFont.sans(13, .bold)).foregroundStyle(.white).padding(.horizontal, 12).padding(.vertical, 6).background(Color.orange).clipShape(Capsule()) }.buttonStyle(.plain) } }`. Copy the styling verbatim from `JobApplicationsView.swift:51-64`.

**B17-6 · Job-type picker order puts Contract before Internship — LOW** *(the PostJobView half of B9-10)*
- **Reference:** Android's `jobTypeOrder` (FULL_TIME, PART_TIME, INTERNSHIP, CONTRACT) drives both FilterChips **and** the Post-a-Job employment-type selector; web's Job Type `<select>` (`Work.tsx:1869-1870`) agrees.
- **iOS now:** `PostJobView.swift:36-41` hardcodes Contract before Internship.
- **Fix:** swap the last two `Text(...).tag(...)` lines at `:39-40`. (B9 adds `JobType.displayOrder` in `EnumTypes.swift`; once it lands you may iterate it here instead — either is acceptable, the two edits are in different files.)

**B17-7 · Applications inbox "nothing left" empty state: different title and singular "tab" — LOW**
- **Reference:** `JobApplicationsScreen.kt`, branch `filtered.isEmpty() && filter == null`: title "Nothing left to review", message "Shortlisted, accepted and rejected applications move to their own **tabs**." Its `filterName(null)` returns "All".
- **iOS now:** `JobApplicationsView.swift:116-124` — `emptyTitle` = "No new applications", `emptyMessage` ends "…move to their own **tab**." (singular). `filterName` for `nil` returns "new" (`:129`) vs Android's "All" — currently unreachable, so cosmetic dead-code divergence.
- **Fix:** `:117` → `filter == nil ? "Nothing left to review" : …`; `:122` → plural "tabs". Optionally change `filterName`'s `nil` case to "All".

**B17-8 · Application detail shows a relative "Applied 3d" instead of the full date-time — LOW**
- **Reference:** Android renders `Text("Applied ${RelativeTime.fullDateTime(app.appliedAt)}")` next to the status pill — the publisher gets an exact timestamp on the application itself, while `RelativeTime.short` is used only on the inbox rows. Web's Application header shows the absolute date plus a relative suffix.
- **iOS now:** `JobApplicationDetailView.swift:85` uses `RelativeTime.short(fromUnixMs:)` — the same abbreviated form the inbox row already shows (`JobApplicationsView.swift:181`), so opening the row adds no precision. `RelativeTime.fullDateTime(fromUnixMs:)` already exists (`Utilities/DateFormatting.swift:47-53`, "3:49 PM · May 14, 2026").
- **Fix:** `:85` → `Text("Applied \(RelativeTime.fullDateTime(fromUnixMs: app.appliedAt))")`. **Leave `JobApplicationsView.swift:181` on `RelativeTime.short`** — Android keeps the relative form on inbox rows deliberately. The header HStack may need `.lineLimit(1).minimumScaleFactor(0.8)`.

**B17-9 · Application-detail answer card is titled "Why they're interested" — LOW (weakest confirmed item)**
- **Reference:** Android labels the block with the question exactly as the candidate saw it: `AnswerBlock("Why are you interested?", app.whyInterested)`, rendered `label.uppercase()` at 12sp muted. Web's card heading is likewise "Why are you interested?" (`Work.tsx:1500-1513`).
- **iOS now:** `JobApplicationDetailView.swift:142 card("Why they're interested", icon: "sparkles")`. The sibling cards "Cover letter" (`:147`) and "Current role" (`:152`) match.
- **Fix:** `:142` → `card("Why are you interested?", icon: "sparkles")`. **Defensible as-is** — the third-person phrasing reads correctly for the publisher audience; the only argument for changing is that both references agree on the verbatim question.

---

### B18 — Shared components & design tokens
**Owns:** `Components/UserAvatar.swift`, `EmptyStateView.swift`, `ToastView.swift`, `LoadingShimmer.swift`, `Theme/DesignSystem.swift`, `Features/Settings/SettingsView.swift`, `Features/Services/ServiceDetailView.swift`
**These are app-wide visual changes — screenshot-diff Saved, Inbox, Search, Notifications and Profile after merging.**

**B18-1 · UserAvatar fallback colour is unstable across launches and uses system colours — MEDIUM**
- **Reference:** `UserAvatar.kt:45-54` — `palette = listOf(0xFF1D9BF0, 0xFF00BA7C, 0xFFFF7A00, 0xFFF91880, 0xFF7856FF, 0xFFF4212E, 0xFF00B5C9)` then `color = palette[abs(name.hashCode()) % palette.size]`. Kotlin/Java `String.hashCode()` is language-specified (`s[0]*31^(n-1)+…`), so a given user's initial-circle is the same colour on every launch and device.
- **iOS now:** `UserAvatar.swift:52-57` uses `[.blue, .green, .orange, .pink, .purple, .red, .teal]` indexed by `abs(name.hashValue)`. Swift's `String.hashValue` has been **randomly seeded per process since Swift 4.2**, so the index changes on every app launch — the doc comment directly above ("Stable color per name so the same user always gets the same fallback color") is false. The palette is also SwiftUI semantic colours, different hues from the seven brand hexes and shifting again under Increase Contrast.
- **Fix:** replace the palette with the seven brand hexes via the existing `Color(hex:)` helper (0x1D9BF0, 0x00BA7C, 0xFF7A00, 0xF91880, 0x7856FF, 0xF4212E, 0x00B5C9, in that order) and replace `name.hashValue` with a deterministic Java-compatible hash: `let h = name.unicodeScalars.reduce(Int32(0)) { $0 &* 31 &+ Int32($1.value) }` then `palette[abs(Int(h)) % palette.count]` (guard `h == Int32.min`). Keep the existing 0.18 tint fill + coloured initial.

**B18-2 · EmptyStateView uses system fonts and a bordered-prominent button — MEDIUM**
- **Reference:** `EmptyState.kt:41-69` — icon 44dp tinted `colors.muted`; title `LokipsType.sans(17, SemiBold)` in `colors.ink`; message `LokipsType.sans(15)` in `colors.muted` with 32dp horizontal padding; action `LokipsPillButton(kind = OUTLINE_BRAND, Modifier.padding(horizontal = 48.dp, vertical = 4.dp))`. Container padding vertical 60dp, spacing 12dp.
- **iOS now:** `EmptyStateView.swift:14-33` — icon/padding/spacing match (44pt, `.lokipsMuted`, 60pt vertical, 12pt spacing), but `Text(title).font(.headline)` (SF Pro, no explicit `.lokipsInk`), `Text(message).font(.subheadline)` (SF Pro), and `Button(...).buttonStyle(.borderedProminent)` — a small filled tinted rounded-rect, not the transparent brand-outlined capsule. iOS already ships the matching style: `DesignSystem.swift:105-146 LokipsPillButtonStyle` with `case outlineBrand`.
- **Fix:** title → `.font(LokipsFont.sans(17, .semibold)).foregroundStyle(.lokipsInk)`; message → `.font(LokipsFont.sans(15))` (keep `.lokipsMuted` + 32pt horizontal padding); action → `.buttonStyle(LokipsPillButtonStyle(kind: .outlineBrand))` with `.padding(.horizontal, 48).padding(.vertical, 4)` and the label as plain `Text(action.label)` (the style supplies weight/colour). **Backs Saved, Inbox, Search, Notifications and Profile.**

**B18-3 · Toast chrome uses SF Pro on ultraThinMaterial with a drop shadow — MEDIUM**
- **Reference:** `Toast.kt:96-110` — `Row(Modifier.clip(pill).background(colors.surface).border(0.5.dp, colors.border, pill).padding(horizontal = 16.dp, vertical = 12.dp), spacedBy(10.dp))` with an optional 18dp leading `Icon(tint = shown.icon.tint ?: colors.ink)` and `Text(message, sans(15, SemiBold), colors.ink)`. **Flat — no blur, no shadow.**
- **iOS now:** `ToastView.swift:50-57` — `.font(.subheadline.weight(.semibold)).foregroundStyle(.primary)`, `.background(.ultraThinMaterial, in: Capsule())`, `.overlay(Capsule().stroke(Color(.separator).opacity(0.4), lineWidth: 0.5))`, `.shadow(color: .black.opacity(0.12), radius: 14, y: 6)`. None of the Lokips tokens are used. Padding (16/12), spacing (10) and duration (2s, `:24` ↔ `Toast.kt:85`) already match.
- **Fix:** `.font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)`; `.background(Color.lokipsSurface, in: Capsule())`; `.overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 0.5))`; **delete the `.shadow(...)`**. Size the leading icon to 18pt and change `ToastCenter.Toast`'s `tint` default (`:21`) from `.primary` to `.lokipsInk`. *(B1 moves the ToastHost mount; that touches MainTabView/RootView only — no conflict with this file.)*

**B18-4 · UserAvatar hairline ring uses UIKit's separator colour — LOW**
- **Reference:** `UserAvatar.kt:56/63` — `.border(0.5.dp, LokipsTheme.colors.border, CircleShape)` = #CFD9DE light / #2F3336 dark.
- **iOS now:** `UserAvatar.swift:38 .overlay(Circle().stroke(Color(.separator), lineWidth: 0.5))`. `UIColor.separator` is a translucent grey (≈#3C3C43 @ 29% in light mode), visibly different and untethered from the design system. The token exists: `Color.lokipsBorder` (`DesignSystem.swift:55 .lokipsAdaptive(light: 0xCFD9DE, dark: 0x2F3336)` — an exact match). Ring geometry (`:39-47`) already matches.
- **Fix:** `:38` → `Color.lokipsBorder`. One line.

**B18-5 · PostCardSkeleton placeholders use systemGray fills — LOW**
- **Reference:** `LoadingShimmer.kt:59-73` derives one base colour from the theme — `val base = LokipsTheme.colors.muted.copy(alpha = 0.15f)` — for all five shapes (40dp avatar circle, 120×12 and 64×10 header pills, fillMaxWidth×14 and 200×14 body pills), each `.clip(pill).background(base).shimmer()`.
- **iOS now:** `LoadingShimmer.swift:46-57` uses two different UIKit greys — `Color(.systemGray5)` for four shapes and `Color(.systemGray6)` for the 64×10 pill — tracking neither the muted token nor a single tone; the two-tone header has no reference counterpart. The wide body pill also uses `.frame(maxWidth: .infinity, maxHeight: 14)` (a maximum) where Android fixes `.height(14.dp)`. Shimmer sweep (1.4s linear repeatForever, white @0.35) already matches.
- **Fix:** add `private let base = Color.lokipsMuted.opacity(0.15)` inside `PostCardSkeleton` and use it for all five fills (`:46-57`), dropping the `systemGray6` special case. Change `:55` to `.frame(maxWidth: .infinity).frame(height: 14)`.

**B18-6 · Settings filled pill buttons stretch instead of hugging their label — LOW**
- **Reference:** `SettingsEditors.kt:190-209 SettingsFilledPill`, documented "Filled brand capsule used for Verify/Add — port of `LokipsPillButtonStyle(.filled)`": a `Text` at `sans(14, SemiBold)` with `clip(pill).background(colors.blue).padding(horizontal = 18.dp, vertical = 8.dp)` and **no width modifier**, so it wraps its label. Used at `SettingsScreen.kt:343` ("Verify", after an 8dp Spacer) and `SettingsEditors.kt:323` ("Add", next to a `weight(1f)` field).
- **iOS now:** both call sites use the shared style, whose `makeBody` applies `.frame(maxWidth: .infinity)` unconditionally (`DesignSystem.swift:117-127`). `SettingsView.swift:181-185` is `HStack { …; Spacer(); Button("Verify")… }` and `:304-311` is `HStack { TextField("Add a word...", …); Button("Add")… }` — in both, the pill and its flexible sibling are equally flexible, so SwiftUI splits the free width and the pill renders far wider than Android's compact capsule. That the style is full-bleed by design is confirmed by `ServiceDetailView.swift:59-60`, which bolts on an explicit `.frame(width: 180)`.
- **Fix:** **Do NOT drop `.frame(maxWidth: .infinity)`** — it is load-bearing for the full-width auth/premium CTAs. Add `var hugsContent: Bool = false` to the style and make the frame conditional (`.frame(maxWidth: hugsContent ? nil : .infinity)`) plus 18/8 padding in the hugging case; pass `hugsContent: true` at `SettingsView.swift:184` and `:310`. Simplest alternative if you'd rather not touch the shared style: append `.fixedSize(horizontal: true, vertical: false)` to both Buttons (no `DesignSystem.swift` edit at all).

**B18-7 · Service booking form uses 15pt inputs instead of the 17pt design-system size — LOW**
- **Reference:** Android's shared `LokipsTextField.kt:54/63` renders value and placeholder at `17.sp` with `padding(horizontal = 12.dp, vertical = 14.dp)`; `ServiceBookingSheet.kt:507` renders PickerField's selected value at `LokipsType.sans(17)` with the same 12/14. iOS's own design system agrees: `LokipsTextFieldStyle` (`DesignSystem.swift:172-181`) uses `LokipsFont.sans(17)` with 12/14 — **17pt is the cross-client standard**.
- **iOS now:** `ServiceDetailView.swift`'s private `FormTextField` sets `.font(LokipsFont.sans(15))` (`:654`) with 12/12 padding, and the private `PickerField`'s selected-value label sets `.font(LokipsFont.sans(15))` (`:686`, its 12/14 padding is correct). Every field across all nine booking variants renders two points smaller than Android **and** than iOS's own standard input. Corner radius (8), border and surface colour already match.
- **Fix:** `:654` and `:686` → `LokipsFont.sans(17)`; `:655` `.padding(.vertical, 12)` → `14`. Both types are `private struct`s local to this file, so the blast radius is the booking sheets only. Re-check the nine variants for wrapping afterwards.

---

### B19 — Innovation (nav-hidden; latent until the section is re-enabled)
**Owns:** `Features/Innovation/InnovationView.swift`
**Context that sets the priority:** the Innovation entry is commented out as "temporarily hidden" on both clients (`MainTabView.swift:191-194`, `NavDrawer.swift:53`), so **no user can reach this screen today.** Every item here is a latent gap that surfaces the moment Innovation returns. Schedule last.

**B19-1 · Innovation idea rows have no "Send Message" action — MEDIUM (latent)**
- **Reference:** `InnovationScreen.kt:269-290`, annotated "Send Message — shown only when signed in and viewing someone else's idea (Innovation.tsx:198-203)", gates on `currentUserId != null && currentUserId != idea.userId && idea.userId.isNotEmpty()` and renders a right-aligned blue pill (`clip(RoundedCornerShape(50)).background(colors.blue)`, 16dp/8dp, Send icon 16dp + `Text("Send Message", sans(13, SemiBold), colors.onBrand)`). Tapping calls `InnovationViewModel.openConversation(idea.userId)` (find-or-create DM) and navigates, toasting "Could not open the conversation. Please try again." on failure. Web `Innovation.tsx:198-203` navigates to `/messages`.
- **iOS now:** `InnovationView.swift:86-128 row(for:)` is avatar → name/@handle/time → title → body → tag chips → bookmark toggle, ending at `:118-125`. No Send Message affordance and no messaging service referenced in the file.
- **Fix:** everything needed exists — `InnovationIdea.userId` (`Models/Innovation.swift:6/40`) and `MessageService.findOrCreate(targetUserId:) async throws -> String` (`Services/MessageService.swift:22`). Add `@Environment(\.authStore) private var authStore` + `private let messageService = MessageService()`, then append to the inner VStack of `row(for:)` (after the tag chips, before `:113`): `if let me = authStore.user?.id, me != idea.userId, !idea.userId.isEmpty { HStack { Spacer(); Button { Task { … } } label: { HStack(spacing: 6) { Image(systemName: "paperplane.fill"); Text("Send Message").font(LokipsFont.sans(13, .semibold)) }.padding(.horizontal, 16).padding(.vertical, 8).background(Color.lokipsBlue).foregroundStyle(.white).clipShape(Capsule()) }.buttonStyle(.plain) } }`. In the action: `let id = try await messageService.findOrCreate(targetUserId: idea.userId)`, push the conversation route; on throw `ToastCenter.shared.show("Could not open the conversation. Please try again.")`.

**B19-2 · Innovation is missing the "Can We?" branded header — LOW**
- **Reference:** `InnovationScreen.kt:139-146`, annotated "Branded 'Can We?' tagline — mirrors web page header (Innovation.tsx:148-151)": `Text("Can We?", sans(22, SemiBold), colors.muted, fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), textAlign = Center)` — directly under the TopAppBar, above the search capsule. Web `Innovation.tsx:148-151` renders `<h2 className="text-2xl font-semibold text-muted-foreground">Can We?</h2>` centred in the sticky header.
- **iOS now:** `InnovationView.swift:17-22 body` is `VStack(spacing: 0) { searchField; Divider(); content }` — the search capsule is the first element under the nav bar. Grep for "Can We" in the iOS tree returns nothing.
- **Fix:** insert as the first child of the VStack (`:18`), above `searchField`: `Text("Can We?").font(LokipsFont.sans(22, .semibold)).foregroundStyle(.lokipsMuted).frame(maxWidth: .infinity, alignment: .center).padding(.horizontal, 16).padding(.vertical, 8)`.

**B19-3 · Innovation empty-state message copy — LOW**
- **Reference:** `InnovationScreen.kt:157-163` — `EmptyStateView(icon = Lightbulb, title = "No ideas yet", message = "Be the first to share your IDEA !", actionLabel = "Share an idea")`. Web `Innovation.tsx:157-160` renders the same body — **note the space before the exclamation mark in both clients.**
- **iOS now:** `InnovationView.swift:68-73` — message "Drop the first one." Title and action label already match.
- **Fix:** `:71` → "Be the first to share your IDEA !" (keep the space before "!").

**B19-4 · Innovation author name is not tappable to open the profile — LOW**
- **Reference:** `InnovationScreen.kt:233-238` and `:241` attach the no-ripple profile tap to BOTH the avatar and the author-name `Text` (`Modifier.weight(1f, fill = false).clickable(noRipple, null) { onOpenProfile() }`). Web `Innovation.tsx:172-181` wraps the Avatar and the name in two separate buttons that both navigate to `/profile/${idea.userHandle}`.
- **iOS now:** only the avatar carries `.onTapGesture { path.append(FeedTabView.Route.profile(idea.authorHandle)) }` (`InnovationView.swift:88-89`); the name `Text` (`:93`) has no gesture.
- **Fix:** append the same `.onTapGesture` to `:93` plus `.contentShape(Rectangle())` so the whole label is the hit target. **Do not extend it to the @handle or timestamp** — neither reference makes those tappable.

**B19-5 · Create-idea sheet has a different form model, header and submit copy — LOW (product decision required)**
- **Reference:** `CreateInnovationIdeaSheet.kt` is documented as a "port of web `Innovation` create modal (Innovation.tsx:213-276)" — a **SINGLE free-form field mapped to the idea title**. `:44 MAX_LEN = 1000`; `:86-101` header row "Share Your Innovation" (18sp Bold) with an inline "Post Idea" action (blue when enabled, muted when not) calling `vm.create(content.trim(), "", "", onCreated)` — **empty body, no tags**; `:103-122` a `heightIn(min = 160.dp)` field with placeholder "Share your business idea, AI innovation, or problem-solving concept..." capped at MAX_LEN; `:124-160` a Mood-icon emoji toggle opening a 20-emoji menu (5 per row) on the left and a right-aligned `"${content.length}/1000"` counter. Web `Innovation.tsx:226-273` matches exactly.
- **iOS now:** `InnovationView.swift:179-210 CreateInnovationIdeaView` is a `Form` with `Section("Idea") { TextField("Title"); TextField("Describe it", axis: .vertical) }` and `Section("Tags") { TextField("comma,separated") }`; nav title "New idea", submit "Share", gated on `title.trimmed.count >= 3`; no emoji picker, no 1000-char cap, no counter.
- **Fix (only after product sign-off):** replace the Form with a VStack — header `Text("Share Your Innovation").font(LokipsFont.sans(18, .bold))` with an inline trailing "Post Idea" (blue when `!content.trimmed.isEmpty`, `.lokipsMuted` otherwise); `TextField("Share your business idea, AI innovation, or problem-solving concept...", text: $content, axis: .vertical).frame(minHeight: 160)` with `.onChange` truncating past 1000; an HStack with an emoji Menu (the 20 emoji from `CreateInnovationIdeaSheet.kt:46-50`, 5 per row) and a right-aligned `Text("\(content.count)/1000").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)`; submit as `service.create(CreateInnovationIdeaPayload(title: content.trimmed, body: "", tags: []))`. **Flag before doing it:** iOS's three fields map to the real API — `CreateInnovationIdeaPayload` (`Models/Innovation.swift:55-59`) carries title/body/tags and `row(for:)` (`:100-113`) renders body and tags — so collapsing to the single field means iOS-created ideas stop populating fields its own list row still draws. Decide deliberately which client is the source of truth.

---

## 4. Suggested wave schedule

If you cannot run all 19 batches at once, run them in three waves. Waves are only a staffing convenience — there is no technical dependency between batches except the two contracts in §2.

- **Wave 1 (all high-severity work):** B1, B2, B3, B4, B5, B6, B7, B8, B9, B10, B11, B12, B13
- **Wave 2 (medium-weight polish + the one audible bug):** B14, B15, B16, B17
- **Wave 3 (app-wide visual tokens + latent):** B18, B19 — B18 last among the visual work so its screenshot diff is taken against an otherwise-settled UI.

---

## 5. Backend impact — flagged separately

**No parity gap in this document requires a backend change.** Verified negatives, so no one re-opens them:

| Item | Finding |
|---|---|
| B8-1 company branding | `avatar`/`banner` already exist on `CreateCompanyPayload` (`Models/Company.swift:36-37`) and the server accepts them — client-only. |
| B17-2 / B17-3 Details & Application sections | **Must NOT be added to `CreateJobPayload`.** `backend/src/routes/jobs.routes.ts:15-26 CreateJobBody` is `.strict()` and has no such columns; neither reference transmits them. Display-parity only — sending them would 400. |
| B9-3 job tags | Backend already accepts `tags`; `CreateJobPayload.tags` exists (`Job.swift:112`). Making iOS-posted jobs non-tagless is a **client** change (web sends `[type, mode, ...skills].slice(0, 6)`, `Work.tsx:1761`). |
| B17-4 `coverNote` | `coverNote: z.string().max(2000).optional()` (`jobs.routes.ts:281`) — omitting or sending `""` is legal. Client-only. |
| B6-5 category casing | `tools.routes.ts` only `lower()`s category inside search-ranking SQL (`:236`, `:319`), never on storage — the stored string is the correctly-cased leaf. Client-only. |
| B10-2 ticket email | Android's `CreateSupportTicketPayload` (type/subject/message) doesn't transmit it either — client-side validation only. |
| B4-1 club posts | Club posts are already excluded from main feeds server-side (`posts.routes.ts:435/584/611/678`, `trending.routes.ts:25`, `schema.pg.sql:419`). The bug is purely a client cache misuse. |

**One optional backend hardening (out of parity scope, product's call):**
- `POST /support/callback` is registered behind `optionalUser` with **no tier check** (`backend/src/routes/support.routes.ts:53`). B10-1 restores the client gate that Android and web already have, but the endpoint remains open to free individual accounts on any client or direct call. If phone support is a paid entitlement rather than a UI nicety, mirror `isPhoneEligible` server-side. **Neither reference client implies this exists today, so it is not required for parity — file it separately.**

---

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

## 8. Dedup ledger

Five findings were reported by two independent domain audits and are merged here into a single item. Do **not** implement them twice.

| Merged gap | Reported as | Canonical item | Resolution note |
|---|---|---|---|
| Revenue & Analytics subscriber gate | "Premium, revenue, analytics…" + "App shell…" | **B2-1** | Identical finding, identical fix; the shell copy added no new detail. |
| Drawer add-account / create-account routing | "Auth & onboarding" + "App shell…" | **B13-2** | Two different fixes were proposed; **the Auth version wins** (render `LoginView`/`SignupView` full-screen, as Android does). The shell proposal (`AuthLandingView(initialMode:)`) still shows the marketing landing, which neither reference does. |
| Company-registration gate exit | "Auth & onboarding" (low) + "App shell…" (medium) | **B1-2** | Severity taken as **medium**; both copies independently flagged it as a product decision, which is preserved. |
| "Services" vs "Web Network" title | "Web Network / tools" + "App shell…" | **B6-4** | Same one-line fix. The shell copy contributed the naming-collision evidence (`MoreRouteView.swift:52`), which is retained. |
| Hamburger → DrawerAvatar | "Feed…" (3 sites) + "Messages & notifications" (Inbox only) | **B15-1** (canonical), executed at **B7-3** (Inbox) and **B16-5** (Search) | One gap, three one-line edits, deliberately split across the three batches that own `FeedTabView.swift`, `InboxView.swift` and `SearchView.swift` so parallelism is preserved. No new component is written — `Components/DrawerAvatar.swift` already exists and is untouched. |