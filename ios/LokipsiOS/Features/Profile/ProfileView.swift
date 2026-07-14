import SwiftUI

/// User profile. Two main areas:
///   - Header: avatar + banner, name, bio, stats, follow/edit button
///   - Posts: their feed via /posts/by-user/:userId
///
/// Can be opened in two flows:
///   - viewing self (Profile tab) → shows Edit button
///   - viewing another user → shows Follow + Message buttons
struct ProfileView: View {
    let username: String
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore
    @Environment(\.feedStore) private var feedStore

    @State private var profileUser: User?
    @State private var isLoadingProfile = true
    @State private var profileError: APIError?

    @State private var posts: [Post] = []
    @State private var isLoadingPosts = false
    @State private var postsNextCursor: String?
    @State private var postsHasMore = true
    @State private var projects: [Tool] = []
    @State private var isLoadingProjects = false
    @State private var loadedProjects = false
    @State private var reposts: [Post] = []
    @State private var isLoadingReposts = false
    @State private var loadedReposts = false
    @State private var clubs: [Club] = []
    @State private var isLoadingClubs = false
    @State private var loadedClubs = false

    @State private var isFollowing: Bool = false
    @State private var followersCount: Int = 0
    @State private var isFollowPending: Bool = false

    @State private var showEdit = false
    @State private var isVerifying = false
    @State private var isOpeningConversation = false
    @State private var profileTab = "Posts"

    private let profileTabs = ["Posts", "Projects", "Reposts", "Clubs"]

