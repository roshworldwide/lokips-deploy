import SwiftUI

/// Saved bookmarks across three domains: Posts, Tools, Ideas. Segmented
/// control at top, scroll list below.
struct SavedView: View {
    @Binding var path: NavigationPath

    @Environment(\.feedStore) private var feedStore

    @State private var tab: Tab = .posts
    @State private var posts: [Post] = []
    @State private var tools: [Tool] = []
    @State private var ideas: [InnovationIdea] = []
    @State private var isLoadingPosts = false
    @State private var isLoadingTools = false
    @State private var isLoadingIdeas = false

    private let postService = PostService()
    private let toolService = ToolService()
    private let innovationService = InnovationService()

    enum Tab: Hashable { case posts, tools, ideas }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                savedTab("Posts", .posts)
                savedTab("Tools", .tools)
                savedTab("Ideas", .ideas)
            }
            .padding(.top, 8)
            Divider().overlay(Color.lokipsBorder)
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .background(Color.lokipsBackground)
        .navigationTitle("Saved")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: tab) { await loadCurrent() }
        .refreshable { await loadCurrent() }
    }

    private func savedTab(_ title: String, _ value: Tab) -> some View {
        let isSelected = tab == value
        return Button { tab = value } label: {
            VStack(spacing: 6) {
                Text(title)
                    .font(LokipsFont.sans(15, isSelected ? .bold : .regular))
                    .foregroundStyle(isSelected ? Color.lokipsInk : Color.lokipsMuted)
                Capsule()
                    .fill(isSelected ? Color.lokipsBlue : Color.clear)
                    .frame(width: 40, height: 3)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private var content: some View {
        switch tab {
        case .posts:  postsList
        case .tools:  toolsList
        case .ideas:  ideasList
        }
    }

    // MARK: - Posts

    @ViewBuilder
    private var postsList: some View {
        if isLoadingPosts && posts.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if posts.isEmpty {
            EmptyStateView(
                systemImage: "bookmark",
                title: "No saved posts",
                message: "Tap the bookmark on any post to save it for later."
            )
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
            // When the user unsaves from any surface, prune locally so the
            // list doesn't show stale rows. PostCardView fires the
            // lokips-post-saved-changed notification on toggle-off; reuse
            // that here.
            .onReceive(NotificationCenter.default.publisher(
                for: Notification.Name("lokips-post-saved-changed")
            )) { note in
                if let info = note.userInfo as? [String: Any],
                   let id = info["postId"] as? String,
                   info["saved"] as? Bool == false {
                    posts.removeAll { $0.id == id }
                }
            }
        }
    }

    // MARK: - Tools

    @ViewBuilder
    private var toolsList: some View {
        if isLoadingTools && tools.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if tools.isEmpty {
            EmptyStateView(
                systemImage: "wrench.and.screwdriver",
                title: "No saved tools",
                message: "Tap save on any tool to keep it here."
            )
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(tools) { tool in
                        Button { path.append(MoreRoute.tool(tool.id)) } label: {
                            toolRow(tool)
                        }
                        .buttonStyle(.plain)
                        Divider().overlay(Color.lokipsBorder).padding(.leading, 76)
                    }
                }
            }
        }
    }

    private func toolRow(_ tool: Tool) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Group {
                if let image = tool.image, let url = URL(string: image) {
                    AsyncImage(url: url) { phase in
                        if case .success(let img) = phase { img.resizable().scaledToFill() }
                        else { Color.lokipsHover }
                    }
                } else {
                    ZStack {
                        Color.lokipsHover
                        Image(systemName: "wrench.and.screwdriver.fill")
                            .foregroundStyle(.lokipsMuted)
                    }
                }
            }
            .frame(width: 56, height: 56)
            .clipShape(RoundedRectangle(cornerRadius: 12))

            VStack(alignment: .leading, spacing: 3) {
                Text(tool.name).font(LokipsFont.sans(15, .semibold))
                if !tool.tagline.isEmpty {
                    Text(tool.tagline)
                        .font(.system(size: 13))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(2)
                }
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
        .contentShape(Rectangle())
    }

    // MARK: - Ideas

    @ViewBuilder
    private var ideasList: some View {
        if isLoadingIdeas && ideas.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if ideas.isEmpty {
            EmptyStateView(
                systemImage: "lightbulb",
                title: "No saved ideas",
                message: "Save an idea from the Innovation tab to keep it here."
            )
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(ideas) { idea in
                        ideaRow(idea)
                        Divider().overlay(Color.lokipsBorder).padding(.leading, 16)
                    }
                }
            }
        }
    }

    private func ideaRow(_ idea: InnovationIdea) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 4) {
                Text(idea.authorName).font(LokipsFont.sans(13, .semibold))
                Text("@\(idea.authorHandle)").font(.system(size: 12)).foregroundStyle(.lokipsMuted)
            }
            Text(idea.title).font(LokipsFont.sans(15, .semibold))
            if !idea.body.isEmpty {
                Text(idea.body).font(LokipsFont.sans(13)).lineLimit(3)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 16).padding(.vertical, 12)
    }

    // MARK: - Loading

    private func loadCurrent() async {
        switch tab {
        case .posts: await loadPosts()
        case .tools: await loadTools()
        case .ideas: await loadIdeas()
        }
    }

    private func loadPosts() async {
        isLoadingPosts = posts.isEmpty
        defer { isLoadingPosts = false }
        do {
            let (saved, _) = try await postService.savedPosts()
            // Push into feed store so engagement state stays live.
            for post in saved where feedStore.post(for: post.id) == nil {
                feedStore.prepend(post)
            }
            posts = saved
        } catch {}
    }

    private func loadTools() async {
        isLoadingTools = tools.isEmpty
        defer { isLoadingTools = false }
        tools = (try? await toolService.savedByMe()) ?? []
    }

    private func loadIdeas() async {
        isLoadingIdeas = ideas.isEmpty
        defer { isLoadingIdeas = false }
        // Backend has no /innovation/ideas/saved endpoint; client-side filter
        // on isSaved is enough (typical idea set is small).
        let all = (try? await innovationService.list(limit: 200)) ?? []
        ideas = all.filter(\.isSaved)
    }
}
