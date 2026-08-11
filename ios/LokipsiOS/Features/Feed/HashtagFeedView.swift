import SwiftUI

/// Hashtag search results — port of web `HashtagSearch` / Android
/// `HashtagFeedScreen`. Back arrow + editable "Search Lokips" field, three
/// tabs (Posts / AI Tools / People), Top·Latest sort pills for the Posts and
/// AI Tools tabs, and per-tab empty states.
///
/// `GET /posts/by-hashtag/:tag` has no cursor, so "pagination" grows the
/// requested limit and refetches until a short page comes back.
struct HashtagFeedView: View {
    let tag: String
    @Binding var path: NavigationPath

    @Environment(\.feedStore) private var store
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    private enum HashtagTab { case posts, tools, people }
    private enum HashtagFilter { case top, latest }

    @State private var query: String
    @State private var activeTab: HashtagTab = .posts
    @State private var filter: HashtagFilter = .top

    @State private var posts: [Post] = []
    @State private var postsLoading = false
    @State private var postsLoadingMore = false
    @State private var postsLimit = 20
    @State private var postsExhausted = false

    @State private var tools: [Tool] = []
    @State private var toolsLoading = false

    @State private var people: [User] = []
    @State private var peopleLoading = false
    @State private var followed: Set<String> = []

    @State private var loadedTag: String?

    private let postService = PostService()
    private let toolService = ToolService()
    private let userService = UserService()
    private let followService = FollowService()

    init(tag: String, path: Binding<NavigationPath>) {
        self.tag = tag
        self._path = path
        self._query = State(initialValue: tag)
    }