    private let userService = UserService()
    private let followService = FollowService()
    private let postService = PostService()
    private let messageService = MessageService()
    private let toolService = ToolService()
    private let clubService = ClubService()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                if isLoadingProfile && profileUser == nil {
                    headerSkeleton
                } else if let user = profileUser {
                    header(for: user)
                    Divider().overlay(Color.lokipsBorder)
                    if profileTab == "Posts" {
                        postsSection
                    } else if profileTab == "Projects" {
                        projectsSection(for: user)
                    } else if profileTab == "Reposts" {
                        repostsSection(for: user)
                    } else if profileTab == "Clubs" {
                        clubsSection(for: user)
                    } else {
                        EmptyStateView(
                            systemImage: "tray",
                            title: "Nothing here yet",
                            message: "\(profileTab) will show up here."
                        )
                        .padding(.top, 32)
                    }
                } else if profileError != nil {
                    EmptyStateView(
                        systemImage: "person.crop.circle.badge.questionmark",
                        title: "User not found",
                        message: "The account @\(username) doesn't exist on Lokips."
                    )
                }
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle(profileUser?.name ?? "Profile")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await loadAll() }
        .task { await loadAll() }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsPostCreated)) { note in
            // A new post by the user we're viewing → show it immediately (incl.
            // video posts), without waiting for a manual refresh.
            guard let post = note.userInfo?["post"] as? Post,
                  post.userId == profileUser?.id,
                  post.threadId == nil || post.isThreadHead,
                  !posts.contains(where: { $0.id == post.id })
            else { return }
            posts.insert(post, at: 0)
        }
        .sheet(isPresented: $showEdit) {
            NavigationStack {
                EditProfileView()
            }
        }
    }

    // MARK: - Header

    @ViewBuilder
    private func header(for user: User) -> some View {
        ZStack(alignment: .bottomLeading) {
            bannerView(user).frame(height: 140).clipped()
            UserAvatar(name: user.name, imageURL: user.avatar, size: 80)
                .overlay(Circle().stroke(Color.lokipsBackground, lineWidth: 4))
                .offset(x: 16, y: 40)
        }

        // Action buttons — right-aligned just below the banner (web layout).
        HStack {
            Spacer()
            actionRow(for: user)
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)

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
                } else if authStore.user?.id == user.id {
                    // Own, unverified profile → "Verify" pill (web parity). Hits the
                    // real /users/me/verify, which is a paid perk; free tier gets a
                    // clear message (no purchase CTA on iOS per App Store 3.1.1).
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
            }
            Text("@\(user.username)")
                .font(LokipsFont.sans(15))
                .foregroundStyle(.lokipsMuted)

            // Status badges (web parity): Open to Work / Hiring.
            if user.openToWork || user.isHiring {
                HStack(spacing: 8) {
                    if user.openToWork { statusBadge("🟢 Open to Work", color: .lokipsSuccess) }
                    if user.isHiring { statusBadge("🟣 Hiring", color: .purple) }
                }
                .padding(.top, 6)
            }

            // Company tagline.
            if user.type == .company, let tagline = user.tagline, !tagline.isEmpty {
                Text(tagline).font(LokipsFont.sans(16, .medium)).foregroundStyle(.lokipsInk).padding(.top, 6)
            }

            if !user.bio.isEmpty {
                Text(user.bio).font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk).padding(.top, 8)
            }

            // Metadata: role · location · website · joined.
            FlowLayout(spacing: 12) {
                if let role = user.currentRole, !role.isEmpty {
                    metaLabel("💼 " + role + (user.professionalCompany.map { " at \($0)" } ?? ""), system: nil)
                }
                if let location = user.location, !location.isEmpty {
                    metaLabel(location, system: "mappin.and.ellipse")
                }
                if let website = user.website, !website.isEmpty {
                    websiteLink(website)
                }
                metaLabel("Joined \(RelativeTime.short(fromUnixMs: user.createdAt))", system: "calendar")
            }
            .padding(.top, 8)

            HStack(spacing: 16) {
                Button {
                    path.append(FeedTabView.Route.profile("\(user.username)__followers"))
                } label: {
                    HStack(spacing: 4) {
                        Text("\(followersCount)").font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
                        Text("Followers").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                    }
                }
                Button {
                    path.append(FeedTabView.Route.profile("\(user.username)__following"))
                } label: {
                    HStack(spacing: 4) {
                        Text("\(user.following)").font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
                        Text("Following").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                    }
                }
            }
            .buttonStyle(.plain)
            .padding(.top, 12)

            // Own profile → "see who viewed your profile" (web parity).
            if authStore.user?.id == user.id {
                Button { path.append(MoreRoute.profileViews(user.id)) } label: {
                    Label("See who viewed your profile", systemImage: "eye")
                        .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsBlue)
                }
                .padding(.top, 10)
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)

        profileTabBar.padding(.top, 12)
    }

    private func statusBadge(_ text: String, color: Color) -> some View {
        Text(text).font(LokipsFont.sans(11, .semibold)).foregroundStyle(color)
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(color.opacity(0.12)).clipShape(Capsule())
    }

    @ViewBuilder
    private func metaLabel(_ text: String, system: String?) -> some View {
        if let system {
            Label(text, systemImage: system).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
        } else {
            Text(text).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
        }
    }

    @ViewBuilder
    private func websiteLink(_ website: String) -> some View {
        let display = website.replacingOccurrences(of: "https://", with: "").replacingOccurrences(of: "http://", with: "")
        if let url = URL(string: website.hasPrefix("http") ? website : "https://\(website)") {
            Link(destination: url) {
                Label(display, systemImage: "link").font(LokipsFont.sans(14)).foregroundStyle(.lokipsBlue)
            }
        } else {
            Text(display).font(LokipsFont.sans(14)).foregroundStyle(.lokipsBlue)
        }
    }

    @ViewBuilder
    private func bannerView(_ user: User) -> some View {
        if let banner = user.banner, let url = URL(string: banner) {
            AsyncImage(url: url) { phase in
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
    private func shareButton(_ user: User) -> some View {
        ShareLink(item: URL(string: "https://lokips.com/profile/\(user.username)")!,
                  subject: Text(user.name),
                  message: Text("Check out @\(user.username) on Lokips")) {
            Image(systemName: "square.and.arrow.up")
                .font(.system(size: 15)).foregroundStyle(.lokipsInk)
                .frame(width: 36, height: 36)
                .overlay(Circle().stroke(Color.lokipsBorder, lineWidth: 1))
        }
    }

    @ViewBuilder
    private func actionRow(for user: User) -> some View {
        if authStore.user?.id == user.id {
            HStack(spacing: 8) {
                shareButton(user)
                Button { showEdit = true } label: {
                    Text("Edit Profile")
                        .font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
                        .padding(.horizontal, 16).padding(.vertical, 8)
                        .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
        } else {
            HStack(spacing: 8) {
                shareButton(user)
                Button { Task { await openConversation(with: user) } } label: {
                    Image(systemName: "envelope")
                        .font(.system(size: 15)).foregroundStyle(.lokipsInk)
                        .frame(width: 36, height: 36)
                        .overlay(Circle().stroke(Color.lokipsBorder, lineWidth: 1))
                }
                .buttonStyle(.plain).disabled(isOpeningConversation)

                Button { Task { await toggleFollow(user) } } label: {
                    Text(isFollowing ? "Following" : "Follow")
                        .font(LokipsFont.sans(14, .bold))
                        .foregroundStyle(isFollowing ? Color.lokipsInk : .white)
                        .padding(.horizontal, 20).padding(.vertical, 8)
                        .background(isFollowing ? Color.clear : Color.lokipsBlue)
                        .overlay(Capsule().stroke(isFollowing ? Color.lokipsBorder : Color.clear, lineWidth: 1))
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain).disabled(isFollowPending)
            }
        }
    }

    private var profileTabBar: some View {
        HStack(spacing: 0) {
            ForEach(profileTabs, id: \.self) { t in
                let isSel = profileTab == t
                Button { profileTab = t } label: {
                    VStack(spacing: 6) {
                        Text(t)
                            .font(LokipsFont.sans(15, isSel ? .bold : .regular))
                            .foregroundStyle(isSel ? Color.lokipsInk : Color.lokipsMuted)
                        Capsule().fill(isSel ? Color.lokipsBlue : Color.clear).frame(height: 3)
                    }
                    .frame(maxWidth: .infinity).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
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

    // MARK: - Projects (the user's published tools)

    @ViewBuilder
    private func projectsSection(for user: User) -> some View {
        if isLoadingProjects && projects.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if projects.isEmpty {
            EmptyStateView(systemImage: "shippingbox", title: "No projects yet",
                           message: "Published tools will show up here.")
                .padding(.top, 32)
                .task { await loadProjects(for: user.id) }
        } else {
            LazyVStack(spacing: 0) {
                ForEach(projects) { tool in
                    Button { path.append(MoreRoute.tool(tool.id)) } label: {
                        HStack(spacing: 12) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(tool.name).font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                                if let cat = tool.category, !cat.isEmpty {
                                    Text(cat).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                                }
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
            .task { await loadProjects(for: user.id) }
        }
    }

    private func loadProjects(for userId: String) async {
        guard !loadedProjects else { return }
        loadedProjects = true
        isLoadingProjects = true
        defer { isLoadingProjects = false }
        projects = (try? await toolService.list(ownerId: userId)) ?? []
    }

    // MARK: - Reposts

    @ViewBuilder
    private func repostsSection(for user: User) -> some View {
        if isLoadingReposts && reposts.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if reposts.isEmpty {
            EmptyStateView(systemImage: "arrow.2.squarepath", title: "No reposts yet",
                           message: "Posts they reposted will show up here.")
                .padding(.top, 32)
                .task { await loadReposts(for: user.id) }
        } else {
            LazyVStack(spacing: 0) {
                ForEach(reposts) { post in
                    PostCardView(
                        postId: post.id,
                        onOpenDetail: { p in path.append(FeedTabView.Route.post(p.id)) },
                        onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
                        onOpenHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) }
                    )
                    Divider().overlay(Color.lokipsBorder)
                }
            }
            .task { await loadReposts(for: user.id) }
        }
    }

    private func loadReposts(for userId: String) async {
        guard !loadedReposts else { return }
        loadedReposts = true
        isLoadingReposts = true
        defer { isLoadingReposts = false }
        let fetched = (try? await postService.repostsByUser(userId)) ?? []
        for p in fetched where feedStore.post(for: p.id) == nil { feedStore.prepend(p) }
        reposts = fetched
    }

    // MARK: - Clubs

    @ViewBuilder
    private func clubsSection(for user: User) -> some View {
        if isLoadingClubs && clubs.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if clubs.isEmpty {
            EmptyStateView(systemImage: "person.3", title: "No clubs yet",
                           message: "Clubs they've joined will show up here.")
                .padding(.top, 32)
                .task { await loadClubs(for: user.id) }
        } else {
            LazyVStack(spacing: 0) {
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
            .task { await loadClubs(for: user.id) }
        }
    }

    private func loadClubs(for userId: String) async {
        guard !loadedClubs else { return }
        loadedClubs = true
        isLoadingClubs = true
        defer { isLoadingClubs = false }
        clubs = (try? await clubService.clubsByMember(userId)) ?? []
    }

    // MARK: - Posts

    @ViewBuilder
    private var postsSection: some View {
        if isLoadingPosts && posts.isEmpty {
            ForEach(0..<3, id: \.self) { _ in
                PostCardSkeleton()
                Divider()
            }
        } else if posts.isEmpty {
            EmptyStateView(
                systemImage: "doc.text",
                title: "No posts yet",
                message: nil
            )
            .padding(.top, 24)
        } else {
            ForEach(posts) { post in
                PostCardView(
                    postId: post.id,
                    onOpenDetail: { p in path.append(FeedTabView.Route.post(p.id)) },
                    onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
                    onOpenHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) }
                )
                .onAppear {
                    if post.id == posts.last?.id { Task { await loadMorePosts() } }
                }
            }
        }
    }

    // MARK: - Loading

    private func verify() async {
        isVerifying = true
        defer { isVerifying = false }
        do {
            let updated = try await userService.selfVerify()
            profileUser = updated
            await authStore.refreshMe(silently: true)
            ToastCenter.shared.show("You're verified!", systemImage: "checkmark.seal.fill", tint: .lokipsBlue)
        } catch let err as APIError {
            // Free tier → server returns Forbidden with an explanatory message.
            ToastCenter.shared.show(err.errorDescription ?? "The verified badge requires a paid plan.",
                                    systemImage: "info.circle", tint: .orange)
        } catch {
            ToastCenter.shared.show("Couldn't verify right now. Try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func loadAll() async {
        loadedProjects = false
        loadedReposts = false
        loadedClubs = false
        await loadProfile()
        if let user = profileUser {
            await loadInitialPosts(for: user.id)
            isFollowing = authStore.user?.followingList.contains(user.id) ?? false
            followersCount = user.followers
        }
    }

    private func loadProfile() async {
        isLoadingProfile = true
        defer { isLoadingProfile = false }
        do {
            let user = try await userService.byUsername(username)
            profileUser = user
        } catch let err as APIError {
            profileError = err
        } catch {
            // best-effort
        }
    }

    private func loadInitialPosts(for userId: String) async {
        isLoadingPosts = true
        defer { isLoadingPosts = false }
        do {
            let (fetched, cursor) = try await postService.postsByUser(userId, cursor: nil, limit: 20)
            for p in fetched where feedStore.post(for: p.id) == nil {
                feedStore.prepend(p)
            }
            // Show only standalone posts + thread heads (web parity — reply-posts
            // within a thread don't appear as separate profile entries).
            posts = fetched.filter { $0.threadId == nil || $0.isThreadHead }
            postsNextCursor = cursor
            postsHasMore = cursor != nil
        } catch {
            // best-effort
        }
    }

    private func loadMorePosts() async {
        guard let user = profileUser, let cursor = postsNextCursor, postsHasMore else { return }
        do {
            let (fetched, next) = try await postService.postsByUser(user.id, cursor: cursor, limit: 20)
            for p in fetched where feedStore.post(for: p.id) == nil {
                feedStore.prepend(p)
            }
            posts.append(contentsOf: fetched)
            postsNextCursor = next
            postsHasMore = next != nil
        } catch {
            // best-effort
        }
    }

    private func openConversation(with user: User) async {
        guard !isOpeningConversation else { return }
        isOpeningConversation = true
        defer { isOpeningConversation = false }
        do {
            let conversationId = try await messageService.findOrCreate(targetUserId: user.id)
            // Broadcast — MainTabView listens, switches to the Messages tab,
            // and InboxView pushes the ConversationView onto its stack.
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
        let next = !isFollowing
        isFollowing = next
        followersCount += next ? 1 : -1
        if next { Haptics.lightTap() }
        do {
            if next { _ = try await followService.follow(user.id) }
            else { _ = try await followService.unfollow(user.id) }
        } catch {
            isFollowing = !next
            followersCount += next ? -1 : 1
        }
        isFollowPending = false
    }
}
