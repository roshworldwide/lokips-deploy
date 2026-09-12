import SwiftUI
import CryptoKit
import PhotosUI
import UniformTypeIdentifiers
import ImageIO

/// Web Network marketplace — port of the web `Marketplace` page ("Web
/// Network" tab), kept in lock-step with Android's `ToolsListScreen`. Search
/// capsule (autocomplete + typewriter placeholder) · category filter from the
/// TAAFT taxonomy · grid heading + count · AI-insight search states · a 2-up
/// `AIToolCard` grid with cursor pagination.
struct ToolsListView: View {
    @Binding var path: NavigationPath
    /// When embedded in the home's "Web Network" tab, suppress its own nav
    /// title/toolbar so the feed's header (logo/bell) stays.
    var embedded: Bool = false

    @State private var tools: [Tool] = []
    @State private var query: String = ""
    @State private var category: String = ""
    @State private var isLoading = false
    @State private var isLoadingMore = false
    @State private var searchSubmitted = false
    @State private var insightTitle: String?
    @State private var insightContent: String?
    /// Structured category-aware insight (Insight → Guidance → Recommended → groups).
    @State private var aiInsight: AiInsightMeta?
    @State private var suggestions: [String] = []
    @State private var allSuggestions: [String] = []
    /// Cursor for the next page; nil once the full catalogue is loaded.
    @State private var nextCursor: String?
    @State private var loadTask: Task<Void, Never>?
    @State private var animatedPlaceholder = ""
    @State private var showVoiceSearch = false

    // MARK: Media analysis (MEDIA_ANALYSIS spec)
    //
    // An image or short video attached to the search gets the same
    // Insight / Guidance / Tools guide a text query does. `mediaState` owns
    // the whole lifecycle so the body has one switch to render.
    @State private var mediaItem: PhotosPickerItem?
    @State private var showMediaFileImporter = false
    @State private var mediaState: MediaSearchState = .idle
    /// The bytes of the last attachment, kept so "Try again" after a 502 can
    /// re-run analysis without another upload, and "Attach again" after the
    /// 24h expiry can re-upload the same file.
    @State private var lastMedia: (data: Data, ext: String, kind: MediaKind)?
    @State private var lastUpload: MediaUploadResponse?
    @State private var mediaTask: Task<Void, Never>?
    private let mediaService = WebNetworkMediaService()

    enum MediaSearchState: Equatable {
        case idle
        case uploading(MediaKind)
        case analyzing(MediaKind)
        case result(MediaAnalysisResult, MediaKind)
        case failed(message: String, status: Int?)
    }
    /// Set right before a PROGRAMMATIC `query` write (suggestion tap, voice
    /// transcript). SwiftUI's `.onChange(of:)` fires regardless of the source,
    /// so without this the assignment re-entered `onQueryChange`, re-opened the
    /// autocomplete dropdown and cleared `searchSubmitted` — cancelling the
    /// search that had just been submitted. Android is immune because
    /// `onQueryChange` is only wired to the text field's own onValueChange.
    @State private var suppressQueryChange = false
    /// Guards the `.task` initial load (issue 11): `.task` re-runs on EVERY
    /// re-appearance — including popping back from a pushed tool detail
    /// (NavigationStack sends the covered list onDisappear on push, onAppear
    /// on pop). Without this, that re-fire refetched the submitted search —
    /// spinner, AI insight and all — the moment the user hit back.
    @State private var hasLoadedOnce = false
    /// Cache key of the search currently on screen (issue 11) — lets a
    /// deliberate re-submit of the same query be treated as a refresh.
    @State private var displayedSearchKey = ""
    @FocusState private var searchFocused: Bool

    private let service = ToolService()

    /// Typewriter placeholder phrases (web Marketplace search animation).
    private let placeholderPhrases = [
        "i want to build a mobile app without coding",
        "i saw this video online, how can I make one?",
        "i want to convert my text to different audio types",
        "i want to create a website without coding",
        "i want to automate my social media posting",
    ]

    /// Filter list: 'All' + TAAFT flat taxonomy + 'Other' (web `AI_CATEGORIES`).
    private let categories: [String] = AI_CATEGORIES

    private var hasMore: Bool { nextCursor != nil }

