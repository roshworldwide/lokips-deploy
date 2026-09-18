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
    @Environment(\.openURL) private var openURL

    private static let corporateViewBase = "https://corporateview.lokips.com"

    enum ProfileTab: String, CaseIterable {
        case posts, projects, reposts, clubs, about
    }

    private enum ProjectsSub { case live, offline }
    private enum FollowState { case notFollowing, requested, following }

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
    @State private var clubs: [Club] = []
    @State private var loadedClubs = false

    @State private var followState: FollowState = .notFollowing
    @State private var followersCount: Int = 0
    @State private var isFollowPending = false

    @State private var showEdit = false
    @State private var showCompose = false
    @State private var isVerifying = false
    @State private var isOpeningConversation = false
    @State private var profileTab: ProfileTab = .posts
    @State private var projectsSub: ProjectsSub = .live

    @State private var videoController = FeedVideoPlayerController()
    @State private var activeVideoPostId: String?

    private let userService = UserService()
    private let followService = FollowService()
    private let postService = PostService()
    private let messageService = MessageService()
    private let toolService = ToolService()
    private let clubService = ClubService()
    private let blockService = BlockService()

    private var isSelf: Bool { profileUser != nil && profileUser?.id == authStore.user?.id }
    private var isCompany: Bool { profileUser?.type == .company }
    private var isFollowing: Bool { followState == .following }

    private var locked: Bool {
        guard let user = profileUser else { return false }
        return (user.isLocked || user.isPrivate == true) && !isSelf && !isFollowing
    }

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
                VStack(alignment: .leading, spacing: 0) {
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
        .refreshable { await loadAll(force: true) }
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
        .sheet(isPresented: $showCompose) {
            NavigationStack { ComposePostView() }
        }
    }

    @ViewBuilder
    private func tabContent(for user: User) -> some View {
        switch profileTab {
        case .posts: postsSection(for: user)
        case .projects: projectsSection(for: user)
        case .reposts: repostsSection(for: user)
        case .clubs: clubsSection(for: user)
        case .about: aboutSection(for: user)
        }
    }

    private func blockedByMeBanner(_ user: User) -> some View {
        VStack(spacing: 10) {
            Text("You have blocked @\(user.username)")
                .font(LokipsFont.sans(17, .bold))
                .foregroundStyle(.lokipsInk)
            Text("Their posts, tools, clubs and reposts are hidden while they're blocked.")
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
            UserAvatar(name: user.name, imageURL: user.avatar, size: 80)
                .overlay(Circle().stroke(Color.lokipsBackground, lineWidth: 4))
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
                Text(user.name)
                    .font(LokipsFont.sans(22, .bold))
                    .foregroundStyle(.lokipsInk)
                if user.type == .company {
                    Text("Organization").font(LokipsFont.sans(10, .bold)).foregroundStyle(.lokipsMuted)
                        .padding(.horizontal, 7).padding(.vertical, 2)
                        .background(Color.lokipsHover).clipShape(Capsule())
                }
                SubscriptionBadge(tier: user.subscriptionTier, size: 40)
                if user.isVerified {
                    VerifiedBadge(userType: user.type, size: 18)
                } else if isSelf {
                    verifyPill
                }
            }
            Text("@\(user.username)")
                .font(LokipsFont.sans(15))
                .foregroundStyle(.lokipsMuted)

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
            metaLabel("Joined \(RelativeTime.monthYear(fromUnixMs: user.createdAt))")
            }
            .padding(.top, 8)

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

    @ViewBuilder
    private func corporateViewRow(user: User) -> some View {
        if user.cvPublished {
            corporateViewButton(user: user)
        }
    }

    private func corporateViewButton(user: User) -> some View {
        Button {
            if let url = URL(string: "\(Self.corporateViewBase)/@\(user.username)") {
                Task { await Analytics.shared.track(.corporateViewOpened, ["viewed_user_id": .string(user.id)]) }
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
        case .clubs: return "Clubs"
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
        loadedClubs = false
        if !force, let entry = ProfileCache.cached(username) {
            profileUser = entry.user
            Task { await revalidateProfile() }
        } else {
            await loadProfile()
        }
        guard let user = profileUser else { return }
        followState = (authStore.user?.followingList.contains(user.id) ?? false) ? .following : .notFollowing
        followersCount = max(0, user.followers)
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
            ProfileCache.store(fetched)
        } catch let err as APIError {
            if case .notFound = err { notFound = true }
            else { loadError = err.errorDescription ?? "Couldn't load this profile." }
        } catch {
            loadError = "Couldn't load this profile."
        }
    }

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

    private func loadClubs(for userId: String) async {
        guard !loadedClubs else { return }
        loadedClubs = true
        clubs = (try? await clubService.clubsByMember(userId)) ?? []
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
