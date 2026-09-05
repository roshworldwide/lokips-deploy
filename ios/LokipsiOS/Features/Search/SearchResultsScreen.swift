import SwiftUI

/// Submitted-search RESULTS for one query — the Posts / Web Network / People /
/// Work tab set with Top·Latest sort pills for Posts. Owns its own fetch, so
/// it can back BOTH:
///   - `SearchView`'s results mode (query submitted from the search field), and
///   - `SearchResultsScreen`, the pushed destination a hashtag tap opens.
/// One implementation = a hashtag tap lands on exactly the SAME results a
/// typed search gives (client 2026-08-10).
struct SearchResultsPane: View {
    let query: String
    @Binding var path: NavigationPath

    @Environment(\.feedStore) private var feedStore

    @State private var results: SearchResults?
    @State private var resultsLoading = false
    @State private var resultTab: SearchView.ResultTab = .posts
    @State private var postSort: SearchView.PostSortOption = .top
    /// Per-user follow state, keyed by user id (default = not following).
    @State private var followState: [String: Bool] = [:]

    private let searchService = SearchService()
    private let followService = FollowService()
    private let toolService = ToolService()

    var body: some View {
        // Result tab pills.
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
                case .posts:      resultPostsTab
                case .webNetwork: resultToolsTab
                case .people:     resultPeopleTab
                case .work:       resultJobsTab
                }
            }
        }
        .task(id: query) { await run() }
    }

    // MARK: - Fetch

    private func run() async {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return }
        resultsLoading = true
        results = nil
        let res = try? await searchService.search(q, scope: .all, limit: 25)
        // Cache posts so PostCardView (store-backed) can render them.
        var posts = res?.posts ?? []
        posts += res?.hashtagPosts ?? []
        if !posts.isEmpty { feedStore.cache(posts) }
        // Pre-warm the profile cache with the People results so a result →
        // profile tap paints instantly (issue 6).
        ProfileCache.warm(res?.users ?? [])
        results = res
        resultsLoading = false
    }

    // MARK: - Posts

    /// Hashtag queries return hashtagPosts; plain queries return posts.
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
        // Top / Latest toggle (desktop parity).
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

    // MARK: - Web Network

    @ViewBuilder
    private var resultToolsTab: some View {
        let tools = results?.tools ?? []
        if tools.isEmpty {
            resultsEmpty("No tools or projects found for \"\(trimmedQuery)\"")
        } else {
            // FULL tool cards, like the Web Network grid — not bare names.
            ScrollView {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)],
                          alignment: .leading, spacing: 10) {
                    ForEach(tools) { tool in
                        // The SAME card the Web Network grid uses — a bespoke
                        // twin had drifted (saves+chart.bar instead of
                        // views+eye, no share, no overflow glyph, no
                        // favicon-logo fit).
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

    // MARK: - People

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

    // MARK: - Work

    @ViewBuilder
    private var resultJobsTab: some View {
        let jobs = results?.jobs ?? []
        if jobs.isEmpty {
            resultsEmpty("No jobs found for \"\(trimmedQuery)\"")
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(jobs) { job in
                        Button { path.append(MoreRoute.job(job.id)) } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(job.title)
                                    .font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                                Text([job.company, job.location, job.mode].compactMap { $0 }.joined(separator: " · "))
                                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 16).padding(.vertical, 12)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        Divider().overlay(Color.lokipsBorder)
                    }
                }
            }
        }
    }

    // MARK: - Shared bits

    private var trimmedQuery: String { query.trimmingCharacters(in: .whitespaces) }

    @ViewBuilder
    private func resultsEmpty(_ message: String) -> some View {
        Text(message)
            .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            .padding(40).frame(maxWidth: .infinity)
        Spacer()
    }

    /// Person row with a Follow/Following pill.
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
                FollowPillButton(isFollowing: followState[user.id] ?? false) {
                    toggleFollow(user.id)
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
            Divider().overlay(Color.lokipsBorder).padding(.leading, 68)
        }
    }

    /// Follow / unfollow a matched account.
    private func toggleFollow(_ userId: String) {
        let currentlyFollowing = followState[userId] ?? false
        Task {
            do {
                let now = currentlyFollowing
                    ? try await followService.unfollow(userId)
                    : try await followService.follow(userId)
                followState[userId] = now
            } catch {
                // Leave state unchanged on failure.
            }
        }
    }

    /// Like/unlike a tool card shown in the Web Network results.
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
            // Leave state unchanged on failure.
        }
    }
}

// MARK: - Pushed destination (hashtag taps)

/// The pushed screen a hashtag tap opens: the query in a LIVE search field,
/// with the full four-tab results underneath. Hashtag taps used to open a
/// separate hashtag-feed screen; now they land on the SAME Posts / Web Network
/// / People / Work results a typed search gives — mirrors Android
/// `SearchRoute(initialQuery)` (client 2026-08-10).
///
/// The field is editable and re-runnable, exactly like Android's: `SearchScreen`
/// renders its `SearchField` ABOVE the submitted-results branch, and web's
/// results page keeps an `<input>` in its sticky header. A read-only pill left
/// the nav-bar back chevron as the only way out of a mistyped query.
struct SearchResultsScreen: View {
    let query: String
    @Binding var path: NavigationPath

    /// What's in the field right now.
    @State private var draft: String
    /// What the results below are fetched for — only advances on submit.
    @State private var activeQuery: String
    @State private var showVoiceSearch = false

    /// Same smart keyboard contract as `SearchView` (issues 4+5): scrolling,
    /// navigating away, submitting, or the drawer opening all dismiss; the
    /// ✕-clear keeps focus for the retype.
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
        // Starting to scroll any results list exits the keyboard immediately
        // (issue 5) — covers all four tabs of the embedded pane.
        .scrollDismissesKeyboard(.immediately)
        // Pushing a result (post / profile / hashtag / tool / job) takes the
        // keyboard down with it.
        .onChange(of: path.count) { _, _ in searchFocused = false }
        // Drawer sliding open (edge swipe from this pushed screen) — the
        // keyboard must never sit on top of the panel (issue 4).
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
                    // Fill only — the user confirms with the search key, same
                    // as the Search tab.
                    draft = t
                },
                onCancel: { showVoiceSearch = false }
            )
        }
        .onAppear {
            // Same recents behaviour as a typed-and-submitted search.
            let q = query.trimmingCharacters(in: .whitespaces)
            if q.count >= 2 { RecentSearches.add(q) }
        }
    }

    /// Same pill as `SearchView.searchField`: icon · field · mic/clear.
    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass")
                .foregroundStyle(.lokipsMuted)
                .frame(width: 20, height: 20)
            TextField("Search for people, topics, or AI tools...", text: $draft)
                .font(LokipsFont.sans(16))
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
                // Clearing keeps focus — the user is about to retype (issue 5).
                Button { draft = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear")
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 11)
        .background(Color.lokipsHover)
        .clipShape(Capsule())
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
    }

    /// Re-run for whatever is in the field. `SearchResultsPane` refetches off
    /// its `.task(id: query)`, so swapping `activeQuery` is the whole job.
    private func runSearch() {
        // Submitting means reading results, not typing (issue 5). Dropped
        // before the no-op guard so re-submitting the same query still
        // dismisses.
        searchFocused = false
        let q = draft.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty, q != activeQuery else { return }
        activeQuery = q
        if q.count >= 2 { RecentSearches.add(q) }
    }
}

// MARK: - Follow pill

/// Compact Follow/Following toggle — port of web's rounded-full pill button.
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
