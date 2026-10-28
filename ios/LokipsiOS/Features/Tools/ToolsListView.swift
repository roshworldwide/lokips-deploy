import SwiftUI
import CryptoKit
import PhotosUI
import UniformTypeIdentifiers

struct ToolsListView: View {
    @Binding var path: NavigationPath
    var embedded: Bool = false

    @State private var tools: [Tool] = []
    @State private var query: String = ""
    @State private var category: String = ""
    @State private var isLoading = false
    @State private var isLoadingMore = false
    @State private var searchSubmitted = false
    @State private var insightTitle: String?
    @State private var insightContent: String?
    @State private var aiInsight: AiInsightMeta?
    @State private var suggestions: [String] = []
    @State private var allSuggestions: [String] = []
    @State private var nextCursor: String?
    @State private var loadTask: Task<Void, Never>?
    @State private var showVoiceSearch = false

    @State private var mediaItem: PhotosPickerItem?
    @State private var showMediaFileImporter = false
    @State private var showPhotoPicker = false
    @State private var photoPickerFilter: PHPickerFilter = .images
    @State private var mediaState: MediaSearchState = .idle
    @State private var lastMedia: AttachedMedia?
    @State private var lastUpload: MediaUploadResponse?
    @State private var pendingQuestion = ""
    @State private var lastQuestion: String?
    @State private var mediaTask: Task<Void, Never>?
    @State private var mediaGrace = BackgroundGrace()
    private let mediaService = WebNetworkMediaService()

    enum MediaSearchState: Equatable {
        case idle
        case uploading(MediaKind)
        case analyzing(MediaKind)
        case result(MediaAnalysisResult, MediaKind)
        case failed(MediaFailure)

        var inFlight: Bool {
            switch self {
            case .uploading, .analyzing: return true
            case .idle, .result, .failed: return false
            }
        }
    }

    enum SubmitAction: Equatable { case textSearch, askAttachment, ignoreInFlight }

    nonisolated static func submitAction(hasAttachment: Bool, mediaState: MediaSearchState) -> SubmitAction {
        if mediaState.inFlight { return .ignoreInFlight }
        if hasAttachment { return .askAttachment }
        return .textSearch
    }
    @State private var suppressQueryChange = false
    @State private var hasLoadedOnce = false
    @State private var displayedSearchKey = ""
    @FocusState private var searchFocused: Bool

    private let service = ToolService()

    private let placeholderPhrases = [
        "i want to build a mobile app without coding",
        "i saw this video online, how can I make one?",
        "i want to convert my text to different audio types",
        "i want to create a website without coding",
        "i want to automate my social media posting",
    ]

    private let categories: [String] = AI_CATEGORIES

    private var hasMore: Bool { nextCursor != nil }

    var body: some View {
        if embedded {
            mainContent
        } else {
            mainContent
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
            guard !hasLoadedOnce else { return }
            hasLoadedOnce = true
            load()
        }
        .refreshable { await loadAsync() }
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
        .photosPicker(isPresented: $showPhotoPicker, selection: $mediaItem,
                      matching: photoPickerFilter, photoLibrary: .shared())
        .onChange(of: mediaItem) { _, item in
            guard let item else { return }
            mediaItem = nil
            handlePicked(item)
        }
        .fileImporter(isPresented: $showMediaFileImporter,
                      allowedContentTypes: [.jpeg, .png, .webP, .mpeg4Movie, .quickTimeMovie, .movie, .image, .data]) { result in
            if case .success(let url) = result { handlePickedFile(url) }
        }
    }

