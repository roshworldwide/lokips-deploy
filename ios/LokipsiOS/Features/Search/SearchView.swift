import SwiftUI

/// The Search section — mirror of Android `SearchScreen` / desktop
/// `src/pages/SearchPage.tsx`:
/// - Browse mode: rounded pill search bar + three underline tabs
///   (Trending | News | People, default Trending).
/// - Live autocomplete dropdown while typing (300 ms debounce): hashtags,
///   people, then a "Search for …" row.
/// - Results mode on submit: Posts / Web Network / People / Work sections
///   with Top·Latest sort pills for Posts. Back steps out of results into
///   browse (never out of the app).
/// - Voice search: full-screen SFSpeechRecognizer overlay from the mic.
struct SearchView: View {
    @Environment(\.feedStore) private var feedStore

    /// The browse tab set — mirrors web `SearchPage` (`SearchTab`).
    enum BrowseTab: String, CaseIterable {
        case trending = "Trending"
        case news = "News"
        case people = "People"

        var icon: String {
            switch self {
            case .trending: return "chart.line.uptrend.xyaxis"
            case .news:     return "newspaper"
            case .people:   return "person.2"
            }
        }
    }

    /// Tabs of the submitted-search results view (desktop/Android parity).
    enum ResultTab: String, CaseIterable {
        case posts = "Posts"
        case webNetwork = "Web Network"
        case people = "People"
        case work = "Work"

        /// The spec's tab vocabulary (posts / web_network / people / work).
        /// `rawValue` is the on-screen label and must not be shipped as data —
        /// it would break the moment the label is reworded or localised.
        var analyticsName: String {
            switch self {
            case .posts:      return "posts"
            case .webNetwork: return "web_network"
            case .people:     return "people"
            case .work:       return "work"
            }
        }
    }

    /// Sort for the Posts results: Top = most engaged, Latest = newest.
    enum PostSortOption: String, CaseIterable {
        case top = "Top"
        case latest = "Latest"
    }

    // MARK: - State

    @State private var query: String = ""
    @State private var browseTab: BrowseTab = .trending

    // Trending
    @State private var topics: [TrendingTopic] = []
    @State private var topicsLoading = false

    // News (cursor-paged)
    @State private var news: [Post] = []
    @State private var newsCursor: String?
    @State private var newsLoading = false
    @State private var newsLoadingMore = false

    // People (live user search)
    @State private var people: [User] = []
    @State private var isSearching = false
    /// Per-user follow state, keyed by user id (default = not following).
    @State private var followState: [String: Bool] = [:]

    // Autocomplete (desktop parity): suggestions appear AS YOU TYPE.
    @State private var suggestions: SearchResults?
    @State private var suggestLoading = false

    // Submitted-search RESULTS mode. The fetch + tab UI live in
    // `SearchResultsPane` (shared with the pushed hashtag results screen).
    @State private var searchSubmitted = false
    @State private var submittedQuery = ""

    @State private var recentSearches: [String] = RecentSearches.all
    @State private var searchTask: Task<Void, Never>?
    @State private var showVoiceSearch = false

    /// Deliberate keyboard management (client issues 4+5): the field owns the
    /// keyboard, and every "the user moved on" signal — browse tab switch,
    /// drawer open, navigation push, submit, scroll — drops focus. The ONE
    /// exception is the ✕-clear inside the field, which keeps focus because
    /// the user is about to retype.
    @FocusState private var searchFocused: Bool

    @State private var path = NavigationPath()

