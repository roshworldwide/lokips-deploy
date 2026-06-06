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

    @State private var isFollowing: Bool = false
    @State private var followersCount: Int = 0
    @State private var isFollowPending: Bool = false

    @State private var showEdit = false
    @State private var isOpeningConversation = false

    private let userService = UserService()
    private let followService = FollowService()
    private let postService = PostService()
    private let messageService = MessageService()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                if isLoadingProfile && profileUser == nil {
                    headerSkeleton
                } else if let user = profileUser {
                    header(for: user)
                    Divider()
                    postsSection
                } else if profileError != nil {
                    EmptyStateView(
                        systemImage: "person.crop.circle.badge.questionmark",
                        title: "User not found",
                        message: "The account @\(username) doesn't exist on Lokips."
                    )
                }
            }
        }
        .navigationTitle(profileUser?.name ?? "Profile")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await loadAll() }
        .task { await loadAll() }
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
            // Banner
            Group {
                if let banner = user.banner, let url = URL(string: banner) {
                    AsyncImage(url: url) { phase in
                        switch phase {
                        case .success(let img): img.resizable().scaledToFill()
                        default: Color(.systemGray5)
                        }
                    }
                } else {
                    LinearGradient(colors: [.blue.opacity(0.25), .purple.opacity(0.25)], startPoint: .topLeading, endPoint: .bottomTrailing)
                }
            }
            .frame(height: 140)
            .clipped()

            // Avatar (overlapping banner)
            UserAvatar(name: user.name, imageURL: user.avatar, size: 80)
                .overlay(Circle().stroke(Color(.systemBackground), lineWidth: 4))
                .offset(x: 16, y: 40)
        }

        Spacer().frame(height: 48)

        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Text(user.name)
                    .font(.system(size: 22, weight: .bold))
                if user.isVerified {
                    VerifiedBadge(userType: user.type, size: 18)
                }
            }
            Text("@\(user.username)")
                .font(.system(size: 15))
                .foregroundStyle(.secondary)
            if !user.bio.isEmpty {
                Text(user.bio).font(.system(size: 15)).padding(.top, 6)
            }
            HStack(spacing: 16) {
                if let location = user.location, !location.isEmpty {
                    Label(location, systemImage: "mappin.and.ellipse")
                        .font(.system(size: 13))
                        .foregroundStyle(.secondary)
                }
                if let website = user.website, !website.isEmpty {
                    Label(website, systemImage: "link")
                        .font(.system(size: 13))
                        .foregroundStyle(.blue)
                }
            }
            .padding(.top, 4)

            HStack(spacing: 16) {
                Button {
                    path.append(FeedTabView.Route.profile("\(user.username)__following"))
                } label: {
                    HStack(spacing: 4) {
                        Text("\(user.following)").font(.system(size: 14, weight: .bold))
                        Text("Following").font(.system(size: 14)).foregroundStyle(.secondary)
                    }
                }
                Button {
                    path.append(FeedTabView.Route.profile("\(user.username)__followers"))
                } label: {
                    HStack(spacing: 4) {
                        Text("\(followersCount)").font(.system(size: 14, weight: .bold))
                        Text("Followers").font(.system(size: 14)).foregroundStyle(.secondary)
                    }
                }
            }
            .buttonStyle(.plain)
            .padding(.top, 8)

            actionRow(for: user).padding(.top, 12)
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
    }

    @ViewBuilder
    private func actionRow(for user: User) -> some View {
        if authStore.user?.id == user.id {
            Button("Edit profile") {
                showEdit = true
            }
            .buttonStyle(.bordered)
            .controlSize(.regular)
        } else {
            HStack(spacing: 8) {
                Button {
                    Task { await toggleFollow(user) }
                } label: {
                    Text(isFollowing ? "Following" : "Follow")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(isFollowing ? AnyButtonStyle(.bordered) : AnyButtonStyle(.borderedProminent))
                .controlSize(.regular)
                .disabled(isFollowPending)

                Button {
                    Task { await openConversation(with: user) }
                } label: {
                    Text("Message").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .controlSize(.regular)
                .disabled(isOpeningConversation)
            }
        }
    }

    private var headerSkeleton: some View {
        VStack(alignment: .leading, spacing: 12) {
            Color(.systemGray5).frame(height: 140).shimmer()
            Circle().fill(Color(.systemGray5)).frame(width: 80, height: 80).offset(x: 16, y: -40).shimmer()
            VStack(alignment: .leading, spacing: 8) {
                Capsule().fill(Color(.systemGray5)).frame(width: 180, height: 18).shimmer()
                Capsule().fill(Color(.systemGray6)).frame(width: 100, height: 14).shimmer()
            }.padding(.horizontal, 16).padding(.top, -20)
        }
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

    private func loadAll() async {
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
            posts = fetched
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

/// Erases concrete ButtonStyle to allow conditional `.buttonStyle(...)` in
/// the action row. iOS 17 ButtonStyle doesn't ship type-erasure out of the
/// box; this is a one-line wrapper.
struct AnyButtonStyle: ButtonStyle {
    private let _make: (Configuration) -> AnyView
    init<S: PrimitiveButtonStyle>(_ style: S) {
        self._make = { _ in AnyView(EmptyView()) }  // not used
    }
    init(_ style: BorderedProminentButtonStyle) {
        self._make = { config in
            AnyView(
                config.label
                    .font(.system(size: 14, weight: .bold))
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(Color(.label))
                    .foregroundStyle(Color(.systemBackground))
                    .clipShape(Capsule())
                    .opacity(config.isPressed ? 0.6 : 1)
            )
        }
    }
    init(_ style: BorderedButtonStyle) {
        self._make = { config in
            AnyView(
                config.label
                    .font(.system(size: 14, weight: .semibold))
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .overlay(Capsule().stroke(Color(.separator), lineWidth: 1))
                    .clipShape(Capsule())
                    .opacity(config.isPressed ? 0.6 : 1)
            )
        }
    }
    func makeBody(configuration: Configuration) -> some View {
        _make(configuration)
    }
}
