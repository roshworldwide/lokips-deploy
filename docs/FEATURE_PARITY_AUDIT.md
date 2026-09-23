# iOS ↔ Web Feature-Parity Audit (Mission 5, Part 1)

Method: every web route in `src/App.tsx` + major flows compared against the iOS view + backend. Status: **Present** (feature + key sub-actions on iOS) / **Partial** (screen exists, sub-actions/steps/data missing) / **Missing** (no iOS equivalent).

**150 flows audited — 68 Present · 31 Partial · 51 Missing.** (Some Missing rows are sub-actions of one feature, e.g. Services booking modals — see the consolidated action list.)

## Prioritized gap list (Partial/Missing)

| Pri | Status | Flow | Gap | Action |
|---|---|---|---|---|
| P0 | Partial | /signup | iOS SignupView is missing the EMAIL-VERIFICATION-CODE step (step 4 in web). Backend creates users with email_verified=0, but iOS never calls /auth/email-verify endpoints after sign | Add EmailVerificationView sheet after successful signup (triggered when authStore.signUp succeeds). Call requestEmailVerification(email) on  |
| P0 | Partial | /forgot-password (confirm-code endpoint) | iOS uses POST /auth/password-reset/confirm endpoint (token-based), web uses POST /auth/password-reset/confirm-code endpoint (6-digit code-based). iOS has confirmPasswordReset(token | Add support for confirmPasswordResetCode API call in AuthService. Modify ForgotPasswordView to collect 6-digit code in .code step instead of |
| P0 | Missing | /settings (Account section - Deactivate) | Web shows 'Deactivate your account' button in Settings → Account (currently localStorage-only mock). iOS has no deactivation UI. Backend has zero account deletion/deactivation endp | CRITICAL: Implement POST /users/me/delete endpoint in backend. Add Deactivate Account button to iOS Settings (Account section). Backend must |
| P0 | Missing | /manage-projects - admin dashboard | Entire tool management UI missing: Live Tools tab, Offline Tools tab, Collaboration Requests inbox with accept/reject, Pending Updates with approve/reject, My Collaborations showin | Create ManageToolsView with 5 tabs: Live (edit/view/make private/delete), Offline (edit/view/publish/delete), Requests (accept/reject), Upda |
| P0 | Missing | POST /tools/:id/collaborate/:requestId/accept | iOS cannot accept incoming collaboration requests from other users | Add Accept button in ManageToolsView Collaboration Requests tab with confirmation dialog |
| P0 | Missing | POST /tools/:id/collaborate/:requestId/reject | iOS cannot reject incoming collaboration requests | Add Reject button in ManageToolsView Collaboration Requests tab with confirmation dialog |
| P0 | Missing | POST /tools/:id/versions/:versionId/approve | iOS cannot approve version submissions from collaborators | Add Approve button in Pending Updates tab with confirmation and success feedback |
| P0 | Missing | POST /tools/:id/versions/:versionId/reject | iOS cannot reject version submissions | Add Reject button in Pending Updates tab with optional reason input |
| P0 | Missing | GET /collaborations/me - fetch state | iOS cannot fetch incoming collaboration requests, list of tools user collaborates on, or collaborators list with upload status | Call GET /collaborations/me on ManageToolsView load to populate: Requests tab with incoming requests, My Collabs tab with collaborated tools |
| P0 | Partial | Drawer: Multi-Account Switching | Web fully implements multi-account switching: retrieves onboarded accounts from localStorage (excluding seed/demo users), displays account list in drawer menu, 'Add existing accoun | Implement full multi-account flow on iOS: (1) Fetch onboarded accounts from AuthStore or backend /auth/accounts endpoint. (2) Display accoun |
| P1 | Partial | /mobile/create-post - Image/video upload | iOS compose supports image upload only; web supports both image and video. No video upload UI on iOS. | Add video upload support to ComposePostView using AVFoundation or PHVideoRequestOptions from PhotosUI library |
| P1 | Missing | /mobile/create-post - Thread composition | Web allows composing threads (up to 10 posts connected via threadId). iOS compose has no thread UI. | Implement thread post composer in ComposePostView: add button to append additional posts, display thread preview, handle threadId chain duri |
| P1 | Partial | /post/:postId - Report post | Web has report option; iOS has placeholder 'Report post' button marked P3 (not implemented). Web likely sends report via API endpoint. | Implement report post: create ReportPostPayload on backend POST /posts/:id/report, populate with reason/details; wire up iOS button to call  |
| P1 | Partial | /profile/:username | iOS only shows Posts tab with real data; Projects, Reposts, Clubs, Work tabs all show empty state stub. Web has full implementations for all 5 tabs + About Us (company-only). Work  | Implement Projects (tools), Reposts, Clubs, and Work (jobs) tab UI and data fetching in iOS ProfileView. Add company-specific About Us tab.  |
| P1 | Missing | /profile/:username | Web displays free 'Verify' button using localStorage-only mock (no backend call). Backend /users/me/verify API requires paid subscription (throws Forbidden if tier='free'). iOS has | Implement verification flow in iOS: (1) fetch user subscription_tier, (2) show Verify button only if not free tier, (3) call POST /users/me/ |
| P1 | Partial | /edit-profile | iOS missing: Professional Details (current role, company, experience, education, portfolio, achievements, certifications), Company-specific fields (tagline, industry, company size, | Expand EditProfileView form to match web: add currentRole, professionalCompany, industry, companySize, description, phone, country, city fie |
| P1 | Missing | /notifications - follow requests with accept/decline | Web shows a dedicated "Follow requests" section above notifications with Accept and Decline buttons for each pending follow request. iOS does not render this section at all—follow  | Add a dedicated follow requests section to NotificationsView that appears when filter is 'all' or 'follows' and there are pending requests.  |
| P1 | Partial | /tool/:id - browse & request | iOS missing: upload version UI for collaborators, version history/status display, collaborators list with their upload counts, code library downloads | Add Versions tab showing upload queue and history with approval status; add Upload Version button for accepted collaborators; add Collaborat |
| P1 | Partial | /publish - create tool | iOS missing: plagiarism/duplicate file detection, live vs offline listing toggle, technical specs form, use cases list, code libraries upload, pricing type (monthly/yearly/one-time | Add isPublished toggle for draft mode, file upload with local fingerprint validation, technical specs textarea, use cases list input, librar |
| P1 | Partial | POST /tools/:id/versions - collaborator upload | iOS ToolDetailView has Collaborate button but no Upload Version UI for accepted collaborators | Add conditional Upload Version button on detail view (show if user is accepted collaborator); create file picker sheet with version field an |
| P1 | Missing | GET /tools/:id/versions - fetch queue | iOS has no UI to view pending version submissions, approval status, or version history | Implement Pending Updates tab in ManageToolsView showing pending submissions with uploader name, date, file name, and approve/reject buttons |
| P1 | Missing | /finance-office | No iOS equivalent for fund_listings browse, detail view, create listing, or interest marking. Web supports: list all listings (with filter by fundingType/publisherId/search), view  | Implement full Finance Office feature on iOS: (1) FundingListingsView with list/filter/search, (2) FundingDetailView with interest button +  |
| P1 | Partial | /finance-office (navigation drawer mapping) | iOS drawer maps 'Finance Office' label to .payouts (PayoutsView), but web maps to /finance-office (FinanceOffice.tsx for fund_listings). This is a UX discrepancy: users seeking fin | Update NavDrawer.swift line 35 to map 'Finance Office' to a new .financeOffice(MoreRoute) case that routes to a new FundingListingsView. Alt |
| P1 | Missing | /services | iOS has no Services screen. Drawer shows .comingSoon("Services") placeholder. Zero feature folder, zero service. Web shows 10 services with detailed cards: Developer Consultation ( | Implement Services feature: (1) Create ios/LokipsiOS/Features/Services folder with ServicesView.swift and service list/detail architecture m |
| P1 | Missing | /services (list view + card grid) | Web renders all 10 services as a scrollable grid with service cards showing icon, name, tagline, price, response time, and short description. iOS has no equivalent list. | Create services list view: fetch from backend (if GET /services/list exists; otherwise hardcode or add backend endpoint), display in grid or |
| P1 | Missing | /services/{serviceId} (detail view) | Web detail view shows problem statement, solution statement, stats (3 key metrics), "Includes" list, comparison table (others vs Lokips), and step-by-step process. iOS has no detai | Build service detail screen: fetch service from hardcoded data or backend, show full description, stats in badges, includes list, comparison |
| P1 | Missing | /services (booking modals — srv-1: Developer Consultation) | Web srv-1 booking is handled inline (Developer Consultation: likely a simple form asking for issue description/category). iOS has no booking flow. | Implement Developer Consultation booking: modal/sheet with form fields: issue category dropdown, issue description textarea, attach code sni |
| P1 | Missing | /services (booking modals — srv-2: Incorporation Certificate) | Web shows detailed form: company name, number of directors, city, state (dropdown, 28 states + 8 UTs), pincode (6-digit validation). Free service (₹0) — no payment required. iOS ha | Implement Incorporation Certificate booking: modal with form fields: (1) Proposed Company Name (text), (2) Number of Directors (number, 1+), |
| P1 | Missing | /services (booking modals — srv-3: Startup Consultation) | Web form: legal name, industry (31 startup industries), number of directors/founders, startup description, state, city. Shows payment screen (UPI/card/net banking) after form. ₹1,9 | Implement Startup Consultation booking: modal with form: (1) Startup Legal Name (text), (2) Industry picker (31 options: AgriTech, AI/ML, Au |
| P1 | Missing | /services (booking modals — srv-5: Mock Startup Pitch) | Web form: legal name, industry, directors, description, state, city, pitch deck PDF upload (max 20 MB, PDF only). Payment ₹1,499. iOS has no form or file upload. | Implement Mock Startup Pitch booking: modal with form fields matching srv-3 (legal name, industry, directors, description, state, city) PLUS |
| P1 | Missing | /services (booking modals — srv-6: A Day Before Interview) | Web form complex: name, phone, current company, current industry (31 options), applied company, applied company industry (31 options), job type (8 types: Full-Time On-site, Hybrid, | Implement A Day Before Interview booking: modal with form: (1) Full Name (text), (2) Phone (10-digit tel), (3) Current Company (text), (4) C |
| P1 | Missing | /services (booking modals — srv-7: Pitch Your Project) | Web form identical to srv-5 (Mock Pitch): legal name, industry, directors, description, state, city, pitch deck PDF. Payment ₹4,999. iOS has no form. | Implement Pitch Your Project booking: reuse same form as Mock Pitch (srv-5) — legal name, industry, directors, description, state, city, pit |
| P1 | Missing | /services (booking modals — srv-4: AI for Everyone — three tracks) | Web offers 3 separate modals per user type (Student, Professional, Business Owner), each with different form fields. Student: academic level (5 options: HS, UG, PG, Diploma, PhD),  | Implement AI for Everyone booking with 3 user type selection tabs (Student/Professional/Business). (A) Student form: name, phone (auto-fill  |
| P1 | Missing | /services (booking modals — srv-8: Full Stack Web Development & srv-9: Android/iOS Development) | Web likely shows scoping forms for dev services (srv-8 ₹4,999 starting, srv-9 ₹7,999 starting). Expected form fields: project description, tech stack preferences, timeline, budget  | Implement Full Stack Web Development (srv-8) and Android/iOS Development (srv-9) booking: each likely a multi-step modal (1) Inquiry form: p |
| P1 | Missing | /services (booking modals — srv-10: Mental Health Consultation) | Web srv-10 (₹10 per session) likely a simple booking form: name, phone, available time slots, reason for seeking support (optional). Confidential messaging implied. iOS has no form | Implement Mental Health Consultation booking: simple form with name, phone, preferred session time/date picker, brief reason/concern (option |
| P1 | Partial | /services (backend service list — missing endpoint) | Backend currently has POST /services/bookings and GET /services/bookings/{me,id} for booking CRUD, but NO GET /services or GET /services/list endpoint. Service metadata (10 service | Add GET /services/list endpoint in backend/src/routes/services.routes.ts returning array of service objects: id, name, icon (emoji string or |
| P1 | Missing | /services (payment integration — Razorpay) | Web shows payment method selection (UPI, Card, Net Banking) post-booking, delegates to Razorpay via order object (keyId, orderId, amount). iOS has no Razorpay integration or paymen | Integrate Razorpay checkout in iOS: (1) After form submission and booking creation (POST /services/bookings), receive razorpay block in resp |
| P1 | Missing | /services (form file uploads — PDFs) | Web allows PDF uploads for srv-5 (Pitch Deck, max 20 MB), srv-6 (Resume, max 10 MB), srv-7 (Pitch Deck, max 20 MB). Client-side validation only (file type, size). iOS has no file p | Implement iOS file upload: (1) For services requiring PDF uploads (srv-5, srv-6, srv-7), add file picker in booking form using UIDocumentPic |
| P1 | Missing | /services (form state/city pickers — 36 Indian states/UTs) | Web uses a large dropdown with 36 state/UT options (Andhra Pradesh, Arunachal Pradesh, ... , West Bengal, plus UTs). iOS has no picker component for this. | Add state/UT picker to iOS booking forms (srv-2, srv-3, srv-4 student/professional/business, srv-5, srv-6, srv-7). Implement either: (1) Dro |
| P1 | Missing | /services (form industry picker — 31 startup industries) | Web uses a large dropdown with 31 industry categories (AgriTech, AI/ML, Automotive, ... , Other). iOS has no picker. | Add industry picker to iOS booking forms (srv-3, srv-4, srv-5, srv-6, srv-7, etc.). Implement searchable picker or dropdown with 31 hardcode |
| P1 | Missing | /services (form job type picker — 8 job types) | Web srv-6 (Interview Prep) includes job type picker: Full-Time (On-site/Hybrid/Remote), Part-Time, Contract, Freelance, Internship, Apprenticeship. iOS has no picker. | Add job type picker to srv-6 booking form (A Day Before Interview). 8 options as defined in JOB_TYPES. |
| P1 | Partial | /work (applications review & status) | Web allows status change (shortlist/accept/reject) from ManageWorkPage applicant list view with updateApplicationStatus(). iOS JobApplicationsView lists applications but does not s | Add application status-change UI to JobApplicationsView: add action buttons (Shortlist, Accept, Reject) per application row, with confirmati |
| P1 | Partial | /create-company | Web is 5-step wizard (Step 1: Basic Info + Branding, Step 2: Contact & Location, Step 3: Description, Step 4: Account Credentials, Step 5: Email Verification). iOS shows single-for | Refactor CreateCompanyView to implement 5-step wizard UI: (1) basic info + logo/banner, (2) contact/location, (3) description/tagline, (4) a |
| P1 | Missing | /videos | Web has full Videos page with vertical-scroll reels (TikTok-style), demo reels, like/repost/comment/share/mute actions, back button, reel counter. No iOS Videos view exists at all | Implement new VideosView in Features/Videos/VideosView.swift: vertical scroll container with ReelItemView for each video, support lazy-loadi |
| P1 | Missing | /videos | Videos/Reels page does not exist on iOS. Web shows demo reels with video playback, likes, reposts, comments. iOS NavDrawer has Videos item mapped to .comingSoon('Videos') with no b | Create VideosView.swift with reel feed, video playback, engagement actions (like/repost/comment), and author profile navigation. Integrate w |
| P1 | Partial | /finance-office | Web's Finance Office is a FUNDING MARKETPLACE (equity/debt fundraising discovery with investor interest tracking). iOS Payouts screen only handles payout management and banking det | Create FundingOfficeView.swift that displays fundraising opportunities (like web), allows users to post funding requests, mark investor inte |
| P1 | Missing | /services | Services marketplace (consulting, professional services) does not exist on iOS. Web shows service listings (Developer Consultation, Marketing Strategy, etc.) with pricing, booking  | Create ServicesView.swift with service listings, search/filter, service detail view, and booking/inquiry flow. Integrate with /services back |
| P1 | Partial | Drawer Item → iOS Destination Mapping | Most items route correctly, but two critical gaps: (1) Videos drawer item (.comingSoon('Videos')) has no iOS view. (2) Services drawer item (.comingSoon('Services')) appears in mai | Implement Videos and Services views (see entries above). Fix web Services inconsistency: either enable /services or remove from UI. |
| P1 | Partial | More Menu: All Items | Web More menu: [Clubs, Ads Office, Innovation, Dashboard, Help Centre, Services (coming soon)]. iOS More menu: [Clubs, Ads Office, Innovation, Dashboard, Help Centre, Services (com | See dashboard and services entries above. |
| P2 | Missing | /mobile/create-post - Polls | Web supports poll creation (showPoll state). iOS compose has no poll UI or backend integration. | Add poll builder to ComposePostView: toggle poll mode, text fields for poll options (2-4), send pollOptions array in CreatePostPayload. Back |
| P2 | Missing | /mobile/create-post - Code snippets | Web has full code editor modal (CodeEditorModal) for syntax-highlighted snippets. iOS compose completely lacks code snippet support. | Port CodeEditorModal logic to iOS: add syntax language picker, code textarea, and codeSnippets array handling. Use Web API code serializatio |
| P2 | Missing | /mobile/create-post - Post scheduling | Web has SchedulePostPicker modal for scheduling posts. iOS has no scheduled post UI or API integration. | Add DatePicker to ComposePostView to select scheduledDate; backend already supports scheduling via posts route. Store date in submission pay |
| P2 | Partial | /settings (Account section) | iOS Account section shows Name, Username, Email, Phone/verify only. Web has all above plus: editable Display Name, changeable Password, Phone verification modal, Email verification | Add to iOS Account section: (1) Edit Name field with save/cancel, (2) Change Password button → ChangePasswordView, (3) Email verification st |
| P2 | Partial | /settings (Privacy section) | Web has: Private account toggle (API-backed, functional), Who can message dropdown, Discoverability toggle, Show location toggle. iOS has: Private account toggle (disabled/UI-only, | iOS: Uncomment/enable Private account toggle once backend adds is_private column. Add Who Can Message dropdown + Discoverability/Show Locati |
| P2 | Missing | /settings (Content section - Interests) | Web shows editable 'Your Interests' grid with 15 AI/ML topics (toggleable tags). iOS Settings has no interests UI. Interests are persisted to backend and used for feed personalizat | Add Interests section to iOS Settings Content. Implement toggleable tag grid (or picker) with same 15 topics from web. Call PATCH /users/me  |
| P2 | Missing | /settings (Content section - Muted Words) | Web has full Muted Words UI: display list of muted words with remove buttons, add new word input + Add button. iOS Settings has zero muted words functionality. | Add Muted Words subsection to iOS Settings Content. Show list of saved words with swipe-to-delete or X button. Add input field + Add button  |
| P2 | Missing | /settings (Blocked & Muted section) | Web has full Blocked & Muted section with user lists (avatar, name, @username) + Unblock/Unmute buttons for each. iOS just shows placeholder text 'No one is blocked.' No ability to | Implement iOS Blocked & Muted section: fetch blocked/muted user lists from backend/localStorage. Display as scrollable list with user cards  |
| P2 | Missing | /settings (Display Name edit) | Web Settings → Account allows user to edit Display Name inline (click Edit → input field → Save/Cancel). iOS Account section shows Name as read-only LabeledContent. | Convert iOS Account section Name from LabeledContent to editable field. Add Edit button → toggle to TextField → Save/Cancel buttons. Call PA |
| P2 | Missing | /settings (Password change) | Web Settings → Account has Change Password button that opens ChangePasswordModal. iOS has no password change UI. | Add Change Password button to iOS Account section. Implement ChangePasswordView modal (or sheet) with old password, new password, confirm pa |
| P2 | Partial | /saved | Web shows a single flat Posts list only (line 4: fetchSavedPosts, line 49: single PostCard). iOS has three tabs (Posts, Tools, Ideas) with separate load handlers per tab. Web does  | Add Tools and Ideas tabs to the web Saved page. Create endpoints GET /posts/saved and GET /tools/saved, then implement tab switching UI (Pos |
| P2 | Partial | /search/results | Web results page shows tabs: People \| Posts \| Web Network (tools) \| Work (jobs) \| Who to Follow (line 240-246). iOS SearchView shows tabs Trending \| News \| People at the top  | iOS already shows comprehensive search results categories. Web should consider surfacing trending and news tabs similar to iOS, or clarify t |
| P2 | Partial | /search/results - top/latest filter | Web search results show Top/Latest filter pills for Posts and Web Network (tools) tabs (lines 552-577). iOS SearchView does not render a filter selector in the results list. | iOS: Add a Top/Latest filter UI similar to the scope bar pattern in SearchView. Store filter state and pass it to the search service's searc |
| P2 | Missing | /edit-tool/:id - edit metadata | No tool editing capability on iOS after publish | Add edit form accessible from ManageToolsView: name, description, category, website URL, price, tags |
| P2 | Partial | /premium (billing cycle toggle) & /premium (subscription type toggle) | iOS lacks monthly/yearly billing cycle toggle (lines 340-367 web) and individual/company subscription type toggle (lines 313-338 web). Web shows: (a) Monthly vs Yearly buttons with | Add (a) BillingCycle picker (Monthly/Yearly) to PremiumView with yearly savings badge, (b) SubscriptionType toggle (Individual/Company) with |
| P2 | Partial | /dashboard | EnhancedDashboard.tsx (~350+ lines) is a comprehensive dashboard with: impression chart over time, post performance grid, engagement metrics, audience demographics, top posts/tools | Extend RevenueAnalyticsView to include (a) line chart of impressions over 7/14/30 days, (b) audience demographics section (age groups, top c |
| P2 | Missing | /analytics | Analytics.tsx (~500+ lines) provides detailed engagement analytics: engagement trends chart, demographics (age groups, locations, device types), performance metrics, trending/top c | Clarify with product if Analytics page should be accessible on iOS. If yes: create AnalyticsView showing engagement trends (likes/comments/s |
| P2 | Partial | /revenue-analytics | Web RevenueAnalytics shows (a) eligibility card with follower/impression requirements by tier with progress bars, (b) earnings estimates (low/high range) broken by videos/posts/too | Add eligibility card section in RevenueAnalyticsView showing follower & impression requirements by tier with progress indicators. Add earnin |
| P2 | Missing | /help | Web has full HelpCentre with searchable FAQ by category, quick links (Privacy Policy, Terms, etc.), contact support button, bug report modal. No iOS Help view exists | Implement new HelpView in Features/Support/HelpView.swift (or rename/extend from existing SupportView): add FAQ list with category filter, s |
| P2 | Partial | /dashboard | Web Dashboard (EnhancedDashboard) shows full analytics: total posts, likes, reposts, impressions, followers, profile views, top posts, and optionally company analytics. iOS Revenue | Enhance RevenueAnalyticsView to include full overview grid matching web (posts, followers, profile views, impressions, reposts, likes). Fetc |
| P2 | Missing | /manage-projects | Manage Projects page (for editing user's published tools) exists on web but no iOS equivalent. No ManageProjectsView.swift. This is accessible via web sidebar but not on iOS drawer | Create ManageProjectsView.swift to list user's published tools and allow editing. Add navigation item to Profile tab menu (similar to profil |
| P3 | Missing | /mobile/create-post - Location tagging | Web has LocationPicker modal for adding location to posts. iOS has no location picker or geolocation support. | Add location picker to ComposePostView using Core Location (CLLocationManager) and Apple Maps API or open-source geocoding; send location in |
| P3 | Partial | /hashtag/:tag - Posts tab with Top/Latest filter | Web hashtag search shows Posts/Tools/People tabs with Top/Latest filter pills. iOS HashtagFeedView only shows posts with no sorting options. | Add Top/Latest filter toggle to HashtagFeedView; implement sorting logic (engagement vs createdAt) matching web. Consider adding Tools/Peopl |
| P3 | Missing | /hashtag/:tag - Tools & People tabs | Web hashtag search includes Tools and People recommendation tabs. iOS only shows hashtag posts. | Extend HashtagFeedView with segmented picker for tabs; add tool search and user recommendation logic. Requires backend hashtag endpoints for |
| P3 | Missing | Post quote/quote-tweet functionality | Neither web nor iOS supports quote posts/quote tweets. Backend likely needs new route for quote posts. | FUTURE: Implement quote posts backend POST /posts/:id/quote, frontend UI in post actions menu, iOS equivalent. Blocked by web implementation |
| P3 | Partial | /settings (About section) | Web has: Terms, Privacy Policy, Community Guidelines, Help Centre, Contact Support, + Logout button. iOS has: Version, Build, Terms, Privacy, + Sign out button. Missing: Community  | Add Community Guidelines, Help Centre, and Contact Support link rows to iOS Settings About section before Sign Out. |
| P3 | Partial | /search - hashtag detection and redirect | Web detects hashtag queries (lines 186-189) and redirects to /search/results immediately. iOS does not have this redirect logic; hashtag queries enter the normal search flow. | iOS should detect hashtag queries at the searchField onChange level and push directly to a hashtag results route or trigger a dedicated flow |
| P3 | Missing | /search - trending topics | Web SearchPage displays trending hashtags with category and post count in the Trending tab (lines 283-309). iOS SearchView does not have a trending section; it goes straight to que | iOS: Add a Trending tab to SearchView similar to web, fetching trending hashtags from backend. Backend: Create GET /search/trending endpoint |
| P3 | Missing | /search/results - 'Who to Follow' section | Web search results include a 'Who to Follow' tab (lines 240-246) that shows user recommendations based on search context. iOS does not have this feature. | iOS: Add a 'Who to Follow' scope option to SearchView (similar to .people, .posts) that fetches and displays recommended users based on the  |
| P3 | Missing | /search - voice search | Web implements voice search with browser Web Speech API (useVoiceSearch hook, lines 73, 249-254), showing a listening overlay and pulsing mic. iOS shows a mic icon in the search fi | iOS: Implement voice search using AVAudioEngine or SpeechFramework. Trigger speech recognition on mic button tap, capture transcript, and po |
| P3 | Missing | /search/results - news tab | Web SearchPage has a News tab (lines 115-170) showing mock news posts. iOS does not have a news feature. | iOS: Add a News scope or create a separate news endpoint. Backend: Create GET /news endpoint returning curated news posts. Web: Move news mo |
| P3 | Partial | /premium (comparison table) | Web includes detailed feature comparison table (Compare Rows from subscriptionTiers.ts) showing Free/Portfolio/Bureaucrat features side-by-side. iOS shows only individual tier card | Add expandable comparison section in iOS showing table of key features across all three tiers (e.g., verified badge, profile placement, supp |
| P3 | Partial | /dashboard (route name ambiguity) | Web has /dashboard (EnhancedDashboard) separate from /revenue-analytics (RevenueAnalytics). iOS merges both into RevenueAnalyticsView. Drawer (NavDrawer.swift line 46) labels it 'D | Consider renaming iOS RevenueAnalyticsView to DashboardView or clarify that Dashboard and Revenue Analytics are unified on iOS. Ensure both  |

## Full audit (by group)

### Authentication Routes & Features
> Critical gaps identified: (1) iOS signup completely skips the email-verification-code step that web implements (backend creates users unverified). (2) iOS forgot-password uses token-based reset while web uses 6-digit code confirm flow. (3) iOS has post-signup phone verification not in web. Onboarding parity is Present on both.

| Status | Web route | Web file | iOS view | Pri |
|---|---|---|---|---|
| Present | /auth | src/pages/Auth.tsx | Features/Auth/AuthLandingView.swift | P0 |
| Present | /login | src/pages/Login.tsx | Features/Auth/LoginView.swift | P0 |
| Partial | /signup | src/pages/Signup.tsx + Auth.tsx (step 1-3) | Features/Auth/SignupView.swift | P0 |
| Present | /onboarding | src/pages/Auth.tsx + src/pages/Onboarding.tsx | Features/Auth/OnboardingView.swift | P0 |
| Partial | /forgot-password (confirm-code endpoint) | src/components/ForgotPassword.tsx | Features/Auth/ForgotPasswordView.swift | P0 |
| Present | (none - web has no phone verification) | (none) | Features/Auth/PhoneVerifyView.swift | P2 |
| Present | /auth (onboarding step 1-2) | src/pages/Auth.tsx (selectedTopics, followedUsers logic) | Features/Auth/OnboardingView.swift | P0 |

### Social Feed & Post Management
> iOS has basic feed and compose functionality but is missing several advanced post creation features and social actions available on web. The backend supports all features; iOS UI has not been implemented.

| Status | Web route | Web file | iOS view | Pri |
|---|---|---|---|---|
| Present | / | src/pages/Social.tsx | Features/Feed/FeedTabView.swift | P0 |
| Present | / - Social \| Web Network toggle | src/pages/Social.tsx (lines 689-698) | Features/Feed/FeedTabView.swift (lines 106-107) | P0 |
| Present | / - Pull-to-refresh | src/pages/Social.tsx (RefreshableContent component, lines 711) | Features/Feed/FeedTabView.swift (line 199: .refreshable) | P0 |
| Present | / - Infinite scroll pagination | src/pages/Social.tsx (lines 104-120) | Features/Feed/FeedTabView.swift (lines 188-189) | P0 |
| Present | /post/:postId | src/pages/SinglePostPage.tsx | Features/Feed/PostDetailView.swift | P0 |
| Present | /post/:postId - Threaded replies | src/pages/SinglePostPage.tsx (PostReplyThread component, line 216) | Features/Feed/PostDetailView.swift (lines 37-40, 165-173) | P0 |
| Present | /mobile/create-post - Basic compose | src/pages/MobileCreatePost.tsx | Features/Feed/ComposePostView.swift | P0 |
| Partial | /mobile/create-post - Image/video upload | src/pages/MobileCreatePost.tsx (lines 266-274) | Features/Feed/ComposePostView.swift (lines 96-86: PhotosPicker for images only) | P1 |
| Present | /mobile/create-post - Reply settings | src/pages/MobileCreatePost.tsx (lines 224-261) | Features/Feed/ComposePostView.swift (lines 103-117) | P0 |
| Missing | /mobile/create-post - Thread composition | src/pages/MobileCreatePost.tsx (lines 85-104, 193-222) | (none) | P1 |
| Missing | /mobile/create-post - Polls | src/pages/MobileCreatePost.tsx (lines 30, 276-283) | (none) | P2 |
| Missing | /mobile/create-post - Code snippets | src/pages/MobileCreatePost.tsx (lines 296-303, 369-380) | (none) | P2 |
| Missing | /mobile/create-post - Post scheduling | src/pages/MobileCreatePost.tsx (lines 31, 305-324) | (none) | P2 |
| Missing | /mobile/create-post - Location tagging | src/pages/MobileCreatePost.tsx (lines 32, 326-345) | (none) | P3 |
| Present | /post/:postId - Post actions (like/repost/share/save) | src/components/UniversalPostActions.tsx | Features/Feed/PostActionsBar.swift | P0 |
| Partial | /post/:postId - Report post | src/components/MeatballMenu.tsx or similar (inferred from post context) | Features/Feed/PostCardView.swift (lines 62-70: confirmationDialog shows 'Report post' as P3 TODO) | P1 |
| Present | /post/:postId - Delete own post | backend/src/routes/posts.routes.ts (DELETE /posts/:id, lines 204-213) | Features/Feed/PostCardView.swift (lines 62-64, 189-196) | P0 |
| Present | /hashtag/:tag search results | src/pages/HashtagSearch.tsx | Features/Feed/HashtagFeedView.swift | P0 |
| Partial | /hashtag/:tag - Posts tab with Top/Latest filter | src/pages/HashtagSearch.tsx (lines 235-319) | Features/Feed/HashtagFeedView.swift (no sorting UI) | P3 |
| Missing | /hashtag/:tag - Tools & People tabs | src/pages/HashtagSearch.tsx (lines 264-384) | (none) | P3 |
| Present | Global search with scopes | src/pages/SearchPage.tsx or SearchResultsPage.tsx | Features/Search/SearchView.swift | P0 |
| Missing | Post quote/quote-tweet functionality | (not found in codebase - not yet implemented on web) | (none) | P3 |

### iOS↔Web Feature Parity Audit: Profile & Settings Routes
> CRITICAL FINDINGS: (a) SELF-VERIFY PAID-GATE: Backend enforces /users/me/verify only for paid tiers (subscription_tier !== 'free'). Web shows free "Verify" button (localStorage bypass), but real backend API call would fail. iOS has NO self-verify UI anywhere. (b) ACCOUNT DELETION: Web has "Deactivate your account" button in Settings (localStorage-only mock). Backend has NO /users/me/delete or account deactivation endpoint — required for App Store compliance. (c) PROFILE TABS: Web shows Posts, Projects (tools), Reposts, Clubs, Work (jobs), About Us (companies). iOS only shows Posts, Projects, Reposts, Clubs (all tabs except Posts are empty stubs). No Work tab on iOS. (d) SETTINGS PARITY: Web has 6 categories (Account, Privacy, Notifications, Content, Blocked, About) with full UI. iOS has same sections but Missing: Deactivate button, Display Name edit, Password change, Interest selection, Muted Words, Blocked/Muted users lists. Disabled: Private account toggle (explicitly noted as deferred).

| Status | Web route | Web file | iOS view | Pri |
|---|---|---|---|---|
| Partial | /profile/:username | src/pages/Profile.tsx | ios/LokipsiOS/Features/Profile/ProfileView.swift | P1 |
| Missing | /profile/:username | src/pages/Profile.tsx (line 416-429: handleVerify) | (none) | P1 |
| Present | /profile/:username/followers-following | src/pages/FollowersFollowing.tsx | ios/LokipsiOS/Features/Profile/FollowersFollowingView.swift | P3 |
| Partial | /edit-profile | src/pages/EditProfilePage.tsx → src/components/EditProfile.tsx | ios/LokipsiOS/Features/Profile/EditProfileView.swift | P1 |
| Partial | /settings (Account section) | src/pages/Settings.tsx (line 416-564) | ios/LokipsiOS/Features/Settings/SettingsView.swift (line 58-92) | P2 |
| Missing | /settings (Account section - Deactivate) | src/pages/Settings.tsx (line 546-563) | (none) | P0 |
| Partial | /settings (Privacy section) | src/pages/Settings.tsx (line 568-599) | ios/LokipsiOS/Features/Settings/SettingsView.swift (line 94-107) | P2 |
| Present | /settings (Notifications section) | src/pages/Settings.tsx (line 601-655) | ios/LokipsiOS/Features/Settings/SettingsView.swift (line 109-139) | P3 |
| Missing | /settings (Content section - Interests) | src/pages/Settings.tsx (line 658-691) | (none) | P2 |
| Missing | /settings (Content section - Muted Words) | src/pages/Settings.tsx (line 700-769) | (none) | P2 |
| Missing | /settings (Blocked & Muted section) | src/pages/Settings.tsx (line 773-902) | ios/LokipsiOS/Features/Settings/SettingsView.swift (line 148-154) | P2 |
| Partial | /settings (About section) | src/pages/Settings.tsx (line 904-967) | ios/LokipsiOS/Features/Settings/SettingsView.swift (line 156-163) | P3 |
| Missing | /settings (Display Name edit) | src/pages/Settings.tsx (line 438-479) | (none) | P2 |
| Missing | /settings (Password change) | src/pages/Settings.tsx (line 531-544) | (none) | P2 |
| Present | /settings (Phone verification) | src/pages/Settings.tsx (line 496-529) | ios/LokipsiOS/Features/Settings/SettingsView.swift (line 80-92, 27-28) | P3 |

### iOS↔Web Feature Parity Audit
> Summary: Core messaging, notifications, and search functionality is present on iOS. Key gaps: (1) Follow request accept/decline buttons missing from iOS notifications (P1 priority—web has dedicated section with inline actions), (2) Saved page lacks Tools and Ideas tabs on web side, (3) Search results filtering (top/latest) not implemented on iOS, (4) Voice search, trending topics, and news features missing from iOS. All routes have backend endpoints available. iOS and web use slightly different UI patterns for search (tabbed discovery on web, integrated results on iOS) but both are functional.

| Status | Web route | Web file | iOS view | Pri |
|---|---|---|---|---|
| Present | /messages | src/pages/Messages.tsx | Features/Messages/InboxView.swift, ConversationView.swift, NewMessageView.swift | P0 |
| Present | /messages - user search in new message | src/pages/Messages.tsx (NewMessageModal lines 44-143) | Features/Messages/NewMessageView.swift | P0 |
| Present | /messages - reply to message | src/pages/Messages.tsx (lines 281, 315, 405) | Features/Messages/ConversationView.swift (lines 28, 150-154, 181-203) | P0 |
| Present | /messages - media attachment | src/pages/Messages.tsx (lines 425-427) | Features/Messages/ConversationView.swift (lines 29-30, 114-125, 205-240) | P0 |
| Present | /notifications | src/pages/Notifications.tsx | Features/Notifications/NotificationsView.swift | P0 |
| Present | /notifications - filter tabs | src/pages/Notifications.tsx (lines 30-305) | Features/Notifications/NotificationsView.swift (lines 65-88) | P0 |
| Missing | /notifications - follow requests with accept/decline | src/pages/Notifications.tsx (lines 79-136, 316-363) | (none) | P1 |
| Partial | /saved | src/pages/Saved.tsx | Features/Saved/SavedView.swift | P2 |
| Present | /search | src/pages/SearchPage.tsx | Features/Search/SearchView.swift | P0 |
| Partial | /search - hashtag detection and redirect | src/pages/SearchPage.tsx (lines 180-195) | Features/Search/SearchView.swift (no hashtag detection observed) | P3 |
| Partial | /search/results | src/pages/SearchResultsPage.tsx | Features/Search/SearchView.swift | P2 |
| Missing | /search - trending topics | src/pages/SearchPage.tsx (lines 82-310) | (none) | P3 |
| Partial | /search/results - top/latest filter | src/pages/SearchResultsPage.tsx (lines 52-77) | Features/Search/SearchView.swift (no filter visible in code) | P2 |
| Missing | /search/results - 'Who to Follow' section | src/pages/SearchResultsPage.tsx (lines 343-387) | (none) | P3 |
| Missing | /search - voice search | src/pages/SearchPage.tsx (lines 73, 249-254, 523-549, 759-801) | Features/Search/SearchView.swift (line 62: microphone icon shown but no voice logic) | P3 |
| Missing | /search/results - news tab | src/pages/SearchPage.tsx (lines 115-170) | (none) | P3 |

### Tools & Web Network Features
| Status | Web route | Web file | iOS view | Pri |
|---|---|---|---|---|
| Present | /ai-network | src/pages/Marketplace.tsx | Features/Tools/ToolsListView.swift | P0 |
| Partial | /tool/:id - browse & request | src/pages/ToolDetail.tsx | Features/Tools/ToolDetailView.swift | P1 |
| Partial | /publish - create tool | src/pages/Publish.tsx | Features/Tools/PublishToolView.swift | P1 |
| Missing | /manage-projects - admin dashboard | src/pages/ManageProjects.tsx | (none) | P0 |
| Missing | /edit-tool/:id - edit metadata | src/pages/EditTool.tsx | (none) | P2 |
| Present | POST /tools/:id/collaborate | backend/src/routes/tools.routes.ts | Features/Tools/CollaborationRequestView.swift | P0 |
| Missing | POST /tools/:id/collaborate/:requestId/accept | backend/src/routes/tools.routes.ts:438 | (none) | P0 |
| Missing | POST /tools/:id/collaborate/:requestId/reject | backend/src/routes/tools.routes.ts:452 | (none) | P0 |
| Partial | POST /tools/:id/versions - collaborator upload | backend/src/routes/tools.routes.ts:494 | Features/Tools/ToolDetailView.swift | P1 |
| Missing | GET /tools/:id/versions - fetch queue | backend/src/routes/tools.routes.ts:480 | (none) | P1 |
| Missing | POST /tools/:id/versions/:versionId/approve | backend/src/routes/tools.routes.ts:543 | (none) | P0 |
| Missing | POST /tools/:id/versions/:versionId/reject | backend/src/routes/tools.routes.ts:544 | (none) | P0 |
| Missing | GET /collaborations/me - fetch state | backend/src/routes/tools.routes.ts:189 | (none) | P0 |

### iOS↔Web Feature Parity Audit
> Audit covers Premium subscription, Finance Office (funding listings), Dashboard, Revenue Analytics, and Ads Office. Backend routes verified. iOS navigation verified against NavDrawer.swift which maps web menu to MoreRoute navigation. Key finding: Finance Office (fund_listings CRUD + interest marking) is MISSING on iOS; Payouts drawer item misleadingly maps to PayoutsView. Analytics (/analytics) page exists on web but is NOT routed in App.tsx, while RevenueAnalytics exists and maps to iOS RevenueAnalyticsView. Dashboard (/dashboard) exists and mirrors iOS RevenueAnalyticsView partially.

| Status | Web route | Web file | iOS view | Pri |
|---|---|---|---|---|
| Present | /premium | src/pages/Premium.tsx | Premium/PremiumView.swift | P0 |
| Missing | /finance-office | src/pages/FinanceOffice.tsx | (none) | P1 |
| Partial | /premium (billing cycle toggle) & /premium (subscription type toggle) | src/pages/Premium.tsx | Premium/PremiumView.swift | P2 |
| Partial | /premium (comparison table) | src/pages/Premium.tsx (lines 563-584) | Premium/PremiumView.swift | P3 |
| Partial | /dashboard | src/pages/EnhancedDashboard.tsx | Analytics/RevenueAnalyticsView.swift | P2 |
| Missing | /analytics | src/pages/Analytics.tsx | (none) | P2 |
| Partial | /revenue-analytics | src/pages/RevenueAnalytics.tsx | Analytics/RevenueAnalyticsView.swift | P2 |
| Present | /ads-office | src/pages/AdsOffice.tsx | Ads/AdsOfficeView.swift + Ads/CampaignWizardView.swift + Ads/CampaignAnalyticsView.swift | P0 |
| Present | /ads-office (campaign wizard steps: type, content, budget, review/payment) | src/pages/AdsOffice.tsx (StepTypeSelect, StepContentSelect, StepBudgetSelect, StepReviewPage) | Ads/CampaignWizardView.swift (Step.type, .content, .budget, .review) | P0 |
| Present | /payouts (request payout, banking details management) | src/pages/RevenueAnalytics.tsx (RevenueAnalyticsPage also handles payouts) | Payouts/PayoutsView.swift + Payouts/BankingDetailsView.swift | P0 |
| Partial | /finance-office (navigation drawer mapping) | src/components/LogoDropdownMenu.tsx (maps 'Finance Office' to /finance-office) | Features/More/NavDrawer.swift (line 35 maps 'Finance Office' to .payouts) | P1 |
| Present | Premium (Razorpay digital-goods payment integration) | src/pages/Premium.tsx (lines 101-123 handleSubscribe → completePayment) | Premium/PremiumView.swift (lines 176-191 subscribe → PaymentsService.settle) | P0 |
| Partial | /dashboard (route name ambiguity) | src/pages/EnhancedDashboard.tsx (routed to /dashboard) | Analytics/RevenueAnalyticsView.swift (routed as .revenueAnalytics in drawer) | P3 |

### Services (/services)
> Services is a full bookable services marketplace with 10 services ranging from ₹0 (Incorporation Certificate — free, govt fees only) to ₹7,999 (Android/iOS Development). All paid services use Razorpay (App Store 3.1.5(a) compliant — off-platform in-person or phone consultations, developer time billed at fixed rates for specific advisory sessions). iOS has zero implementation: drawer shows "coming soon" placeholder with no ServiceService.swift or feature folder. Web includes complex multi-step booking modals per service with file uploads (PDFs), state dropdowns, form validation, and payment flow integration.

| Status | Web route | Web file | iOS view | Pri |
|---|---|---|---|---|
| Missing | /services | src/pages/Services.tsx | (none) | P1 |
| Missing | /services (list view + card grid) | src/pages/Services.tsx lines 42–459 (getServicesData function, 10 service definitions) | (none) | P1 |
| Missing | /services/{serviceId} (detail view) | src/pages/Services.tsx lines 1100–2200+ (ServiceDetailPage component structure — problem/solution sections, stats, includes list, comparison table, steps, and modals per service) | (none) | P1 |
| Missing | /services (booking modals — srv-1: Developer Consultation) | src/pages/Services.tsx lines 1100–1192 (generic form, not shown in provided excerpt but inferred from pattern) | (none) | P1 |
| Missing | /services (booking modals — srv-2: Incorporation Certificate) | src/pages/Services.tsx lines 524–732 (IncorporationModal component) | (none) | P1 |
| Missing | /services (booking modals — srv-3: Startup Consultation) | src/pages/Services.tsx lines 735–986 (StartupConsultationModal component) | (none) | P1 |
| Missing | /services (booking modals — srv-5: Mock Startup Pitch) | src/pages/Services.tsx lines 1065–1192 (MockPitchModal component) | (none) | P1 |
| Missing | /services (booking modals — srv-6: A Day Before Interview) | src/pages/Services.tsx lines 1337–1502 (DayBeforeInterviewModal component) | (none) | P1 |
| Missing | /services (booking modals — srv-7: Pitch Your Project) | src/pages/Services.tsx lines 1195–1322 (PitchYourProjectModal component) | (none) | P1 |
| Missing | /services (booking modals — srv-4: AI for Everyone — three tracks) | src/pages/Services.tsx lines 1553–2026 (AiStudentModal, AiProfessionalModal, AiBusinessModal components) | (none) | P1 |
| Missing | /services (booking modals — srv-8: Full Stack Web Development & srv-9: Android/iOS Development) | src/pages/Services.tsx (web development and mobile development modals not shown in excerpt, but implied by pattern and SERVICE_PRICES) | (none) | P1 |
| Missing | /services (booking modals — srv-10: Mental Health Consultation) | src/pages/Services.tsx (mental health modal not shown in excerpt but inferred from SERVICE_PRICES and pattern) | (none) | P1 |
| Partial | /services (backend service list — missing endpoint) | backend/src/routes/services.routes.ts | (none) | P1 |
| Missing | /services (payment integration — Razorpay) | src/pages/Services.tsx (SharedPaymentScreen, service modals with payment flow) | (none) | P1 |
| Missing | /services (form file uploads — PDFs) | src/pages/Services.tsx (MockPitchModal lines 1160–1179, DayBeforeInterviewModal lines 1470–1489, PitchYourProjectModal lines 1290–1309) | (none) | P1 |
| Missing | /services (form state/city pickers — 36 Indian states/UTs) | src/pages/Services.tsx lines 498–508 (INDIA_STATES array with 28 states + 8 UTs) | (none) | P1 |
| Missing | /services (form industry picker — 31 startup industries) | src/pages/Services.tsx lines 463–495 (STARTUP_INDUSTRIES array with 31 industry options) | (none) | P1 |
| Missing | /services (form job type picker — 8 job types) | src/pages/Services.tsx lines 1325–1334 (JOB_TYPES array) | (none) | P1 |
| Present | /services (API: POST /services/bookings) | backend/src/routes/services.routes.ts lines 41–75 | (none) | P0 |
| Present | /services (API: GET /services/bookings/me, GET /services/bookings/:id) | backend/src/routes/services.routes.ts lines 77–92 | (none) | P2 |
| Present | /services (App Store Compliance — Payment Model) | backend/src/lib/orders.ts lines 21–33 (SERVICE_PRICES table with ₹0–₹7,999 range) | (none) | P0 |

### iOS ↔ Web Feature Parity Audit
> CRITICAL FINDINGS: (1) **Videos route missing entirely on iOS** — /videos page exists with full reel playback, but no iOS Videos view. This is a P1 gap for feature parity. (2) **Company creation is not a 5-step wizard on iOS** — web requires email verification + explicit steps for branding/location/credentials; iOS uses a flat Form. This blocks proper company signup flow. (3) **Job applications status updates missing on iOS** — publishers cannot change application status (shortlist/accept/reject) from the iOS JobApplicationsView, only view them. (4) **Help Centre missing from iOS** — web has extensive FAQ/help system; iOS only has support ticket filing. (5) **Club admin rejection action not explicit** — iOS has approve + promote but no visible reject/deny button in pending members UI.

| Status | Web route | Web file | iOS view | Pri |
|---|---|---|---|---|
| Present | /clubs | src/pages/Clubs.tsx | Features/Clubs/ClubsListView.swift | P3 |
| Present | /clubs/create | src/pages/CreateClub.tsx | Features/Clubs/CreateClubView.swift | P3 |
| Present | /club/:id | src/pages/ClubDetail.tsx | Features/Clubs/ClubDetailView.swift | P3 |
| Present | /club/:id (admin) | src/pages/ClubDetail.tsx (ClubAdminDashboard component) | Features/Clubs/ClubAdminView.swift | P3 |
| Present | /club/:id/manage?manage=true&tab=members | src/components/ClubAdminDashboard.tsx | Features/Clubs/ClubAdminView.swift | P2 |
| Present | /work | src/pages/Work.tsx | Features/Jobs/JobsListView.swift | P3 |
| Present | /work (job posting) | src/pages/Work.tsx (JobDetailPage component) | Features/Jobs/PostJobView.swift | P3 |
| Present | /work (apply-hot feature) | src/pages/Work.tsx (ApplyJobPage component) | Features/Jobs/ApplyJobView.swift | P3 |
| Partial | /work (applications review & status) | src/pages/Work.tsx (ManageWorkPage component) | Features/Jobs/JobApplicationsView.swift | P1 |
| Present | /work (hot-job promotion) | src/pages/Work.tsx (LuxuryPage component) | Features/Jobs/JobCreditsView.swift | P3 |
| Partial | /create-company | src/pages/CreateCompany.tsx | Features/Companies/CreateCompanyView.swift | P1 |
| Present | /innovation | src/pages/Innovation.tsx | Features/Innovation/InnovationView.swift | P3 |
| Missing | /videos | src/pages/Videos.tsx | (none) | P1 |
| Missing | /help | src/pages/HelpCentre.tsx | (none) | P2 |
| Present | /contact-support | src/pages/ContactSupport.tsx | Features/Support/FileTicketView.swift + RequestCallbackView.swift | P3 |

### iOS↔Web Feature Parity Audit: Navigation Drawer & Core Routes
> CRITICAL FINDINGS: (1) Multi-account switching on iOS is a "coming soon" stub (line 137 NavDrawer.swift), while web fully implements account switching with localStorage persistence, "Add existing account", and "Create new account" flows. (2) Videos page (web: /videos) is "Coming Soon" on iOS with no VidoeosView.swift. (3) Services page (web: /services) is "Coming Soon" on iOS with no ServicesView.swift. (4) Finance Office on web (/finance-office) is a FUNDING MARKETPLACE for investor discovery, but on iOS it maps to Payouts (payout management only), missing the funding listings feature entirely. (5) Dashboard (web: /dashboard = EnhancedDashboard analytics) maps to RevenueAnalytics on iOS, which only shows creator revenue, not full analytics dashboard. (6) Web's "Services" in the More menu and main navbar both say "Coming Soon!" (line 244 LogoDropdownMenu.tsx) while already routing to /services page—inconsistency. Web's Help Centre maps correctly to iOS Support. All other core nav items (Social, Web Network/Tools, Messages, Profile, Saved, Notifications, Work/Jobs, Premium, Ads, Innovation, Clubs, Settings) have iOS equivalents.

| Status | Web route | Web file | iOS view | Pri |
|---|---|---|---|---|
| Present | / | src/pages/Social.tsx | Features/Feed/FeedTabView.swift | P0 |
| Present | /social | src/pages/Social.tsx | Features/Feed/FeedTabView.swift | P0 |
| Missing | /videos | src/pages/Videos.tsx | (none) | P1 |
| Present | /ai-network (Web Network) | src/pages/Marketplace.tsx | Features/Tools/ToolsListView.swift | P0 |
| Present | /messages | src/pages/Messages.tsx | Features/Messages/InboxView.swift, ConversationView.swift | P0 |
| Present | /profile/:username | src/pages/Profile.tsx | Features/Profile/ProfileView.swift | P0 |
| Present | /saved | src/pages/Saved.tsx | Features/Saved/SavedView.swift | P0 |
| Present | /notifications | src/pages/Notifications.tsx | Features/Notifications/NotificationsView.swift | P0 |
| Present | /work | src/pages/Work.tsx | Features/Jobs/JobsListView.swift | P0 |
| Present | /premium | src/pages/Premium.tsx | Features/Premium/PremiumView.swift | P0 |
| Partial | /finance-office | src/pages/FinanceOffice.tsx | Features/Payouts/PayoutsView.swift | P1 |
| Missing | /services | src/pages/Services.tsx | (none) | P1 |
| Present | /clubs | src/pages/Clubs.tsx | Features/Clubs/ClubsListView.swift, ClubDetailView.swift, ClubAdminView.swift | P0 |
| Present | /ads-office | src/pages/AdsOffice.tsx | Features/Ads/AdsOfficeView.swift, CampaignWizardView.swift, CampaignAnalyticsView.swift | P0 |
| Present | /innovation | src/pages/Innovation.tsx | Features/Innovation/InnovationView.swift | P0 |
| Partial | /dashboard | src/pages/EnhancedDashboard.tsx | Features/Analytics/RevenueAnalyticsView.swift | P2 |
| Present | /help | src/pages/HelpCentre.tsx | Features/Support/SupportView.swift | P0 |
| Present | /settings | src/pages/Settings.tsx | Features/Settings/SettingsView.swift | P0 |
| Present | /revenue-analytics | src/pages/RevenueAnalytics.tsx | Features/Analytics/RevenueAnalyticsView.swift | P0 |
| Partial | Drawer: Multi-Account Switching | src/components/LogoDropdownMenu.tsx lines 69-90, 154-204, 334-382 | Features/More/NavDrawer.swift lines 135-149 | P0 |
| Partial | Drawer Item → iOS Destination Mapping | src/components/LogoDropdownMenu.tsx | Features/More/NavDrawer.swift lines 24-50, MainTabView.swift lines 106-117 | P1 |
| Partial | More Menu: All Items | src/components/LogoDropdownMenu.tsx lines 233-254 | Features/More/NavDrawer.swift lines 41-50 | P1 |
| Present | /contact-support | src/pages/ContactSupport.tsx | Features/Support/FileTicketView.swift, RequestCallbackView.swift, SupportView.swift | P0 |
| Present | /edit-profile | src/pages/EditProfilePage.tsx | Features/Profile/EditProfileView.swift | P0 |
| Present | /publish (Create Tools) | src/pages/Publish.tsx | Features/Tools/PublishToolView.swift | P0 |
| Missing | /manage-projects | src/pages/ManageProjects.tsx | (none) | P2 |
| Present | /search | src/pages/SearchPage.tsx | Features/Search/SearchView.swift | P0 |
| Present | /companies | src/pages/CreateCompany.tsx (onboarding); profile view via /profile/:username with type=company | Features/Companies/CompaniesListView.swift, CompanyProfileView.swift, CreateCompanyView.swift, EditCompanyView.swift | P0 |