    var body: some View {
        if embedded {
            mainContent
        } else {
            mainContent
                // "Web Network" everywhere — Android's ToolsTopBar, the web
                // tab and the drawer row all use it, and "Services" is a
                // different screen (Features/Services/ServicesView).
                .navigationTitle("Web Network")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button { path.append(MoreRoute.publishTool) } label: {
                            Image(systemName: "plus.app").foregroundStyle(.lokipsBlue)
                        }
                    }
                }
        }
    }

    private var mainContent: some View {
        VStack(spacing: 0) {
            searchField
            suggestionsDropdown
            categoryChips
            Divider().overlay(Color.lokipsBorder)
            content
        }
        .background(Color.lokipsBackground)
        .task {
            // Load once per view lifetime. @State (tools/insight/query)
            // survives a push-and-pop, so returning from a tool restores the
            // exact results the user left — no reload (issue 11a).
            guard !hasLoadedOnce else { return }
            hasLoadedOnce = true
            load()
        }
        // Pull-to-refresh deliberately bypasses the session cache: it calls
        // loadAsync directly, refetches, and overwrites the cached entry.
        .refreshable { await loadAsync() }
        // Real speech recognition, same overlay the Search tab uses — Android
        // and web both run a live recognizer here (this used to be a
        // "coming soon" toast).
        .fullScreenCover(isPresented: $showVoiceSearch) {
            VoiceSearchOverlay(
                onSubmit: { spoken in
                    showVoiceSearch = false
                    let t = spoken.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !t.isEmpty else { return }
                    setQueryAndSubmit(t)
                },
                onCancel: { showVoiceSearch = false }
            )
        }
        .onChange(of: mediaItem) { _, item in
            guard let item else { return }
            // Reset so the same asset can be picked again — onChange doesn't
            // fire for an identical selection.
            mediaItem = nil
            handlePicked(item)
        }
        // `.data` is deliberately in the list: some File Providers report a
        // perfectly good MP4 or PNG as a generic binary, and a strict filter
        // greys those rows out with no explanation. The extension check in
        // handlePickedFile is the real gate.
        .fileImporter(isPresented: $showMediaFileImporter,
                      allowedContentTypes: [.jpeg, .png, .webP, .mpeg4Movie, .quickTimeMovie, .movie, .image, .data]) { result in
            if case .success(let url) = result { handlePickedFile(url) }
        }
    }

    // MARK: - Search row

    private var searchField: some View {
        HStack(spacing: 6) {
            // Search capsule (search icon · field · clear · + upload · mic)
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
                ZStack(alignment: .leading) {
                    if query.isEmpty && !searchFocused {
                        Text(animatedPlaceholder.isEmpty ? "Search Web Network..." : animatedPlaceholder)
                            .foregroundStyle(.lokipsMuted).lineLimit(1).allowsHitTesting(false)
                    }
                    // Single-line on purpose: a vertical-axis field turns the
                    // return key into a newline and never fires onSubmit.
                    TextField("", text: $query)
                        .focused($searchFocused)
                        .textInputAutocapitalization(.never)
                        .submitLabel(.search)
                        .onChange(of: query) { old, new in onQueryChange(old: old, new: new) }
                        .onSubmit { submitSearch() }
                }
                if !query.isEmpty {
                    Button { query = ""; resetMedia() } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                    }.buttonStyle(.plain)
                }
                // Attach an image or video for analysis. One picker for the
                // photo library (images AND videos) and a Files entry for
                // anything saved elsewhere — the same file lands in the same
                // flow either way.
                Menu {
                    PhotosPicker(selection: $mediaItem, matching: .any(of: [.images, .videos]),
                                 photoLibrary: .shared()) {
                        Label("Photo or Video", systemImage: "photo.on.rectangle")
                    }
                    Button { showMediaFileImporter = true } label: { Label("Browse Files", systemImage: "folder") }
                } label: {
                    Image(systemName: "plus").font(.system(size: 17)).foregroundStyle(.lokipsInk)
                }
                .disabled(mediaInFlight)
                .accessibilityLabel("Attach an image or video")
                Button { showVoiceSearch = true } label: {
                    Image(systemName: "mic").font(.system(size: 16)).foregroundStyle(.lokipsInk)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Voice search")
            }
            .padding(.horizontal, 14).padding(.vertical, 11)
            .background(Color.lokipsHover).clipShape(Capsule())

            // Filter by category (web filter popup, "CATEGORIES" header).
            Menu {
                Section("CATEGORIES") {
                    ForEach(categories, id: \.self) { c in
                        Button { selectCategory(c == "All" ? "" : c) } label: {
                            if (category.isEmpty && c == "All") || category.caseInsensitiveCompare(c) == .orderedSame {
                                Label(c, systemImage: "checkmark")
                            } else { Text(c) }
                        }
                    }
                }
            } label: {
                Image(systemName: "line.3.horizontal.decrease")
                    .font(.system(size: 18))
                    .foregroundStyle(category.isEmpty ? Color.lokipsMuted : Color.lokipsBlue)
                    .frame(width: 40, height: 40)
            }

            // Manage (gear)
            Button { path.append(MoreRoute.manageProjects) } label: {
                Image(systemName: "gearshape.fill").font(.system(size: 16)).foregroundStyle(.white)
                    .frame(width: 40, height: 40).background(Color.lokipsBlue).clipShape(Circle())
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 8)
        .task { await runPlaceholderAnimation() }
    }

    /// Autocomplete suggestions dropdown (web `showSuggestions`) — bolds the
    /// matched substring.
    @ViewBuilder
    private var suggestionsDropdown: some View {
        if !suggestions.isEmpty && !query.isEmpty {
            VStack(spacing: 0) {
                ForEach(Array(suggestions.enumerated()), id: \.offset) { i, s in
                    if i > 0 { Divider().overlay(Color.lokipsBorder) }
                    Button { selectSuggestion(s) } label: {
                        HStack(spacing: 10) {
                            Image(systemName: "magnifyingglass")
                                .font(.system(size: 16)).foregroundStyle(.lokipsMuted)
                            Text(boldMatch(s, query))
                                .font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 16).padding(.vertical, 12)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
            .background(Color.lokipsBackground)
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
            .padding(.horizontal, 16)
        }
    }

    private var categoryChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(categories, id: \.self) { c in
                    let isSelected = (c == "All" && category.isEmpty)
                        || c.caseInsensitiveCompare(category) == .orderedSame
                    Button {
                        // Store the exact leaf value so tool.category equality holds.
                        selectCategory(c == "All" ? "" : c)
                    } label: {
                        Text(c)
                            .font(LokipsFont.sans(13, .semibold))
                            .lineLimit(1)
                            .padding(.horizontal, 14).padding(.vertical, 8)
                            .background(isSelected ? Color.lokipsBlue : Color.lokipsHover)
                            .foregroundStyle(isSelected ? Color.white : Color.lokipsInk)
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 8)
        }
    }

    // MARK: - Content states

    @ViewBuilder
    private var content: some View {
        let searching = !query.trimmingCharacters(in: .whitespaces).isEmpty && searchSubmitted
        if mediaState != .idle {
            mediaContent
        } else if isLoading && tools.isEmpty && !searching {
            ProgressView().padding(40).frame(maxWidth: .infinity)
            Spacer(minLength: 0)
        } else if searching {
            searchContent
        } else if tools.isEmpty {
            EmptyStateView(
                systemImage: "magnifyingglass",
                title: "No tools found",
                message: "Try adjusting your search terms or filters to find what you're looking for."
            )
            Spacer(minLength: 0)
        } else {
            gridHeading(
                title: category.isEmpty ? "All Tools" : "\(category) Tools",
                count: tools.count
            )
            browseGrid
        }
    }

    private func gridHeading(title: String, count: Int) -> some View {
        HStack(spacing: 6) {
            Text(title).font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
            Text("(\(count) \(count == 1 ? "tool" : "tools"))")
                .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
    }

    /// Browse grid with cursor pagination: trigger the next page when a card
    /// within ~6 of the end appears. `onAppear` fires per-card, so the trigger
    /// re-arms automatically after every appended page.
    private var browseGrid: some View {
        ScrollView {
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)],
                      alignment: .leading, spacing: 10) {
                ForEach(Array(tools.enumerated()), id: \.element.id) { idx, tool in
                    AIToolCard(
                        tool: tool,
                        onOpen: {
                            Task {
                                await Analytics.shared.track(.wnToolClicked, [
                                    "tool_id": .string(tool.id),
                                    "position": .int(idx),
                                    "source": .string(searchSubmitted ? "search" : "recommended"),
                                ])
                            }
                            path.append(MoreRoute.tool(tool.id))
                        },
                        onToggleLike: { Task { await toggleLike(tool) } }
                    )
                    .trackImpression(.wnToolImpression, id: tool.id, [
                        "tool_id": .string(tool.id),
                        "position": .int(idx),
                        "source": .string(searchSubmitted ? "search" : "recommended"),
                    ])
                    .onAppear {
                        if hasMore && idx >= tools.count - 6 { loadMore() }
                    }
                }
            }
            .padding(.horizontal, 12).padding(.vertical, 10)

            // Full-width loading footer while the next page loads.
            if isLoadingMore {
                ProgressView().padding(16).frame(maxWidth: .infinity)
            }
        }
    }

    /// Search-submitted body: loading held until the AI insight + guidance are
    /// generated, so tools never pop in before the text; then count + insight
    /// + results, all landing at once.
    @ViewBuilder
    private var searchContent: some View {
        if isLoading {
            searchLoadingState
        } else if tools.isEmpty {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Text("No results for \"\(query)\"")
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                        .padding(.horizontal, 16).padding(.vertical, 10)
                    if let content = insightContent {
                        AiInsightCard(title: insightTitle ?? "", content: content)
                    }
                    EmptyStateView(
                        systemImage: "magnifyingglass",
                        title: "No tools found",
                        message: "Try different keywords or browse all tools"
                    )
                }
            }
        } else {
            searchResults
        }
    }

    /// Search loading surface (issue 10): iterative sparkles + the loading
    /// line with the house shimmer, over three skeleton tool cards laid out
    /// like the real results grid.
    private var searchLoadingState: some View {
        ScrollView {
            VStack(spacing: 18) {
                VStack(spacing: 10) {
                    Image(systemName: "sparkles")
                        .font(.system(size: 30))
                        .foregroundStyle(.lokipsBlue)
                        .symbolEffect(.variableColor.iterative)
                    Text("Loading best Tools & generating Guidance for you")
                        .font(LokipsFont.sans(14, .semibold))
                        .foregroundStyle(.lokipsMuted)
                        .multilineTextAlignment(.center)
                        .shimmer()
                }
                .frame(maxWidth: .infinity)
                .padding(.top, 28)

                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)],
                          alignment: .leading, spacing: 10) {
                    ForEach(0..<3, id: \.self) { _ in ToolCardSkeleton() }
                }
            }
            .padding(.horizontal, 12).padding(.vertical, 10)
        }
        .scrollDisabled(true)
    }

    /// One scrollable surface: count line + insight cards, then either
    /// category-grouped sections (AI-planned workflow) or a flat grid.
    /// Order: AI Insight, Guidance, Recommended tools, then the tool cards
    /// from the Lokips database.
    private var searchResults: some View {
        let byId = Dictionary(tools.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        return ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text("\(tools.count) result\(tools.count != 1 ? "s" : "") for \"\(query)\"")
                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    .padding(.horizontal, 4)

                if let structured = aiInsight {
                    StructuredInsightBlock(insight: structured)

                    let (sections, rest) = groupSections(structured, byId: byId)
                    ForEach(Array(sections.enumerated()), id: \.offset) { _, section in
                        Text(section.0)
                            .font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk)
                            .padding(.horizontal, 4).padding(.vertical, 4)
                        resultsGrid(section.1)
                    }
                    if !rest.isEmpty {
                        Text("More results")
                            .font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk)
                            .padding(.horizontal, 4).padding(.vertical, 4)
                        resultsGrid(rest)
                    }
                } else {
                    if let content = insightContent {
                        AiInsightCard(title: insightTitle ?? "", content: content)
                    }
                    Text("🔧 Tools & Projects on Lokips")
                        .font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk)
                        .padding(.horizontal, 4)
                    resultsGrid(tools)
                }
            }
            .padding(.horizontal, 12).padding(.vertical, 10)
        }
    }

    /// Split search results into the AI-planned category sections (dedup by
    /// tool id, in section order) plus the ungrouped remainder.
    private func groupSections(
        _ structured: AiInsightMeta,
        byId: [String: Tool]
    ) -> ([(String, [Tool])], [Tool]) {
        var shown = Set<String>()
        var out: [(String, [Tool])] = []
        for section in structured.sections {
            let sectionTools = section.toolIds.compactMap { byId[$0] }.filter { shown.insert($0.id).inserted }
            if !sectionTools.isEmpty { out.append((section.category, sectionTools)) }
        }
        let rest = tools.filter { !shown.contains($0.id) }
        return (out, rest)
    }

    private func resultsGrid(_ items: [Tool]) -> some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)],
                  alignment: .leading, spacing: 10) {
            ForEach(items) { tool in
                AIToolCard(
                    tool: tool,
                    onOpen: { path.append(MoreRoute.tool(tool.id)) },
                    onToggleLike: { Task { await toggleLike(tool) } }
                )
            }
        }
    }

    // MARK: - Events (Android ToolsListViewModel parity)

    private func onQueryChange(old: String, new: String) {
        // A programmatic write already decided what the search state should be
        // (see `suppressQueryChange`) — don't let the echo undo it.
        if suppressQueryChange {
            suppressQueryChange = false
            return
        }
        // 100-word input limit — same contract as desktop; extra words are
        // dropped as typed/pasted. The backend truncates defensively too.
        let capped = Self.capWords(new)
        if capped != new {
            query = capped
            return   // onChange re-enters with the capped value
        }
        suggestions = Self.autocomplete(capped, in: allSuggestions)
        if capped.trimmingCharacters(in: .whitespaces).isEmpty {
            // Cleared — back to browse.
            searchSubmitted = false
            insightTitle = nil
            insightContent = nil
            aiInsight = nil
            load()
        } else if old != capped {
            // Typing invalidates a submitted search; back to browse until re-submitted.
            searchSubmitted = false
        }
    }

    private func submitSearch() {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return }
        // A media result owns the screen while present; a new text search
        // replaces it rather than rendering underneath it, unseen.
        if mediaState != .idle { resetMedia() }
        // query_len, never the query itself: the spec allows query_text only
        // once a hashed/redacted policy exists, and there isn't one.
        Task {
            await Analytics.shared.track(.wnSearchSubmitted, [
                "query_len": .int(q.count),
                "has_media": .string("none"),
            ])
        }
        suggestions = []
        let key = ToolSearchSessionCache.key(query: q, category: category)
        // Issue 11(b): a query searched earlier this session restores
        // instantly from the static cache — no network, no loading UI.
        // Deliberately RE-submitting the search already on screen is a
        // refresh and bypasses the cache (as does pull-to-refresh).
        let isResubmit = searchSubmitted && key == displayedSearchKey
        if !isResubmit, let hit = ToolSearchSessionCache.shared.entry(for: key) {
            loadTask?.cancel()
            searchSubmitted = true
            isLoading = false
            isLoadingMore = false
            tools = hit.tools
            nextCursor = hit.nextCursor
            insightTitle = hit.insightTitle
            insightContent = hit.insightContent
            aiInsight = hit.aiInsight
            displayedSearchKey = key
            allSuggestions = Self.buildSuggestions(from: hit.tools)
            // The insight and guidance re-render from cache exactly as they
            // would from the network; the events must reflect the screen,
            // not the transport.
            Task { await trackInsightEvents(queryId: Self.searchQueryId(query: q, category: category)) }
            return
        }
        searchSubmitted = true
        insightTitle = nil
        insightContent = nil
        aiInsight = nil
        load()
    }

    private func selectSuggestion(_ s: String) {
        setQueryAndSubmit(s)
    }

    /// Android's `setQueryAndSubmit`: write the query, drop the dropdown, run
    /// the search — as ONE state change the field's `.onChange` can't undo.
    private func setQueryAndSubmit(_ s: String) {
        // Only arm the guard when the write actually changes the value —
        // otherwise no `.onChange` fires and the flag would swallow the next
        // real keystroke.
        suppressQueryChange = s != query
        query = s
        suggestions = []
        // Dismiss the keyboard so a refocus can't re-open the dropdown.
        searchFocused = false
        submitSearch()
    }

    private func selectCategory(_ c: String) {
        category = c
        if mediaState != .idle { resetMedia() }
        searchSubmitted = false
        insightContent = nil
        aiInsight = nil
        load()
    }

    // MARK: - Data

    private func load() {
        // A fresh load resets pagination — cancel any in-flight fetch too.
        loadTask?.cancel()
        loadTask = Task { await loadAsync() }
    }

    private func loadAsync() async {
        // A SUBMITTED SEARCH always shows the loading state, even when the
        // browse list is already populated — the whole surface waits and lands
        // at once (tools never appear before the AI insight).
        let submitted = searchSubmitted
        isLoading = submitted || tools.isEmpty
        isLoadingMore = false
        let queryParam = submitted ? query.trimmingCharacters(in: .whitespaces) : nil
        do {
            let result = try await service.listPage(
                query: (queryParam?.isEmpty == false) ? queryParam : nil,
                category: category.isEmpty ? nil : category
            )
            if Task.isCancelled { return }
            tools = result.tools
            nextCursor = result.nextCursor
            if submitted {
                if let a = result.searchMeta?.answer {
                    // Prefer the server's LLM-written answer when the backend
                    // has the LLM layer enabled; else the rich local template.
                    insightTitle = a.title ?? "Best matches for “\(queryParam ?? "")”"
                    insightContent = a.content
                } else {
                    let insight = Self.buildSearchInsight(
                        query: queryParam ?? "",
                        tools: result.tools,
                        correctedQuery: result.searchMeta?.correctedQuery
                    )
                    insightTitle = insight.0
                    insightContent = insight.1
                }
                aiInsight = result.searchMeta?.aiInsight
            // wn_insight_shown / wn_guidance_shown: fired where the content
            // actually lands, so an empty result set doesn't report an insight
            // that never rendered.
            await trackInsightEvents(queryId: Self.searchQueryId(query: queryParam ?? "", category: category))
                // Remember this search for the session so re-entering the
                // same query later restores instantly (issue 11b). Also runs
                // on pull-to-refresh, overwriting the stale entry.
                if let q = queryParam, !q.isEmpty {
                    let key = ToolSearchSessionCache.key(query: q, category: category)
                    displayedSearchKey = key
                    ToolSearchSessionCache.shared.store(currentSearchSnapshot(), for: key)
                }
            }
            allSuggestions = Self.buildSuggestions(from: result.tools)
        } catch {
            // best-effort — keep whatever is on screen
        }
        if !Task.isCancelled { isLoading = false }
    }

    /// Fetch and append the next page. No-op while a load is in flight or at the end.
    private func loadMore() {
        guard !isLoading, !isLoadingMore, let cursor = nextCursor, !searchSubmitted else { return }
        isLoadingMore = true
        Task {
            defer { isLoadingMore = false }
            do {
                let result = try await service.listPage(
                    query: nil,
                    category: category.isEmpty ? nil : category,
                    cursor: cursor
                )
                // Dedupe by id in case a tool shifted pages between requests.
                let existing = Set(tools.map(\.id))
                tools += result.tools.filter { !existing.contains($0.id) }
                nextCursor = result.nextCursor
                allSuggestions = Self.buildSuggestions(from: tools)
            } catch {
                // best-effort
            }
        }
    }

    /// Optimistic like toggle for a tool card.
    private func toggleLike(_ tool: Tool) async {
        guard let idx = tools.firstIndex(where: { $0.id == tool.id }) else { return }
        let next = !tools[idx].isLiked
        tools[idx].isLiked = next
        tools[idx].likes += next ? 1 : -1
        do {
            if next { try await service.like(tool.id) } else { try await service.unlike(tool.id) }
        } catch {
            if let i = tools.firstIndex(where: { $0.id == tool.id }) {
                tools[i].isLiked = !next
                tools[i].likes += next ? -1 : 1
            }
        }
        // Keep the cached copy of this search in step with the like state.
        if searchSubmitted && !displayedSearchKey.isEmpty {
            ToolSearchSessionCache.shared.store(currentSearchSnapshot(), for: displayedSearchKey)
        }
    }

    /// Everything needed to restore the current search surface later.
    private func currentSearchSnapshot() -> CachedToolSearch {
        CachedToolSearch(tools: tools, nextCursor: nextCursor,
                         insightTitle: insightTitle, insightContent: insightContent,
                         aiInsight: aiInsight)
    }

    private func comingSoon(_ feature: String) {
        ToastCenter.shared.show("\(feature) is coming soon", systemImage: "sparkles", tint: .lokipsBlue)
    }

    // MARK: - Media analysis

    private var mediaInFlight: Bool {
        if case .uploading = mediaState { return true }
        if case .analyzing = mediaState { return true }
        return false
    }

    @ViewBuilder
    private var mediaContent: some View {
        switch mediaState {
        case .idle:
            EmptyView()
        case .uploading(let kind):
            MediaAnalysisProgressView(stage: .uploading, kind: kind)
            Spacer(minLength: 0)
        case .analyzing(let kind):
            MediaAnalysisProgressView(stage: .analyzing, kind: kind)
            Spacer(minLength: 0)
        case .result(let result, let kind):
            MediaAnalysisResultView(result: result, kind: kind, path: $path)
        case .failed(let message, let status):
            MediaAnalysisErrorView(
                message: message,
                status: status,
                onRetry: { retryAnalysis() },
                onReattach: { resetMedia() },
                onUpgrade: { path.append(MoreRoute.premium) }
            )
            Spacer(minLength: 0)
        }
    }

    private func resetMedia() {
        mediaTask?.cancel()
        mediaTask = nil
        mediaState = .idle
        lastMedia = nil
        lastUpload = nil
    }

    /// Photo-library pick. The item's content types tell us what it really
    /// is; the picker vends HEIC photos and HEVC .mov clips by default on a
    /// modern iPhone, and the server accepts neither HEIC nor anything but
    /// mp4/mov — so images are normalised and videos are checked by extension.
    private func handlePicked(_ item: PhotosPickerItem) {
        let types = item.supportedContentTypes
        let isVideo = types.contains { $0.conforms(to: .movie) }
        let kind: MediaKind = isVideo ? .video : .image
        mediaState = .uploading(kind)
        mediaTask?.cancel()
        mediaTask = Task {
            if isVideo {
                // File-backed: a library clip can be gigabytes, and loading
                // it as Data just to reject it at 25 MB is how the app gets
                // killed for memory. Copy to a temp file, stat, then read.
                guard let picked = try? await item.loadTransferable(type: PickedVideoFile.self) else {
                    mediaState = .failed(message: "Couldn't read that video. Try saving it to Files first, then attach it.", status: nil)
                    return
                }
                defer { try? FileManager.default.removeItem(at: picked.url) }
                let ext = picked.url.pathExtension.lowercased()
                let size = (try? picked.url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
                if case .rejected(let message) = MediaGate.check(ext: ext, byteCount: size) {
                    mediaState = .failed(message: message, status: nil)
                    return
                }
                guard let data = await Task.detached(priority: .userInitiated, operation: { [url = picked.url] () -> Data? in
                    try? Data(contentsOf: url)
                }).value else {
                    mediaState = .failed(message: "Couldn't read that video. Try saving it to Files first, then attach it.", status: nil)
                    return
                }
                await startAnalysis(data: data, ext: ext, kind: .video)
                return
            }
            guard let raw = try? await item.loadTransferable(type: Data.self) else {
                mediaState = .failed(message: "Couldn't read that file. Try saving it to Files first, then attach it.", status: nil)
                return
            }
            // A HEIC photo becomes a JPEG; jpg/png/webp pass through as-is
            // so the server sees the original bytes.
            let ut = types.first { $0.conforms(to: .image) }
            let native = ut?.preferredFilenameExtension?.lowercased() ?? ""
            if MediaGate.imageExtensions.contains(native) {
                await startAnalysis(data: raw, ext: native, kind: .image)
            } else if let jpeg = await Task.detached(priority: .userInitiated, operation: { [raw] in
                Self.jpegData(from: raw)
            }).value {
                await startAnalysis(data: jpeg, ext: "jpg", kind: .image)
            } else {
                mediaState = .failed(message: MediaGate.unsupportedMessage, status: nil)
            }
        }
    }

    /// Files-app pick. Size is checked from the URL before anything is read
    /// into memory — the picker accepts almost anything, and pulling a
    /// multi-gigabyte file in to then reject it is how this turns into a crash.
    private func handlePickedFile(_ url: URL) {
        let secured = url.startAccessingSecurityScopedResource()
        let ext = url.pathExtension.lowercased()
        let declared = (try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
        // Gate on extension + declared size first: a wrong pick gets the
        // server's exact message without a read.
        if case .rejected(let message) = MediaGate.check(ext: ext, byteCount: declared) {
            if secured { url.stopAccessingSecurityScopedResource() }
            mediaState = .failed(message: message, status: nil)
            return
        }
        let kind: MediaKind = MediaGate.videoExtensions.contains(ext) ? .video : .image
        mediaState = .uploading(kind)
        mediaTask?.cancel()
        mediaTask = Task {
            defer { if secured { url.stopAccessingSecurityScopedResource() } }
            // Off the main actor: a File Provider (iCloud, Drive) downloads
            // synchronously inside Data(contentsOf:).
            guard let data = await Task.detached(priority: .userInitiated, operation: { () -> Data? in
                try? Data(contentsOf: url)
            }).value else {
                mediaState = .failed(message: "Couldn't read that file. Try saving it to Files first, then attach it.", status: nil)
                return
            }
            await startAnalysis(data: data, ext: ext, kind: kind)
        }
    }

    /// Gate → upload → analyze. Every user-visible message on the failure
    /// path is either the client gate's (which mirrors the server's wording)
    /// or the server's own, verbatim.
    private func startAnalysis(data: Data, ext: String, kind: MediaKind) async {
        switch MediaGate.check(ext: ext, byteCount: data.count) {
        case .rejected(let message):
            mediaState = .failed(message: message, status: nil)
            return
        case .ok:
            break
        }
        lastMedia = (data, ext, kind)
        lastUpload = nil
        mediaState = .uploading(kind)

        // The spec's has_media distinguishes a media search from a text one;
        // query_len is the optional question, or 0.
        let question = query.trimmingCharacters(in: .whitespaces)
        await Analytics.shared.track(.wnSearchSubmitted, [
            "query_len": .int(question.count),
            "has_media": .string(kind.rawValue),
        ])

        do {
            let upload = try await mediaService.upload(
                data: data,
                filename: "media.\(ext)",
                mime: MediaGate.mime(forExt: ext)
            )
            guard !Task.isCancelled else { return }
            lastUpload = upload
            await analyze(upload: upload, kind: kind, question: question)
        } catch {
            guard !Task.isCancelled else { return }
            mediaState = .failed(message: Self.mediaMessage(for: error), status: Self.status(of: error))
        }
    }

    private func analyze(upload: MediaUploadResponse, kind: MediaKind, question: String) async {
        mediaState = .analyzing(kind)
        do {
            let result = try await mediaService.analyze(
                mediaUrl: upload.mediaUrl, kind: kind, userQuery: question.isEmpty ? nil : question
            )
            guard !Task.isCancelled else { return }
            mediaState = .result(result, kind)
            // Same events, same guards as the text path: fire only for what
            // actually rendered. query_id is the upload's own id — stable,
            // joinable across the two events, and carries no query text.
            let queryId = Self.mediaQueryId(upload.mediaUrl)
            if !result.aiInsight.isEmpty {
                await Analytics.shared.track(.wnInsightShown, [
                    "query_id": .string(queryId),
                    "category_count": .int(Set(result.guidance.map(\.category).filter { !$0.isEmpty }).count),
                ])
            }
            if !result.guidance.isEmpty {
                await Analytics.shared.track(.wnGuidanceShown, [
                    "query_id": .string(queryId),
                    "step_count": .int(min(result.guidance.count, 8)),
                ])
            }
        } catch {
            guard !Task.isCancelled else { return }
            mediaState = .failed(message: Self.mediaMessage(for: error), status: Self.status(of: error))
        }
    }

    /// "Try again" after a failed analysis. A still-valid upload is reused
    /// (a failed analysis doesn't cost a slot server-side, and re-uploading
    /// would only add time); an expired one is re-uploaded from the kept
    /// bytes.
    private func retryAnalysis() {
        guard let media = lastMedia else { resetMedia(); return }
        mediaTask?.cancel()
        mediaTask = Task {
            let question = query.trimmingCharacters(in: .whitespaces)
            if let upload = lastUpload, Int64(Date().timeIntervalSince1970 * 1000) < upload.expiresAt {
                await analyze(upload: upload, kind: media.kind, question: question)
            } else {
                await startAnalysis(data: media.data, ext: media.ext, kind: media.kind)
            }
        }
    }

    /// The message to show. Server messages come through `APIError` verbatim
    /// for 400 / 403 / 502; a rate limit and a transport failure get the
    /// app's usual wording.
    private static func mediaMessage(for error: Error) -> String {
        if let api = error as? APIError {
            switch api {
            case .validation(let fields):
                return fields.first?.message ?? "Analysis failed. Try again in a moment."
            case .forbidden(let message, _):
                return message
            case .server(_, let message, _):
                return message
            default:
                return api.errorDescription ?? "Analysis failed. Try again in a moment."
            }
        }
        return "Analysis failed. Try again in a moment."
    }

    private static func status(of error: Error) -> Int? {
        guard let api = error as? APIError else { return nil }
        switch api {
        case .validation:                 return 400
        case .forbidden:                  return 403
        case .rateLimited:                return 429
        case .server(let code, _, _):     return code
        default:                          return nil
        }
    }

    /// Fire wn_insight_shown / wn_guidance_shown for whatever is on screen.
    /// Shared by the network path and the session-cache path so the two
    /// can't drift — the cache path used to skip both.
    private func trackInsightEvents(queryId: String) async {
        if insightContent?.isEmpty == false {
            await Analytics.shared.track(.wnInsightShown, [
                "query_id": .string(queryId),
                "category_count": .int(aiInsight?.sections.count ?? 0),
            ])
        }
        if let steps = aiInsight?.guidance, !steps.isEmpty {
            await Analytics.shared.track(.wnGuidanceShown, [
                "query_id": .string(queryId),
                "step_count": .int(steps.count),
            ])
        }
    }

    /// A stable id for a text search that carries no query text.
    ///
    /// This used to be the session-cache key, which is the lowercased query
    /// itself plus the category — the comment beside it claimed a hash, and
    /// it wasn't. The tracking spec forbids shipping the raw query without a
    /// redaction policy, so it is hashed here; the same input still yields
    /// the same id, which is all joinability needs.
    private static func searchQueryId(query: String, category: String) -> String {
        let key = ToolSearchSessionCache.key(query: query, category: category)
        let digest = SHA256.hash(data: Data(key.utf8))
        return "q:" + digest.prefix(8).map { String(format: "%02x", $0) }.joined()
    }

    /// The object name from the storage URL (`wn_ab12_c3d4.mp4`), which the
    /// server minted and which identifies this analysis without carrying any
    /// user text.
    private static func mediaQueryId(_ mediaUrl: String) -> String {
        "media:" + (mediaUrl.split(separator: "/").last.map(String.init) ?? mediaUrl)
    }

    /// HEIC/HEIF → JPEG. ImageIO can decode HEIC everywhere but the server
    /// only accepts jpg/jpeg/png/webp. `nonisolated` so it can run off the
    /// main actor from a detached task.
    nonisolated private static func jpegData(from data: Data) -> Data? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil),
              CGImageSourceGetCount(src) > 0 else { return nil }
        let out = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImageFromSource(dest, src, 0,
            [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
        guard CGImageDestinationFinalize(dest) else { return nil }
        return out as Data
    }

    /// Typewriter effect: type a phrase, hold, delete, advance — like the web.
    private func runPlaceholderAnimation() async {
        var phraseIdx = 0, charIdx = 0, deleting = false
        while !Task.isCancelled {
            guard query.isEmpty && !searchFocused else {
                animatedPlaceholder = ""
                try? await Task.sleep(nanoseconds: 250_000_000)
                continue
            }
            let phrase = Array(placeholderPhrases[phraseIdx])
            if !deleting {
                if charIdx < phrase.count {
                    charIdx += 1
                    animatedPlaceholder = String(phrase.prefix(charIdx))
                    try? await Task.sleep(nanoseconds: 60_000_000)
                } else {
                    try? await Task.sleep(nanoseconds: 2_000_000_000)
                    deleting = true
                }
            } else {
                if charIdx > 0 {
                    charIdx -= 1
                    animatedPlaceholder = String(phrase.prefix(charIdx))
                    try? await Task.sleep(nanoseconds: 30_000_000)
                } else {
                    deleting = false
                    phraseIdx = (phraseIdx + 1) % placeholderPhrases.count
                }
            }
        }
    }

    // MARK: - Search helpers (ported from web via Android)

    /// Bold the matched substring of `suggestion` against `query` (web autocomplete).
    private func boldMatch(_ suggestion: String, _ query: String) -> AttributedString {
        var attr = AttributedString(suggestion)
        if let range = attr.range(of: query, options: [.caseInsensitive]) {
            attr[range].font = LokipsFont.sans(14, .bold)
        }
        return attr
    }

    /// 100-word input cap; keeps whitespace as typed, drops extra words.
    static func capWords(_ text: String, max: Int = 100) -> String {
        var count = 0
        var out = ""
        var i = text.startIndex
        while i < text.endIndex {
            let ch = text[i]
            if ch.isWhitespace || ch.isNewline {
                out.append(ch)
                i = text.index(after: i)
                continue
            }
            if count >= max { break }
            while i < text.endIndex && !(text[i].isWhitespace || text[i].isNewline) {
                out.append(text[i])
                i = text.index(after: i)
            }
            count += 1
        }
        return out
    }

    /// Web `buildSuggestionsList` — tool names/categories/tags + common searches.
    static func buildSuggestions(from tools: [Tool]) -> [String] {
        var seen = Set<String>()
        var out: [String] = []
        func add(_ s: String) {
            let t = s.trimmingCharacters(in: .whitespaces)
            guard !t.isEmpty, seen.insert(t).inserted else { return }
            out.append(t)
        }
        for t in tools {
            add(t.name)
            if let c = t.category { add(c) }
            t.tags.forEach { add($0) }
        }
        COMMON_SEARCHES.forEach { add($0) }
        return out
    }

    /// Web `getAutocompleteSuggestions` — startsWith first, then contains, max 8.
    static func autocomplete(_ query: String, in all: [String]) -> [String] {
        let lower = query.lowercased().trimmingCharacters(in: .whitespaces)
        guard !lower.isEmpty else { return [] }
        let startsWith = all.filter { $0.lowercased().hasPrefix(lower) }
        let contains = all.filter { $0.lowercased().contains(lower) && !$0.lowercased().hasPrefix(lower) }
        return Array((startsWith + contains).prefix(8))
    }

    // MARK: - Local insight template (web `buildSearchInsight`)

    private static func shortTagline(_ tagline: String?, max: Int = 70) -> String {
        var t = (tagline ?? "").trimmingCharacters(in: .whitespaces)
        while t.hasSuffix(".") || t.hasSuffix(" ") { t.removeLast() }
        if t.isEmpty || t.count <= max { return t }
        let cut = String(t.prefix(max))
        if let lastSpace = cut.range(of: " ", options: .backwards),
           cut.distance(from: cut.startIndex, to: lastSpace.lowerBound) > 40 {
            return String(cut[..<lastSpace.lowerBound]) + "…"
        }
        return cut + "…"
    }

    /// Lowercase the first char for mid-sentence mentions — but leave acronyms ("AI …") alone.
    private static func lcFirst(_ s: String) -> String {
        guard s.count >= 2 else { return s }
        let first = s[s.startIndex], second = s[s.index(after: s.startIndex)]
        guard first.isUppercase && second.isLowercase else { return s }
        return first.lowercased() + s.dropFirst()
    }

    private static func priceTag(_ t: Tool) -> String {
        if t.priceInr == 0 { return "free" }
        let fmt = NumberFormatter()
        fmt.numberStyle = .decimal
        return "₹" + (fmt.string(from: NSNumber(value: t.priceInr)) ?? "\(t.priceInr)")
    }

    /// The search "answer" shown above results — built from the actual result
    /// data like an expert reply (web parity with `buildSearchInsight` in
    /// src/lib/aiInsights.ts): top pick + why, comparisons, pricing, refine tip.
    /// The server's LLM-written `searchMeta.answer` supersedes it when enabled.
    static func buildSearchInsight(query: String, tools: [Tool], correctedQuery: String?) -> (String, String) {
        let q = query.trimmingCharacters(in: .whitespaces)
        var lines: [String] = []
        if let corrected = correctedQuery,
           !corrected.trimmingCharacters(in: .whitespaces).isEmpty,
           corrected.caseInsensitiveCompare(q) != .orderedSame {
            lines.append("Showing results for “\(corrected)” (corrected from “\(q)”).")
        }

        // Empty state: be genuinely helpful, not a dead end.
        if tools.isEmpty {
            lines.append(
                "I couldn't find a match for “\(q)” in the Lokips catalogue. That usually means the " +
                "wording is more specific than the listings — tools here are described by what they do " +
                "(“image generation”, “resume builder”, “grammar checker”) rather than " +
                "by brand names or long phrases."
            )
            lines.append(
                "Three things worth trying: search a broader term (“image” instead of a product name), " +
                "describe the goal in one or two words (“write faster” → “writing”), or open " +
                "the category filter and browse — the right tool is often filed under a name you haven't tried yet."
            )
            lines.append(
                "And if it genuinely isn't here, you've found a gap in the catalogue — publishing your own " +
                "tool on Lokips takes only a couple of minutes."
            )
            return ("No matches for “\(q)”", lines.joined(separator: "\n\n"))
        }

        let byLikes = tools.sorted { $0.likes > $1.likes }
        let top = byLikes[0]
        let freeCount = tools.filter { $0.priceInr == 0 }.count
        let topCats: [(key: String, value: Int)] = {
            var counts: [String: Int] = [:]
            for t in tools {
                if let c = t.category?.trimmingCharacters(in: .whitespaces), !c.isEmpty {
                    counts[c, default: 0] += 1
                }
            }
            return Array(counts.sorted { $0.value > $1.value }.prefix(3))
        }()

        // Single result: a direct, complete answer.
        if tools.count == 1 {
            let tag = shortTagline(top.tagline, max: 120)
            let likesPart = top.likes > 0
                ? " and has \(top.likes) \(top.likes == 1 ? "like" : "likes") from the community" : ""
            lines.append(
                "\(top.name) is the match for “\(q)”" +
                (tag.isEmpty ? "" : " — \(lcFirst(tag))") +
                ". It's \(priceTag(top))\(likesPart)."
            )
            let firstWord = q.split(separator: " ").first.map(String.init) ?? q
            lines.append(
                "Only one result usually means the query is quite specific. If this isn't quite it, try a broader " +
                "term — e.g. just “\(firstWord)” — or browse the " +
                "\(top.category ?? "same") category for close neighbours."
            )
            return ("Best match for “\(q)”", lines.joined(separator: "\n\n"))
        }

        // Multiple results: opener, top pick + why, comparisons, pricing, refine tip.
        let catPhrase: String
        if topCats.count >= 2 {
            catPhrase = ", mostly across " + topCats.map { "\($0.key) (\($0.value))" }.joined(separator: ", ")
        } else if topCats.count == 1 {
            catPhrase = " in \(topCats[0].key)"
        } else {
            catPhrase = ""
        }
        lines.append(
            "Good news — \(tools.count) tools on Lokips can help with “\(q)”\(catPhrase). " +
            "Here's how I'd choose between them."
        )

        let why = top.likes > 0
            ? "it's the community favourite for this, with \(top.likes) \(top.likes == 1 ? "like" : "likes")"
            : "it's the closest match to what you asked for"
        let topTag = shortTagline(top.tagline, max: 90)
        lines.append(
            "Start with \(top.name) — \(why)" +
            (topTag.isEmpty ? "" : ". \(topTag)") +
            ". It's \(priceTag(top))."
        )

        let alts = Array(byLikes.dropFirst().prefix(3))
        if !alts.isEmpty {
            let altClauses = alts.map { t -> String in
                let tag = shortTagline(t.tagline, max: 55)
                return t.name + (tag.isEmpty ? "" : " (\(lcFirst(tag)))")
            }.joined(separator: "; ")
            lines.append(
                "Worth comparing before you commit: \(altClauses). Open two or three side by side — " +
                "the taglines and screenshots make the differences obvious in under a minute."
            )
        }

        if freeCount == tools.count {
            lines.append("Every result here is free to use, so you can try a few without spending anything.")
        } else if freeCount > 0 {
            lines.append(
                "\(freeCount) of the \(tools.count) are free — starting with a free one is the fastest way to " +
                "check this category actually solves your problem before paying for a premium option."
            )
        }

        let biggestCat = topCats.first?.key
        let catSuffix = biggestCat != nil ? " — \(biggestCat!) is the biggest group in these results" : ""
        let mentionsFree = q.range(of: "\\bfree\\b", options: [.regularExpression, .caseInsensitive]) != nil
        let canSuggestFree = !mentionsFree && freeCount >= 1 && freeCount < tools.count
        lines.append(
            canSuggestFree
                ? "Not quite what you meant? Try “free \(q)” to see only free options, or use the category filter\(catSuffix)."
                : "Not quite what you meant? Add a word about your goal to narrow things down, or use the category filter\(catSuffix)."
        )

        return ("Best matches for “\(q)”", lines.joined(separator: "\n\n"))
    }

    private static let COMMON_SEARCHES = [
        "Text to Speech", "Speech to Text", "Image Generation", "Image Editing", "Video Editing",
        "Code Generation", "Chatbot", "Translation", "NLP", "Computer Vision", "Data Analysis",
        "Machine Learning", "Deep Learning", "Voice Clone", "Remove Background", "Logo Design",
        "Resume Builder", "Email Writer", "SEO Tools", "PDF Tools", "Presentation Maker",
        "Music Generation", "Face Detection", "Object Detection", "Summarizer", "Grammar Checker",
        "Web Scraper", "API Builder", "Database Tools", "Security Scanner", "3D Modeling",
        "Game Development", "Mobile App Builder", "Automation", "Blockchain Tools", "Cloud Computing",
        "DevOps", "UI/UX Design", "Graphic Design", "Audio Editor", "Subtitle Generator", "OCR Scanner",
        "AI Assistant", "Fine Tuning", "Model Training", "Vector Database", "Knowledge Base",
        "Document Processing", "Spreadsheet AI",
    ]
}

// MARK: - Session search cache (issue 11)

/// One remembered search: everything needed to restore the results surface
/// (tools + cursor + AI insight/guidance) without a network call.
struct CachedToolSearch {
    let tools: [Tool]
    let nextCursor: String?
    let insightTitle: String?
    let insightContent: String?
    let aiInsight: AiInsightMeta?
}

/// Static, session-lived LRU of the last few searches. Survives the view
/// being torn down entirely (unlike `@State`), so a searched state can always
/// come back instantly — pop-back, tab switches, re-typed queries. Explicit
/// refreshes (pull-to-refresh, re-submitting the on-screen query) bypass it
/// and overwrite the entry with fresh data.
@MainActor
final class ToolSearchSessionCache {
    static let shared = ToolSearchSessionCache()

    /// Keep only the most recent searches — a session cache, not a store.
    private let capacity = 8
    private var entries: [String: CachedToolSearch] = [:]
    /// LRU order, most recently used LAST.
    private var order: [String] = []

    /// Normalized key: lowercased, whitespace-collapsed query + category.
    static func key(query: String, category: String) -> String {
        let q = query.lowercased()
            .split(whereSeparator: { $0.isWhitespace })
            .joined(separator: " ")
        return q + "|" + category.lowercased()
    }

    func entry(for key: String) -> CachedToolSearch? {
        guard let e = entries[key] else { return nil }
        touch(key)
        return e
    }

    func store(_ entry: CachedToolSearch, for key: String) {
        entries[key] = entry
        touch(key)
        while order.count > capacity, let oldest = order.first {
            order.removeFirst()
            entries.removeValue(forKey: oldest)
        }
    }

    private func touch(_ key: String) {
        order.removeAll { $0 == key }
        order.append(key)
    }

    /// Wipe on account switch / sign-out: cached tools/people carry the
    /// VIEWER's saved/follow state, so no entry may survive into another
    /// account's session (client 2026-08-18, issue 1).
    func removeAll() {
        entries.removeAll()
        order.removeAll()
    }
}

// MARK: - Search loading skeleton (issue 10)

/// Skeleton placeholder matching `AIToolCard`'s blocks — header row, 16:9
/// hero, name + tagline lines — in the same tone/shimmer as `PostCardSkeleton`.
private struct ToolCardSkeleton: View {
    private let base = Color.lokipsMuted.opacity(0.15)

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Circle().fill(base).frame(width: 32, height: 32).shimmer()
                VStack(alignment: .leading, spacing: 5) {
                    Capsule().fill(base).frame(width: 74, height: 9).shimmer()
                    Capsule().fill(base).frame(width: 48, height: 8).shimmer()
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12).padding(.top, 12).padding(.bottom, 8)

            RoundedRectangle(cornerRadius: 10)
                .fill(base)
                .aspectRatio(16.0 / 9.0, contentMode: .fit)
                .frame(maxWidth: .infinity)
                .shimmer()
                .padding(.horizontal, 8).padding(.bottom, 8)

            VStack(alignment: .leading, spacing: 6) {
                Capsule().fill(base).frame(width: 110, height: 11).shimmer()
                Capsule().fill(base).frame(maxWidth: .infinity).frame(height: 9).shimmer()
                Capsule().fill(base).frame(width: 90, height: 9).shimmer()
            }
            .padding(.horizontal, 10).padding(.bottom, 12)
        }
        .background(Color.lokipsBackground)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 1))
    }
}

