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

    private let service = ToolService()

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
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
            TextField("Search tools & services", text: $query)
                .textInputAutocapitalization(.never)
            if !query.isEmpty {
                Button { query = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
        .background(Color.lokipsHover)
        .clipShape(Capsule())
        .padding(.horizontal, 16).padding(.vertical, 8)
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
                LazyVStack(spacing: 0) {
                    ForEach(tools) { tool in
                        Button { path.append(MoreRoute.tool(tool.id)) } label: {
                            row(for: tool)
                        }
                        .buttonStyle(.plain)
                        Divider().overlay(Color.lokipsBorder).padding(.leading, 76)
                    }
                }
            }
        }
    }

    private func row(for tool: Tool) -> some View {
        HStack(alignment: .top, spacing: 12) {
            // Square thumbnail
            Group {
                if let image = tool.image, let url = URL(string: image) {
                    AsyncImage(url: url) { phase in
                        if case .success(let img) = phase {
                            img.resizable().scaledToFill()
                        } else {
                            Color.lokipsHover
                        }
                    }
                } else {
                    ZStack {
                        Color.lokipsHover
                        Image(systemName: "wrench.and.screwdriver.fill")
                            .font(.system(size: 22))
                            .foregroundStyle(.lokipsMuted)
                    }
                }
            }
            .frame(width: 56, height: 56)
            .clipShape(RoundedRectangle(cornerRadius: 12))

            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 4) {
                    Text(tool.name).font(LokipsFont.sans(15, .semibold))
                    if !tool.isPublished {
                        Text("DRAFT")
                            .font(LokipsFont.sans(9, .bold))
                            .padding(.horizontal, 5).padding(.vertical, 2)
                            .background(Color.orange.opacity(0.18))
                            .foregroundStyle(.orange)
                            .clipShape(Capsule())
                    }
                }
                if !tool.tagline.isEmpty {
                    Text(tool.tagline).font(.system(size: 13)).foregroundStyle(.lokipsMuted).lineLimit(2)
                }
                HStack(spacing: 12) {
                    if let category = tool.category, !category.isEmpty {
                        Text(category.capitalized)
                            .font(LokipsFont.sans(11, .semibold))
                            .foregroundStyle(.lokipsMuted)
                    }
                    if tool.priceInr > 0 {
                        Text("₹\(tool.priceInr)")
                            .font(LokipsFont.sans(12, .semibold))
                            .foregroundStyle(.green)
                    } else {
                        Text("Free").font(LokipsFont.sans(12, .semibold)).foregroundStyle(.green)
                    }
                    Label("\(tool.likes)", systemImage: "heart.fill")
                        .font(.system(size: 12))
                        .foregroundStyle(.lokipsMuted)
                }
                .padding(.top, 2)
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
        .contentShape(Rectangle())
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