    private var searchField: some View {
        HStack(spacing: 6) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
                ZStack(alignment: .leading) {
                    AnimatedSearchPlaceholder(phrases: placeholderPhrases,
                                              active: query.isEmpty && !searchFocused)
                    TextField("", text: $query)
                        .focused($searchFocused)
                        .textInputAutocapitalization(.never)
                        .submitLabel(.search)
                        .onChange(of: query) { old, new in onQueryChange(old: old, new: new) }
                        .onSubmit { submitSearch() }
                }
                if !query.isEmpty {
                    Button { query = "" } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                    }.buttonStyle(.plain)
                }
                Menu {
                    Button {
                        presentAfterMenuDismiss { photoPickerFilter = .images; showPhotoPicker = true }
                    } label: { Label("Photos", systemImage: "photo.on.rectangle") }
                    Button {
                        presentAfterMenuDismiss { photoPickerFilter = .videos; showPhotoPicker = true }
                    } label: { Label("Videos", systemImage: "video") }
                    Button {
                        presentAfterMenuDismiss { showMediaFileImporter = true }
                    } label: { Label("Files", systemImage: "folder") }
                } label: {
                    Image(systemName: "plus").font(.system(size: 17)).foregroundStyle(.lokipsInk)
                }
                .disabled(mediaInFlight)
                .accessibilityLabel("Attach a photo, video or file")
                Button { showVoiceSearch = true } label: {
                    Image(systemName: "mic").font(.system(size: 16)).foregroundStyle(.lokipsInk)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Voice search")
            }
            .padding(.horizontal, 14).padding(.vertical, 11)
            .background(Color.lokipsHover).clipShape(Capsule())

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
            .disabled(mediaInFlight)

