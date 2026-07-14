import SwiftUI

/// Tools / Services marketplace. Search + category filter chips at the top,
/// card grid below. Tap card → ToolDetailView.
struct ToolsListView: View {
    @Binding var path: NavigationPath
    /// When embedded in the home's "Web Network" tab, suppress its own nav
    /// title/toolbar so the feed's header (logo/bell) stays.
    var embedded: Bool = false

    @State private var tools: [Tool] = []
    @State private var query: String = ""
    @State private var category: String = ""
    @State private var isLoading = false
    @State private var error: APIError?
    @State private var searchTask: Task<Void, Never>?
    @State private var animatedPlaceholder = ""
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

    private let categories: [String] = [
        "All", "AI", "Productivity", "Design", "Developer", "Marketing",
        "Finance", "Education", "Analytics", "Other",
    ]

    var body: some View {
        if embedded {
            mainContent
        } else {
            mainContent
                .navigationTitle("Services")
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
            categoryChips
            Divider().overlay(Color.lokipsBorder)
            content
        }
        .background(Color.lokipsBackground)
        .task { await load() }
        .refreshable { await load() }
        .onChange(of: query) { _, _ in scheduleSearch() }
        .onChange(of: category) { _, _ in Task { await load() } }
    }

    private var searchField: some View {
        HStack(spacing: 6) {
            // Search capsule (search icon · field · + upload · mic)
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
                ZStack(alignment: .leading) {
                    if query.isEmpty && !searchFocused {
                        Text(animatedPlaceholder.isEmpty ? "Search Web Network..." : animatedPlaceholder)
                            .foregroundStyle(.lokipsMuted).lineLimit(1).allowsHitTesting(false)
                    }
                    TextField("", text: $query).focused($searchFocused).textInputAutocapitalization(.never)
                }
                if !query.isEmpty {
                    Button { query = "" } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                    }.buttonStyle(.plain)
                }
                Menu {
                    Button { comingSoon("Image analysis") } label: { Label("Image", systemImage: "photo") }
                    Button { comingSoon("File analysis") } label: { Label("File", systemImage: "doc") }
                    Button { comingSoon("Video analysis") } label: { Label("Video", systemImage: "video") }
                } label: {
                    Image(systemName: "plus").font(.system(size: 17)).foregroundStyle(.lokipsInk)
                }
                Button { comingSoon("Voice search") } label: {
                    Image(systemName: "mic").font(.system(size: 16)).foregroundStyle(.lokipsInk)
                }.buttonStyle(.plain)
            }
            .padding(.horizontal, 14).padding(.vertical, 11)
            .background(Color.lokipsHover).clipShape(Capsule())

