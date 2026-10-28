import SwiftUI

enum ProfileRoute: Hashable {
    case followersFollowing(username: String, tab: FollowersFollowingView.Tab)
}

struct ProfileView: View {
    let username: String
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore
    @Environment(\.feedStore) private var feedStore
    @Environment(\.scenePhase) private var scenePhase

    enum ProfileTab: String, CaseIterable {
        case posts, projects, reposts, about
    }

    private enum ProjectsSub { case live, offline }

    @State private var profileUser: User?
    @State private var isLoadingProfile = true
    @State private var notFound = false
    @State private var loadError: String?

    @State private var posts: [Post] = []
    @State private var isLoadingPosts = false
    @State private var postsNextCursor: String?
    @State private var postsHasMore = true
    @State private var projects: [Tool] = []
    @State private var loadedProjects = false
    @State private var reposts: [Post] = []
    @State private var loadedReposts = false

    @State private var followState: FollowState = .notFollowing
    @State private var followersCount: Int = 0
    @State private var isFollowPending = false
    /// Bumped by every follow / unfollow tap. A profile fetch remembers it, and
    /// if a tap came in while the fetch was in flight its answer is older than
    /// what the tap confirmed: its follow fields and count are dropped, so a
    /// pull-to-refresh never turns "Following" back into "Follow".
    @State private var followEpoch = 0
    @State private var showAvatarViewer = false

    // The drop ring on the header avatar (A3), behind `profile_drop_ring_v1`.
    @Environment(\.dropsSession) private var dropsSession
    @State private var ring: DropRingState = .none
    @State private var ringSheetShown = false
    @State private var ringViewerShown = false

    @State private var showEdit = false
    @State private var showCompose = false
    @State private var isVerifying = false
    @State private var isOpeningConversation = false
    /// A count tapped on a profile whose lists this viewer can't see (A5).
    @State private var lockedList: PrivateListKind?
    /// The server refused the chat (C4).
    @State private var messageBlock: MessageBlock?
    @State private var profileTab: ProfileTab = .posts
    @State private var projectsSub: ProjectsSub = .live

    @State private var videoController = FeedVideoPlayerController()
    @State private var activeVideoPostId: String?

    private let userService = UserService()
    private let followService = FollowService()
    private let postService = PostService()
    private let messageService = MessageService()
    private let toolService = ToolService()
    private let blockService = BlockService()

    private var isSelf: Bool { profileUser != nil && profileUser?.id == authStore.user?.id }
    private var isCompany: Bool { profileUser?.type == .company }
    private var isFollowing: Bool { followState == .following }

    /// What this profile lets the viewer do (private accounts v2).
    private var access: ProfileAccess? {
        profileUser.map { ProfileAccess(user: $0, isSelf: isSelf, isFollowing: isFollowing) }
    }

    private var locked: Bool { access?.hidesTabs ?? false }

    private var visibleTabs: [ProfileTab] {
        ProfileTab.allCases.filter { $0 != .about || isCompany }
    }

