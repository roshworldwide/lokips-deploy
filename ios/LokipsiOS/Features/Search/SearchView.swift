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
            .navigationTitle("Search")
            .navigationBarTitleDisplayMode(.inline)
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
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
            TextField("Search Lokips", text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
            if !query.isEmpty {
                Button { clearQuery() } label: {
                    Image(systemName: "xmark.circle.fill")
                        .foregroundStyle(.secondary)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(Color(.systemGray6))
        .clipShape(Capsule())
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .onChange(of: query) { _, _ in scheduleSearch() }
        .onChange(of: scope) { _, _ in if !query.isEmpty { scheduleSearch() } }
    }

    private var scopeBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(SearchScope.allCases, id: \.self) { s in
                    let isSelected = scope == s
                    Button { scope = s } label: {
                        Text(s.label)
                            .font(.system(size: 13, weight: .semibold))
                            .padding(.horizontal, 14)
                            .padding(.vertical, 8)
                            .background(isSelected ? Color(.label) : Color(.systemGray6))
                            .foregroundStyle(isSelected ? Color(.systemBackground) : Color(.label))
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 8)
        }
    }

    // MARK: - Results

    @ViewBuilder
    private var resultsList: some View {
        if query.trimmingCharacters(in: .whitespaces).isEmpty {
            // Idle state: show a placeholder.
            EmptyStateView(
                systemImage: "magnifyingglass",
                title: "Search Lokips",
                message: "Find people, posts, hashtags, tools, clubs, and jobs."
            )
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
            Text(title).font(.system(size: 14, weight: .bold))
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
                        Text(user.name).font(.system(size: 15, weight: .semibold))
                        if user.isVerified { VerifiedBadge(userType: user.type, size: 14) }
                    }
                    Text("@\(user.username)").font(.system(size: 13)).foregroundStyle(.secondary)
                    if !user.bio.isEmpty {
                        Text(user.bio).font(.system(size: 13)).foregroundStyle(.secondary).lineLimit(2)
                    }
                }
                Spacer()
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        Divider().padding(.leading, 68)
    }

    @ViewBuilder
    private func postRow(_ post: Post) -> some View {
        Button { path.append(FeedTabView.Route.post(post.id)) } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text(post.authorName).font(.system(size: 14, weight: .semibold))
                    Text("@\(post.authorHandle)").font(.system(size: 13)).foregroundStyle(.secondary)
                    Spacer()
                    Text(RelativeTime.short(fromUnixMs: post.createdAt))
                        .font(.system(size: 12)).foregroundStyle(.secondary)
                }
                Text(post.content).font(.system(size: 14)).lineLimit(4).foregroundStyle(Color(.label))
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        Divider().padding(.leading, 16)
    }

    @ViewBuilder
    private func hashtagRow(_ tag: String) -> some View {
        Button { path.append(FeedTabView.Route.hashtag(tag.replacingOccurrences(of: "#", with: ""))) } label: {
            HStack(spacing: 10) {
                Image(systemName: "number")
                    .foregroundStyle(.blue)
                    .frame(width: 42, height: 42)
                    .background(Color.blue.opacity(0.12))
                    .clipShape(Circle())
                Text(tag).font(.system(size: 15, weight: .semibold))
                Spacer()
                Image(systemName: "chevron.right").foregroundStyle(.tertiary).font(.footnote)
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        Divider().padding(.leading, 68)
    }

    @ViewBuilder
    private func toolRow(_ tool: SearchTool) -> some View {
        HStack(spacing: 10) {
            UserAvatar(name: tool.name, imageURL: tool.imageUrl, size: 42)
            VStack(alignment: .leading, spacing: 1) {
                Text(tool.name).font(.system(size: 15, weight: .semibold))
                if let tagline = tool.tagline {
                    Text(tagline).font(.system(size: 13)).foregroundStyle(.secondary).lineLimit(2)
                }
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        Divider().padding(.leading, 68)
    }

    @ViewBuilder
    private func clubRow(_ club: SearchClub) -> some View {
        HStack(spacing: 10) {
            UserAvatar(name: club.name, imageURL: club.avatarUrl, size: 42)
            VStack(alignment: .leading, spacing: 1) {
                Text(club.name).font(.system(size: 15, weight: .semibold))
                if let desc = club.description {
                    Text(desc).font(.system(size: 13)).foregroundStyle(.secondary).lineLimit(2)
                }
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        Divider().padding(.leading, 68)
    }

    @ViewBuilder
    private func jobRow(_ job: SearchJob) -> some View {
        HStack(spacing: 10) {
            Image(systemName: "briefcase.fill")
                .frame(width: 42, height: 42)
                .background(Color(.systemGray6))
                .clipShape(Circle())
            VStack(alignment: .leading, spacing: 1) {
                Text(job.title).font(.system(size: 15, weight: .semibold))
                Text([job.company, job.location].compactMap { $0 }.joined(separator: " · "))
                    .font(.system(size: 13)).foregroundStyle(.secondary)
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        Divider().padding(.leading, 68)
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