// MARK: - AI insight cards

/// Structured AI answer for a search — "AI Insight" card, "Guidance" card with
/// numbered steps, then "Recommended tools" chips. The category-grouped tool
/// cards render below in the results grid.
private struct StructuredInsightBlock: View {
    let insight: AiInsightMeta

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            // AI Insight
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    Image(systemName: "sparkles").font(.system(size: 16)).foregroundStyle(.lokipsBlue)
                    Text("AI Insight").font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
                }
                Text(insight.insight).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .background(Color.lokipsBlue.opacity(0.05))
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))

            // Guidance
            if !insight.guidance.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Guidance").font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
                    ForEach(Array(insight.guidance.enumerated()), id: \.offset) { i, step in
                        HStack(alignment: .top, spacing: 6) {
                            Text("\(i + 1).").font(LokipsFont.sans(13, .bold)).foregroundStyle(.lokipsBlue)
                            Text(stepText(step)).font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .clipShape(RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
            }

            // Recommended tools
            if !insight.recommendedTools.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Recommended tools").font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(insight.recommendedTools, id: \.self) { name in
                                Text(name)
                                    .font(LokipsFont.sans(12, .semibold)).foregroundStyle(.lokipsBlue)
                                    .padding(.horizontal, 10).padding(.vertical, 5)
                                    .background(Color.lokipsBlue.opacity(0.10))
                                    .clipShape(Capsule())
                            }
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .clipShape(RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
            }
        }
    }

    private func stepText(_ step: GuidanceStep) -> AttributedString {
        var out = AttributedString()
        if !step.title.isEmpty {
            var title = AttributedString(step.title)
            title.font = LokipsFont.sans(13, .semibold)
            out += title
            if !step.body.isEmpty { out += AttributedString(": ") }
        }
        out += AttributedString(step.body)
        return out
    }
}