    /// The query rendered with a single leading '#'.
    private var display: String {
        "#" + query.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "#", with: "")
    }

    private var sortedPosts: [Post] {
        switch filter {
        case .top:
            return posts.sorted { score($0) > score($1) }
        case .latest:
            return posts.sorted { $0.createdAt > $1.createdAt }
        }
    }

    private func score(_ p: Post) -> Double {
        Double(p.likes) * 1.0 + Double(p.reposts) * 2.0 + Double(p.comments) * 1.5 + Double(p.shares) * 1.0
    }

    private var sortedTools: [Tool] {
        switch filter {
        case .top:
            return tools.sorted { toolScore($0) > toolScore($1) }
        case .latest:
            return tools.sorted { $0.createdAt > $1.createdAt }
        }
    }

    private func toolScore(_ t: Tool) -> Double {
        Double(t.likes) * 2.0 + Double(t.comments) * 0.5 + Double(t.saves) * 3.0
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider().overlay(Color.lokipsBorder)
            tabBar
            Divider().overlay(Color.lokipsBorder)
            if activeTab == .posts || activeTab == .tools {
                filterPills
                Divider().overlay(Color.lokipsBorder)
            }
            content
        }
        .background(Color.lokipsBackground)
        .toolbar(.hidden, for: .navigationBar)
        .task(id: tag) { await load(tag) }
    }

    // MARK: - Header (back arrow + editable search field)

    private var header: some View {
        HStack(spacing: 8) {
            Button {
                if path.isEmpty { dismiss() } else { path.removeLast() }
            } label: {
                Image(systemName: "arrow.backward")
                    .font(.system(size: 18, weight: .medium))
                    .foregroundStyle(.lokipsInk)
                    .padding(4)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Back")

            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 15))
                    .foregroundStyle(.lokipsMuted)
                TextField("Search Lokips", text: $query)
                    .font(LokipsFont.sans(15))
                    .foregroundStyle(.lokipsInk)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                    .onSubmit {
                        let q = query.trimmingCharacters(in: .whitespaces)
                        guard !q.isEmpty else { return }
                        Task { await load(q, force: true) }
                    }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(Color.lokipsHover)
            .clipShape(Capsule())
            .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
    }

    // MARK: - Tabs + sort pills

    private var tabBar: some View {
        HStack(spacing: 0) {
            tabButton("Posts", tab: .posts)
            tabButton("AI Tools", tab: .tools)
            tabButton("People", tab: .people)
        }
    }

    private func tabButton(_ title: String, tab: HashtagTab) -> some View {
        let active = activeTab == tab
        return Button { activeTab = tab } label: {
            VStack(spacing: 8) {
                Text(title)
                    .font(LokipsFont.sans(15, .medium))
                    .foregroundStyle(active ? Color.lokipsInk : Color.lokipsMuted)
                Capsule()
                    .fill(active ? Color.lokipsBlue : Color.clear)
                    .frame(width: 40, height: 3)
            }
            .padding(.top, 14)
            .padding(.bottom, 6)
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var filterPills: some View {
        HStack(spacing: 12) {
            filterPill("Top", value: .top)
            filterPill("Latest", value: .latest)
            Spacer()
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
    }

    private func filterPill(_ title: String, value: HashtagFilter) -> some View {
        let active = filter == value
        return Button { filter = value } label: {
            Text(title)
                .font(LokipsFont.sans(13, .semibold))
                .foregroundStyle(active ? Color.lokipsBackground : Color.lokipsMuted)
                .padding(.horizontal, 20)
                .padding(.vertical, 8)
                .background(active ? Color.lokipsInk : Color.clear)
                .clipShape(Capsule())
                .overlay {
                    if !active { Capsule().stroke(Color.lokipsBorder, lineWidth: 1) }
                }
        }
        .buttonStyle(.plain)
    }

    // MARK: - Content

    private var content: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                switch activeTab {
                case .posts:  postsList
                case .tools:  toolsList
                case .people: peopleList
                }
            }
        }
    }

    @ViewBuilder
    private var postsList: some View {
        if postsLoading && posts.isEmpty {
            ForEach(0..<4, id: \.self) { _ in
                PostCardSkeleton()
                Divider()
            }
        } else if posts.isEmpty {
            EmptyStateView(
                systemImage: "number",
                title: "No posts found for \"\(display)\"",
                message: nil
            )
            .padding(.top, 40)
        } else {
            ForEach(sortedPosts) { post in
                PostCardView(
                    postId: post.id,
                    onOpenDetail: { p in path.append(FeedTabView.Route.post(p.id)) },
                    onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
                    onOpenHashtag: { newTag in path.append(FeedTabView.Route.hashtag(newTag)) }
                )
                .onAppear {
                    if post.id == sortedPosts.last?.id {
                        Task { await loadMorePosts() }
                    }
                }
            }
            if postsLoadingMore {
                ProgressView().tint(.lokipsBlue).padding(16)
            }
        }
    }

    @ViewBuilder
    private var toolsList: some View {
        if toolsLoading && tools.isEmpty {
            ProgressView().tint(.lokipsBlue).padding(40).frame(maxWidth: .infinity)
        } else if tools.isEmpty {
            EmptyStateView(
                systemImage: "sparkles",
                title: "No AI tools found for \"\(display)\"",
                message: nil
            )
            .padding(.top, 40)
        } else {
            ForEach(sortedTools) { tool in
                toolRow(tool)
                Divider().overlay(Color.lokipsBorder)
            }
        }
    }

    @ViewBuilder
    private var peopleList: some View {
        if peopleLoading && people.isEmpty {
            ProgressView().tint(.lokipsBlue).padding(40).frame(maxWidth: .infinity)
        } else if people.isEmpty {
            EmptyStateView(
                systemImage: "person.2",
                title: "No recommendations found for '\(display)'. Try a different search.",
                message: nil
            )
            .padding(.top, 40)
        } else {
            ForEach(people) { user in
                personRow(user)
                Divider().overlay(Color.lokipsBorder)
            }
        }
    }

    // MARK: - Rows

    private func toolRow(_ tool: Tool) -> some View {
        Button { path.append(MoreRoute.tool(tool.id)) } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 8) {
                    Text(tool.name)
                        .font(LokipsFont.sans(16, .bold))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(1)
                    if let cat = tool.category, !cat.isEmpty {
                        Text(cat)
                            .font(LokipsFont.sans(11, .semibold))
                            .foregroundStyle(.lokipsBlue)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 2)
                            .background(Color.lokipsBlue.opacity(0.12))
                            .clipShape(Capsule())
                    }
                }
                let subtitle = tool.tagline.isEmpty ? tool.description : tool.tagline
                if !subtitle.isEmpty {
                    Text(subtitle)
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(2)
                }
                HStack(spacing: 16) {
                    Text("\(CompactNumber.format(tool.likes)) likes")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    Text("\(CompactNumber.format(tool.saves)) saves")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func personRow(_ user: User) -> some View {
        HStack(spacing: 10) {
            Button { path.append(FeedTabView.Route.profile(user.username)) } label: {
                HStack(spacing: 10) {
                    UserAvatar(name: user.name, imageURL: user.avatar, size: 44)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(user.name)
                            .font(LokipsFont.sans(15, .semibold))
                            .foregroundStyle(.lokipsInk)
                            .lineLimit(1)
                        Text("@\(user.username)")
                            .font(LokipsFont.sans(13))
                            .foregroundStyle(.lokipsMuted)
                            .lineLimit(1)
                        if !user.bio.isEmpty {
                            Text(user.bio)
                                .font(LokipsFont.sans(13))
                                .foregroundStyle(.lokipsMuted)
                                .lineLimit(2)
                        }
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            Button { toggleFollow(user) } label: {
                let isFollowing = followed.contains(user.id)
                Text(isFollowing ? "Following" : "Follow")
                    .font(LokipsFont.sans(13, .bold))
                    .foregroundStyle(isFollowing ? Color.lokipsInk : Color.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 7)
                    .background(isFollowing ? Color.clear : Color.lokipsBlue)
                    .clipShape(Capsule())
                    .overlay {
                        if isFollowing { Capsule().stroke(Color.lokipsBorder, lineWidth: 1) }
                    }
            }
            .buttonStyle(.plain)
        }
        .padding(16)
    }

    // MARK: - Data

    /// Load all three result sets for one query. `force` re-runs even for the
    /// already-loaded term (header field re-submit).
    private func load(_ term: String, force: Bool = false) async {
        let clean = term.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "#", with: "")
        guard !clean.isEmpty else { return }
        if !force && loadedTag == clean { return }
        loadedTag = clean
        followed = Set(authStore.user?.followingList ?? [])
        postsLimit = 20
        postsExhausted = false

        async let postsLoad: Void = loadPosts(clean)
        async let toolsLoad: Void = loadTools(clean)
        async let peopleLoad: Void = loadPeople(clean)
        _ = await (postsLoad, toolsLoad, peopleLoad)
    }

    private func loadPosts(_ clean: String) async {
        postsLoading = true
        defer { postsLoading = false }
        let fetched = (try? await postService.postsByHashtag(clean, limit: postsLimit)) ?? []
        store.cache(fetched)
        posts = fetched
        if fetched.count < postsLimit { postsExhausted = true }
    }

    /// No cursor on the backend — grow the limit and refetch until a short
    /// page signals the end.
    private func loadMorePosts() async {
        guard !postsExhausted, !postsLoadingMore, !postsLoading, let clean = loadedTag else { return }
        postsLoadingMore = true
        defer { postsLoadingMore = false }
        let nextLimit = postsLimit + 20
        guard let fetched = try? await postService.postsByHashtag(clean, limit: nextLimit) else { return }
        postsLimit = nextLimit
        store.cache(fetched)
        posts = fetched
        if fetched.count < nextLimit { postsExhausted = true }
    }

    private func loadTools(_ clean: String) async {
        toolsLoading = true
        defer { toolsLoading = false }
        tools = (try? await toolService.list(query: clean)) ?? []
    }

    private func loadPeople(_ clean: String) async {
        peopleLoading = true
        defer { peopleLoading = false }
        let selfId = authStore.user?.id
        people = ((try? await userService.search(clean, limit: 20)) ?? [])
            .filter { $0.id != selfId }
    }

    /// Optimistic follow/unfollow with rollback on failure.
    private func toggleFollow(_ user: User) {
        let wasFollowing = followed.contains(user.id)
        if wasFollowing { followed.remove(user.id) } else { followed.insert(user.id) }
        Task {
            do {
                if wasFollowing {
                    _ = try await followService.unfollow(user.id)
                } else {
                    _ = try await followService.follow(user.id)
                }
            } catch {
                if wasFollowing { followed.insert(user.id) } else { followed.remove(user.id) }
            }
        }
    }
}
