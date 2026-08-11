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
                    Button { resultTab = tab } label: {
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
                            onOpenDetail: { p in path.append(FeedTabView.Route.post(p.id)) },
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
                        SearchToolCard(
                            tool: tool,
                            onOpen: { path.append(MoreRoute.tool(tool.id)) },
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

/// The pushed screen a hashtag tap opens: the query echoed in a read-only
/// search pill, with the full four-tab results underneath. Hashtag taps used
/// to open a separate hashtag-feed screen; now they land on the SAME Posts /
/// Web Network / People / Work results a typed search gives — mirrors Android
/// `SearchRoute(initialQuery)` (client 2026-08-10).
struct SearchResultsScreen: View {
    let query: String
    @Binding var path: NavigationPath

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(.lokipsMuted)
                    .frame(width: 20, height: 20)
                Text(query)
                    .font(LokipsFont.sans(16))
                    .foregroundStyle(.lokipsInk)
                    .lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 11)
            .background(Color.lokipsHover)
            .clipShape(Capsule())
            .padding(.horizontal, 16)
            .padding(.vertical, 8)

            SearchResultsPane(query: query, path: $path)
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .navigationTitle("Search")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            // Same recents behaviour as a typed-and-submitted search.
            let q = query.trimmingCharacters(in: .whitespaces)
            if q.count >= 2 { RecentSearches.add(q) }
        }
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

// MARK: - Web Network result card

/// Full tool card for the Web Network results — compact twin of the
/// `ToolsListView` 2-up grid card (that card is private to its view).
struct SearchToolCard: View {
    let tool: Tool
    let onOpen: () -> Void
    let onToggleLike: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Header — publisher info.
            HStack(alignment: .top, spacing: 8) {
                UserAvatar(name: tool.publisherName ?? tool.name, imageURL: tool.publisherAvatar, size: 32)
                VStack(alignment: .leading, spacing: 1) {
                    Text(tool.publisherName ?? "Unknown")
                        .font(LokipsFont.sans(11, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                    Text("@\(tool.publisherHandle ?? "")")
                        .font(LokipsFont.sans(10)).foregroundStyle(.lokipsMuted).lineLimit(1)
                    if let cat = tool.category, !cat.isEmpty {
                        Text(cat).font(LokipsFont.sans(10, .semibold)).foregroundStyle(.lokipsBlue)
                            .padding(.horizontal, 6).padding(.vertical, 2)
                            .background(Color.lokipsBlue.opacity(0.1)).clipShape(Capsule())
                            .padding(.top, 1)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12).padding(.top, 12).padding(.bottom, 8)

            // Media — aspect-video hero.
            heroImage
                .padding(.horizontal, 8).padding(.bottom, 8)

            // Content — name + 2-line tagline.
            VStack(alignment: .leading, spacing: 4) {
                Text(tool.name).font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk).lineLimit(1)
                Text(tool.tagline.isEmpty ? tool.description : tool.tagline)
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted).lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 10).padding(.bottom, 8)

            Spacer(minLength: 4)
            Divider().overlay(Color.lokipsBorder)
            HStack(spacing: 0) {
                footerStat("bubble.left", tool.comments)
                Spacer(minLength: 0)
                Button(action: onToggleLike) {
                    footerStat(tool.isLiked ? "heart.fill" : "heart", tool.likes,
                               tint: tool.isLiked ? .lokipsLike : .lokipsMuted)
                }
                .buttonStyle(.plain)
                Spacer(minLength: 0)
                footerStat("chart.bar", tool.saves)
            }
            .padding(.horizontal, 14).padding(.vertical, 6)
        }
        .frame(maxWidth: .infinity, minHeight: 264, alignment: .top)
        .background(Color.lokipsBackground)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 1))
        .shadow(color: Color.black.opacity(0.06), radius: 4, x: 0, y: 2)
        .contentShape(Rectangle())
        .onTapGesture(perform: onOpen)
    }

    private var heroImage: some View {
        Group {
            if let img = tool.image, !img.isEmpty, let url = URL(string: img) {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .success(let i): i.resizable().scaledToFill()
                    default: imagePlaceholder
                    }
                }
            } else {
                imagePlaceholder
            }
        }
        .aspectRatio(16.0 / 9.0, contentMode: .fill)
        .frame(maxWidth: .infinity)
        .clipped()
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 0.5))
    }

    private var imagePlaceholder: some View {
        ZStack {
            Color.lokipsHover
            Text(tool.name).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsMuted)
                .lineLimit(1).padding(.horizontal, 8)
        }
    }

    private func footerStat(_ icon: String, _ count: Int, tint: Color = .lokipsMuted) -> some View {
        HStack(spacing: 5) {
            Image(systemName: icon).font(.system(size: 15)).foregroundStyle(tint)
            Text(CompactNumber.format(count)).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
        }
        .padding(.vertical, 6).padding(.horizontal, 4)
        .contentShape(Rectangle())
    }
}
