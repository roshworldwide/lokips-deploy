import SwiftUI

struct SearchView: View {
    @Environment(\.feedStore) private var feedStore

    /// Before a search: Trending | News | Clips (Blank 65 — Clips replaced People).
    enum BrowseTab: String, CaseIterable {
        case trending = "Trending"
        case news = "News"
        case clips = "Clips"

        var icon: String {
            switch self {
            case .trending: return "chart.line.uptrend.xyaxis"
            case .news:     return "newspaper"
            case .clips:    return "NavVideos"
            }
        }

        /// Clips draws the lower nav bar's and sidebar's Clips icon from the
        /// asset catalog (Blank 70); the others are SF Symbols.
        var iconIsAsset: Bool { self == .clips }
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

    @State private var clips: [Post] = []
    @State private var clipsLoading = false
    /// The Clips section's next set, dealt in the background (with its tiles'
    /// first frames read) from the moment Search opens, so opening the
    /// section shows it at once instead of loading then.
    @State private var nextClips: [Post]?
    @State private var clipsDeal: Task<[Post]?, Never>?
    /// Bumped when a clip is opened from the grid: a set dealt before then
    /// may hold clips the player is about to show, so it's dropped and the
    /// server deals one without them.
    @State private var clipsRound = 0
    /// Clips opened from the grid: left out of the sets that follow.
    @State private var openedClipIds: Set<String> = []
    @State private var isSearching = false

    @State private var suggestions: SearchResults?
    @State private var suggestLoading = false

    @State private var searchSubmitted = false
    @State private var submittedQuery = ""

    @State private var recentSearches: [String] = RecentSearches.all
    @State private var searchTask: Task<Void, Never>?
    @State private var showVoiceSearch = false

    @FocusState private var searchFocused: Bool

    @State private var path = NavigationPath()