            // Filter by category
            Menu {
                ForEach(categories, id: \.self) { c in
                    Button { category = (c == "All" ? "" : c) } label: {
                        if (category.isEmpty && c == "All") || category == c {
                            Label(c, systemImage: "checkmark")
                        } else { Text(c) }
                    }
                }
            } label: {
                Image(systemName: "line.3.horizontal.decrease")
                    .font(.system(size: 18)).foregroundStyle(.lokipsMuted)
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

    private func comingSoon(_ feature: String) {
        ToastCenter.shared.show("\(feature) is coming soon", systemImage: "sparkles", tint: .lokipsBlue)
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

    private var categoryChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(categories, id: \.self) { c in
                    let isSelected = (c == "All" && category.isEmpty) || c.lowercased() == category.lowercased()
                    Button {
                        category = c == "All" ? "" : c.lowercased()
                    } label: {
                        Text(c)
                            .font(LokipsFont.sans(13, .semibold))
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

    @ViewBuilder
    private var content: some View {
        if isLoading && tools.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if tools.isEmpty {
            EmptyStateView(
                systemImage: "wrench.and.screwdriver",
                title: "No tools yet",
                message: "Be the first to publish one.",
                action: ("Publish a tool", { path.append(MoreRoute.publishTool) })
            )
        } else {
            ScrollView {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)],
                          alignment: .leading, spacing: 10) {
                    ForEach(tools) { tool in
                        toolCard(tool)
                            .contentShape(Rectangle())
                            .onTapGesture { path.append(MoreRoute.tool(tool.id)) }
                    }
                }
                .padding(.horizontal, 12).padding(.vertical, 10)
            }
        }
    }

    /// Web `AIToolCard` — seller header → aspect-video hero → name →
    /// description → comment/like/impression bar. Elevated card, 2-up grid.
    private func toolCard(_ tool: Tool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            // Header — publisher info (p-3, avatar size=sm)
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
                Image(systemName: "ellipsis").font(.system(size: 16)).foregroundStyle(.lokipsMuted)
            }
            .padding(.horizontal, 12).padding(.top, 12).padding(.bottom, 8)

            // Media — aspect-video hero (px-2)
            heroImage(tool).padding(.horizontal, 8).padding(.bottom, 8)

            // Content — name + 2-line tagline
            VStack(alignment: .leading, spacing: 4) {
                Text(tool.name).font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk).lineLimit(1)
                Text(tool.tagline.isEmpty ? tool.description : tool.tagline)
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted).lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 10).padding(.bottom, 8)

            Spacer(minLength: 4)
            // Interaction bar (border-t) — comment · like · views · share,
            // evenly spaced and individually tappable.
            Divider().overlay(Color.lokipsBorder)
            HStack(spacing: 0) {
                Button { path.append(MoreRoute.tool(tool.id)) } label: {
                    footerStat("bubble.left", tool.comments)
                }.buttonStyle(.plain)
                Spacer(minLength: 0)
                Button { Task { await toggleLike(tool) } } label: {
                    footerStat(tool.isLiked ? "heart.fill" : "heart", tool.likes,
                               tint: tool.isLiked ? .lokipsLike : .lokipsMuted)
                }.buttonStyle(.plain)
                Spacer(minLength: 0)
                footerStat("chart.bar", tool.saves)
                Spacer(minLength: 0)
                ShareLink(item: toolShareText(tool)) {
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
    }

    private func heroImage(_ tool: Tool) -> some View {
        Group {
            if let img = tool.image, !img.isEmpty, let url = URL(string: img) {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .success(let i): i.resizable().scaledToFill()
                    default: imagePlaceholder(tool)
                    }
                }
            } else {
                imagePlaceholder(tool)
            }
        }
        .aspectRatio(16.0 / 9.0, contentMode: .fill)
        .frame(maxWidth: .infinity)
        .clipped()
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 0.5))
    }

    private func imagePlaceholder(_ tool: Tool) -> some View {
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

    /// Optimistic like toggle for a tool card.
    private func toggleLike(_ tool: Tool) async {
        guard let idx = tools.firstIndex(where: { $0.id == tool.id }) else { return }
        let next = !tools[idx].isLiked
        tools[idx].isLiked = next
        tools[idx].likes += next ? 1 : -1
        do {
            if next { try await service.like(tool.id) } else { try await service.unlike(tool.id) }
        } catch {
            tools[idx].isLiked = !next
            tools[idx].likes += next ? -1 : 1
        }
    }

    private func toolShareText(_ tool: Tool) -> String {
        if let site = tool.websiteUrl, !site.isEmpty { return "Check out \(tool.name) on Lokips — \(site)" }
        return "Check out \(tool.name) on Lokips"
    }

    private func load() async {
        isLoading = tools.isEmpty
        defer { isLoading = false }
        do {
            tools = try await service.list(
                query: query.isEmpty ? nil : query,
                category: category.isEmpty ? nil : category
            )
        } catch let err as APIError {
            error = err
        } catch {
            // best-effort
        }
    }

    private func scheduleSearch() {
        searchTask?.cancel()
        searchTask = Task {
            try? await Task.sleep(nanoseconds: 300_000_000)
            if Task.isCancelled { return }
            await load()
        }
    }
}