    private let searchService = SearchService()
    private let postService = PostService()
    private let userService = UserService()
    private let followService = FollowService()

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                searchField
                if searchSubmitted {
                    SearchResultsPane(query: submittedQuery, path: $path)
                } else if !query.trimmingCharacters(in: .whitespaces).isEmpty {
                    suggestionsList
                } else {
                    browseTabBar
                    Divider().overlay(Color.lokipsBorder)
                    browseContent
                }
            }
            .background(Color.lokipsBackground)
            // Starting to scroll ANY list on this screen exits the keyboard
            // immediately (issue 5) — environment value, so it covers the
            // browse tabs, recents, autocomplete AND the embedded results pane.
            .scrollDismissesKeyboard(.immediately)
            // Navigating away (post / profile / hashtag / tool / job push)
            // takes the keyboard down with it.
            .onChange(of: path.count) { _, _ in searchFocused = false }
            // The drawer can also be opened by other posters (edge affordances
            // route through the same notification MainTabView listens to).
            .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenDrawer)) { _ in
                searchFocused = false
            }
            .navigationTitle("Search")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    if searchSubmitted {
                        // Back steps OUT of results into browse — never out of
                        // the section (Android BackHandler parity).
                        Button { exitResults() } label: {
                            Image(systemName: "chevron.backward").foregroundStyle(.lokipsInk)
                        }
                    } else {
                        // Dismiss the keyboard BEFORE asking for the drawer, so
                        // the panel never slides over a live keyboard (issue 4).
                        DrawerAvatar {
                            searchFocused = false
                            NotificationCenter.default.post(name: .lokipsOpenDrawer, object: nil)
                        }
                    }
                }
            }
            .navigationDestination(for: FeedTabView.Route.self) { route in
                switch route {
                case .post(let id):        PostDetailView(postId: id, path: $path)
                case .profile(let handle): ProfileView(username: handle, path: $path)
                // A hashtag opens the SAME results a typed search does
                // (client 2026-08-10).
                case .hashtag(let tag):    SearchResultsScreen(query: "#\(tag)", path: $path)
                }
            }
            // Tool and job results push through the shared MoreRoute table —
            // same way the home stack reaches ToolDetailView/JobDetailView.
            .navigationDestination(for: MoreRoute.self) { route in
                MoreRouteView(route: route, path: $path)
            }
            .fullScreenCover(isPresented: $showVoiceSearch) {
                VoiceSearchOverlay(
                    onSubmit: { spoken in
                        showVoiceSearch = false
                        let t = spoken.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !t.isEmpty else { return }
                        // FILL the field only — both references stop here
                        // (Android `viewModel.onQueryChange(spoken)`, web
                        // `setSearchQuery(transcript)`), so a misheard phrase
                        // can be corrected in the autocomplete step instead of
                        // running a full search and polluting recents.
                        query = t
                    },
                    onCancel: { showVoiceSearch = false }
                )
            }
            .task {
                await Analytics.shared.track(.searchPageOpened)
                // Restore whatever this SESSION already fetched — instant
                // paint even if the view (and all its @State) was recreated.
                // Only fills empty state, so paged-in news never rolls back.
                if topics.isEmpty, let cached = SearchSessionCache.topics {
                    topics = cached
                }
                if news.isEmpty, let cached = SearchSessionCache.news {
                    // Re-seed the SSOT post store: PostCardView renders by id.
                    feedStore.cache(cached)
                    news = cached
                    newsCursor = SearchSessionCache.newsCursor
                }
                // Then (re)fetch only what's missing or stale. This runs on
                // every re-entry, so a first load cancelled by an early tab
                // switch (the old `didLoad` guard swallowed it and blanked the
                // tab for the whole session) self-heals; with content on
                // screen it refreshes silently instead of blanking.
                async let trendingRefresh: Void = refreshTrending()
                async let newsRefresh: Void = refreshNews()
                _ = await (trendingRefresh, newsRefresh)
            }
        }
    }

    // MARK: - Search field

    /// Rounded pill search field with a leading search icon (spinner while a
    /// search is in flight) and a trailing mic/clear.
    private var searchField: some View {
        HStack(spacing: 8) {
            if isSearching {
                ProgressView()
                    .controlSize(.small)
                    .tint(.lokipsBlue)
                    .frame(width: 20, height: 20)
            } else {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(.lokipsMuted)
                    .frame(width: 20, height: 20)
            }
            TextField("Search for people, topics, or AI tools...", text: $query)
                .font(LokipsFont.sans(16))
                .foregroundStyle(.lokipsInk)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
                .focused($searchFocused)
                .onSubmit { submitSearch() }
            if query.isEmpty {
                Button { showVoiceSearch = true } label: {
                    Image(systemName: "mic").foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Voice search")
            } else {
                Button { clearQuery() } label: {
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
        .onChange(of: query) { _, _ in scheduleSearch() }
    }

    // MARK: - Browse tabs (Trending | News | People)

    private var browseTabBar: some View {
        HStack(spacing: 0) {
            ForEach(BrowseTab.allCases, id: \.self) { tab in
                let isSelected = browseTab == tab
                Button {
                    // Shifting sections means the user is done typing — the
                    // keyboard exits with the switch (issue 5).
                    searchFocused = false
                    browseTab = tab
                } label: {
                    VStack(spacing: 0) {
                        HStack(spacing: 6) {
                            Image(systemName: tab.icon)
                                .font(.system(size: 14))
                                .foregroundStyle(isSelected ? Color.lokipsBlue : Color.lokipsMuted)
                            Text(tab.rawValue)
                                .font(LokipsFont.sans(14, isSelected ? .bold : .medium))
                                .foregroundStyle(isSelected ? Color.lokipsBlue : Color.lokipsMuted)
                        }
                        .frame(maxHeight: .infinity)
                        Capsule()
                            .fill(isSelected ? Color.lokipsBlue : Color.clear)
                            .frame(height: 3)
                            .padding(.horizontal, 24)
                    }
                    .frame(maxWidth: .infinity)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .frame(height: 44)
    }

    @ViewBuilder
    private var browseContent: some View {
        switch browseTab {
        case .trending: trendingTab
        case .news:     newsTab
        case .people:   peopleTab
        }
    }

    // MARK: - Trending tab

    /// One ScrollView for every state (spinner / empty / rows) so
    /// pull-to-refresh — the manual refresh path — is always available, and
    /// the spinner is only ever shown when there is NO cached content.
    private var trendingTab: some View {
        ScrollView {
            if topicsLoading && topics.isEmpty {
                ProgressView().tint(.lokipsBlue).padding(40).frame(maxWidth: .infinity)
            } else if topics.isEmpty {
                VStack(spacing: 4) {
                    Text("No trending topics currently")
                        .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
                    Text("Trending topics appear as people post")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
                .padding(.vertical, 48)
                .frame(maxWidth: .infinity)
            } else {
                LazyVStack(spacing: 0) {
                    ForEach(Array(topics.enumerated()), id: \.element.tag) { index, topic in
                        trendingRow(rank: index + 1, topic: topic)
                    }
                }
            }
        }
        .refreshable { await refreshTrending(force: true) }
    }

    private func trendingRow(rank: Int, topic: TrendingTopic) -> some View {
        let clean = topic.tag.hasPrefix("#") ? String(topic.tag.dropFirst()) : topic.tag
        return VStack(spacing: 0) {
            Button { path.append(FeedTabView.Route.hashtag(clean)) } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(rank) · Trending")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    Text("#\(clean)")
                        .font(LokipsFont.sans(17, .bold)).foregroundStyle(.lokipsInk)
                    Text("\(CompactNumber.format(topic.count)) \(topic.count == 1 ? "post" : "posts")")
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Divider().overlay(Color.lokipsBorder)
        }
    }

    // MARK: - News tab

    /// Same single-ScrollView shape as `trendingTab`: pull-to-refresh from any
    /// state, spinner only when nothing is cached.
    private var newsTab: some View {
        ScrollView {
            if newsLoading && news.isEmpty {
                ProgressView().tint(.lokipsBlue).padding(40).frame(maxWidth: .infinity)
            } else if news.isEmpty {
                Text("No news right now")
                    .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
                    .padding(.vertical, 48)
                    .frame(maxWidth: .infinity)
            } else {
                LazyVStack(spacing: 0) {
                    ForEach(news) { post in
                        PostCardView(
                            postId: post.id,
                            onOpenDetail: { p in path.append(FeedTabView.Route.post(p.id)) },
                            onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
                            onOpenHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) }
                        )
                        .onAppear {
                            // Cursor paging: reaching the last card loads more.
                            if post.id == news.last?.id { Task { await loadMoreNews() } }
                        }
                    }
                    if newsLoadingMore {
                        ProgressView().tint(.lokipsBlue).padding(16)
                    }
                }
            }
        }
        .refreshable { await refreshNews(force: true) }
    }

    // MARK: - People tab (browse)

    @ViewBuilder
    private var peopleTab: some View {
        let trimmed = query.trimmingCharacters(in: .whitespaces)
        if trimmed.isEmpty {
            if recentSearches.isEmpty {
                Text("Search for people to connect with")
                    .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
                    .padding(.vertical, 48)
                    .frame(maxWidth: .infinity)
                Spacer()
            } else {
                recentsList
            }
        } else if isSearching && people.isEmpty {
            ProgressView().tint(.lokipsBlue).padding(40).frame(maxWidth: .infinity)
            Spacer()
        } else if people.isEmpty {
            Text("No people found for '\(trimmed)'")
                .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
                .padding(.vertical, 48)
                .frame(maxWidth: .infinity)
            Spacer()
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(people) { user in userRow(user) }
                }
            }
        }
    }

    /// Recent search terms — most-recent first, per-item delete + Clear.
    private var recentsList: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text("Recent").font(LokipsFont.sans(15, .bold)).foregroundStyle(.lokipsInk)
                    Spacer()
                    Button("Clear") { RecentSearches.clear(); recentSearches = [] }
                        .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsBlue)
                }
                .padding(.horizontal, 16).padding(.vertical, 10)
                // The ✕ is a SIBLING of the row button, not a control nested in
                // its label — SwiftUI gives a nested control no reliable hit
                // target, so tapping ✕ used to re-type the term instead of
                // deleting it (Android gives the close icon its own
                // `clickable`).
                ForEach(recentSearches, id: \.self) { term in
                    HStack(spacing: 12) {
                        Button { query = term } label: {
                            HStack(spacing: 12) {
                                Image(systemName: "clock.arrow.circlepath").foregroundStyle(.lokipsMuted)
                                Text(term).font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)
                                Spacer(minLength: 0)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        Button { RecentSearches.remove(term); recentSearches = RecentSearches.all } label: {
                            Image(systemName: "xmark").font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                                .padding(6)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Remove")
                    }
                    .padding(.horizontal, 16).padding(.vertical, 11)
                }
            }
        }
    }

    // MARK: - Autocomplete dropdown

    /// Live autocomplete — hashtags first, then people, then a row that runs
    /// the full search. Debounced 300 ms.
    private var suggestionsList: some View {
        let trimmed = query.trimmingCharacters(in: .whitespaces)
        let hashtags = suggestionHashtags
        let suggestedPeople = Array((suggestions?.users ?? []).prefix(6))

        return ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                Text("Search results for \"\(trimmed)\"")
                    .font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsMuted)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                Divider().overlay(Color.lokipsBorder)

                if !hashtags.isEmpty {
                    Text("Hashtags")
                        .font(LokipsFont.sans(12, .semibold)).foregroundStyle(.lokipsMuted)
                        .padding(.leading, 16).padding(.top, 12).padding(.bottom, 4)
                    ForEach(hashtags, id: \.self) { tag in
                        Button { path.append(FeedTabView.Route.hashtag(tag)) } label: {
                            HStack(spacing: 10) {
                                Image(systemName: "chart.line.uptrend.xyaxis")
                                    .font(.system(size: 16)).foregroundStyle(.lokipsMuted)
                                Text("#\(tag)")
                                    .font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                                Spacer()
                            }
                            .padding(.horizontal, 16).padding(.vertical, 10)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }

                if !suggestedPeople.isEmpty {
                    Text("People")
                        .font(LokipsFont.sans(12, .semibold)).foregroundStyle(.lokipsMuted)
                        .padding(.leading, 16).padding(.top, 12).padding(.bottom, 4)
                    ForEach(suggestedPeople) { u in
                        Button { path.append(FeedTabView.Route.profile(u.username)) } label: {
                            HStack(spacing: 10) {
                                UserAvatar(name: u.name, imageURL: u.avatar, size: 38)
                                VStack(alignment: .leading, spacing: 1) {
                                    HStack(spacing: 4) {
                                        Text(u.name)
                                            .font(LokipsFont.sans(14, .semibold))
                                            .foregroundStyle(.lokipsInk).lineLimit(1)
                                        if u.isVerified { VerifiedBadge(userType: u.type, size: 13) }
                                        SubscriptionBadge(tier: u.subscriptionTier, size: 12)
                                    }
                                    Text("@\(u.username)")
                                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted).lineLimit(1)
                                    if !u.bio.isEmpty {
                                        Text(u.bio)
                                            .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted).lineLimit(1)
                                    }
                                }
                                Spacer()
                            }
                            .padding(.horizontal, 16).padding(.vertical, 8)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }

                if suggestLoading && hashtags.isEmpty && suggestedPeople.isEmpty {
                    ProgressView().tint(.lokipsBlue).padding(28).frame(maxWidth: .infinity)
                }

                // Always offer the full search, exactly like pressing enter.
                Divider().overlay(Color.lokipsBorder)
                Button { submitSearch() } label: {
                    HStack(spacing: 10) {
                        Image(systemName: "magnifyingglass")
                            .font(.system(size: 16)).foregroundStyle(.lokipsBlue)
                        Text("Search for \"\(trimmed)\"")
                            .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsBlue)
                        Spacer()
                    }
                    .padding(.horizontal, 16).padding(.vertical, 14)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
    }

    /// Hashtag suggestions: the echoed query hashtag first, then hashtags
    /// embedded in matching posts. Distinct, capped at 4.
    private var suggestionHashtags: [String] {
        let needle = query.trimmingCharacters(in: .whitespaces)
            .replacingOccurrences(of: "#", with: "").lowercased()
        var out: [String] = []
        func add(_ raw: String) {
            let clean = raw.hasPrefix("#") ? String(raw.dropFirst()) : raw
            guard !clean.isEmpty, !out.contains(where: { $0.caseInsensitiveCompare(clean) == .orderedSame }) else { return }
            out.append(clean)
        }
        if let echoed = suggestions?.hashtag { add(echoed) }
        for post in suggestions?.posts ?? [] {
            for tag in post.hashtags where tag.lowercased().contains(needle) { add(tag) }
        }
        return Array(out.prefix(4))
    }

    // MARK: - Shared rows

    /// Person row with a Follow/Following pill — used by the browse People
    /// tab and the results People tab.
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

    // MARK: - Data

    /// Fetch trending topics unless the session cache is still fresh. With
    /// rows on screen this is a SILENT background refresh (content swapped in
    /// place); the spinner only ever covers a truly empty tab. A failed or
    /// cancelled fetch keeps whatever is showing — it never blanks the tab.
    private func refreshTrending(force: Bool = false) async {
        guard force || topics.isEmpty || SearchSessionCache.isStale(SearchSessionCache.topicsFetchedAt) else { return }
        if topics.isEmpty { topicsLoading = true }
        defer { topicsLoading = false }
        guard let fetched = try? await searchService.trendingTopics() else { return }
        topics = fetched
        SearchSessionCache.topics = fetched
        SearchSessionCache.topicsFetchedAt = Date()
    }

    /// Fetch news page 1 unless the session cache is still fresh — same
    /// silent-refresh / never-blank contract as `refreshTrending`.
    private func refreshNews(force: Bool = false) async {
        guard force || news.isEmpty || SearchSessionCache.isStale(SearchSessionCache.newsFetchedAt) else { return }
        if news.isEmpty { newsLoading = true }
        defer { newsLoading = false }
        guard let page = try? await postService.newsPosts(limit: 20) else { return }
        feedStore.cache(page.posts)
        news = page.posts
        newsCursor = page.nextCursor
        SearchSessionCache.news = page.posts
        SearchSessionCache.newsCursor = page.nextCursor
        SearchSessionCache.newsFetchedAt = Date()
    }

    private func loadMoreNews() async {
        guard let cursor = newsCursor, !newsLoadingMore else { return }
        newsLoadingMore = true
        defer { newsLoadingMore = false }
        guard let page = try? await postService.newsPosts(cursor: cursor, limit: 20) else { return }
        feedStore.cache(page.posts)
        let existing = Set(news.map(\.id))
        news += page.posts.filter { !existing.contains($0.id) }
        newsCursor = page.nextCursor
    }

    /// Debounced (300 ms) live search: users for the People tab, plus the
    /// autocomplete payload (hashtags + accounts).
    private func scheduleSearch() {
        searchTask?.cancel()
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else {
            // Empty query = BROWSE, not "no results": fill the People tab with
            // who-to-follow suggestions so it isn't blank until you type
            // (client 2026-08-10). Search RESULTS stay query-driven.
            isSearching = false
            suggestions = nil
            suggestLoading = false
            searchTask = Task {
                let fallback = (try? await userService.suggested(limit: 10)) ?? []
                ProfileCache.warm(fallback)
                if query.trimmingCharacters(in: .whitespaces).isEmpty { people = fallback }
            }
            return
        }
        searchTask = Task {
            try? await Task.sleep(nanoseconds: 300_000_000)
            if Task.isCancelled { return }
            isSearching = true
            suggestLoading = true
            if let users = try? await userService.search(q, limit: 20), !Task.isCancelled {
                // Pre-warm the profile cache with every user list we receive,
                // so a result → profile tap paints instantly (issue 6).
                ProfileCache.warm(users)
                people = users
            }
            isSearching = false
            let sugg = try? await searchService.search(q, scope: .all, limit: 8)
            if Task.isCancelled { return }
            ProfileCache.warm(sugg?.users ?? [])
            suggestions = sugg
            suggestLoading = false
        }
    }

    /// Enter RESULTS mode (Posts / Web Network / People / Work) for the typed
    /// query, leaving the browse tabs untouched. The fetch itself lives in
    /// `SearchResultsPane`.
    private func submitSearch() {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return }
        // A submitted search means reading results, not typing — this also
        // covers the tappable "Search for …" autocomplete row, which doesn't
        // move focus by itself the way the return key does.
        searchFocused = false
        // query_len only — same redaction rule as the Web Network search.
        Task {
            await Analytics.shared.track(.globalSearchSubmitted, [
                "query_len": .int(q.count),
                "tab": .string(SearchView.ResultTab.posts.analyticsName),
            ])
        }
        if q.count >= 2 {
            RecentSearches.add(q)
            recentSearches = RecentSearches.all
        }
        submittedQuery = q
        searchSubmitted = true
    }

    /// Leave results mode (back chevron) — back to Trending/News/People.
    private func exitResults() {
        searchSubmitted = false
        submittedQuery = ""
    }

    private func clearQuery() {
        // Deliberately does NOT touch `searchFocused`: the ✕ means "retype",
        // so the keyboard stays up ready for the next query (issue 5).
        exitResults()
        searchTask?.cancel()
        searchTask = nil
        query = ""
        people = []
        isSearching = false
        suggestions = nil
        suggestLoading = false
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

}

#Preview {
    SearchView()
        .environment(\.feedStore, FeedStore())
}

