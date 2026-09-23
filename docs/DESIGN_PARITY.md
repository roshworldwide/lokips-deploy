# iOS ↔ Web Design Parity

Tracks the restyle of the native SwiftUI app to render the **web** design (Mission 4).
The web app (`src/`) is the single source of design truth; the iOS app is a native
rendering of the web's mobile design. Logic is untouched — views only.

## Design tokens (extracted from `src/index.css` + the literal palette in `src/pages/Auth.tsx`)

The web's `:root` "indigo" oklch tokens are overridden in practice by a literal
X-style palette across the pages — that literal palette is the truth:

| Token | Light | Dark (web `.dark`, X-dim) | iOS (`Color.lokips…`) |
|---|---|---|---|
| brand / primary | `#1D9BF0` | `#1D9BF0` | `.lokipsBlue` |
| ink / foreground | `#0F1419` | `#E7E9EA` | `.lokipsInk` |
| muted | `#536471` | `#71767B` | `.lokipsMuted` |
| border / divider | `#CFD9DE` | `#2F3336` | `.lokipsBorder` |
| hover / pressed | `#EFF3F4` | `#16181C` | `.lokipsHover` |
| surface / card | `#FFFFFF` | `#16181C` | `.lokipsSurface` |
| background | `#FFFFFF` | `#000000` | `.lokipsBackground` |
| error / destructive | `#F4212E` | — | `.lokipsError` |
| success | `#00BA7C` | — | `.lokipsSuccess` |

- **Type:** Inter (sans, var TTF) + JetBrains Mono (code). `LokipsFont.sans(size, weight)` / `.mono(…)`.
- **Shape:** pill buttons (`Capsule`), cards/modals 16pt corners, inputs 4–10pt with a `#CFD9DE` → `#1D9BF0`(focus)/`#F4212E`(error) border.
- **Brand mark:** the real `lokips-logo.jpg` in a circular crop, `objectFit: cover` + `scale(1.2)` — never a generated "L" glyph.
- **Icons:** web uses lucide outline icons → SF Symbols mapped 1:1 by metaphor/weight.

## Foundation (`DesignSystem.swift`)
`Color.lokips*` adaptive tokens (light+dark) · `LokipsFont` · `LokipsPillButtonStyle`
(filled/outline/outlineBrand) · `lokipsCard()` · `LokipsFloatingField` (web `FloatingInput`).

## Batch status

| Batch | Screens | Web ref | Status |
|---|---|---|---|
| 0 — Foundation | DesignSystem, Inter/JetBrains Mono fonts, real logo asset | `src/index.css`, `src/pages/Auth.tsx` | ✅ committed (fonts verified loading) |
| 1 — Auth surface | Welcome, Sign in, Create account, onboarding | `src/pages/Auth.tsx` | ✅ awaiting owner review |
| 2 — Core social | Feed, PostCard, post detail + replies, compose | `src/components/Cards.tsx`, `UniversalPostActions.tsx` | ✅ awaiting owner review |
| 3 — People & comms | Profile, Edit profile, Messages, Notifications, Search | — | ☐ |
| 4 — Everything else | Clubs, Jobs, Tools, Premium, Settings, More, Videos | `src/pages/Premium.tsx` | ☐ |

Screenshot pairs live in `qa/parity/{web,ios}/<screen>.png` (gitignored).

## Batch 1 — Auth surface (web ref → iOS view)

| Screen | Web source | iOS view | Screenshot pair | Notes |
|---|---|---|---|---|
| Welcome | `Auth.tsx` landing | `AuthLandingView.swift` | `01-welcome` | real circular logo + "It Starts Here / Join Now." + Google/Apple → or → blue "Create account" → terms → "Already have an account?" → outline "Sign in" (blue text) + footer + "Company" pill. Replaces the invented blue-"L"/black-pill screen. |
| Sign in | `Auth.tsx` login modal | `LoginView.swift` | `11-login` | X+logo header, "Sign in to Lokips", Google/Apple, FloatingFields, blue "Sign in", outline-blue "Forgot password?", "Sign up" link. |
| Create account | `Auth.tsx` signup modal | `SignupView.swift` | `10-signup` | X+logo header, "Create your account", FloatingFields (Name w/ 0/50 counter), blue "Create account". |
| Onboarding | `Auth.tsx` onboarding | `OnboardingView.swift` | — | interest chips (blue selected / outline) + real suggested-accounts follow list (via `UserService.search`), web copy + counters + "Next →"/"Finish →". |

