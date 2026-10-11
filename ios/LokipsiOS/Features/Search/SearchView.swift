import SwiftUI

/// Search, drawn to the FrostGlass mock exactly (FrostSearch.swift): its
/// header, field, Trending | News | People tabs, cards, rows and lower nav bar.
struct SearchView: View {
    @Environment(\.feedStore) private var feedStore
    @Environment(\.inboxStore) private var inboxStore
    @Environment(\.notificationStore) private var notificationStore

    /// The lower nav bar's Home, Opinions and Messages and the header's bell
    /// (the FrostGlass mock draws both on Search), from MainTabView.
    var openHome: () -> Void = {}
    var openOpinions: () -> Void = {}
    var openMessages: () -> Void = {}
    var openNotifications: () -> Void = {}

    /// Before a search: Trending | News | People, as the mock (user,
    /// 2026-10-11 — People is back in the Clips tab's place from Blank 65).
    enum BrowseTab: String, CaseIterable {
        case trending = "Trending"
        case news = "News"
        case people = "People"
    }

    /// Search results: Posts | People | Tools | Clips (Blank 65).
    enum ResultTab: String, CaseIterable {
        case posts = "Posts"
        case people = "People"
        case tools = "Tools"
        case clips = "Clips"

        var analyticsName: String {
            switch self {
            case .posts:  return "posts"
            case .people: return "people"
            case .tools:  return "web_network"
            case .clips:  return "clips"
            }
        }
    }

    enum PostSortOption: String, CaseIterable {
        case top = "Top"
        case latest = "Latest"
    }

    @State private var query: String = ""
    @State private var browseTab: BrowseTab = .trending

    /// The admin's Trending hero (`GET /trending`) — nil shows none.
    @State private var trendingHero: HeroCard?
    @State private var topics: [TrendingRow] = []
    @State private var topicsLoading = false

    /// The admin's News heroes and "More stories" rows (`GET /news`), above
    /// the #news posts.
    @State private var newsHeroes: [HeroCard] = []
    @State private var newsFeatures: [HeroCard] = []
    @State private var news: [Post] = []
    @State private var newsCursor: String?
    @State private var newsLoading = false
    @State private var newsLoadingMore = false

    /// The People tab: accounts to follow (`/users/suggested`).
    @State private var people: [User] = []
    @State private var peopleLoading = false
    @State private var isSearching = false

    @State private var suggestions: SearchResults?
    @State private var suggestLoading = false

    @State private var searchSubmitted = false
    @State private var submittedQuery = ""

    @State private var recentSearches: [String] = RecentSearches.all
    @State private var searchTask: Task<Void, Never>?

    @FocusState private var searchFocused: Bool

    @State private var path = NavigationPath()