    private let searchService = SearchService()
    private let postService = PostService()

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                searchField
                if searchSubmitted {
                    SearchResultsPane(query: submittedQuery, path: $path)
                } else if !query.trimmingCharacters(in: .whitespaces).isEmpty {
                    suggestionsList
                } else if searchFocused && !recentSearches.isEmpty {
                    // Recent searches show while typing into an empty field
                    // (they lived under the People tab, which Clips replaced).
                    recentsList
                } else {
                    browseTabBar
                    Divider().overlay(Color.lokipsBorder)
                    browseContent
                }
            }
            .background(Color.lokipsBackground)
            .scrollDismissesKeyboard(.immediately)
            .onChange(of: path.count) { _, _ in searchFocused = false }
            .onChange(of: browseTab) { _, tab in
                if tab == .clips { Task { await showNewClips() } }
            }
            .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenDrawer)) { _ in
                searchFocused = false
            }
            .navigationTitle("Search")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    if searchSubmitted {
                        Button { exitResults() } label: {
                            Image(systemName: "chevron.backward").foregroundStyle(.lokipsInk)
                        }
                    } else {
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
                case .hashtag(let tag):    SearchResultsScreen(query: "#\(tag)", path: $path)
                }
            }
            .navigationDestination(for: MoreRoute.self) { route in
                MoreRouteView(route: route, path: $path)
            }
            .fullScreenCover(isPresented: $showVoiceSearch) {
                VoiceSearchOverlay(
                    onSubmit: { spoken in
                        showVoiceSearch = false
                        let t = spoken.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !t.isEmpty else { return }
                        query = t
                    },
                    onCancel: { showVoiceSearch = false }
                )
            }
            .task {
                // Every time Search comes into view — opened again, or back from
                // a clip — the Clips grid is dealt anew, without what was played.
                // On any other section the set is dealt now all the same, so
                // Clips is ready the moment it's opened.
                if browseTab == .clips {
                    Task { await showNewClips() }
                } else {
                    Task { await prepareNextClips() }
                }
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
                async let trendingRefresh: Void = refreshTrending()
                async let newsRefresh: Void = refreshNews()
                _ = await (trendingRefresh, newsRefresh)
            }
        }
    }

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

    private var browseTabBar: some View {
        HStack(spacing: 0) {
            ForEach(BrowseTab.allCases, id: \.self) { tab in
                let isSelected = browseTab == tab
                Button {
                    searchFocused = false
                    browseTab = tab
                } label: {
                    VStack(spacing: 0) {
                        HStack(spacing: 6) {
                            Group {
                                if tab.iconIsAsset {
                                    Image(tab.icon)
                                        .renderingMode(.template)
                                        .resizable()
                                        .frame(width: 16, height: 16)
                                } else {
                                    Image(systemName: tab.icon)
                                        .font(.system(size: 14))
                                }
                            }
                            .foregroundStyle(isSelected ? Color.lokipsBlue : Color.lokipsMuted)
                            // Decorative: the title names the tab (an asset
                            // icon would read out as "NavVideos").
                            .accessibilityHidden(true)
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
        case .clips:    clipsTab
        }
    }

    private var trendingTab: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                if let hero = trendingHero {
                    SearchHeroStack(cards: [hero]) { openCard($0) }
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
                        trendingRow(row)
                    }
                }
            }
        }
        .refreshable { await refreshTrending(force: true) }
    }

    private func trendingRow(_ row: TrendingRow) -> some View {
        let clean = row.hashtag.hasPrefix("#") ? String(row.hashtag.dropFirst()) : row.hashtag
        return VStack(spacing: 0) {
            Button { path.append(FeedTabView.Route.hashtag(clean)) } label: {
                VStack(alignment: .leading, spacing: 2) {
                    // The category comes from the server's categorizer; the
                    // `/trending/topics` fallback has none.
                    Text("\(row.rank) · \(row.category ?? "Trending")")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    Text("#\(clean)")
                        .font(LokipsFont.sans(17, .bold)).foregroundStyle(.lokipsInk)
                    Text(postsOnLokips(row.postCount))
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

    /// The admin's heroes → "More stories" (articles) → the #news posts, unchanged.
    private var newsTab: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                if !newsHeroes.isEmpty {
                    SearchHeroStack(cards: newsHeroes) { openCard($0) }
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

    /// Clips (Blank 65): an Instagram-style grid of at least 20 clips, random
    /// for now, the ones the viewer hasn't played first (the Clips stream's
    /// first page does both). A new set every time the tab is opened and every
    /// time Search comes back into view ("change when the user switches tabs or
    /// revisits the section"); a tap plays that clip in the Clips player.
    @ViewBuilder
    private var clipsTab: some View {
        if clipsLoading && clips.isEmpty {
            ProgressView().tint(.lokipsBlue).padding(40).frame(maxWidth: .infinity)
            Spacer()
        } else if clips.isEmpty {
            Text("Clips appear here as people post videos")
                .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
                .padding(.vertical, 48)
                .frame(maxWidth: .infinity)
            Spacer()
        } else {
            ScrollView {
                ClipsGrid(clips: clips) { post in
                    openedClipIds.insert(post.id)
                    // What's played from here on must stay out of the next
                    // set, so the one dealt ahead is stale.
                    nextClips = nil
                    clipsDeal = nil
                    clipsRound += 1
                    path.openClip(post)
                }
            }
            // Its own task, as the feed's: a pull's task is cancelled when the grid redraws.
            .refreshable { await Task { await showNewClips() }.value }
        }
    }

    /// A new set in the Clips section — on opening it, on coming back to
    /// Search, on a pull: the set dealt ahead, at once when it's ready
    /// (otherwise the section waits for it, keeping the old grid up), then
    /// the next one is dealt behind it. The section used to start loading
    /// only when it was opened, and then read every tile's first frame from
    /// the video, so it filled in tile by tile for seconds.
    private func showNewClips() async {
        if nextClips == nil {
            clipsLoading = true
            await prepareNextClips()
            clipsLoading = false
        }
        if let dealt = nextClips {
            nextClips = nil
            let unplayed = dealt.filter { !openedClipIds.contains($0.id) }
            clips = unplayed.isEmpty ? dealt : unplayed
        }
        await prepareNextClips()
    }

    /// Deals the section's next set unless one is ready, and starts reading
    /// its tiles' first frames. A call while a deal is on its way waits for
    /// that one instead of asking again.
    private func prepareNextClips() async {
        guard nextClips == nil else { return }
        let round = clipsRound
        let deal: Task<[Post]?, Never>
        if let running = clipsDeal {
            deal = running
        } else {
            let service = postService
            // No cursor: a new random session of the Clips stream each time.
            deal = Task { try? await service.feed(.forYou, limit: 21, contentType: "video").posts }
            clipsDeal = deal
        }
        let posts = await deal.value
        if clipsDeal == deal { clipsDeal = nil }
        guard round == clipsRound, let posts, nextClips == nil else { return }
        feedStore.cache(posts)
        let dealt = posts.filter { $0.mediaType == .video && $0.heroMediaURL != nil }
        nextClips = dealt
        let frames = dealt.compactMap(\.heroMediaURL)
        Task { await ClipFrames.shared.prefetch(frames) }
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
