import SwiftUI

/// The Search tab. Debounced TextField + segmented result categories. The
/// backend returns *all* categories on `type=all`, so we render whichever
/// the user has selected from a single response. Switching scope re-fetches.
struct SearchView: View {
    @Environment(\.feedStore) private var feedStore

    @State private var query: String = ""
    @State private var scope: SearchScope = .all
    @State private var results = SearchResults()
    @State private var isSearching = false
    @State private var lastError: APIError?

    /// Cancellation token for debouncing.
    @State private var searchTask: Task<Void, Never>?
    @State private var recentSearches: [String] = RecentSearches.all

    @State private var path = NavigationPath()

    private let service = SearchService()

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                searchField
                scopeBar
                Divider()
                resultsList
            }
            .background(Color.lokipsBackground)
            .navigationTitle("Search")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { NotificationCenter.default.post(name: .lokipsOpenDrawer, object: nil) } label: {
                        Image(systemName: "line.3.horizontal").foregroundStyle(.lokipsInk)
                    }
                }
            }
            .navigationDestination(for: FeedTabView.Route.self) { route in
                switch route {
                case .post(let id):       PostDetailView(postId: id, path: $path)
                case .profile(let handle): ProfileView(username: handle, path: $path)
                case .hashtag(let tag):    HashtagFeedView(tag: tag, path: $path)
                }
            }
        }
    }

    // MARK: - Search input

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
            TextField("Search for people, topics, or AI", text: $query)
                .onSubmit {
                    let q = query.trimmingCharacters(in: .whitespaces)
                    if q.count >= 2 { RecentSearches.add(q); recentSearches = RecentSearches.all }
                }
                .font(LokipsFont.sans(16))
                .foregroundStyle(.lokipsInk)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
            if query.isEmpty {
                Image(systemName: "mic").foregroundStyle(.lokipsMuted)
            } else {
                Button { clearQuery() } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 11)
        .background(Color.lokipsHover)
        .clipShape(Capsule())
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .onChange(of: query) { _, _ in scheduleSearch() }
        .onChange(of: scope) { _, _ in if !query.isEmpty { scheduleSearch() } }
    }

    private var scopeBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 0) {
                ForEach(SearchScope.allCases, id: \.self) { s in
                    let isSelected = scope == s
                    Button { scope = s } label: {
                        VStack(spacing: 6) {
                            Text(s.label)
                                .font(LokipsFont.sans(15, isSelected ? .bold : .regular))
                                .foregroundStyle(isSelected ? Color.lokipsInk : Color.lokipsMuted)
                                .padding(.horizontal, 16)
                            Capsule()
                                .fill(isSelected ? Color.lokipsBlue : Color.clear)
                                .frame(height: 3)
                        }
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .frame(height: 44)
        .fixedSize(horizontal: false, vertical: true)
    }

    // MARK: - Results

    @ViewBuilder
    private var resultsList: some View {
        if query.trimmingCharacters(in: .whitespaces).isEmpty {
            if recentSearches.isEmpty {
                EmptyStateView(
                    systemImage: "magnifyingglass",
                    title: "Search Lokips",
                    message: "Find people, posts, hashtags, tools, clubs, and jobs."
                )
            } else {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        HStack {
                            Text("Recent").font(LokipsFont.sans(15, .bold)).foregroundStyle(.lokipsInk)
                            Spacer()
                            Button("Clear") { RecentSearches.clear(); recentSearches = [] }
                                .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsBlue)
                        }
                        .padding(.horizontal, 16).padding(.vertical, 10)
                        ForEach(recentSearches, id: \.self) { term in
                            Button { query = term } label: {
                                HStack(spacing: 12) {
                                    Image(systemName: "clock.arrow.circlepath").foregroundStyle(.lokipsMuted)
                                    Text(term).font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)
                                    Spacer()
                                    Button { RecentSearches.remove(term); recentSearches = RecentSearches.all } label: {
                                        Image(systemName: "xmark").font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                                    }.buttonStyle(.plain)
                                }
                                .padding(.horizontal, 16).padding(.vertical, 11).contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
        } else if isSearching && allResultsEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if allResultsEmpty {
            EmptyStateView(
                systemImage: "questionmark.circle",
                title: "No results",
                message: "Try a different word or phrase."
            )
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    if shouldShow(.people), let users = results.users, !users.isEmpty {
                        sectionHeader("People")
                        ForEach(users) { userRow($0) }
                    }
                    if shouldShow(.posts) {
                        let posts = combinedPosts
                        if !posts.isEmpty {
                            sectionHeader("Posts")
                            ForEach(posts) { post in
                                postRow(post)
                            }
                        }
                    }
                    if shouldShow(.hashtags), let tag = results.hashtag {
                        sectionHeader("Hashtag")
                        hashtagRow(tag)
                    }
                    if shouldShow(.tools), let tools = results.tools, !tools.isEmpty {
                        sectionHeader("Tools")
                        ForEach(tools) { toolRow($0) }
                    }
                    if shouldShow(.clubs), let clubs = results.clubs, !clubs.isEmpty {
                        sectionHeader("Clubs")
                        ForEach(clubs) { clubRow($0) }
                    }
                    if shouldShow(.jobs), let jobs = results.jobs, !jobs.isEmpty {
                        sectionHeader("Jobs")
                        ForEach(jobs) { jobRow($0) }
                    }
                }
            }
        }
    }

    // MARK: - Section helpers

    private func sectionHeader(_ title: String) -> some View {
        HStack {
            Text(title).font(LokipsFont.sans(14, .bold))
            Spacer()
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 4)
    }

    @ViewBuilder
    private func userRow(_ user: User) -> some View {
        Button { path.append(FeedTabView.Route.profile(user.username)) } label: {
            HStack(spacing: 10) {
                UserAvatar(name: user.name, imageURL: user.avatar, size: 42)
                VStack(alignment: .leading, spacing: 1) {
                    HStack(spacing: 4) {
                        Text(user.name).font(LokipsFont.sans(15, .semibold))
                        if user.isVerified { VerifiedBadge(userType: user.type, size: 14) }
                    }
                    Text("@\(user.username)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    if !user.bio.isEmpty {
                        Text(user.bio).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(2)
                    }
                }
                Spacer()
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        Divider().overlay(Color.lokipsBorder).padding(.leading, 68)
    }

    @ViewBuilder
    private func postRow(_ post: Post) -> some View {
        Button { path.append(FeedTabView.Route.post(post.id)) } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text(post.authorName).font(LokipsFont.sans(14, .semibold))
                    Text("@\(post.authorHandle)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    Spacer()
                    Text(RelativeTime.short(fromUnixMs: post.createdAt))
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
                Text(post.content).font(LokipsFont.sans(14)).lineLimit(4).foregroundStyle(.lokipsInk)
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        Divider().overlay(Color.lokipsBorder).padding(.leading, 16)
    }

    @ViewBuilder
    private func hashtagRow(_ tag: String) -> some View {
        Button { path.append(FeedTabView.Route.hashtag(tag.replacingOccurrences(of: "#", with: ""))) } label: {
            HStack(spacing: 10) {
                Image(systemName: "number")
                    .foregroundStyle(.lokipsBlue)
                    .frame(width: 42, height: 42)
                    .background(Color.lokipsBlue.opacity(0.12))
                    .clipShape(Circle())
                Text(tag).font(LokipsFont.sans(15, .semibold))
                Spacer()
                Image(systemName: "chevron.right").foregroundStyle(.lokipsMuted).font(.footnote)
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        Divider().overlay(Color.lokipsBorder).padding(.leading, 68)
    }

    @ViewBuilder
    private func toolRow(_ tool: SearchTool) -> some View {
        HStack(spacing: 10) {
            UserAvatar(name: tool.name, imageURL: tool.imageUrl, size: 42)
            VStack(alignment: .leading, spacing: 1) {
                Text(tool.name).font(LokipsFont.sans(15, .semibold))
                if let tagline = tool.tagline {
                    Text(tagline).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(2)
                }
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        Divider().overlay(Color.lokipsBorder).padding(.leading, 68)
    }

    @ViewBuilder
    private func clubRow(_ club: SearchClub) -> some View {
        HStack(spacing: 10) {
            UserAvatar(name: club.name, imageURL: club.avatarUrl, size: 42)
            VStack(alignment: .leading, spacing: 1) {
                Text(club.name).font(LokipsFont.sans(15, .semibold))
                if let desc = club.description {
                    Text(desc).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(2)
                }
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        Divider().overlay(Color.lokipsBorder).padding(.leading, 68)
    }

    @ViewBuilder
    private func jobRow(_ job: SearchJob) -> some View {
        HStack(spacing: 10) {
            Image(systemName: "briefcase.fill")
                .frame(width: 42, height: 42)
                .background(Color.lokipsHover)
                .clipShape(Circle())
            VStack(alignment: .leading, spacing: 1) {
                Text(job.title).font(LokipsFont.sans(15, .semibold))
                Text([job.company, job.location].compactMap { $0 }.joined(separator: " · "))
                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        Divider().overlay(Color.lokipsBorder).padding(.leading, 68)
    }

    // MARK: - Logic

    private var combinedPosts: [Post] {
        var seen = Set<String>()
        var combined: [Post] = []
        for source in [results.posts ?? [], results.hashtagPosts ?? []] {
            for post in source where !seen.contains(post.id) {
                seen.insert(post.id)
                combined.append(post)
                // Push into feed store so deep nav reads the same source.
                if feedStore.post(for: post.id) == nil {
                    feedStore.prepend(post)
                }
            }
        }
        return combined
    }

    private var allResultsEmpty: Bool {
        (results.users?.isEmpty ?? true)
        && (results.posts?.isEmpty ?? true)
        && (results.hashtagPosts?.isEmpty ?? true)
        && results.hashtag == nil
        && (results.tools?.isEmpty ?? true)
        && (results.clubs?.isEmpty ?? true)
        && (results.jobs?.isEmpty ?? true)
    }

    private func shouldShow(_ s: SearchScope) -> Bool {
        scope == .all || scope == s
    }

    private func clearQuery() {
        query = ""
        results = SearchResults()
        searchTask?.cancel()
        searchTask = nil
        isSearching = false
    }

    /// Debounced 300 ms search. Cancelling the previous Task is enough —
    /// no separate timer object needed.
    private func scheduleSearch() {
        searchTask?.cancel()
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else {
            isSearching = false
            results = SearchResults()
            return
        }
        searchTask = Task {
            try? await Task.sleep(nanoseconds: 300_000_000) // 300 ms
            if Task.isCancelled { return }
            await performSearch(q: q, scope: scope)
        }
    }

    private func performSearch(q: String, scope: SearchScope) async {
        isSearching = true
        defer { isSearching = false }
        do {
            let r = try await service.search(q, scope: scope)
            if Task.isCancelled { return }
            results = r
        } catch let err as APIError {
            lastError = err
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }
}

#Preview {
    SearchView()
        .environment(\.feedStore, FeedStore())
}

/// Recent search terms (UserDefaults). Most-recent first, capped at 10.
enum RecentSearches {
    private static let key = "lokips_recent_searches"
    static var all: [String] { (UserDefaults.standard.array(forKey: key) as? [String]) ?? [] }
    static func add(_ term: String) {
        var list = all.filter { $0.caseInsensitiveCompare(term) != .orderedSame }
        list.insert(term, at: 0)
        UserDefaults.standard.set(Array(list.prefix(10)), forKey: key)
    }
    static func remove(_ term: String) {
        UserDefaults.standard.set(all.filter { $0 != term }, forKey: key)
    }
    static func clear() { UserDefaults.standard.removeObject(forKey: key) }
}