**Decisions / deviations (for owner):**
- Google/Apple buttons are included for parity (web has them) → they show a "coming soon" alert (mirrors the web's social-auth message); no real Google/Apple sign-in is wired.
- The web signup is a multi-step modal (Name/Email/**DOB** → Username → Password → **email-verify**). iOS keeps its **single** form (Name/Username/Email/Password/Confirm + Individual/Company toggle), restyled to the web look — the DOB + email-verify steps and the multi-step flow are **not** replicated (they'd need logic/flow changes beyond a restyle). Flag if you want the exact web flow.
- Verified: build green, 20/20 unit tests pass, fonts (Inter) render, palette matches.

## Web Network — inline toggle + Batch 4 (everything else)

- **Web Network fix (owner-flagged):** the home "Social | Web Network" pills now toggle content **inline** (web SPA behavior) instead of pushing a new screen — `FeedTabView.homeTab` swaps the feed ↔ embedded `ToolsListView(embedded: true)` within the same shell (no nav title/back). The compose FAB is context-aware (Social → compose post, Web Network → publish tool). Screenshot `qa/parity/ios/50-webnetwork`.
- **Batch 4 — remaining screens** (Tools/Web Network, Premium, Settings, Clubs, Work/Jobs, Companies, Innovation, Ads Office, Payouts, Revenue Analytics, Support, Edit Profile, Hashtag feed, +shared EmptyState): bulk token pass — every `Color(.label)/.secondary/.systemGray*/.system(size:)` swapped to `Color.lokips*` + `LokipsFont`; black selected-chips / prominent buttons → web blue; dividers → `lokipsBorder`. Verified: clean build, Premium tier cards (`51-premium`) + Settings (`52-settings`) screenshots, 21/21 unit tests.
- *Note:* this pass applies the **web theme/palette + type** app-wide; exact per-screen structural parity for the long-tail screens (Clubs/Jobs/Companies/Ads detail layouts) is iterative — the dominant structure + theme now match; flag any specific screen for a deeper structural pass.

## Batch 3 — People & comms (match web structure + tokens)

| Screen | iOS file | What changed |
|---|---|---|
| Notifications | `NotificationsView.swift` | title "Notifications" + blue "Mark all read"; pill chips → web underline tabs (All · Likes & Reposts · Comments · Followers); type-icon tints + rows → tokens (like=pink, repost=green, reply/follow/message=blue); unread row tint + blue dot |
| Search | `SearchView.swift` | grey pill search bar (web "Search for people, topics, or AI" + mic); scope chips → underline tabs; all result rows → tokens |
| Saved | `SavedView.swift` | segmented control → web underline tabs (Posts · Tools · Ideas); tokens |
| Profile | `ProfileView.swift` | web layout: light-blue banner, overlapping avatar, **right-aligned Edit Profile pill** (Follow=blue / Message=envelope for others), name+verified, @handle, bio, **"Joined …"**, **Followers · Following** (web order), **Posts · Projects · Reposts · Clubs** tabs; tokens throughout (removed the black AnyButtonStyle) |
| Messages | `InboxView.swift`, `ConversationView.swift` | inbox rows + unread badge → tokens (blue); blue compose; chat bubbles own=blue/right, other=`lokipsHover`/left, blue send button, tokens |

Screenshots: `qa/parity/ios/40-profile`, `41-messages`, `42-notifications` vs web `40/41/42`. Build green, 21/21 tests.
**Flagged:** Profile Projects/Reposts/Clubs tabs are structural (only Posts has data → others show an empty state); Messages inbox search bar not yet added; multi-account is "coming soon".

## Nav shell — web mobile header + nav drawer + tab-bar removal (owner directive)

Web source: `XLayout.tsx` (header + swipe), `LogoDropdownMenu.tsx` (drawer), `navigationConfig.ts` (items), `Social.tsx`.

| Piece | iOS | Screenshot |
|---|---|---|
| **Top bar** | `FeedTabView` toolbar: hamburger (left, opens drawer) · real `lokips-logo` (center) · bell + unread badge (right → Notifications) | `31-home-shell` |
| **Nav drawer** (`NavDrawer.swift`, NEW) | left slide-in (85% width) via hamburger **or** left-edge swipe-right; tap-scrim closes. Logo+X header · profile section (avatar/name/@username + "…" account menu: Add existing / Create new) · 12 nav items in web order (Social·Videos·Web Network·Messages·Profile·Saved·Notifications·Work·Executive Room·Finance Office·Services·More) at `text-xl` w/ SF-Symbol icons · **More** submenu (Clubs·Ads Office·Innovation·Dashboard·Help Centre·Services) · Settings & Privacy · red "Log out @user". Items reuse the existing tab-selection + `MoreRoute` profile-stack routing. | `30-drawer` |
| **Bottom tab bar** | **Removed** (web has none) via `MainTabView.showBottomTabBar = false` → `.toolbar(.hidden, for:.tabBar)` on each tab. One-line revert to `true` restores it. | `31-home-shell` (off) vs `32-with-tabbar` (on) |

Route map (drawer → existing iOS view): Web Network→Tools · Saved→Saved · Work→Jobs · Executive Room→Premium · Finance Office→Payouts · Dashboard→Revenue Analytics · Help Centre→Support · Clubs/Ads/Innovation/Settings→their views. **No-iOS-screen** items (Videos, Services) show a "coming soon" toast — flagged for the owner.

## Batch 2 — Core social (web ref → iOS view)

| Screen | Web source | iOS view | Screenshot pair | Notes |
|---|---|---|---|---|
| Home / Feed | `src/pages/Social.tsx` + `Cards.tsx` + `UniversalPostActions.tsx` | `FeedTabView.swift`, `PostCardView.swift`, `PostActionsBar.swift`, `HashtagText.swift`, `MainTabView.swift` | `20-feed` | **Home rework (owner-flagged):** replaced the invented "For You/Following/Trending" underline tabs with the web's **"Social" \| "Web Network"** pill toggle (active pill = web's literal `#296CD8`) + a search icon; "Web Network" pushes the Tools marketplace (web `navigate(AI_NETWORK)`), the search icon switches to the Search tab; added the web's blue compose **FAB** (replacing the top-right pencil). Cards: avatar (0.5pt ring) · bold name · muted @handle · ½-opacity middot · timestamp · "…"; body Inter ink with **blue medium-weight** @mentions/#hashtags; 140-char truncation + blue "Show more"; 6-action bar (reply · repost-green · like-**#F91880**-pink · share · views · save-blue). *Note: the home no longer surfaces the Following/Trending feeds (the web home has no such tabs); the FeedStore still supports them if you want them back.* |
| Post detail | `Cards.tsx` InlinePostDetail | `PostDetailView.swift` | `21-detail` | back+"Post"; large (23pt) body; "10:35 AM · Jun 6, 2026" timestamp; green "Everyone can reply" pill; bracketed Replies/Reposts/Likes stat row; 5-action bar (views omitted); "Replying to @… · Post your reply" + blue Reply pill; restyled reply thread. |
| Compose | `ComposePostView` / web composer | `ComposePostView.swift` | `22-compose` | X+logo+blue "Post" pill (disabled lighter-blue); "What's happening?" muted placeholder; blue toolbar (photo, reply-audience); muted char counter → red past limit. |

**Adversarial verify pass** (4 agents compared each iOS shot to its web ref + audited for logic regressions). Fixed: tap-target shrink + lost reply haptic (regression), missing "Show more" truncation, detail timestamp order, mention/hashtag medium weight, ½-opacity middot, muted compose placeholder, stat-row top divider. **Deliberately kept** (web-faithful or platform-correct, logged for owner): share icon uses the **native** `square.and.arrow.up` (iOS share metaphor) rather than lucide Share2's node glyph; feed body stays **15pt** (the web's mobile `.post-content` override is 15px, not the desktop 16px); no per-post verified badge (the iOS `Post` model carries no `verified` field). Verified: build green, **21/21 unit tests**, no logic/data-flow changes (store calls, navigation, submit/reply untouched; the only behavior add is the native Share sheet).