            Button { path.append(MoreRoute.manageProjects) } label: {
                Image(systemName: "gearshape.fill").font(.system(size: 16)).foregroundStyle(.white)
                    .frame(width: 40, height: 40).background(Color.lokipsBlue).clipShape(Circle())
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 8)
    }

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
                    .disabled(mediaInFlight)
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 8)
        }
    }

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

            if isLoadingMore {
                ProgressView().padding(16).frame(maxWidth: .infinity)
            }
        }
    }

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

    private func onQueryChange(old: String, new: String) {
        if suppressQueryChange {
            suppressQueryChange = false
            return
        }
        let capped = Self.capWords(new)
        if capped != new {
            query = capped
            return
        }
        suggestions = Self.autocomplete(capped, in: allSuggestions)
        if capped.trimmingCharacters(in: .whitespaces).isEmpty {
            searchSubmitted = false
            insightTitle = nil
            insightContent = nil
            aiInsight = nil
            load()
        } else if old != capped {
            searchSubmitted = false
        }
    }

    private func submitSearch() {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return }
        switch Self.submitAction(hasAttachment: lastMedia != nil, mediaState: mediaState) {
        case .ignoreInFlight:
            suggestions = []
            searchFocused = false
            if case .uploading = mediaState {
                pendingQuestion = q
            } else {
                ToastCenter.shared.show("Still analysing — search again once the guide is ready to ask this.",
                                        systemImage: "clock", tint: .lokipsBlue)
            }
            return
        case .askAttachment:
            suggestions = []
            searchFocused = false
            askAttachment()
            return
        case .textSearch:
            if mediaState != .idle { resetMedia() }
        }
        Task {
            await Analytics.shared.track(.wnSearchSubmitted, [
                "query_len": .int(q.count),
                "has_media": .string("none"),
            ])
        }
        suggestions = []
        let key = ToolSearchSessionCache.key(query: q, category: category)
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

    private func setQueryAndSubmit(_ s: String) {
        suppressQueryChange = s != query
        query = s
        suggestions = []
        searchFocused = false
        submitSearch()
    }

    private func selectCategory(_ c: String) {
        guard !mediaState.inFlight else { return }
        category = c
        if mediaState != .idle { resetMedia() }
        searchSubmitted = false
        insightContent = nil
        aiInsight = nil
        load()
    }

    private func load() {
        loadTask?.cancel()
        loadTask = Task { await loadAsync() }
    }

    private func loadAsync() async {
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
            await trackInsightEvents(queryId: Self.searchQueryId(query: queryParam ?? "", category: category))
                if let q = queryParam, !q.isEmpty {
                    let key = ToolSearchSessionCache.key(query: q, category: category)
                    displayedSearchKey = key
                    ToolSearchSessionCache.shared.store(currentSearchSnapshot(), for: key)
                }
            }
            allSuggestions = Self.buildSuggestions(from: result.tools)
        } catch {
        }
        if !Task.isCancelled { isLoading = false }
    }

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
                let existing = Set(tools.map(\.id))
                tools += result.tools.filter { !existing.contains($0.id) }
                nextCursor = result.nextCursor
                allSuggestions = Self.buildSuggestions(from: tools)
            } catch {
            }
        }
    }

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
        if searchSubmitted && !displayedSearchKey.isEmpty {
            ToolSearchSessionCache.shared.store(currentSearchSnapshot(), for: displayedSearchKey)
        }
    }

    private func currentSearchSnapshot() -> CachedToolSearch {
        CachedToolSearch(tools: tools, nextCursor: nextCursor,
                         insightTitle: insightTitle, insightContent: insightContent,
                         aiInsight: aiInsight)
    }

    private var mediaInFlight: Bool { mediaState.inFlight }

    @ViewBuilder
    private var mediaContent: some View {
        VStack(spacing: 0) {
            if let media = lastMedia {
                MediaAttachmentChip(media: media, onRemove: { resetMedia() })
                    .padding(.horizontal, 12).padding(.top, 8)
            }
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
            case .failed(let failure):
                MediaAnalysisErrorView(
                    failure: failure,
                    onRetry: { retryAnalysis() },
                    onReattach: { resetMedia() },
                    onUpgrade: { path.append(MoreRoute.premium) }
                )
                Spacer(minLength: 0)
            }
        }
    }

    private func resetMedia() {
        mediaTask?.cancel()
        mediaTask = nil
        mediaGrace.end()
        mediaState = .idle
        lastMedia = nil
        lastUpload = nil
        pendingQuestion = ""
        lastQuestion = nil
    }

    private func beginAttachment(_ kind: MediaKind) {
        mediaTask?.cancel()
        mediaTask = nil
        lastMedia = nil
        lastUpload = nil
        pendingQuestion = query.trimmingCharacters(in: .whitespaces)
        lastQuestion = nil
        mediaGrace.begin("web-network-media")
        mediaState = .uploading(kind)
    }

    private func fail(_ failure: MediaFailure) {
        guard !Task.isCancelled else { return }
        mediaGrace.end()
        if failure.action == .reattach {
            lastMedia = nil
            lastUpload = nil
        }
        mediaState = .failed(failure)
    }

    private static let unreadableFile = "Couldn't read that file. Try saving it to Files first, then attach it."
    private static let unreadableVideo = "Couldn't read that video. Try saving it to Files first, then attach it."

    private func presentAfterMenuDismiss(_ present: @escaping @MainActor () -> Void) {
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(150))
            present()
        }
    }

    private func handlePicked(_ item: PhotosPickerItem) {
        let isVideo = item.supportedContentTypes.contains { $0.conforms(to: .movie) }
        beginAttachment(isVideo ? .video : .image)
        mediaTask = Task {
            if isVideo {
                guard let picked = try? await item.loadTransferable(type: PickedVideoFile.self) else {
                    fail(.local(Self.unreadableVideo)); return
                }
                defer { try? FileManager.default.removeItem(at: picked.url) }
                guard !Task.isCancelled else { return }
                let ext = picked.url.pathExtension.lowercased()
                let size = (try? picked.url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
                if case .rejected(let message) = MediaGate.check(ext: ext, byteCount: size) {
                    fail(.local(message)); return
                }
                let url = picked.url
                let loaded = await Task.detached(priority: .userInitiated) { () -> (Data, Data?)? in
                    guard let data = try? Data(contentsOf: url) else { return nil }
                    return (data, await MediaImageNormalizer.videoThumbnail(url: url))
                }.value
                guard !Task.isCancelled else { return }
                guard let (data, thumb) = loaded else { fail(.local(Self.unreadableVideo)); return }
                await startAnalysis(
                    AttachedMedia(data: data, ext: ext, kind: .video, thumbnail: thumb.flatMap(UIImage.init))
                )
                return
            }
            guard let raw = try? await item.loadTransferable(type: Data.self) else {
                fail(.local(Self.unreadableFile)); return
            }
            guard !Task.isCancelled else { return }
            await attachImage(raw)
        }
    }

    private func handlePickedFile(_ url: URL) {
        let secured = url.startAccessingSecurityScopedResource()
        let ext = url.pathExtension.lowercased()
        let declared = (try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
        let isImage = MediaGate.imageExtensions.contains(ext) || MediaGate.normalisableImageExtensions.contains(ext)
        let kind: MediaKind
        if isImage {
            guard declared <= MediaGate.maxImageReadBytes else {
                if secured { url.stopAccessingSecurityScopedResource() }
                beginAttachment(.image)
                fail(.local(MediaGate.imageTooBigMessage))
                return
            }
            kind = .image
        } else {
            switch MediaGate.check(ext: ext, byteCount: declared) {
            case .rejected(let message):
                if secured { url.stopAccessingSecurityScopedResource() }
                beginAttachment(MediaGate.videoExtensions.contains(ext) ? .video : .image)
                fail(.local(message))
                return
            case .ok(let k):
                kind = k
            }
        }
        beginAttachment(kind)
        mediaTask = Task {
            let loaded = await Task.detached(priority: .userInitiated) { () -> (Data, Data?)? in
                guard let data = try? Data(contentsOf: url) else { return nil }
                let thumb = kind == .video
                    ? await MediaImageNormalizer.videoThumbnail(url: url)
                    : nil
                return (data, thumb)
            }.value
            if secured { url.stopAccessingSecurityScopedResource() }
            guard !Task.isCancelled else { return }
            guard let (raw, videoThumb) = loaded else { fail(.local(Self.unreadableFile)); return }
            if kind == .video {
                await startAnalysis(
                    AttachedMedia(data: raw, ext: ext, kind: .video, thumbnail: videoThumb.flatMap(UIImage.init))
                )
                return
            }
            await attachImage(raw)
        }
    }

    private func attachImage(_ raw: Data) async {
        let outcome = await Task.detached(priority: .userInitiated) { () -> (MediaImageNormalizer.Outcome, Data?) in
            let o = MediaImageNormalizer.normalize(raw)
            if case .ready(let data, _) = o { return (o, MediaImageNormalizer.thumbnail(data)) }
            return (o, nil)
        }.value
        guard !Task.isCancelled else { return }
        switch outcome.0 {
        case .unsupported:
            fail(.local(MediaGate.unsupportedMessage))
        case .tooLarge:
            fail(.local(MediaGate.imageTooBigMessage))
        case .ready(let data, let ext):
            await startAnalysis(
                AttachedMedia(data: data, ext: ext, kind: .image, thumbnail: outcome.1.flatMap(UIImage.init))
            )
        }
    }

    private func startAnalysis(_ media: AttachedMedia) async {
        if case .rejected(let message) = MediaGate.check(ext: media.ext, byteCount: media.data.count) {
            fail(.local(message)); return
        }
        guard !Task.isCancelled else { return }
        lastMedia = media
        lastUpload = nil
        mediaState = .uploading(media.kind)

        do {
            let upload = try await mediaService.upload(
                data: media.data,
                filename: "media.\(media.ext)",
                mime: MediaGate.mime(forExt: media.ext)
            )
            guard !Task.isCancelled else { return }
            lastUpload = upload
            await analyze(upload: upload, kind: media.kind)
        } catch {
            await countSubmitIfNew(kind: media.kind)
            fail(MediaFailure.from(error))
        }
    }

    private func countSubmitIfNew(kind: MediaKind) async {
        guard !Task.isCancelled, lastQuestion != pendingQuestion else { return }
        lastQuestion = pendingQuestion
        await Analytics.shared.track(.wnSearchSubmitted, [
            "query_len": .int(pendingQuestion.count),
            "has_media": .string(kind.rawValue),
        ])
    }

    private func analyze(upload: MediaUploadResponse, kind: MediaKind) async {
        guard !Task.isCancelled else { return }
        mediaState = .analyzing(kind)
        let question = pendingQuestion
        await countSubmitIfNew(kind: kind)
        guard !Task.isCancelled else { return }
        do {
            let result = try await mediaService.analyze(
                mediaUrl: upload.mediaUrl, kind: kind, userQuery: question.isEmpty ? nil : question
            )
            guard !Task.isCancelled else { return }
            guard result.success else {
                fail(MediaFailure(message: MediaFailure.genericMessage, action: .retry, uploadGone: false))
                return
            }
            mediaGrace.end()
            mediaState = .result(result, kind)
            let queryId = Self.mediaQueryId(upload.mediaUrl)
            let categoryCount = result.toolSections.count
            let stepCount = min(result.guidance.count, 8)
            let hasInsight = !result.aiInsight.isEmpty, hasGuidance = !result.guidance.isEmpty
            Task {
                if hasInsight {
                    await Analytics.shared.track(.wnInsightShown, [
                        "query_id": .string(queryId),
                        "category_count": .int(categoryCount),
                    ])
                }
                if hasGuidance {
                    await Analytics.shared.track(.wnGuidanceShown, [
                        "query_id": .string(queryId),
                        "step_count": .int(stepCount),
                    ])
                }
            }
        } catch {
            let failure = MediaFailure.from(error)
            if failure.uploadGone, !Task.isCancelled { lastUpload = nil }
            fail(failure)
        }
    }

    private func retryAnalysis() {
        rerunAttachment(trackSubmit: false)
    }

    private func askAttachment() {
        rerunAttachment(trackSubmit: true)
    }

    private func rerunAttachment(trackSubmit: Bool) {
        guard let media = lastMedia else { resetMedia(); return }
        mediaTask?.cancel()
        mediaGrace.begin("web-network-media")
        pendingQuestion = query.trimmingCharacters(in: .whitespaces)
        if trackSubmit { lastQuestion = nil }
        mediaTask = Task {
            if let upload = lastUpload, Int64(Date().timeIntervalSince1970 * 1000) < upload.expiresAt {
                await analyze(upload: upload, kind: media.kind)
            } else {
                await startAnalysis(media)
            }
        }
    }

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

    private static func searchQueryId(query: String, category: String) -> String {
        let key = ToolSearchSessionCache.key(query: query, category: category)
        let digest = SHA256.hash(data: Data(key.utf8))
        return "q:" + digest.prefix(8).map { String(format: "%02x", $0) }.joined()
    }

    private static func mediaQueryId(_ mediaUrl: String) -> String {
        "media:" + (mediaUrl.split(separator: "/").last.map(String.init) ?? mediaUrl)
    }

    private func boldMatch(_ suggestion: String, _ query: String) -> AttributedString {
        var attr = AttributedString(suggestion)
        if let range = attr.range(of: query, options: [.caseInsensitive]) {
            attr[range].font = LokipsFont.sans(14, .bold)
        }
        return attr
    }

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

    static func autocomplete(_ query: String, in all: [String]) -> [String] {
        let lower = query.lowercased().trimmingCharacters(in: .whitespaces)
        guard !lower.isEmpty else { return [] }
        let startsWith = all.filter { $0.lowercased().hasPrefix(lower) }
        let contains = all.filter { $0.lowercased().contains(lower) && !$0.lowercased().hasPrefix(lower) }
        return Array((startsWith + contains).prefix(8))
    }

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

    static func buildSearchInsight(query: String, tools: [Tool], correctedQuery: String?) -> (String, String) {
        let q = query.trimmingCharacters(in: .whitespaces)
        var lines: [String] = []
        if let corrected = correctedQuery,
           !corrected.trimmingCharacters(in: .whitespaces).isEmpty,
           corrected.caseInsensitiveCompare(q) != .orderedSame {
            lines.append("Showing results for “\(corrected)” (corrected from “\(q)”).")
        }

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

struct CachedToolSearch {
    let tools: [Tool]
    let nextCursor: String?
    let insightTitle: String?
    let insightContent: String?
    let aiInsight: AiInsightMeta?
}

@MainActor
final class ToolSearchSessionCache {
    static let shared = ToolSearchSessionCache()

    private let capacity = 8
    private var entries: [String: CachedToolSearch] = [:]
    private var order: [String] = []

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

    func removeAll() {
        entries.removeAll()
        order.removeAll()
    }
}

/// The search field's typing placeholder. Its own view, with its own state,
/// so each 30–60 ms tick redraws only this text: when the tick lived on
/// `ToolsListView`, every frame rebuilt the whole screen — the category
/// filter `Menu` included — and an open menu jumped back to the top
/// whenever it was scrolled.
private struct AnimatedSearchPlaceholder: View {
    let phrases: [String]
    /// The field is empty and not focused.
    let active: Bool

    @State private var text = ""
    // Kept across `active` changes, so typing resumes where it stopped.
    @State private var phraseIdx = 0
    @State private var charIdx = 0
    @State private var deleting = false

    var body: some View {
        ZStack {
            if active {
                Text(text.isEmpty ? "Search Web Network..." : text)
                    .foregroundStyle(.lokipsMuted).lineLimit(1).allowsHitTesting(false)
            }
        }
        .task(id: active) {
            guard active else {
                text = ""
                return
            }
            await run()
        }
    }

    private func run() async {
        while !Task.isCancelled {
            let phrase = Array(phrases[phraseIdx])
            if !deleting {
                if charIdx < phrase.count {
                    charIdx += 1
                    text = String(phrase.prefix(charIdx))
                    try? await Task.sleep(nanoseconds: 60_000_000)
                } else {
                    try? await Task.sleep(nanoseconds: 2_000_000_000)
                    if Task.isCancelled { return }
                    deleting = true
                }
            } else {
                if charIdx > 0 {
                    charIdx -= 1
                    text = String(phrase.prefix(charIdx))
                    try? await Task.sleep(nanoseconds: 30_000_000)
                } else {
                    deleting = false
                    phraseIdx = (phraseIdx + 1) % phrases.count
                }
            }
        }
    }
}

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

struct StructuredInsightBlock: View {
    let insight: AiInsightMeta

    private var guidanceGroups: [(phase: String?, steps: [(Int, GuidanceStep)])] {
        let numbered = Array(insight.guidance.enumerated()).map { ($0.offset + 1, $0.element) }
        guard numbered.contains(where: { $0.1.phase != nil }) else { return [(nil, numbered)] }
        var order: [String] = []
        var groups: [String: [(Int, GuidanceStep)]] = [:]
        for (n, step) in numbered {
            let phase = step.phase ?? ""
            if groups[phase] == nil { order.append(phase) }
            groups[phase, default: []].append((n, step))
        }
        return order.map { ($0.isEmpty ? nil : $0, groups[$0] ?? []) }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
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

            if !insight.guidance.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Guidance").font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
                    ForEach(Array(guidanceGroups.enumerated()), id: \.offset) { _, group in
                        if let phase = group.phase {
                            Text(phase.uppercased())
                                .font(LokipsFont.sans(11, .bold)).foregroundStyle(.lokipsMuted)
                                .kerning(0.6)
                                .padding(.top, 2)
                        }
                        ForEach(group.steps, id: \.0) { n, step in
                            HStack(alignment: .top, spacing: 6) {
                                Text("\(n).").font(LokipsFont.sans(13, .bold)).foregroundStyle(.lokipsBlue)
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(stepText(step)).font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                                    if let category = step.category, !category.isEmpty {
                                        Text(category)
                                            .font(LokipsFont.sans(11, .semibold)).foregroundStyle(.lokipsBlue)
                                            .padding(.horizontal, 8).padding(.vertical, 3)
                                            .background(Color.lokipsBlue.opacity(0.10))
                                            .clipShape(Capsule())
                                    }
                                }
                            }
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .clipShape(RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
            }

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

struct AiInsightCard: View {
    let title: String
    let content: String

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

struct AIToolCard: View {
    let tool: Tool
    var showsStats: Bool = true
    var onOpen: () -> Void = {}
    var onToggleLike: () -> Void = {}

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 8) {
                UserAvatar(name: tool.publisherName ?? tool.name, imageURL: tool.publisherAvatar, size: 32)
                VStack(alignment: .leading, spacing: 1) {
                    Text(tool.publisherName ?? "Unknown")
                        .font(LokipsFont.sans(11, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                    Text(tool.publisherHandle.map { "@\($0)" } ?? Self.host(of: tool.websiteUrl))
                        .font(LokipsFont.sans(10)).foregroundStyle(.lokipsMuted).lineLimit(1)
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

            heroImage.padding(.horizontal, 8).padding(.bottom, 8)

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
            Divider().overlay(Color.lokipsBorder)
            HStack(spacing: 0) {
                if showsStats {
                    Button(action: onOpen) { footerStat("bubble.left", tool.comments) }.buttonStyle(.plain)
                    Spacer(minLength: 0)
                    Button(action: onToggleLike) {
                        footerStat(tool.isLiked ? "heart.fill" : "heart", tool.likes,
                                   tint: tool.isLiked ? .lokipsLike : .lokipsMuted)
                    }.buttonStyle(.plain)
                    Spacer(minLength: 0)
                    footerStat("eye", tool.views)
                    Spacer(minLength: 0)
                } else {
                    Button(action: onOpen) {
                        HStack(spacing: 4) {
                            Image(systemName: "arrow.up.right.square").font(.system(size: 13))
                            Text("Open").font(LokipsFont.sans(12, .semibold))
                        }
                        .foregroundStyle(.lokipsBlue)
                        .padding(.vertical, 6).padding(.horizontal, 4)
                    }.buttonStyle(.plain)
                    Spacer(minLength: 0)
                }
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

    private var heroImage: some View {
        Color.clear
            .aspectRatio(16.0 / 9.0, contentMode: .fit)
            .frame(maxWidth: .infinity)
            .overlay { imagePlaceholder }
            .overlay {
                if let img = tool.image, !img.isEmpty, let url = URL(string: img) {
                    if ToolLogoBanner.isLogo(img) {
                        // A catalogue tool's square logo fills the banner (Blank 70).
                        ToolLogoBanner(url: url)
                    } else {
                        CachedImage(url: url) { phase in
                            if case .success(let i) = phase { i.resizable().scaledToFill() }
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

    nonisolated static func host(of website: String?) -> String {
        guard let website, let url = URL(string: website), let host = url.host else { return "" }
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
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

@MainActor
final class BackgroundGrace {
    private var id: UIBackgroundTaskIdentifier = .invalid

    func begin(_ name: String) {
        end()
        id = UIApplication.shared.beginBackgroundTask(withName: name) { [weak self] in
            self?.end()
        }
    }

    func end() {
        guard id != .invalid else { return }
        UIApplication.shared.endBackgroundTask(id)
        id = .invalid
    }
}