    private let searchService = SearchService()
    private let postService = PostService()
    private let userService = UserService()

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                FrostSearchHeader(
                    showsBack: searchSubmitted,
                    onBack: exitResults,
                    onAvatar: {
                        searchFocused = false
                        NotificationCenter.default.post(name: .lokipsOpenDrawer, object: nil)
                    },
                    unreadNotifications: notificationStore.unreadCount,
                    openNotifications: openNotifications
                )
                FrostSearchBar(
                    text: $query,
                    focus: $searchFocused,
                    isSearching: isSearching,
                    onSubmit: submitSearch,
                    onClear: clearQuery
                )
                .onChange(of: query) { _, _ in scheduleSearch() }
                if searchSubmitted {
                    SearchResultsPane(query: submittedQuery, path: $path)
                        .padding(.top, 12)
                } else if !query.trimmingCharacters(in: .whitespaces).isEmpty {
                    suggestionsList
                        .padding(.top, 12)
                } else if searchFocused && !recentSearches.isEmpty {
                    // Recent searches show while typing into an empty field.
                    recentsList
                        .padding(.top, 12)
                } else {
                    FrostTabBar(
                        tabs: BrowseTab.allCases.map { ($0, $0.rawValue) },
                        selection: browseTab
                    ) { tab in
                        searchFocused = false
                        browseTab = tab
                    }
                    browseContent
                }
            }
            .background(Color.lokipsBackground)
            // The whole page in every state, so the bar stays at the bottom.
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            // On Search's own page only: anything pushed (a post, a profile, a
            // hashtag's results, Clips) replaces the bar, as on Social. It
            // steps aside while the field has the keyboard.
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if !searchFocused {
                    LowerNavBar(
                        page: .search,
                        unreadMessages: inboxStore.totalUnread,
                        openHome: openHome,
                        openVideos: { path.append(MoreRoute.videos) },
                        openOpinions: openOpinions,
                        openMessages: openMessages
                    )
                }
            }
            .scrollDismissesKeyboard(.immediately)
            .onChange(of: path.count) { _, _ in searchFocused = false }
            .onChange(of: browseTab) { _, tab in
                if tab == .people { Task { await loadPeople() } }
            }
            .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenDrawer)) { _ in
                searchFocused = false
            }
            // The mock's own header stands in for the navigation bar here;
            // anything pushed brings its own back.
            .toolbar(.hidden, for: .navigationBar)
            .navigationTitle("Search")
            .navigationDestination(for: FeedTabView.Route.self) { route in
                switch route {
                case .post(let id):        PostDetailView(postId: id, path: $path)
                case .profile(let handle): ProfileView(username: handle, path: $path)
                case .hashtag(let tag):    SearchResultsScreen(query: "#\(tag)", path: $path)
                }
            }
            .navigationDestination(for: MoreRoute.self) { route in
                MoreRouteView(route: route, path: $path)
            }
            .task {
                await Analytics.shared.track(.searchPageOpened)
                if topics.isEmpty, let cached = SearchSessionCache.trending {
                    trendingHero = cached.hero
                    topics = cached.list
                }
                if newsHeroes.isEmpty, newsFeatures.isEmpty, let cached = SearchSessionCache.newsCards {
                    newsHeroes = cached.heroes
                    newsFeatures = cached.features
                }
                if news.isEmpty, let cached = SearchSessionCache.news {
                    feedStore.cache(cached)
                    news = cached
                    newsCursor = SearchSessionCache.newsCursor
                }
                if people.isEmpty, let cached = SearchSessionCache.people {
                    people = cached
                }
                if browseTab == .people { Task { await loadPeople() } }
                async let trendingRefresh: Void = refreshTrending()
                async let newsRefresh: Void = refreshNews()
                _ = await (trendingRefresh, newsRefresh)
            }
        }
    }

    @ViewBuilder
    private var browseContent: some View {
        switch browseTab {
        case .trending: trendingTab
        case .news:     newsTab
        case .people:   peopleTab
        }
    }

    private var trendingTab: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                if let hero = trendingHero {
                    HeroBand(cards: [hero]) { openCard($0) }
                }
                if topicsLoading && topics.isEmpty {
                    ProgressView().tint(.lokipsBlue).padding(40).frame(maxWidth: .infinity)
                } else if topics.isEmpty {
                    if trendingHero == nil {
                        VStack(spacing: 4) {
                            Text("No trending topics currently")
                                .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
                            Text("Trending topics appear as people post")
                                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        }
                        .padding(.vertical, 48)
                        .frame(maxWidth: .infinity)
                    }
                } else {
                    SearchSectionHeader(title: "Rising in India")
                    ForEach(topics, id: \.hashtag) { row in
                        SearchTrendRow(row: row) { openTrend(row) }
                    }
                }
            }
        }
        .refreshable { await refreshTrending(force: true) }
    }

    private func openTrend(_ row: TrendingRow) {
        let clean = row.hashtag.hasPrefix("#") ? String(row.hashtag.dropFirst()) : row.hashtag
        path.append(FeedTabView.Route.hashtag(clean))
    }

    /// The admin's heroes → "More stories" (articles) → the #news posts, unchanged.
    private var newsTab: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                if !newsHeroes.isEmpty {
                    HeroBand(cards: newsHeroes) { openCard($0) }
                }
                if !newsFeatures.isEmpty {
                    SearchSectionHeader(title: "More stories")
                    ForEach(newsFeatures) { card in
                        SearchFeatureRow(card: card) { openCard(card) }
                    }
                }
                if newsLoading && news.isEmpty {
                    ProgressView().tint(.lokipsBlue).padding(40).frame(maxWidth: .infinity)
                } else if news.isEmpty && newsHeroes.isEmpty && newsFeatures.isEmpty {
                    Text("No news right now")
                        .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
                        .padding(.vertical, 48)
                        .frame(maxWidth: .infinity)
                }
                ForEach(news) { post in
                    PostCardView(
                        postId: post.id,
                        onOpenDetail: { p in path.append(FeedTabView.Route.post(p.id)) },
                        onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
                        onOpenHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) }
                    )
                    .onAppear {
                        if post.id == news.last?.id { Task { await loadMoreNews() } }
                    }
                }
                if newsLoadingMore {
                    ProgressView().tint(.lokipsBlue).padding(16)
                }
            }
        }
        .refreshable { await refreshNews(force: true) }
    }

    /// A hero or "More stories" tap: a topic opens its hashtag feed; an article
    /// opens in-app, and only if it's http(s) — the server checks too, this is
    /// the second check.
    private func openCard(_ card: HeroCard) {
        if card.isArticle {
            if let url = card.safeArticleURL { InAppBrowser.present(url) }
        } else if let tag = card.topicTag {
            searchFocused = false
            path.append(FeedTabView.Route.hashtag(tag))
        }
    }

    /// People: accounts to follow, each with its Follow button; a name opens
    /// the profile. Typing searches everyone (the suggestions under the field).
    @ViewBuilder
    private var peopleTab: some View {
        if peopleLoading && people.isEmpty {
            ProgressView().tint(.lokipsBlue).padding(40).frame(maxWidth: .infinity)
            Spacer()
        } else if people.isEmpty {
            Text("Search for people to connect with")
                .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
                .padding(.vertical, 48)
                .frame(maxWidth: .infinity)
            Spacer()
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(people) { user in
                        PersonFollowRow(user: user) { path.append(FeedTabView.Route.profile(user.username)) }
                    }
                }
            }
            .refreshable { await loadPeople(force: true) }
        }
    }

    private func loadPeople(force: Bool = false) async {
        guard force || people.isEmpty || SearchSessionCache.isStale(SearchSessionCache.peopleFetchedAt) else { return }
        if people.isEmpty { peopleLoading = true }
        defer { peopleLoading = false }
        guard let fetched = try? await userService.suggested(limit: 20) else { return }
        ProfileCache.warm(fetched)
        people = fetched
        SearchSessionCache.people = fetched
        SearchSessionCache.peopleFetchedAt = Date()
    }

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

    private func refreshTrending(force: Bool = false) async {
        guard force || topics.isEmpty || SearchSessionCache.isStale(SearchSessionCache.trendingFetchedAt) else { return }
        if topics.isEmpty { topicsLoading = true }
        defer { topicsLoading = false }
        guard let fetched = try? await searchService.trending() else { return }
        trendingHero = fetched.hero
        topics = fetched.list
        SearchSessionCache.trending = fetched
        SearchSessionCache.trendingFetchedAt = Date()
    }

    private func refreshNews(force: Bool = false) async {
        guard force || news.isEmpty || SearchSessionCache.isStale(SearchSessionCache.newsFetchedAt) else { return }
        if news.isEmpty { newsLoading = true }
        defer { newsLoading = false }
        // The admin's cards load alongside the posts; either can fail alone.
        async let cards: Void = refreshNewsCards()
        if let page = try? await postService.newsPosts(limit: 20) {
            feedStore.cache(page.posts)
            news = page.posts
            newsCursor = page.nextCursor
            SearchSessionCache.news = page.posts
            SearchSessionCache.newsCursor = page.nextCursor
            SearchSessionCache.newsFetchedAt = Date()
        }
        await cards
    }

    private func refreshNewsCards() async {
        guard let cards = try? await searchService.newsCards() else { return }
        newsHeroes = cards.heroes
        newsFeatures = cards.features
        SearchSessionCache.newsCards = cards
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

    private func scheduleSearch() {
        searchTask?.cancel()
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else {
            isSearching = false
            suggestions = nil
            suggestLoading = false
            return
        }
        searchTask = Task {
            try? await Task.sleep(nanoseconds: 300_000_000)
            if Task.isCancelled { return }
            isSearching = true
            suggestLoading = true
            let sugg = try? await searchService.search(q, scope: .all, limit: 8)
            if Task.isCancelled { return }
            isSearching = false
            ProfileCache.warm(sugg?.users ?? [])
            suggestions = sugg
            suggestLoading = false
        }
    }

    private func submitSearch() {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return }
        searchFocused = false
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

    private func exitResults() {
        searchSubmitted = false
        submittedQuery = ""
    }

    private func clearQuery() {
        exitResults()
        searchTask?.cancel()
        searchTask = nil
        query = ""
        isSearching = false
        suggestions = nil
        suggestLoading = false
    }

}

#Preview {
    SearchView()
        .environment(\.feedStore, FeedStore())
}

@MainActor
enum SearchSessionCache {
    static var trending: SearchTrending?
    static var trendingFetchedAt: Date?

    static var newsCards: SearchNewsCards?
    static var news: [Post]?
    static var newsCursor: String?
    static var newsFetchedAt: Date?

    static var people: [User]?
    static var peopleFetchedAt: Date?

    static let freshFor: TimeInterval = 30

    static func isStale(_ fetchedAt: Date?) -> Bool {
        guard let fetchedAt else { return true }
        return Date().timeIntervalSince(fetchedAt) >= freshFor
    }

    static func removeAll() {
        trending = nil
        trendingFetchedAt = nil
        newsCards = nil
        news = nil
        newsCursor = nil
        newsFetchedAt = nil
        people = nil
        peopleFetchedAt = nil
    }
}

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