/// Google-AI-Overview-style expandable insight card (web `AIInsightCard`).
struct AiInsightCard: View {
    let title: String
    let content: String

    /// Collapsed length of the AI-insight guidance text before "show more".
    private static let previewChars = 50

    @State private var expanded = false

    var body: some View {
        let hasMore = content.count > Self.previewChars
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: "sparkles").font(.system(size: 18)).foregroundStyle(.lokipsBlue)
                Text("AI Overview").font(LokipsFont.sans(13, .bold)).foregroundStyle(.lokipsBlue)
                Spacer(minLength: 0)
            }
            Text(title).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
            // Collapsed guidance shows only a short preview; the arrow expands it.
            Text(expanded || !hasMore ? content : String(content.prefix(Self.previewChars)) + "…")
                .font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
            if hasMore {
                Button { withAnimation(.easeInOut(duration: 0.15)) { expanded.toggle() } } label: {
                    Image(systemName: expanded ? "chevron.up" : "chevron.down")
                        .font(.system(size: 16, weight: .semibold)).foregroundStyle(.lokipsBlue)
                        .frame(maxWidth: .infinity).padding(.vertical, 2)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(expanded ? "Show less" : "Show more")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color.lokipsBlue.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBlue.opacity(0.2), lineWidth: 1))
        .padding(.horizontal, 16).padding(.vertical, 4)
    }
}