    private var orderedPosts: [Post] {
        guard let pinnedId = profileUser?.pinnedPostId else { return posts }
        return posts.filter { $0.id == pinnedId } + posts.filter { $0.id != pinnedId }
    }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                // Lazy, as the Social feed is. A plain stack built every post
                // at once — and each one's `.onAppear` fired, so the last
                // post's load-more chained through the whole history — and
                // every video card fetched its poster at the same time: a
                // creator's profile queued dozens of clip downloads ahead of
                // the one autoplaying, which sat on its spinner and never
                // played (2026-10-24).
                LazyVStack(alignment: .leading, spacing: 0) {
                    if notFound {
                        EmptyStateView(
                            systemImage: "person.crop.circle.badge.questionmark",
                            title: "User not found",
                            message: "The account @\(username) doesn't exist on Lokips."
                        )
                        .padding(.top, 40)
                    } else if let loadError, profileUser == nil {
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
        .toolbar { postCountToolbar }
        .navigationDestination(for: ProfileRoute.self) { route in
            switch route {
            case .followersFollowing(let username, let tab):
                FollowersFollowingView(
                    userId: authStore.user?.id ?? "",
                    username: username,
                    initialTab: tab,
                    path: $path
                )
            }
        }
        // Its own task: SwiftUI cancels the pull's task when the redraw it
        // causes lands, and the profile / posts requests went with it.
        .refreshable { await Task { await loadAll(force: true) }.value }
        .task {
            await Analytics.shared.track(.profileViewed, [
                "self": .bool(username == authStore.user?.username),
                "viewed_user_id": .string(profileUser?.id ?? username),
            ])
            await loadAll()
        }
        .onChange(of: authStore.user) { _, me in
            if let me, let current = profileUser, current.id == me.id {
                profileUser = me
                ProfileCache.store(me)
            }
        }
        // Followed or unfollowed from elsewhere while this page is up — a post's
        // menu on this very profile, say. A later tap here would otherwise start
        // from the stale state and count the follower twice.
        .onChange(of: sessionFollowsProfile) { _, _ in syncFollowFromSession() }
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
        .sheet(item: $lockedList) { kind in
            PrivateListSheet(kind: kind, handle: profileUser?.username ?? username)
        }
        .messageBlockAlert($messageBlock)
        .sheet(isPresented: $showCompose) {
            NavigationStack { ComposePostView() }
        }
        .fullScreenCover(isPresented: $showAvatarViewer) {
            if let user = profileUser, let url = avatarURL(of: user) {
                AvatarViewer(url: url, name: user.name, isPresented: $showAvatarViewer)
            } else {
                // The photo went away under it (a refresh): nothing to show.
                Color.clear
                    .presentationBackground(.clear)
                    .onAppear { showAvatarViewer = false }
            }
        }
        // A3: the ring's two choices.
        .sheet(isPresented: $ringSheetShown) {
            if let user = profileUser {
                DropRingSheet(
                    hasPhoto: avatarURL(of: user) != nil,
                    onViewDrop: { openRingDrop(user) },
                    onViewPhoto: {
                        DropsTracking.photoViewed(isSelf: user.id == authStore.user?.id,
                                                  userId: user.id)
                        AvatarViewer.present($showAvatarViewer)
                    }
                )
            }
        }
        .fullScreenCover(isPresented: $ringViewerShown) {
            if let user = profileUser, let store = dropsSession.store {
                ViewerView(
                    store: store,
                    route: user.id == store.meId ? .mine : .person(user.id),
                    onOpenProfile: { _ in ringViewerShown = false },
                    onDropIn: { _ in },
                    singlePerson: true
                )
                // Watching them turns the ring silver (C5): the store is
                // what knows, since it marked them seen.
                .onDisappear { refreshRing(for: user) }
            }
        }
        .onChange(of: profileUser?.id) { _, _ in
            if let user = profileUser { refreshRing(for: user) }
        }
        .onChange(of: profileUser?.dropsRing) { _, _ in
            if let user = profileUser { refreshRing(for: user) }
        }
    }

    @ViewBuilder
    private func tabContent(for user: User) -> some View {
        switch profileTab {
        case .posts: postsSection(for: user)
        case .projects: projectsSection(for: user)
        case .reposts: repostsSection(for: user)
        case .about: aboutSection(for: user)
        }
    }

    private func blockedByMeBanner(_ user: User) -> some View {
        VStack(spacing: 10) {
            Text("You have blocked @\(user.username)")
                .font(LokipsFont.sans(17, .bold))
                .foregroundStyle(.lokipsInk)
            Text("Their posts, tools and reposts are hidden while they're blocked.")
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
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

    @ViewBuilder
    private func header(for user: User) -> some View {
        ZStack(alignment: .bottomLeading) {
            bannerView(user).frame(height: 140).clipped()
            avatar(for: user)
                .offset(x: 16, y: 40)
        }

        HStack(spacing: 8) {
            Spacer()
            actionRow(for: user)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)

        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                // A5: name, then the seal, then the crown — the profile used
                // to show the crown first and search the tick first.
                NameWithBadges(text: user.name, isVerified: user.isVerified,
                               plan: user.subscriptionTier,
                               nameFont: .lokips(22, .bold), userType: user.type)
                if user.type == .company {
                    Text("Organization").font(LokipsFont.sans(10, .bold)).foregroundStyle(.lokipsMuted)
                        .padding(.horizontal, 7).padding(.vertical, 2)
                        .background(Color.lokipsHover).clipShape(Capsule())
                }
                if !user.isVerified, isSelf {
                    verifyPill
                }
            }
            HStack(spacing: 6) {
                HStack(spacing: 4) {
                    Text("@\(user.username)")
                        .font(LokipsFont.sans(15))
                        .foregroundStyle(.lokipsMuted)
                    if user.isPrivate == true {
                        Image(systemName: "lock.fill")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(.lokipsMuted)
                            .accessibilityLabel("Private account")
                            .accessibilityIdentifier("profile-private-lock")
                    }
                }
                if followsYou(user) {
                    Text("Follows you")
                        .font(LokipsFont.sans(11, .medium)).foregroundStyle(.lokipsMuted)
                        .padding(.horizontal, 6).padding(.vertical, 2)
                        .background(Color.lokipsHover).clipShape(RoundedRectangle(cornerRadius: 4))
                }
            }

            if user.type == .company, let tagline = user.tagline, !tagline.isEmpty {
                Text(tagline).font(LokipsFont.sans(16, .medium)).foregroundStyle(.lokipsInk).padding(.top, 6)
            }

            if !user.bio.isEmpty {
                Text(user.bio).font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk).padding(.top, 8)
            }

            if user.type == .company {
                CompanyInformationCard(user: user)
            }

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
                // A private account's locked stub has no date (it read "Joined Jan 70").
                if user.createdAt > 0 {
                    metaLabel("Joined \(RelativeTime.monthYear(fromUnixMs: user.createdAt))")
                }
            }
            .padding(.top, 8)

            HStack(spacing: 16) {
                countStat(followersCount, "Followers") { openList(.followers, of: user) }
                countStat(max(0, user.following), "Following") { openList(.following, of: user) }
            }
            .padding(.top, 12)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
    }

