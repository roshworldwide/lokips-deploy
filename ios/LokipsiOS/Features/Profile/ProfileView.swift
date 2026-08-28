import SwiftUI

// MARK: - Profile-feature navigation

/// Navigation destinations owned by the Profile feature. Registered by
/// `ProfileView` itself (`navigationDestination(for:)` inside the stack), so
/// followers/following can be pushed with the profile's USERNAME — Android
/// parity — without touching the shells' route enums.
enum ProfileRoute: Hashable {
    case followersFollowing(username: String, tab: FollowersFollowingView.Tab)
    /// Corporate View rendered natively, in-app.
    ///
    /// The profile's banner no longer pushes this: it opens
    /// corporateview.lokips.com/@{username} in the browser, the way web and
    /// Android both do. The native screen stays here as the destination for
    /// anything that wants the document without leaving the app.
    case corporateView(username: String)
}

/// User profile — port of Android `ProfileScreen` / web `Profile.tsx`.
///
/// Header (banner, avatar with the open-to-work/hiring ring, badges, counts),
/// then tabs: Posts · Projects · Reposts · Clubs, plus company-only Work and
/// About Us. Blocked/private/error states mirror Android exactly.
struct ProfileView: View {
    let username: String
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore
    @Environment(\.feedStore) private var feedStore
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openURL) private var openURL

    /// Public Corporate View page — `corporateview.lokips.com/@{username}`.
    /// Same constant, same shape as Android's `CORPORATE_VIEW_BASE`.
    private static let corporateViewBase = "https://corporateview.lokips.com"

    enum ProfileTab: String, CaseIterable {
        case posts, projects, reposts, clubs, work, about
    }

    private enum ProjectsSub { case live, offline }
    private enum FollowState { case notFollowing, requested, following }

    @State private var profileUser: User?
    @State private var isLoadingProfile = true
    @State private var notFound = false
    /// Non-nil when the profile fetch FAILED (network/server) rather than 404-ing.
    @State private var loadError: String?

    @State private var posts: [Post] = []
    @State private var isLoadingPosts = false
    @State private var postsNextCursor: String?
    @State private var postsHasMore = true
    @State private var projects: [Tool] = []
    @State private var loadedProjects = false
    @State private var reposts: [Post] = []
    @State private var loadedReposts = false
    @State private var clubs: [Club] = []
    @State private var loadedClubs = false
    @State private var jobs: [Job] = []
    @State private var loadedJobs = false

    @State private var followState: FollowState = .notFollowing
    @State private var followersCount: Int = 0
    @State private var isFollowPending = false

    @State private var showEdit = false
    @State private var showCompose = false
    @State private var isVerifying = false
    @State private var isOpeningConversation = false
    @State private var profileTab: ProfileTab = .posts
    @State private var projectsSub: ProjectsSub = .live

    /// Feed-parity inline video autoplay: ONE shared player; the active video
    /// is the first >=60%-visible video post (mirrors `FeedTabView`).
    @State private var videoController = FeedVideoPlayerController()
    @State private var activeVideoPostId: String?

    private let userService = UserService()
    private let followService = FollowService()
    private let postService = PostService()
    private let messageService = MessageService()
    private let toolService = ToolService()
    private let clubService = ClubService()
    private let jobService = JobService()
    private let blockService = BlockService()

    /// Purple used for the Hiring badge, matching web (#7C3AED).
    private static let hiringPurple = Color(hex: 0x7C3AED)

    private var isSelf: Bool { profileUser != nil && profileUser?.id == authStore.user?.id }
    private var isCompany: Bool { profileUser?.type == .company }
    private var isFollowing: Bool { followState == .following }

    /// Private gate: viewer is neither owner nor a follower of a private
    /// account. `isLocked` is the server's own verdict; `isPrivate` is the
    /// client-side fallback.
    private var locked: Bool {
        guard let user = profileUser else { return false }
        return (user.isLocked || user.isPrivate == true) && !isSelf && !isFollowing
    }

    /// Tabs visible for this profile: About Us and Work only for companies
    /// (individuals can't post jobs, so no Work tab).
    private var visibleTabs: [ProfileTab] {
        ProfileTab.allCases.filter { ($0 != .about || isCompany) && ($0 != .work || isCompany) }
    }

    /// One pinned post per profile (`users.pinned_post_id`): lift it to the
    /// top and mark it with the 📌 badge.
    private var orderedPosts: [Post] {
        guard let pinnedId = profileUser?.pinnedPostId else { return posts }
        return posts.filter { $0.id == pinnedId } + posts.filter { $0.id != pinnedId }
    }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    if notFound {
                        EmptyStateView(
                            systemImage: "person.crop.circle.badge.questionmark",
                            title: "User not found",
                            message: "The account @\(username) doesn't exist on Lokips."
                        )
                        .padding(.top, 40)
                    } else if let loadError, profileUser == nil {
                        // The fetch FAILED (offline / server) — explicit retry
                        // instead of an endless spinner.
                        EmptyStateView(
                            systemImage: "exclamationmark.triangle",
                            title: "Couldn't load this profile",
                            message: loadError,
                            action: ("Try again", { Task { await retry() } })
                        )
                        .padding(.top, 40)
                    } else if profileUser == nil {
                        headerSkeleton
                    } else if let user = profileUser, user.hasBlockedYou {
                        // Blocked BY this account: the backend withholds the
                        // profile — the notice alone, no header/tabs/posts.
                        Text("@\(user.username) has blocked you")
                            .font(LokipsFont.sans(16, .semibold))
                            .foregroundStyle(.lokipsMuted)
                            .padding(.horizontal, 32)
                            .padding(.top, 160)
                            .frame(maxWidth: .infinity)
                    } else if let user = profileUser {
                        header(for: user)
                        profileTabBar.padding(.top, 12)

                        if !isSelf && user.blockedByMe {
                            blockedByMeBanner(user)
                        } else {
                            tabContent(for: user)
                        }
                    }
                }
            }
            .coordinateSpace(name: "profile-feed")
            .onPreferenceChange(FeedVideoFramesPreferenceKey.self) { frames in
                updateActiveVideo(frames: frames, viewportHeight: geo.size.height)
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle(profileUser?.name ?? "Profile")
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(for: ProfileRoute.self) { route in
            switch route {
            case .followersFollowing(let username, let tab):
                FollowersFollowingView(
                    userId: authStore.user?.id ?? "",
                    username: username,
                    initialTab: tab,
                    path: $path
                )
            case .corporateView(let username):
                CorporateViewView(username: username)
            }
        }
        .refreshable { await loadAll(force: true) }
        .task { await loadAll() }
        // Keep the OWN profile in lock-step with the live signed-in user: when
        // Edit Profile saves, AuthStore emits a fresh user — swap it in so the
        // hiring/open-to-work ring and badges update instantly.
        .onChange(of: authStore.user) { _, me in
            if let me, let current = profileUser, current.id == me.id {
                profileUser = me
                // Server-fresh self — keep the cache in lock-step too.
                ProfileCache.store(me)
            }
        }
        // Pause inline video on app background, resume on return.
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background, .inactive: videoController.pause()
            case .active: videoController.resume()
            @unknown default: break
            }
        }
        .onDisappear {
            activeVideoPostId = nil
            videoController.release()
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsPostCreated)) { note in
            // A new post by the user we're viewing → show it immediately.
            guard let post = note.userInfo?["post"] as? Post,
                  post.userId == profileUser?.id,
                  post.threadId == nil || post.isThreadHead,
                  !posts.contains(where: { $0.id == post.id })
            else { return }
            posts.insert(post, at: 0)
        }
        .sheet(isPresented: $showEdit) {
            NavigationStack { EditProfileView() }
        }
        .sheet(isPresented: $showCompose) {
            NavigationStack { ComposePostView() }
        }
    }

    // MARK: - Tab content

    @ViewBuilder
    private func tabContent(for user: User) -> some View {
        switch profileTab {
        case .posts: postsSection(for: user)
        case .projects: projectsSection(for: user)
        case .reposts: repostsSection(for: user)
        case .clubs: clubsSection(for: user)
        case .work: workSection(for: user)
        case .about: aboutSection(for: user)
        }
    }

    /// Every content section collapses to this banner while blocked.
    private func blockedByMeBanner(_ user: User) -> some View {
        VStack(spacing: 10) {
            Text("You have blocked @\(user.username)")
                .font(LokipsFont.sans(17, .bold))
                .foregroundStyle(.lokipsInk)
            Text("Their posts, tools, clubs and reposts are hidden while they're blocked.")
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
            // Unblock inline — one tap, where Android routes into Settings &
            // Privacy → Blocked accounts. That section is now reachable on iOS
            // too (`MoreRoute.settings(section:)`), offered below as the
            // secondary path for managing the whole list.
            Button { Task { await unblockUser(user) } } label: {
                Text("Unblock")
                    .font(LokipsFont.sans(14, .bold))
                    .foregroundStyle(.lokipsError)
                    .padding(.horizontal, 22).padding(.vertical, 9)
                    .overlay(Capsule().stroke(Color.lokipsError, lineWidth: 1))
            }
            .buttonStyle(.plain)
            .padding(.top, 6)

            Button { path.append(MoreRoute.settings(section: "Blocked")) } label: {
                Text("Manage blocked accounts")
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsMuted)
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 24)
        .padding(.vertical, 48)
    }

    // MARK: - Header

    @ViewBuilder
    private func header(for user: User) -> some View {
        ZStack(alignment: .bottomLeading) {
            bannerView(user).frame(height: 140).clipped()
            // The 4pt separator ring doubles as the open-to-work / hiring
            // ring (green open-to-work / purple hiring — Android parity).
            UserAvatar(name: user.name, imageURL: user.avatar, size: 80)
                .overlay(
                    Circle().stroke(
                        workRingColor(openToWork: user.openToWork, isHiring: user.isHiring) ?? Color.lokipsBackground,
                        lineWidth: 4
                    )
                )
                .offset(x: 16, y: 40)
        }

        // Action row (right-aligned, Android layout).
        HStack(spacing: 8) {
            Spacer()
            actionRow(for: user)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)

        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                Text(user.name)
                    .font(LokipsFont.sans(22, .bold))
                    .foregroundStyle(.lokipsInk)
                if user.type == .company {
                    Text("Organization").font(LokipsFont.sans(10, .bold)).foregroundStyle(.lokipsMuted)
                        .padding(.horizontal, 7).padding(.vertical, 2)
                        .background(Color.lokipsHover).clipShape(Capsule())
                }
                SubscriptionBadge(tier: user.subscriptionTier, size: 18)
                if user.isVerified {
                    VerifiedBadge(userType: user.type, size: 18)
                } else if isSelf {
                    verifyPill
                }
            }
            Text("@\(user.username)")
                .font(LokipsFont.sans(15))
                .foregroundStyle(.lokipsMuted)

            if user.openToWork || user.isHiring {
                HStack(spacing: 8) {
                    if user.openToWork { statusBadge("🟢 Open to Work", color: .lokipsSuccess) }
                    if user.isHiring { statusBadge("🟣 Hiring", color: Self.hiringPurple) }
                }
                .padding(.top, 6)
            }

            if user.type == .company, let tagline = user.tagline, !tagline.isEmpty {
                Text(tagline).font(LokipsFont.sans(16, .medium)).foregroundStyle(.lokipsInk).padding(.top, 6)
            }

            if !user.bio.isEmpty {
                Text(user.bio).font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk).padding(.top, 8)
            }

            if user.type == .company {
                CompanyInformationCard(user: user)
            } else {
                corporateViewRow(user: user)
            }

            // Metadata: role · location · website · joined (Android emoji labels).
            FlowLayout(spacing: 12) {
                if let role = user.currentRole, !role.isEmpty {
                    metaLabel("💼 " + role + (user.professionalCompany.map { " at \($0)" } ?? ""))
                }
                if let location = user.location, !location.isEmpty {
                    metaLabel("📍 \(location)")
                }
                if let website = user.website, !website.isEmpty {
                    websiteLink(website)
                }
                // Month + year, no calendar glyph: "Joined 2d" told you nothing a
            // month later, and the emoji read as clutter next to the other meta.
            metaLabel("Joined \(RelativeTime.monthYear(fromUnixMs: user.createdAt))")
            }
            .padding(.top, 8)

            // Counts row — Followers / Following only (Android/web parity).
            // Profile viewers is a PAID feature: it lives on the dashboard
            // (AnalyticsProView, behind the subscriber gate), never on the
            // profile (client 2026-08-18, issue 6). Don't re-add a third stat.
            HStack(spacing: 16) {
                countStat(followersCount, "Followers") {
                    path.append(ProfileRoute.followersFollowing(username: user.username, tab: .followers))
                }
                countStat(max(0, user.following), "Following") {
                    path.append(ProfileRoute.followersFollowing(username: user.username, tab: .following))
                }
            }
            .padding(.top, 12)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)

        // Professional Details — individual users only.
        if user.type != .company {
            ProfileProfessionalDetailsSection(user: user)
        }
    }

    private var verifyPill: some View {
        // Own, unverified profile → "Verify" pill (web parity). Free tier gets
        // a clear message (no purchase CTA on iOS per App Store 3.1.1).
        Button { Task { await verify() } } label: {
            HStack(spacing: 3) {
                if isVerifying { ProgressView().scaleEffect(0.6) }
                Text("Verify")
            }
            .font(LokipsFont.sans(12, .semibold))
            .foregroundStyle(.lokipsBlue)
            .padding(.horizontal, 10).padding(.vertical, 3)
            .overlay(Capsule().stroke(Color.lokipsBlue, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .disabled(isVerifying)
    }

    /// The profile's route to the public Corporate View page — Android
    /// `CorporateViewRow`, same card, same copy, same destination.
    ///
    /// It opens `corporateview.lokips.com/@{username}` in the browser rather
    /// than pushing the native screen: that is the one page every platform
    /// points at, so a link shared off the profile and a tap inside the app
    /// land on the same thing.
    @ViewBuilder
    private func corporateViewRow(user: User) -> some View {
        Button {
            if let url = URL(string: "\(Self.corporateViewBase)/@\(user.username)") {
                openURL(url)
            }
        } label: {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Corporate View")
                        .font(LokipsFont.sans(16, .bold))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(1)
                    Text("The full professional record — experience, education, projects.")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "arrow.up.forward.square")
                    .font(.system(size: 18))
                    .foregroundStyle(Color.lokipsBlue)
            }
            .padding(.leading, 16).padding(.trailing, 8)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.lokipsSurface)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .padding(.top, 10)
        .accessibilityHint("Opens the public Corporate View page in your browser")
    }

    private func statusBadge(_ text: String, color: Color) -> some View {
        Text(text).font(LokipsFont.sans(11, .semibold)).foregroundStyle(color)
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(color.opacity(0.12)).clipShape(Capsule())
    }

    private func metaLabel(_ text: String) -> some View {
        Text(text).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
    }

    @ViewBuilder
    private func websiteLink(_ website: String) -> some View {
        let display = "🔗 " + website
            .replacingOccurrences(of: "https://", with: "")
            .replacingOccurrences(of: "http://", with: "")
        if let url = URL(string: website.hasPrefix("http") ? website : "https://\(website)") {
            Link(destination: url) {
                Text(display).font(LokipsFont.sans(14)).foregroundStyle(.lokipsBlue)
            }
        } else {
            Text(display).font(LokipsFont.sans(14)).foregroundStyle(.lokipsBlue)
        }
    }

    private func countStat(_ count: Int, _ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Text("\(count)").font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
                Text(label).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            }
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private func bannerView(_ user: User) -> some View {
        if let banner = user.banner, !banner.isEmpty, let url = URL(string: banner) {
            CachedImage(url: url) { phase in
                switch phase {
                case .success(let img): img.resizable().scaledToFill()
                default: Color.lokipsHover
                }
            }
        } else {
            LinearGradient(
                colors: [Color.lokipsBlue.opacity(0.18), Color.lokipsBlue.opacity(0.05)],
                startPoint: .topLeading, endPoint: .bottomTrailing
            )
        }
    }

    // MARK: - Action row

    @ViewBuilder
    private func actionRow(for user: User) -> some View {
        if isSelf {
            Button { showEdit = true } label: {
                Text("Edit Profile")
                    .font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
                    .padding(.horizontal, 20).padding(.vertical, 8)
                    .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
            }
            .buttonStyle(.plain)
        } else {
            Button { Task { await openConversation(with: user) } } label: {
                Image(systemName: "envelope")
                    .font(.system(size: 15)).foregroundStyle(.lokipsInk)
                    .frame(width: 36, height: 36)
                    .overlay(Circle().stroke(Color.lokipsBorder, lineWidth: 1))
            }
            .buttonStyle(.plain).disabled(isOpeningConversation)

            followButton(for: user)
        }

        // Overflow: Share Profile always; Block ↔ Unblock on someone else's
        // profile — the label follows the LIVE state so a blocked user can
        // always be unblocked from the same menu, instantly.
        Menu {
            // Canonical web route (`/profile/:username`) — the old
            // `lokips.com/@user` shape has no web route, so the SPA catch-all
            // dumped share recipients on the social feed (issue 7).
            ShareLink(item: ShareLinks.profile(user.username)) {
                Label("Share Profile", systemImage: "square.and.arrow.up")
            }
            if !isSelf {
                Button(role: .destructive) {
                    Task {
                        if user.blockedByMe { await unblockUser(user) } else { await blockUser(user) }
                    }
                } label: {
                    Text(user.blockedByMe ? "Unblock @\(user.username)" : "Block @\(user.username)")
                }
            }
        } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 15)).foregroundStyle(.lokipsInk)
                .frame(width: 36, height: 36)
                .overlay(Circle().stroke(Color.lokipsBorder, lineWidth: 1))
        }
    }

    private func followButton(for user: User) -> some View {
        let label: String
        switch followState {
        case .notFollowing: label = "Follow"
        case .requested: label = "Requested"
        case .following: label = "Following"
        }
        let filled = followState == .notFollowing
        return Button { Task { await toggleFollow(user) } } label: {
            Text(label)
                .font(LokipsFont.sans(14, .bold))
                .foregroundStyle(filled ? .white : Color.lokipsInk)
                .padding(.horizontal, 20).padding(.vertical, 8)
                .background(filled ? Color.lokipsBlue : Color.clear)
                .overlay(Capsule().stroke(filled ? Color.clear : Color.lokipsBorder, lineWidth: 1))
                .clipShape(Capsule())
        }
        .buttonStyle(.plain).disabled(isFollowPending)
    }

    // MARK: - Tab bar

    private var profileTabBar: some View {
        HStack(spacing: 0) {
            ForEach(visibleTabs, id: \.self) { tab in
                let isSel = profileTab == tab
                Button { selectTab(tab) } label: {
                    VStack(spacing: 6) {
                        Text(tabLabel(tab))
                            .font(LokipsFont.sans(14, isSel ? .bold : .regular))
                            .foregroundStyle(isSel ? Color.lokipsInk : Color.lokipsMuted)
                            .lineLimit(1)
                        Capsule().fill(isSel ? Color.lokipsBlue : Color.clear).frame(height: 3)
                    }
                    .frame(maxWidth: .infinity).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func tabLabel(_ tab: ProfileTab) -> String {
        switch tab {
        case .posts: return "Posts"
        case .projects: return "Projects"
        case .reposts: return "Reposts"
        case .clubs: return "Clubs"
        case .work: return jobs.isEmpty ? "Work" : "Work (\(jobs.count))"
        case .about: return "About Us"
        }
    }

    private func selectTab(_ tab: ProfileTab) {
        profileTab = tab
        guard let user = profileUser else { return }
        switch tab {
        case .projects: Task { await loadProjects(for: user.id) }
        case .reposts: Task { await loadReposts(for: user.id) }
        case .clubs: Task { await loadClubs(for: user.id) }
        case .work: Task { await loadJobs(for: user.id) }
        case .posts, .about: break
        }
    }

    private var headerSkeleton: some View {
        VStack(alignment: .leading, spacing: 12) {
            Color.lokipsHover.frame(height: 140).shimmer()
            Circle().fill(Color.lokipsHover).frame(width: 80, height: 80).offset(x: 16, y: -40).shimmer()
            VStack(alignment: .leading, spacing: 8) {
                Capsule().fill(Color.lokipsHover).frame(width: 180, height: 18).shimmer()
                Capsule().fill(Color.lokipsHover).frame(width: 100, height: 14).shimmer()
            }.padding(.horizontal, 16).padding(.top, -20)
        }
    }

    // MARK: - Posts

    @ViewBuilder
    private func postsSection(for user: User) -> some View {
        if locked {
            PrivateAccountGate(username: user.username, subject: "posts")
                .padding(16)
        } else if isLoadingPosts && posts.isEmpty {
            ForEach(0..<3, id: \.self) { _ in
                PostCardSkeleton()
                Divider()
            }
        } else if posts.isEmpty {
            EmptyStateView(
                systemImage: "envelope",
                title: "No posts yet.",
                message: nil,
                action: isSelf ? ("Create your first post", { showCompose = true }) : nil
            )
            .padding(.top, 24)
        } else {
            let pinnedId = user.pinnedPostId
            ForEach(orderedPosts) { post in
                postCard(post, showPinBadge: post.id == pinnedId)
                    .onAppear {
                        if post.id == posts.last?.id { Task { await loadMorePosts() } }
                    }
            }
        }
    }

    /// A post card wired for detail/profile/hashtag navigation and inline
    /// video autoplay (frame reporting for the shared player).
    @ViewBuilder
    private func postCard(_ post: Post, showPinBadge: Bool = false) -> some View {
        let isVideoPost = post.mediaType == .video && !post.media.isEmpty
        PostCardView(
            postId: post.id,
            onOpenDetail: { p in path.append(FeedTabView.Route.post(p.id)) },
            onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
            onOpenHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) },
            onOpenVideo: { p in
                // Opens the reels player on this post's video (feed parity).
                NotificationCenter.default.post(
                    name: .lokipsOpenVideos, object: nil, userInfo: ["postId": p.id]
                )
                path.append(MoreRoute.videos)
            },
            inlinePlayer: post.id == activeVideoPostId ? videoController : nil,
            showPinBadge: showPinBadge
        )
        .background {
            if isVideoPost {
                GeometryReader { proxy in
                    Color.clear.preference(
                        key: FeedVideoFramesPreferenceKey.self,
                        value: [post.id: proxy.frame(in: .named("profile-feed"))]
                    )
                }
            }
        }
        Divider().overlay(Color.lokipsBorder)
    }

    // MARK: - Projects (Web Network / Offline sub-tabs)

    @ViewBuilder
    private func projectsSection(for user: User) -> some View {
        let live = projects.filter { $0.isPublished }
        let offline = projects.filter { !$0.isPublished }
        VStack(alignment: .leading, spacing: 12) {
            if isSelf {
                HStack {
                    Spacer()
                    filledPill("Manage Projects") { path.append(MoreRoute.manageProjects) }
                }
            }
            Picker("Projects", selection: $projectsSub) {
                Text("Web Network (\(live.count))").tag(ProjectsSub.live)
                Text("Offline (\(offline.count))").tag(ProjectsSub.offline)
            }
            .pickerStyle(.segmented)

            switch projectsSub {
            case .live:
                if live.isEmpty {
                    EmptyStateView(
                        systemImage: "briefcase",
                        title: "No live tools on Web Network yet.",
                        message: nil,
                        action: isSelf ? ("Publish your first tool", { path.append(MoreRoute.publishTool) }) : nil
                    )
                } else {
                    ForEach(live) { tool in
                        projectRow(tool)
                        Divider().overlay(Color.lokipsBorder)
                    }
                }
            case .offline:
                if !isSelf && !isFollowing {
                    // Offline projects are private — followers/owner only.
                    VStack(spacing: 8) {
                        Image(systemName: "lock.fill")
                            .font(.system(size: 40)).foregroundStyle(.lokipsMuted)
                        Text("Projects are private")
                            .font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
                        Text("Follow @\(user.username) to see their projects and request collaboration")
                            .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                            .multilineTextAlignment(.center)
                        filledPill("Follow") { Task { await toggleFollow(user) } }
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 24)
                } else if offline.isEmpty {
                    EmptyStateView(
                        systemImage: "lock.fill",
                        title: "No offline projects yet.",
                        message: nil,
                        action: isSelf ? ("Create your first private project", { path.append(MoreRoute.publishTool) }) : nil
                    )
                } else {
                    ForEach(offline) { tool in
                        projectRow(tool)
                        Divider().overlay(Color.lokipsBorder)
                    }
                }
            }
        }
        .padding(16)
        .task { await loadProjects(for: user.id) }
    }

    /// Same chrome as the club row above — Android renders both through the one
    /// `RowItem` composable (16dp padding + a full-width divider).
    private func projectRow(_ tool: Tool) -> some View {
        Button { path.append(MoreRoute.tool(tool.id)) } label: {
            HStack(spacing: 12) {
                UserAvatar(name: tool.name, imageURL: tool.image, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(tool.name).font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                    if let cat = tool.category, !cat.isEmpty {
                        Text(cat).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    }
                }
                Spacer()
                Image(systemName: "chevron.right").font(.system(size: 13)).foregroundStyle(.lokipsMuted)
            }
            .padding(16)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func filledPill(_ text: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(text)
                .font(LokipsFont.sans(14, .bold))
                .foregroundStyle(.white)
                .padding(.horizontal, 20).padding(.vertical, 8)
                .background(Color.lokipsBlue)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    // MARK: - Reposts

    @ViewBuilder
    private func repostsSection(for user: User) -> some View {
        Group {
            if reposts.isEmpty {
                EmptyStateView(systemImage: "arrow.2.squarepath", title: "No reposts yet.",
                               message: "Posts they reposted will show up here.")
                    .padding(.top, 32)
            } else {
                ForEach(reposts) { post in postCard(post) }
            }
        }
        .task { await loadReposts(for: user.id) }
    }

    // MARK: - Clubs

    @ViewBuilder
    private func clubsSection(for user: User) -> some View {
        Group {
            if clubs.isEmpty {
                EmptyStateView(systemImage: "person.3", title: "No clubs joined yet.",
                               message: "Clubs they've joined will show up here.")
                    .padding(.top, 32)
            } else {
                ForEach(clubs) { club in
                    Button { path.append(MoreRoute.club(club.id)) } label: {
                        HStack(spacing: 12) {
                            UserAvatar(name: club.name, imageURL: club.avatar, size: 40)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(club.name).font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                                Text("\(club.memberCount) member\(club.memberCount == 1 ? "" : "s")")
                                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                            }
                            Spacer()
                            Image(systemName: "chevron.right").font(.system(size: 13)).foregroundStyle(.lokipsMuted)
                        }
                        .padding(16).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    Divider().overlay(Color.lokipsBorder)
                }
            }
        }
        .task { await loadClubs(for: user.id) }
    }

    // MARK: - Work (company job listings)

    @ViewBuilder
    private func workSection(for user: User) -> some View {
        Group {
            if jobs.isEmpty {
                EmptyStateView(
                    systemImage: "briefcase",
                    title: "No job listings yet.",
                    message: nil,
                    action: isSelf ? ("Post a job opportunity", { path.append(MoreRoute.postJob) }) : nil
                )
                .padding(.top, 24)
            } else {
                ForEach(jobs) { job in
                    JobListingCard(
                        job: job,
                        publisherName: user.name,
                        publisherHandle: user.username,
                        isSelf: isSelf
                    ) {
                        path.append(MoreRoute.job(job.id))
                    }
                }
            }
        }
        .task { await loadJobs(for: user.id) }
    }

    // MARK: - About Us (company)

    private func aboutSection(for user: User) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("About Us").font(LokipsFont.sans(20, .semibold)).foregroundStyle(.lokipsInk)
            let text: String = {
                if let d = user.description, !d.trimmingCharacters(in: .whitespaces).isEmpty { return d }
                if !user.bio.trimmingCharacters(in: .whitespaces).isEmpty { return user.bio }
                return "No description available."
            }()
            Text(text).font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
        .padding(16)
    }

    // MARK: - Video autoplay

    private func updateActiveVideo(frames: [String: CGRect], viewportHeight: CGFloat) {
        let visible = orderedPosts + reposts
        let orderedVideoIds = visible
            .filter { $0.mediaType == .video && !$0.media.isEmpty }
            .map(\.id)
        let active = activeFeedVideoPostId(
            frames: frames,
            viewportHeight: viewportHeight,
            orderedVideoIds: orderedVideoIds
        )
        guard active != activeVideoPostId else { return }
        activeVideoPostId = active
        let url = active
            .flatMap { id in visible.first(where: { $0.id == id })?.media.first }
            .flatMap(URL.init(string:))
        videoController.setActive(url: url)
    }

    // MARK: - Loading

    private func loadAll(force: Bool = false) async {
        if !force, profileUser != nil { return }
        loadedProjects = false
        loadedReposts = false
        loadedClubs = false
        loadedJobs = false
        if !force, let entry = ProfileCache.cached(username) {
            // Cache hit → paint the header IMMEDIATELY, no skeleton — opening
            // a profile used to block ~1s on the network every single time
            // (issue 6). TRUE stale-while-revalidate: ALWAYS refetch in the
            // background, even for a "fresh" entry — the cached paint can be
            // seconds-to-minutes stale (counts, bio, avatar), and skipping the
            // refetch left the client staring at old info until a manual
            // pull-to-refresh (client 2026-08-16). The network copy swaps in
            // silently when it lands; the cache's only job is the instant
            // paint.
            profileUser = entry.user
            Task { await revalidateProfile() }
        } else {
            await loadProfile()
        }
        guard let user = profileUser else { return }
        followState = (authStore.user?.followingList.contains(user.id) ?? false) ? .following : .notFollowing
        // Clamped: a stale cached payload from before the backend fixed locked
        // profiles' counts could still carry a negative (the "-1 followers"
        // report) — never render below zero.
        followersCount = max(0, user.followers)
        // A withheld profile (they blocked us) has no content to fetch.
        guard !user.hasBlockedYou else { return }
        await loadInitialPosts(for: user.id)
    }

    private func retry() async {
        profileUser = nil
        notFound = false
        loadError = nil
        await loadAll(force: true)
    }

    private func loadProfile() async {
        isLoadingProfile = true
        defer { isLoadingProfile = false }
        notFound = false
        loadError = nil
        do {
            let fetched = try await userService.byUsername(username)
            profileUser = fetched
            // Every successful fetch re-warms the cache — the NEXT open of
            // this profile paints instantly (issue 6).
            ProfileCache.store(fetched)
        } catch let err as APIError {
            // A real 404 is "no such user"; anything else is a failure the
            // screen shows with a retry instead of lying about the account.
            if case .notFound = err { notFound = true }
            else { loadError = err.errorDescription ?? "Couldn't load this profile." }
        } catch {
            loadError = "Couldn't load this profile."
        }
    }

    /// Background refresh behind a cached paint: on success the fresh user
    /// swaps in place (and re-warms the cache); on failure the cached copy
    /// simply stays — a revalidation must never blank a rendered profile.
    private func revalidateProfile() async {
        guard let fresh = try? await userService.byUsername(username) else { return }
        profileUser = fresh
        followersCount = max(0, fresh.followers)
        ProfileCache.store(fresh)
    }

    private func loadInitialPosts(for userId: String) async {
        isLoadingPosts = true
        defer { isLoadingPosts = false }
        do {
            let (fetched, cursor) = try await postService.postsByUser(userId, cursor: nil, limit: 20)
            // Web parity: only standalone posts + thread heads appear on a
            // profile; de-duplicate ids defensively (repeated ids break ForEach).
            let filtered = fetched.filter { $0.threadId == nil || $0.isThreadHead }
            // Seed the SSOT cache ONLY — a profile visit must never inject that
            // user's posts into the viewer's own feed order (Android parity:
            // ProfileViewModel calls feedStore.cache, not prepend).
            feedStore.cache(filtered)
            var seen = Set<String>()
            posts = filtered.filter { seen.insert($0.id).inserted }
            postsNextCursor = cursor
            postsHasMore = cursor != nil
        } catch {
            // best-effort
        }
    }

    private func loadMorePosts() async {
        guard let user = profileUser, let cursor = postsNextCursor, postsHasMore, !isLoadingPosts else { return }
        isLoadingPosts = true
        defer { isLoadingPosts = false }
        do {
            let (fetched, next) = try await postService.postsByUser(user.id, cursor: cursor, limit: 20)
            let filtered = fetched.filter { $0.threadId == nil || $0.isThreadHead }
            feedStore.cache(filtered)
            // Drop ids we already hold — an overlapping page must never
            // produce a repeated ForEach id.
            let existing = Set(posts.map(\.id))
            posts.append(contentsOf: filtered.filter { !existing.contains($0.id) })
            postsNextCursor = next
            postsHasMore = next != nil
        } catch {
            // best-effort
        }
    }

    private func loadProjects(for userId: String) async {
        guard !loadedProjects else { return }
        loadedProjects = true
        projects = (try? await toolService.list(ownerId: userId)) ?? []
    }

    private func loadReposts(for userId: String) async {
        guard !loadedReposts else { return }
        loadedReposts = true
        let fetched = (try? await postService.repostsByUser(userId)) ?? []
        feedStore.cache(fetched)
        var seen = Set<String>()
        reposts = fetched.filter { seen.insert($0.id).inserted }
    }

    private func loadClubs(for userId: String) async {
        guard !loadedClubs else { return }
        loadedClubs = true
        clubs = (try? await clubService.clubsByMember(userId)) ?? []
    }

    private func loadJobs(for userId: String) async {
        guard !loadedJobs else { return }
        loadedJobs = true
        // Hot jobs first, then most recent (matches web ordering).
        let fetched = (try? await jobService.list(publisherId: userId)) ?? []
        jobs = fetched.sorted {
            if $0.isHot != $1.isHot { return $0.isHot }
            return $0.createdAt > $1.createdAt
        }
    }

    // MARK: - Actions

    private func verify() async {
        isVerifying = true
        defer { isVerifying = false }
        do {
            let updated = try await userService.selfVerify()
            profileUser = updated
            ProfileCache.store(updated)
            await authStore.refreshMe(silently: true)
            ToastCenter.shared.show("You're verified!", systemImage: "checkmark.seal.fill", tint: .lokipsBlue)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "The verified badge requires a paid plan.",
                                    systemImage: "info.circle", tint: .orange)
        } catch {
            ToastCenter.shared.show("Couldn't verify right now. Try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func openConversation(with user: User) async {
        guard !isOpeningConversation else { return }
        isOpeningConversation = true
        defer { isOpeningConversation = false }
        do {
            let conversationId = try await messageService.findOrCreate(targetUserId: user.id)
            NotificationCenter.default.post(
                name: .lokipsOpenConversation,
                object: nil,
                userInfo: [
                    "conversationId": conversationId,
                    "otherUserName": user.name,
                ]
            )
        } catch let err as APIError {
            // 403 carries the exact copy to show ("Follow @bob to send a message").
            ToastCenter.shared.show(
                err.errorDescription ?? "Couldn't open conversation",
                systemImage: "exclamationmark.triangle.fill",
                tint: .red
            )
        } catch {
            ToastCenter.shared.show(
                "Couldn't open conversation",
                systemImage: "exclamationmark.triangle.fill",
                tint: .red
            )
        }
    }

    private func toggleFollow(_ user: User) async {
        guard !isFollowPending else { return }
        isFollowPending = true
        defer { isFollowPending = false }
        let previous = followState
        if previous == .notFollowing {
            // Private target → the backend queues a REQUEST instead of
            // following ({ isFollowing: false, pending: true }).
            let privateTarget = user.isPrivate == true || user.isLocked
            followState = privateTarget ? .requested : .following
            var didIncrement = followState == .following
            if didIncrement { followersCount += 1 }
            Haptics.lightTap()
            do {
                let isNowFollowing = try await followService.follow(user.id)
                if isNowFollowing && !didIncrement {
                    followState = .following
                    followersCount += 1
                    didIncrement = true
                } else if !isNowFollowing && didIncrement {
                    followState = .requested
                    followersCount = max(0, followersCount - 1)
                    didIncrement = false
                }
            } catch {
                followState = previous
                if didIncrement { followersCount = max(0, followersCount - 1) }
            }
        } else {
            // Unfollow (or cancel a pending request) — optimistic + rollback.
            // Every decrement is clamped at zero: the server once returned
            // understated counts for locked profiles, and an optimistic -1 on
            // top of a 0 rendered "-1 followers" (client 2026-08-16).
            followState = .notFollowing
            if previous == .following { followersCount = max(0, followersCount - 1) }
            do {
                _ = try await followService.unfollow(user.id)
            } catch {
                followState = previous
                if previous == .following { followersCount += 1 }
            }
        }
    }

    /// Block the profile's owner. Optimistic: the profile flips to its
    /// blocked state INSTANTLY; reverted on failure.
    private func blockUser(_ user: User) async {
        profileUser?.blockedByMe = true
        do {
            _ = try await blockService.block(user.id)
            AccountBlockStore.block(BlockedAccount(id: user.id, name: user.name, username: user.username, avatar: user.avatar))
            // The cached copy still says "not blocked" — replace it with the
            // server-confirmed state so re-opening this profile can't
            // resurrect the pre-block render (issue 6).
            ProfileCache.invalidate(user.username)
            if let updated = profileUser { ProfileCache.store(updated) }
            ToastCenter.shared.show("Blocked @\(user.username)", systemImage: "hand.raised.fill", tint: .lokipsBlue)
        } catch let err as APIError {
            // Server refused → revert the optimistic flip and SAY SO — the UI
            // must never claim a block the server didn't record (issue 13).
            profileUser?.blockedByMe = false
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't block @\(user.username) — try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            profileUser?.blockedByMe = false
            ToastCenter.shared.show("Couldn't block @\(user.username) — try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    /// Undo a block — same instant optimistic flip, reverted on failure.
    private func unblockUser(_ user: User) async {
        profileUser?.blockedByMe = false
        do {
            _ = try await blockService.unblock(user.id)
            AccountBlockStore.unblock(user.id)
            // Same cache handoff as blockUser: drop the stale entry, store the
            // confirmed state (issue 6).
            ProfileCache.invalidate(user.username)
            if let updated = profileUser { ProfileCache.store(updated) }
            ToastCenter.shared.show("Unblocked @\(user.username)", systemImage: "hand.raised.slash.fill", tint: .lokipsBlue)
        } catch let err as APIError {
            // Revert + surface — the UI must never claim an unblock the server
            // didn't record (issue 13).
            profileUser?.blockedByMe = true
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't unblock @\(user.username) — try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            profileUser?.blockedByMe = true
            ToastCenter.shared.show("Couldn't unblock @\(user.username) — try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }
}

// MARK: - Private account gate

/// Lock + "This account is private" card (Android `PrivateAccountGate`).
struct PrivateAccountGate: View {
    let username: String
    /// What's being gated ("posts" on the profile, list copy elsewhere).
    var subject: String = "posts"

    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: "lock.fill")
                .font(.system(size: 44)).foregroundStyle(.lokipsMuted)
            Text("This account is private")
                .font(LokipsFont.sans(17, .semibold)).foregroundStyle(.lokipsInk)
            Text("Follow @\(username) to see their \(subject).")
                .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 40)
        .padding(.horizontal, 24)
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 1))
    }
}

// MARK: - Company information

/// "COMPANY INFORMATION" card in the header (Android `CompanyInformation`).
private struct CompanyInformationCard: View {
    let user: User

    private var rows: [(String, String)] {
        var out: [(String, String)] = []
        if let v = user.industry, !v.trimmingCharacters(in: .whitespaces).isEmpty { out.append(("Industry", v)) }
        if let v = user.companySize, !v.trimmingCharacters(in: .whitespaces).isEmpty { out.append(("Company Size", v)) }
        let location = [user.city, user.country]
            .compactMap { $0?.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        if !location.isEmpty { out.append(("Location", location.joined(separator: ", "))) }
        if let v = user.phone, !v.trimmingCharacters(in: .whitespaces).isEmpty { out.append(("Phone", v)) }
        return out
    }

    var body: some View {
        if !rows.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Text("COMPANY INFORMATION")
                    .font(LokipsFont.sans(12, .semibold)).foregroundStyle(.lokipsMuted)
                ForEach(rows, id: \.0) { row in
                    HStack(spacing: 6) {
                        Text("\(row.0):").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                        Text(row.1).font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsInk)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(Color.lokipsHover.opacity(0.4))
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
            .padding(.top, 12)
        }
    }
}

// MARK: - Professional Details (profile header section, individuals)

/// Collapsible "Professional Details" section on an individual's profile
/// (Android `ProfessionalDetails`), enriched with the structured public
/// professional document (`GET /professional/:username`) when one exists —
/// the read-only variant of the web `ProfessionalDetailsSection`.
private struct ProfileProfessionalDetailsSection: View {
    let user: User

    @State private var expanded = false
    @State private var professional: ProfessionalData?
    @State private var loaded = false

    private let professionalService = ProfessionalService()

    /// Android rows: Current Position + Industry, from the user row with the
    /// structured document taking precedence.
    private var rows: [(String, String)] {
        var out: [(String, String)] = []
        let role = firstNonBlank(professional?.currentRole, user.currentRole)
        let company = firstNonBlank(professional?.currentCompany, user.professionalCompany)
        let position = [role, company.map { "at \($0)" }].compactMap { $0 }.joined(separator: " ")
        if !position.isEmpty { out.append(("Current Position", position)) }
        if let industry = firstNonBlank(professional?.industry, user.industry) {
            out.append(("Industry", industry))
        }
        return out
    }

    private var hasStructuredDetails: Bool {
        guard let p = professional else { return false }
        return !p.summary.isEmpty || !p.experiences.isEmpty || !p.education.isEmpty
            || !p.skills.isEmpty || !p.certifications.isEmpty || !p.achievements.isEmpty
            || !p.projects.isEmpty || !p.languages.isEmpty || !p.awards.isEmpty
            || !p.portfolioUrl.isEmpty || !p.linkedinUrl.isEmpty || !p.githubUrl.isEmpty
            || !p.websiteUrl.isEmpty || !p.twitterUrl.isEmpty || !p.leetcodeUrl.isEmpty
            || !p.codeforcesUrl.isEmpty || !p.hackerrankUrl.isEmpty
            || !p.behanceUrl.isEmpty || !p.dribbbleUrl.isEmpty
    }

    var body: some View {
        if !rows.isEmpty || hasStructuredDetails {
            VStack(spacing: 0) {
                Button {
                    withAnimation(.snappy(duration: 0.2)) { expanded.toggle() }
                } label: {
                    HStack {
                        HStack(spacing: 8) {
                            Text("Professional Details")
                                .font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk)
                            if user.openToWork {
                                Text("Open to Work")
                                    .font(LokipsFont.sans(10, .semibold)).foregroundStyle(.lokipsSuccess)
                                    .padding(.horizontal, 8).padding(.vertical, 2)
                                    .background(Color.lokipsSuccess.opacity(0.12)).clipShape(Capsule())
                            }
                        }
                        Spacer()
                        Image(systemName: "chevron.down")
                            .font(.system(size: 14)).foregroundStyle(.lokipsMuted)
                            .rotationEffect(.degrees(expanded ? 180 : 0))
                    }
                    .padding(.horizontal, 16).padding(.vertical, 12)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)

                if expanded {
                    VStack(alignment: .leading, spacing: 10) {
                        ForEach(rows, id: \.0) { row in
                            VStack(alignment: .leading, spacing: 2) {
                                Text(row.0).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                                Text(row.1).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
                            }
                        }
                        if let professional, hasStructuredDetails {
                            ProfessionalDetailsReadOnlyContent(data: professional)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 16)
                    .padding(.bottom, 12)
                }
            }
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .task { await load() }
        } else {
            Color.clear.frame(height: 0)
                .task { await load() }
        }
    }

    private func load() async {
        guard !loaded else { return }
        loaded = true
        // Public read — 404s (blocked / nothing saved) simply leave the
        // Android fallback rows in place.
        professional = try? await professionalService.byUsername(user.username).data
    }

    private func firstNonBlank(_ values: String?...) -> String? {
        for v in values {
            if let v, !v.trimmingCharacters(in: .whitespaces).isEmpty { return v }
        }
        return nil
    }
}

// MARK: - Work tab job card

/// One job listing on the company Work tab (Android `JobListingCard`).
private struct JobListingCard: View {
    let job: Job
    let publisherName: String
    let publisherHandle: String
    let isSelf: Bool
    let onOpen: () -> Void

    var body: some View {
        Button(action: onOpen) {
            VStack(alignment: .leading, spacing: 8) {
                if job.isHot {
                    Text("🔥 HOT JOB")
                        .font(LokipsFont.sans(11, .heavy)).foregroundStyle(.white)
                        .padding(.horizontal, 10).padding(.vertical, 3)
                        .background(Color(hex: 0xFF6B35)).clipShape(Capsule())
                }
                HStack(spacing: 6) {
                    Text(publisherName)
                        .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                    Text("· @\(publisherHandle) · \(RelativeTime.short(fromUnixMs: job.createdAt))")
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(1)
                }
                Text(job.title).font(LokipsFont.sans(17, .bold)).foregroundStyle(.lokipsInk)
                if !job.description.isEmpty {
                    Text(job.description)
                        .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted).lineLimit(2)
                }
                FlowLayout(spacing: 12) {
                    if !job.locationLine.isEmpty { meta("📍 \(job.locationLine)") }
                    if let type = job.type { meta("💼 \(typeLabel(type))") }
                    if let salary = job.salary, !salary.isEmpty { meta("💰 \(salary)") }
                }
                if !job.tags.isEmpty {
                    FlowLayout(spacing: 8) {
                        ForEach(job.tags.prefix(5), id: \.self) { tag in
                            Text(tag)
                                .font(LokipsFont.sans(12, .medium)).foregroundStyle(.lokipsInk)
                                .padding(.horizontal, 10).padding(.vertical, 4)
                                .background(Color.lokipsHover).clipShape(Capsule())
                        }
                    }
                }
                HStack {
                    Spacer()
                    if isSelf {
                        Text("Your Listing")
                            .font(LokipsFont.sans(12, .medium)).foregroundStyle(.lokipsMuted)
                            .padding(.horizontal, 10).padding(.vertical, 5)
                            .background(Color.lokipsHover).clipShape(Capsule())
                    } else if let applied = job.appliedLabel {
                        // `hasApplied` rides along on every job payload — never
                        // invite a second application the server would refuse
                        // (client 2026-08-11). The card still opens the job.
                        HStack(spacing: 3) {
                            Image(systemName: "checkmark.circle.fill").font(.system(size: 10))
                            Text(applied).font(LokipsFont.sans(12, .semibold))
                        }
                        .foregroundStyle(.lokipsSuccess)
                        .padding(.horizontal, 10).padding(.vertical, 5)
                        .background(Color.lokipsSuccess.opacity(0.12)).clipShape(Capsule())
                    } else {
                        Text("Apply Now →")
                            .font(LokipsFont.sans(14, .bold)).foregroundStyle(.white)
                            .padding(.horizontal, 20).padding(.vertical, 8)
                            .background(Color.lokipsBlue).clipShape(Capsule())
                    }
                }
            }
            .padding(16)
            .overlay(
                RoundedRectangle(cornerRadius: 16)
                    .stroke(job.isHot ? Color(hex: 0xFB923C) : Color.lokipsBorder, lineWidth: 1)
            )
            .padding(16)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func meta(_ text: String) -> some View {
        Text(text).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
    }

    /// "full_time" → "Full time" (Android label formatting).
    private func typeLabel(_ type: JobType) -> String {
        let s = type.rawValue.replacingOccurrences(of: "_", with: " ")
        return s.prefix(1).uppercased() + s.dropFirst()
    }
}