/// Session cache for the Search browse tabs — trending topics + news page 1.
///
/// All of SearchView's data used to live in view-local `@State` behind a
/// view-local `didLoad` guard, so ANY identity reset (drawer navigation
/// rebuilding the shell, an interrupted first load, memory-pressure teardown)
/// restarted the tabs from a blank spinner (client 2026-08-16, issue 6).
/// Static storage survives the view; `.task` restores it instantly on entry
/// and only refetches when `isStale` says the data has aged out — a silent
/// background refresh, never a blank-and-reload.
@MainActor
enum SearchSessionCache {
    static var topics: [TrendingTopic]?
    static var topicsFetchedAt: Date?

    /// News PAGE 1 only — deeper pages stay view-local, `newsCursor` here is
    /// page 1's continuation so restored state can page seamlessly.
    static var news: [Post]?
    static var newsCursor: String?
    static var newsFetchedAt: Date?

    /// Matches `ProfileCache.freshFor`: within it, cached content is served
    /// with no refetch at all; beyond it, it still paints instantly but a
    /// background refresh revalidates.
    static let freshFor: TimeInterval = 30

    static func isStale(_ fetchedAt: Date?) -> Bool {
        guard let fetchedAt else { return true }
        return Date().timeIntervalSince(fetchedAt) >= freshFor
    }

    /// Wipe on account switch / sign-out: the cached news posts carry the
    /// VIEWER's isLiked/isSaved flags, so they must not survive into another
    /// account's session (client 2026-08-18, issue 1).
    static func removeAll() {
        topics = nil
        topicsFetchedAt = nil
        news = nil
        newsCursor = nil
        newsFetchedAt = nil
    }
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