    /// Tap to see the photo large (Blank 67 B9) — only when there IS a photo;
    /// the initial-letter fallback stays a plain picture.
    @ViewBuilder
    private func avatar(for user: User) -> some View {
        // The outer frame stays 80 whether or not a ring shows: the ring and
        // its gap come out of the photo, so the header never moves (A3).
        let ringed = DropRingAvatar(ring: ring, diameter: 80) { inner in
            UserAvatar(name: user.name, imageURL: user.avatar, size: inner)
                .overlay(Circle().stroke(Color.lokipsBackground, lineWidth: 4))
        }
        let hasPhoto = avatarURL(of: user) != nil

        if ring.showsRing {
            Button {
                // Nothing to view on someone else's default avatar, so the
                // drop opens straight away.
                if hasPhoto { ringSheetShown = true } else { openRingDrop(user) }
            } label: { ringed }
                .buttonStyle(.plain)
                .accessibilityLabel(ringAccessibilityLabel(for: user))
                .accessibilityHint("Shows options")
                .accessibilityIdentifier("profile-avatar")
        } else if hasPhoto {
            Button { AvatarViewer.present($showAvatarViewer) } label: { ringed }
                .buttonStyle(.plain)
                .accessibilityLabel("View profile photo")
                .accessibilityIdentifier("profile-avatar")
        } else {
            ringed
        }
    }

    private func ringAccessibilityLabel(for user: User) -> String {
        "\(user.name)'s profile picture. " + (ring == .unseen ? "Has a new drop." : "Has a drop.")
    }

