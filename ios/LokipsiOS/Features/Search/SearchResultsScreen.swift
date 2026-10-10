import SwiftUI

struct SearchResultsPane: View {
    let query: String
    @Binding var path: NavigationPath

    @Environment(\.feedStore) private var feedStore
    @Environment(\.authStore) private var authStore

    @State private var results: SearchResults?
    @State private var clipResults: [Post] = []
    @State private var resultsLoading = false
    @State private var resultTab: SearchView.ResultTab = .posts
    @State private var postSort: SearchView.PostSortOption = .top
    /// Taps made here; anyone else reads from the session's list, so a person
    /// already followed shows "Following" from the start.
    @State private var followState: [String: Bool] = [:]

    private let searchService = SearchService()
    private let followService = FollowService()
    private let toolService = ToolService()

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(SearchView.ResultTab.allCases, id: \.self) { tab in
                    let selected = tab == resultTab
                    Button {
                        if tab != resultTab {
                            let from = resultTab
                            Task {
                                await Analytics.shared.track(.searchTabChanged, [
                                    "from_tab": .string(from.analyticsName),
                                    "to_tab": .string(tab.analyticsName),
                                ])
                            }
                        }
                        resultTab = tab
                    } label: {
                        Text(tab.rawValue)
                            .font(LokipsFont.sans(13, .semibold))
                            .foregroundStyle(selected ? Color.white : Color.lokipsInk)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 7)
                            .background(selected ? Color.lokipsBlue : Color.lokipsHover)
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 12).padding(.vertical, 8)
        }
        Divider().overlay(Color.lokipsBorder)

        Group {
            if resultsLoading {
                ProgressView().tint(.lokipsBlue).padding(40).frame(maxWidth: .infinity)
                Spacer()
            } else if results == nil {
                Text("Search failed. Check your connection and try again.")
                    .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                    .padding(40).frame(maxWidth: .infinity)
                Spacer()
            } else {
                switch resultTab {
                case .posts:  resultPostsTab
                case .people: resultPeopleTab
                case .tools:  resultToolsTab
                case .clips:  resultClipsTab
                }
            }
        }
        .task(id: query) { await run() }
    }

    private func run() async {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return }
        resultsLoading = true
        results = nil
        clipResults = []
        // Clips ask on their own: a #tag query's main search is hashtag-only.
        async let clipsCall = try? searchService.search(q, scope: .clips, limit: 30)
        let res = try? await searchService.search(q, scope: .all, limit: 25)
        let foundClips = (await clipsCall)?.clips ?? []
        if !foundClips.isEmpty { feedStore.cache(foundClips) }
        clipResults = foundClips
        var posts = res?.posts ?? []
        posts += res?.hashtagPosts ?? []
        if !posts.isEmpty { feedStore.cache(posts) }
        ProfileCache.warm(res?.users ?? [])
        results = res
        resultsLoading = false
    }

    private var resultPosts: [Post] {
        var seen = Set<String>()
        var combined: [Post] = []
        for source in [results?.posts ?? [], results?.hashtagPosts ?? []] {
            for post in source where seen.insert(post.id).inserted {
                combined.append(post)
            }
        }
        switch postSort {
        case .top:    return combined.sorted { ($0.likes + $0.comments) > ($1.likes + $1.comments) }
        case .latest: return combined.sorted { $0.createdAt > $1.createdAt }
        }
    }

    @ViewBuilder
    private var resultPostsTab: some View {
        HStack(spacing: 8) {
            ForEach(SearchView.PostSortOption.allCases, id: \.self) { sort in
                let selected = sort == postSort
                Button { postSort = sort } label: {
                    Text(sort.rawValue)
                        .font(LokipsFont.sans(13, .semibold))
                        .foregroundStyle(selected ? Color.lokipsBlue : Color.lokipsMuted)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 5)
                        .overlay(Capsule().stroke(selected ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
            Spacer()
        }
        .padding(.horizontal, 12).padding(.vertical, 8)

        let posts = resultPosts
        if posts.isEmpty {
            resultsEmpty("No posts found for \"\(trimmedQuery)\"")
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(posts) { post in
                        PostCardView(
                            postId: post.id,
                            onOpenDetail: { p in
                                Task {
                                    await Analytics.shared.track(.searchResultClicked, [
                                        "tab": .string("posts"), "object_id": .string(p.id),
                                    ])
                                }
                                path.append(FeedTabView.Route.post(p.id))
                            },
                            onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
                            onOpenHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) }
                        )
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var resultToolsTab: some View {
        let tools = results?.tools ?? []
        if tools.isEmpty {
            resultsEmpty("No tools or projects found for \"\(trimmedQuery)\"")
        } else {
            ScrollView {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)],
                          alignment: .leading, spacing: 10) {
                    ForEach(tools) { tool in
                        AIToolCard(
                            tool: tool,
                            onOpen: {
                                Task {
                                    await Analytics.shared.track(.searchResultClicked, [
                                        "tab": .string("web_network"), "object_id": .string(tool.id),
                                    ])
                                }
                                path.append(MoreRoute.tool(tool.id))
                            },
                            onToggleLike: { Task { await toggleToolLike(tool) } }
                        )
                    }
                }
                .padding(.horizontal, 12).padding(.vertical, 10)
            }
        }
    }

    /// Clips (Blank 65): videos whose caption has the query as a keyword or
    /// #hashtag, in the same grid as Search → Clips; a tap plays that clip.
    @ViewBuilder
    private var resultClipsTab: some View {
        if clipResults.isEmpty {
            resultsEmpty("No clips found for \"\(trimmedQuery)\"")
        } else {
            ScrollView {
                ClipsGrid(clips: clipResults) { post in
                    Task {
                        await Analytics.shared.track(.searchResultClicked, [
                            "tab": .string("clips"), "object_id": .string(post.id),
                        ])
                    }
                    path.openClip(post)
                }
            }
        }
    }

    @ViewBuilder
    private var resultPeopleTab: some View {
        let users = results?.users ?? []
        if users.isEmpty {
            resultsEmpty("No people found for \"\(trimmedQuery)\"")
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(users) { user in userRow(user) }
                }
            }
        }
    }


    private var trimmedQuery: String { query.trimmingCharacters(in: .whitespaces) }

    @ViewBuilder
    private func resultsEmpty(_ message: String) -> some View {
        Text(message)
            .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            .padding(40).frame(maxWidth: .infinity)
        Spacer()
    }

    @ViewBuilder
    private func userRow(_ user: User) -> some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Button { path.append(FeedTabView.Route.profile(user.username)) } label: {
                    HStack(spacing: 10) {
                        UserAvatar(name: user.name, imageURL: user.avatar, size: 42)
                        VStack(alignment: .leading, spacing: 1) {
                            HStack(spacing: 4) {
                                Text(user.name)
                                    .font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                                if user.isVerified { VerifiedBadge(userType: user.type, size: 14) }
                                SubscriptionBadge(tier: user.subscriptionTier, size: 13)
                            }
                            Text("@\(user.username)")
                                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(1)
                            if !user.bio.isEmpty {
                                Text(user.bio)
                                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(2)
                            }
                            Text("\(CompactNumber.format(user.followers)) followers")
                                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        }
                        Spacer(minLength: 0)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                FollowPillButton(isFollowing: isFollowing(user.id)) {
                    toggleFollow(user.id, handle: user.username)
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
            Divider().overlay(Color.lokipsBorder).padding(.leading, 68)
        }
    }

    private func isFollowing(_ userId: String) -> Bool {
        followState[userId] ?? (authStore.user?.followingList.contains(userId) ?? false)
    }

    private func toggleFollow(_ userId: String, handle: String) {
        let currentlyFollowing = isFollowing(userId)
        Task {
            do {
                let result = currentlyFollowing
                    ? try await followService.unfollow(userId)
                    : try await followService.follow(userId)
                followState[userId] = result.isFollowing
                authStore.setFollowing(userId: userId, following: result.isFollowing,
                                       requested: result.pending, followers: result.followers)
                if result.pending {
                    ToastCenter.shared.show("Requested to follow @\(handle)", systemImage: "person.badge.clock")
                }
            } catch {
            }
        }
    }

    private func toggleToolLike(_ tool: Tool) async {
        let liked = tool.isLiked
        do {
            if liked { try await toolService.unlike(tool.id) }
            else { try await toolService.like(tool.id) }
            guard var tools = results?.tools,
                  let idx = tools.firstIndex(where: { $0.id == tool.id }) else { return }
            tools[idx].isLiked = !liked
            tools[idx].likes += liked ? -1 : 1
            results?.tools = tools
        } catch {
        }
    }
}