// MARK: - AIToolCard (shared with Related Tools on the detail page)

/// Web `AIToolCard` — seller header → aspect-video hero → name → 2-line tagline →
/// comment/like/impression bar. Elevated card, 2-up grid.
///
/// Shared with Related Tools (tool detail), which renders the card read-only
/// and leaves the like action as a no-op.
struct AIToolCard: View {
    let tool: Tool
    var onOpen: () -> Void = {}
    var onToggleLike: () -> Void = {}

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Header — publisher info
            HStack(alignment: .top, spacing: 8) {
                UserAvatar(name: tool.publisherName ?? tool.name, imageURL: tool.publisherAvatar, size: 32)
                VStack(alignment: .leading, spacing: 1) {
                    Text(tool.publisherName ?? "Unknown")
                        .font(LokipsFont.sans(11, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                    Text("@\(tool.publisherHandle ?? "")")
                        .font(LokipsFont.sans(10)).foregroundStyle(.lokipsMuted).lineLimit(1)
                    // Always lay out the chip line (invisible when there is
                    // no category) so header height never varies between
                    // cards in the same grid row (issue 8).
                    let cat = tool.category ?? ""
                    Text(cat.isEmpty ? "Category" : cat)
                        .font(LokipsFont.sans(10, .semibold)).foregroundStyle(.lokipsBlue)
                        .lineLimit(1)
                        .padding(.horizontal, 6).padding(.vertical, 2)
                        .background(Color.lokipsBlue.opacity(0.1)).clipShape(Capsule())
                        .padding(.top, 1)
                        .opacity(cat.isEmpty ? 0 : 1)
                        .accessibilityHidden(cat.isEmpty)
                }
                Spacer(minLength: 0)
                Image(systemName: "ellipsis").font(.system(size: 16)).foregroundStyle(.lokipsMuted)
            }
            .padding(.horizontal, 12).padding(.top, 12).padding(.bottom, 8)

            // Media — aspect-video hero
            heroImage.padding(.horizontal, 8).padding(.bottom, 8)

            // Content — name + 2-line tagline. Both RESERVE their line space
            // so a short tagline can't shrink one card below its row
            // neighbours (issue 8).
            VStack(alignment: .leading, spacing: 4) {
                Text(tool.name).font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
                    .lineLimit(1, reservesSpace: true)
                Text(tool.tagline.isEmpty ? tool.description : tool.tagline)
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    .lineLimit(2, reservesSpace: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 10).padding(.bottom, 8)

            Spacer(minLength: 4)
            // Interaction bar (border-t) — comment · like · views · share.
            Divider().overlay(Color.lokipsBorder)
            HStack(spacing: 0) {
                Button(action: onOpen) { footerStat("bubble.left", tool.comments) }.buttonStyle(.plain)
                Spacer(minLength: 0)
                Button(action: onToggleLike) {
                    footerStat(tool.isLiked ? "heart.fill" : "heart", tool.likes,
                               tint: tool.isLiked ? .lokipsLike : .lokipsMuted)
                }.buttonStyle(.plain)
                Spacer(minLength: 0)
                // Views — real server counts. The card used to show saves here,
                // and views read zero everywhere because nothing recorded them.
                footerStat("eye", tool.views)
                Spacer(minLength: 0)
                // Share the canonical web URL (issue 7) — recipients land on
                // the tool's page. Backend `/tools/:idOrSlug` accepts either;
                // the id is immutable, so prefer it.
                ShareLink(item: ShareLinks.tool(tool.id),
                          subject: Text("Check out \(tool.name) on Lokips"),
                          message: Text("Check out \(tool.name) on Lokips")) {
                    Image(systemName: "square.and.arrow.up").font(.system(size: 15)).foregroundStyle(.lokipsMuted)
                        .padding(.vertical, 6).padding(.horizontal, 4)
                }.buttonStyle(.plain)
            }
            .padding(.horizontal, 14).padding(.vertical, 6)
        }
        .frame(maxWidth: .infinity, minHeight: 264, alignment: .top)
        .background(Color.lokipsBackground)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 1))
        .shadow(color: Color.black.opacity(0.06), radius: 4, x: 0, y: 2)
        .contentShape(RoundedRectangle(cornerRadius: 16))
        .onTapGesture { onOpen() }
    }

    /// FIXED 16:9 hero (issue 8). The box is sized from the column width
    /// alone — `Color.clear` has no intrinsic size, so `.aspectRatio(.fit)`
    /// resolves to width × 9/16 every time. The old version hung
    /// `.aspectRatio(…, .fill)` on a ZStack whose ideal size came from its
    /// children: a user-uploaded banner's large intrinsic size grew the hero
    /// (and the whole card) past 16:9, while crawled tools' small square
    /// favicons stayed at 16:9 — hence the mismatched card sizes. Images now
    /// render INSIDE the same fixed box regardless of source: logos fit
    /// centred, banners fill and are cropped by `.clipped()`.
    private var heroImage: some View {
        Color.clear
            .aspectRatio(16.0 / 9.0, contentMode: .fit)
            .frame(maxWidth: .infinity)
            .overlay { imagePlaceholder }
            .overlay {
                if let img = tool.image, !img.isEmpty, let url = URL(string: img) {
                    // Curated tools carry a square favicon-service logo —
                    // fit + padding centres it; user-uploaded banners fill.
                    let isLogo = img.contains("s2/favicons")
                    CachedImage(url: url) { phase in
                        if case .success(let i) = phase {
                            if isLogo {
                                i.resizable().scaledToFit().padding(28)
                            } else {
                                i.resizable().scaledToFill()
                            }
                        }
                    }
                }
            }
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

/// A picked library video copied to a temp file rather than loaded as Data,
/// so its size can be read from the filesystem before the bytes are.
///
/// The extension is preserved from the received file — the server accepts
/// only .mp4 and .mov, and the gate keys on it.
struct PickedVideoFile: Transferable {
    let url: URL

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(contentType: .movie) { file in
            SentTransferredFile(file.url)
        } importing: { received in
            let ext = received.file.pathExtension.isEmpty ? "mov" : received.file.pathExtension
            let dst = FileManager.default.temporaryDirectory
                .appendingPathComponent("wn-\(UUID().uuidString).\(ext)")
            try FileManager.default.copyItem(at: received.file, to: dst)
            return PickedVideoFile(url: dst)
        }
    }
}