    /// A3's "View drop": that person's drops only, closing back to the
    /// profile. If nothing is live any more, the ring goes and nothing opens.
    private func openRingDrop(_ user: User) {
        guard let store = dropsSession.store else { return }
        Task {
            guard await store.ensurePerson(userId: user.id) else {
                ring = .none
                return
            }
            DropsTracking.ringOpened(source: "profile")
            ringViewerShown = true
        }
    }

    /// The ring the server sent, unless the store has watched them since.
    private func refreshRing(for user: User) {
        guard DropsFeatureFlags.profileRing else {
            ring = .none
            return
        }
        ring = dropsSession.store?.ring(for: user.id) ?? DropRingState(raw: user.dropsRing)
    }

    private func avatarURL(of user: User) -> URL? {
        guard let avatar = user.avatar?.trimmingCharacters(in: .whitespaces), !avatar.isEmpty else { return nil }
        return URL(string: avatar)
    }

    /// The server says so on a signed-in fetch; an older backend's profile
    /// still lists whom the account follows.
    private func followsYou(_ user: User) -> Bool {
        guard !isSelf, let me = authStore.user?.id else { return false }
        return user.followsYou ?? user.followingList.contains(me)
    }

    /// What the session's own record says about following this profile — see
    /// `syncFollowFromSession`.
    private var sessionFollowsProfile: FollowState {
        guard let user = profileUser, !isSelf else { return .notFollowing }
        if authStore.user?.followingList.contains(user.id) ?? false { return .following }
        return authStore.hasRequestedToFollow(user.id) ? .requested : .notFollowing
    }

    private func syncFollowFromSession() {
        guard !isFollowPending, var user = profileUser, !isSelf else { return }
        // `AuthStore.setFollowing` moved the cached profile (follow fields and
        // count) along with the session's list; a server answer stored there
        // still outranks the list.
        if let cached = ProfileCache.cached(user.username)?.user, cached.id == user.id {
            user.isFollowing = cached.isFollowing
            user.isFollowRequested = cached.isFollowRequested
            user.followers = cached.followers
        }
        let state = FollowState.resolve(
            user,
            followingList: authStore.user?.followingList ?? [],
            requested: authStore.hasRequestedToFollow(user.id)
        )
        guard state != followState else { return }
        followState = state
        followersCount = max(0, user.followers)
        profileUser = user
    }

