# MISSION 6: Exhaustive Element-by-Element Web→iOS Parity

Branch `production-hardening`. Owner directive: **compare every element of the web version against the iOS app, page by page and section by section, and implement every element that is missing or different in iOS.** The iOS app already has a view for almost every web page — so this is primarily **element-level fidelity inside each screen**, plus filling any genuine gaps.

## Canon & rules
- **Web (`src/`) is the absolute design + behavior truth. iOS must look and behave exactly like the web mobile version (390×844).** Never deviate, never invent, never "improve."
- Method per screen: run web (`npm run dev`) and iOS against the **same seeded local backend** so content is identical → screenshot web at 390×844 → screenshot simulator → diff every element → implement → re-screenshot → log.
- Logic/services minimal-touch; backend untouched (it's hardened+tested); commit per page-group; `xcodebuild` green after each group; unit tests stay green.
- This is large — work in the ordered page-groups below, **stop for owner review after each group**. Do NOT do it all in one pass.

## The deliverable: a per-element parity matrix
Create/extend `ELEMENT_PARITY.md`. For EACH screen, list its elements as rows and mark Match / Fixed / N/A-platform. An element = anything a user sees or interacts with: every label, button, icon (exact glyph + color + size), input, tab, badge, count, menu item, empty state, loading state, error state, ordering, spacing, color, font weight, and every interaction (tap, long-press, swipe, pull-to-refresh, infinite scroll). "Looks close" is not "match" — verify against the web source file.

For every screen you also confirm the **5 states** match web: loading, empty, populated, error, and post-action (optimistic update + server reconcile).

---

## Page-group order (web source → iOS view)

Read the web source file as the spec for each. Map lucide icons → SF Symbols 1:1 (same metaphor, web's stroke weight/color/size).

### Group 1 — Auth & onboarding
- `Auth.tsx` (+ modal subcomponents), `Login.tsx`, `Signup.tsx`, `EmailVerification.tsx`, `PhoneVerification.tsx`/`PhoneVerifyModal.tsx`, `ForgotPassword.tsx`, `Onboarding.tsx`, `CreateCompany.tsx` (5-step), `CountryCodePicker.tsx`
- iOS: `Auth/*`, `Companies/CreateCompanyView.swift`, `Components/CountryCodePicker.swift`
- Every field, validation message, step indicator, button label, the username-availability check, interest chips, "follow ≥3" suggestion list, T&C footer text — match exactly.

### Group 2 — Feed & post (highest fidelity bar)
- `Social.tsx`, `Cards.tsx` (PostCard), `InlinePostCreator.tsx`/`PostCreationModal.tsx`/`MobileCreatePost.tsx`, `ThreadCreator.tsx`/`XThreadCreatorModal.tsx`, `PostDetailModal.tsx`/`SinglePostPage.tsx`, `XReplyModal.tsx`, `ThreadedCommentSystem.tsx`/`CommentThread.tsx`/`ReplyThread.tsx`, `MeatballMenu.tsx`, `UniversalShareModal.tsx`/`ShareModal.tsx`, `PostActions.tsx`/`UniversalPostActions.tsx`, `MentionInput.tsx`, `VideoPlayer.tsx`
- iOS: `Feed/*`
- Pin down on PostCard: avatar fallback colors, name/badge/handle/relative-time row, "Show more" threshold + blue color, @mention/#hashtag styling + tap targets, inline code (JetBrains Mono), media grid layouts (1/2/3/4+), action bar (reply/repost/like/share/views/bookmark) icon order + gray `#536471` + liked-red + count format + spacing, reply-permission indicator, thread "Show this thread" link. Compose: char limit, media picker, reply-who dropdown, thread "+", schedule/poll/emoji if web has them.

### Group 3 — Profile & people
- `Profile.tsx`, `EditProfile.tsx`/`EditProfilePage.tsx`, `FollowersFollowing.tsx`, `ProfessionalDetailsDropdown.tsx`, profile-views, `UserAvatar.tsx`/`ProfileAvatar.tsx`, `VerifiedBadge.tsx`
- iOS: `Profile/*`
- Banner, avatar, name+badges, bio, tagline, professional details, location/website/joined, follower/following counts (tappable), Follow/Edit button states, the exact tab set web shows (Posts/Tools-Live/Tools-Offline/Reposts/Clubs/Work/About — match what web renders per account type), subscription badge, open-to-work/hiring chips.

### Group 4 — Messages, Notifications, Search
- `Messages.tsx`, `Notifications.tsx`/`NotificationItem.tsx`, `SearchPage.tsx`/`SearchResultsPage.tsx`/`HashtagSearch.tsx`, `AdvancedSearch.tsx`, `TrendingTopics.tsx`
- iOS: `Messages/*`, `Notifications/*`, `Search/*`, `Feed/HashtagFeedView.swift`
- Inbox row layout, unread badges, conversation bubbles + reply/media/document, message composer. Notifications: filter tabs (All/Interactions/Comments/Follows/Messages), per-type row content + actor avatar, follow-request accept/decline if web shows it. Search: tabs (Trending/News/People or the web set), result sections (users/posts/tools/clubs/jobs/hashtags), voice search, trending list, AI-insight cards + "coming soon" NLP states exactly as web.

### Group 5 — Web Network / Tools marketplace
- `Marketplace.tsx`, `ToolDetail.tsx`, `Publish.tsx`, `EditTool.tsx`, `ManageProjects.tsx`, `CollaborationSection.tsx`, `LibraryUploadSection.tsx`, `ToolCard.tsx`/`Cards.tsx`, `CodeSnippet.tsx`, `CollaborationRequestModal.tsx`, `ToolPublishSuccessModal.tsx`
- iOS: `Tools/*`
- Tool card, category filter, search (Fuse-style behavior or its web equivalent), ToolDetail tabs (Overview/Libraries-code/Comments/Collaborators), pricing card, code-file tree + download, collaboration request/accept/reject, version upload/approve/reject, publish form + plagiarism/dup error states, manage tabs.

### Group 6 — Work / Jobs
- `Work.tsx` (2,733 lines — many sections), iOS: `Jobs/*`
- Browse + animated search, filters (mode/type), job card + HOT badge, job detail, apply form (all fields + hot-application toggle), credits/"Luxury" purchase UI, publisher manage view (applicants, status changes, application detail). Match every section of Work.tsx.

### Group 7 — Clubs
- `Clubs.tsx`, `CreateClub.tsx` (5-step), `ClubDetail.tsx`, `ClubManage.tsx`/`ClubAdminDashboard.tsx`, `ClubPostComposer.tsx`, `CreateClubModal.tsx`/`ManageClubModal.tsx`
- iOS: `Clubs/*`
- Club card, category pills, join/approval states, detail tabs (Posts/Members/About/Moderation), admin dashboard (approve members, promote admin, reports), club post composer.

### Group 8 — Money surfaces
- `Premium.tsx`, `FinanceOffice.tsx`, `RevenueAnalytics.tsx`, `AdsOffice.tsx`, `Analytics.tsx`, `EnhancedDashboard.tsx`
- iOS: `Premium/*`, `Analytics/*`, `Ads/*`, `Payouts/*`
- Premium tier cards (exact tiers/prices/benefits, individual↔company toggle, monthly/yearly), Finance Office funding listings (browse/detail/post/interest→DM), Revenue Analytics (eligibility bars, rate tables, payout flow, banking form w/ masked display), Ads wizard (all 6 steps, CPM values, sub-types), dashboards (KPIs, charts, top posts). **Note the App-Store payment rule from Mission 5 still applies — match web's UI but keep digital-purchase actions gated per that decision.**

### Group 9 — Services, Innovation, Videos, Saved, Support, Settings
- `Services.tsx` (3,431 lines — all 10 services + forms), `Innovation.tsx`, `Videos.tsx`, `Saved.tsx`, `HelpCentre.tsx`/`ContactSupport.tsx`, `Settings.tsx`, `LogoDropdownMenu.tsx` (drawer — verify complete), `LocationPicker.tsx`, `ScrollToTop.tsx`, `SplashScreen.tsx`
- iOS: `Services/*`, `Innovation/*`, `Videos/*`, `Saved/*`, `Support/*`, `Settings/*`, `More/*`, `Components/*`
- Services: all 10 cards + each detail/booking form + payment/success screens. Saved: posts + tools tabs like web. Settings: only the settings web has, each doing what web does (persisting vs decorative — match web's actual behavior). Videos reels. Innovation board.

### Cross-cutting (apply to all groups)
- Shared components: `UserAvatar`, `VerifiedBadge`, `SubscriptionBadge`, empty states, toasts, loading shimmer, country picker, hashtag text — ensure each matches its web counterpart and is used consistently.
- Global: splash screen, scroll-to-top, pull-to-refresh, the nav drawer + header (already approved — just confirm unchanged), relative-time formatting (`6h`, `May 19`), number formatting (`1.2K`), currency (₹).

## Checkpoints
After each page-group: rebuild, relaunch, post **side-by-side web-vs-iOS screenshots for every screen in the group** + the group's `ELEMENT_PARITY.md` section, commit (`iOS element parity — Group N: <screens>`), and **wait for owner review** before the next group. If any web element is genuinely impossible/inappropriate on iOS, mark it N/A-platform with a one-line reason rather than inventing an alternative.

Begin with Group 1.