struct SearchResultsScreen: View {
    let query: String
    @Binding var path: NavigationPath

    @State private var draft: String
    @State private var activeQuery: String
    @State private var showVoiceSearch = false

    @FocusState private var searchFocused: Bool

    init(query: String, path: Binding<NavigationPath>) {
        self.query = query
        self._path = path
        self._draft = State(initialValue: query)
        self._activeQuery = State(initialValue: query)
    }

    var body: some View {
        VStack(spacing: 0) {
            searchField

            SearchResultsPane(query: activeQuery, path: $path)
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .scrollDismissesKeyboard(.immediately)
        .onChange(of: path.count) { _, _ in searchFocused = false }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenDrawer)) { _ in
            searchFocused = false
        }
        .navigationTitle("Search")
        .navigationBarTitleDisplayMode(.inline)
        .fullScreenCover(isPresented: $showVoiceSearch) {
            VoiceSearchOverlay(
                onSubmit: { spoken in
                    showVoiceSearch = false
                    let t = spoken.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !t.isEmpty else { return }
                    draft = t
                },
                onCancel: { showVoiceSearch = false }
            )
        }
        .onAppear {
            let q = query.trimmingCharacters(in: .whitespaces)
            if q.count >= 2 { RecentSearches.add(q) }
        }
    }

    /// The same bar as SearchView's (the FrostGlass mock's 40pt pill).
    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(.lokipsMuted)
                .frame(width: 18, height: 18)
            TextField("Search people, topics, AI tools", text: $draft)
                .font(LokipsFont.sans(15))
                .foregroundStyle(.lokipsInk)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
                .focused($searchFocused)
                .onSubmit { runSearch() }
            if draft.isEmpty {
                Button { showVoiceSearch = true } label: {
                    Image(systemName: "mic").foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Voice search")
            } else {
                Button { draft = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear")
            }
        }
        .padding(.leading, 16)
        .padding(.trailing, 12)
        .frame(height: 40)
        .background(Color.lokipsHover)
        .clipShape(Capsule())
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 12)
    }

    private func runSearch() {
        searchFocused = false
        let q = draft.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty, q != activeQuery else { return }
        activeQuery = q
        if q.count >= 2 { RecentSearches.add(q) }
    }
}

struct FollowPillButton: View {
    let isFollowing: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(isFollowing ? "Following" : "Follow")
                .font(LokipsFont.sans(13, .semibold))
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
}