    private var verifyPill: some View {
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

    /// A count's tap: the list, or the locked sheet when the server says this
    /// viewer can't see the people in it (A3).
    private func openList(_ kind: PrivateListKind, of user: User) {
        if access?.opensLockedListSheet == true {
            lockedList = kind
            kind.trackShown()
        } else {
            path.append(ProfileRoute.followersFollowing(username: user.username,
                                                        tab: kind == .followers ? .followers : .following))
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
            // Only when this viewer may start a chat (A4). The row is
            // right-aligned, so Follow and ··· stay where they are.
            if access?.canMessage ?? true {
                Button { Task { await openConversation(with: user) } } label: {
                    Image(systemName: "envelope")
                        .font(.system(size: 15)).foregroundStyle(.lokipsInk)
                        .frame(width: 36, height: 36)
                        .overlay(Circle().stroke(Color.lokipsBorder, lineWidth: 1))
                }
                .buttonStyle(.plain).disabled(isOpeningConversation)
                .accessibilityLabel("Message")
                .accessibilityIdentifier("profile-message")
            }

            followButton(for: user)
        }

        Menu {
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

    /// Total posts (reposts included) beside the back button. `CompactNumber`
    /// gives the requested shape: plain 1, 2, 3 … up to 999, then 1.1K.
    ///
    /// Renders only when the server actually sends a total — see
    /// `User.postsCount`. Showing the number of posts loaded so far instead
    /// would read as the user's whole post count while being just the first
    /// page, so nothing is better than something wrong here.
    @ToolbarContentBuilder
    private var postCountToolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            if let count = profileUser?.postsCount {
                Text("\(CompactNumber.format(count)) posts")
                    .font(LokipsFont.sans(13, .medium))
                    .foregroundStyle(.lokipsMuted)
                    .accessibilityLabel("\(count) posts")
            }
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
        case .about: return "About Us"
        }
    }

    private func selectTab(_ tab: ProfileTab) {
        profileTab = tab
        guard let user = profileUser else { return }
        switch tab {
        case .projects: Task { await loadProjects(for: user.id) }
        case .reposts: Task { await loadReposts(for: user.id) }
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

    @ViewBuilder
    private func postCard(_ post: Post, showPinBadge: Bool = false) -> some View {
        let isVideoPost = post.mediaType == .video && !post.media.isEmpty
        PostCardView(
            postId: post.id,
            onOpenDetail: { p in path.append(FeedTabView.Route.post(p.id)) },
            onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
            onOpenHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) },
            onOpenVideo: { p in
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
                    VStack(spacing: 8) {
                        Image(systemName: "lock.fill")
                            .font(.system(size: 40)).foregroundStyle(.lokipsMuted)
                        Text("Projects are private")
                            .font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
                        Text("Follow @\(user.username) to see their projects and request collaboration")
                            .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                            .multilineTextAlignment(.center)
                        filledPill(followState == .requested ? "Requested" : "Follow") { Task { await toggleFollow(user) } }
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

    private func loadAll(force: Bool = false) async {
        if !force, profileUser != nil { return }
        loadedProjects = false
        loadedReposts = false
        if !force, let entry = ProfileCache.cached(username) {
            profileUser = entry.user
            applyFollow(from: entry.user)
            Task { await revalidateProfile() }
        } else {
            await loadProfile()
        }
        guard let user = profileUser else { return }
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
        let epoch = followEpoch
        do {
            let fetched = try await userService.byUsername(username)
            accept(fetched, requestedAt: epoch)
        } catch let err as APIError {
            if case .notFound = err { notFound = true }
            else { loadError = err.errorDescription ?? "Couldn't load this profile." }
        } catch {
            loadError = "Couldn't load this profile."
        }
    }

    private func revalidateProfile() async {
        let epoch = followEpoch
        guard let fresh = try? await userService.byUsername(username) else { return }
        accept(fresh, requestedAt: epoch)
    }

    /// A fetched profile, asked for when `followEpoch` was `epoch`.
    private func accept(_ fetched: User, requestedAt epoch: Int) {
        guard epoch == followEpoch, !isFollowPending else {
            // A follow / unfollow went through while this was in flight, so the
            // answer predates it: take the rest, keep what the tap confirmed.
            // The tap already moved the cached copy (`AuthStore.setFollowing`).
            var fetched = fetched
            fetched.isFollowing = profileUser?.isFollowing
            fetched.isFollowRequested = profileUser?.isFollowRequested
            fetched.followers = profileUser?.followers ?? fetched.followers
            profileUser = fetched
            return
        }
        profileUser = fetched
        ProfileCache.store(fetched)
        applyFollow(from: fetched)
        // The server said where the viewer stands and the session's own list
        // disagrees (a follow from another device, a follower removed): bring
        // the list round so the rest of the app agrees too.
        if let isFollowing = fetched.isFollowing, !isSelf {
            let requested = fetched.isFollowRequested ?? false
            let listed = authStore.user?.followingList.contains(fetched.id) ?? false
            if isFollowing != listed || requested != authStore.hasRequestedToFollow(fetched.id) {
                authStore.setFollowing(userId: fetched.id, following: isFollowing,
                                       requested: requested, followers: fetched.followers)
            }
        }
    }

    private func applyFollow(from user: User) {
        followState = FollowState.resolve(
            user,
            followingList: authStore.user?.followingList ?? [],
            requested: authStore.hasRequestedToFollow(user.id)
        )
        followersCount = max(0, user.followers)
    }

    private func loadInitialPosts(for userId: String) async {
        isLoadingPosts = true
        defer { isLoadingPosts = false }
        do {
            let (fetched, cursor) = try await postService.postsByUser(userId, cursor: nil, limit: 20)
            let filtered = fetched.filter { $0.threadId == nil || $0.isThreadHead }
            feedStore.cache(filtered)
            var seen = Set<String>()
            posts = filtered.filter { seen.insert($0.id).inserted }
            postsNextCursor = cursor
            postsHasMore = cursor != nil
        } catch {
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
            let existing = Set(posts.map(\.id))
            posts.append(contentsOf: filtered.filter { !existing.contains($0.id) })
            postsNextCursor = next
            postsHasMore = next != nil
        } catch {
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
            if let block = MessageBlock.refusal(err, handle: user.username) {
                messageBlock = block
                block.track(.server)
                return
            }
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

    /// Follow, request (a private account) or — from "Following" / "Requested" —
    /// unfollow or withdraw. Shown at once, then settled by the server's answer:
    /// its state, and its follower count when it sends one (never counted twice).
    private func toggleFollow(_ user: User) async {
        guard !isFollowPending else { return }
        isFollowPending = true
        followEpoch += 1
        // Bumped again on the way out: a refresh pulled while the call was in
        // flight may have been answered before the follow landed on the server
        // and still arrive after it — its follow fields are as stale as those
        // of a fetch started before the tap.
        defer {
            isFollowPending = false
            followEpoch += 1
        }
        let previous = followState
        let shownCount = followersCount
        let follow = previous == .notFollowing
        if follow {
            let privateTarget = user.isPrivate == true || user.isLocked
            followState = privateTarget ? .requested : .following
            if followState == .following { followersCount = shownCount + 1 }
            Haptics.lightTap()
        } else {
            followState = .notFollowing
            if previous == .following { followersCount = max(0, shownCount - 1) }
        }
        do {
            let result = follow
                ? try await followService.follow(user.id)
                : try await followService.unfollow(user.id)
            followState = FollowState(result)
            // A private account's locked page carries no counts (the server's
            // stub has none), so a request — no follower — leaves the number
            // shown alone rather than swapping in one the next refresh drops.
            followersCount = user.isLocked && !result.isFollowing
                ? shownCount
                : FollowState.followers(after: result, from: previous, shown: shownCount)
            profileUser?.isFollowing = result.isFollowing
            profileUser?.isFollowRequested = followState == .requested
            profileUser?.followers = followersCount
            authStore.setFollowing(userId: user.id, following: result.isFollowing,
                                   requested: result.pending, followers: result.followers)
            // What this screen shows is the revisit's starting point.
            if let shown = profileUser, shown.id == user.id { ProfileCache.store(shown) }
        } catch {
            followState = previous
            followersCount = shownCount
        }
    }

    private func blockUser(_ user: User) async {
        profileUser?.blockedByMe = true
        do {
            _ = try await blockService.block(user.id)
            AccountBlockStore.block(BlockedAccount(id: user.id, name: user.name, username: user.username, avatar: user.avatar))
            ProfileCache.invalidate(user.username)
            if let updated = profileUser { ProfileCache.store(updated) }
            ToastCenter.shared.show("Blocked @\(user.username)", systemImage: "hand.raised.fill", tint: .lokipsBlue)
        } catch let err as APIError {
            profileUser?.blockedByMe = false
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't block @\(user.username) — try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            profileUser?.blockedByMe = false
            ToastCenter.shared.show("Couldn't block @\(user.username) — try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func unblockUser(_ user: User) async {
        profileUser?.blockedByMe = false
        do {
            _ = try await blockService.unblock(user.id)
            AccountBlockStore.unblock(user.id)
            ProfileCache.invalidate(user.username)
            if let updated = profileUser { ProfileCache.store(updated) }
            ToastCenter.shared.show("Unblocked @\(user.username)", systemImage: "hand.raised.slash.fill", tint: .lokipsBlue)
        } catch let err as APIError {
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

struct PrivateAccountGate: View {
    let username: String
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
