import SwiftUI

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
    @State private var postsError: String?
    @State private var toolsError: String?
    @State private var ideasError: String?

    private let postService = PostService()
    private let toolService = ToolService()
    private let innovationService = InnovationService()

    enum Tab: Hashable { case posts, tools, ideas, opinions }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                savedTab("Posts", .posts)
                savedTab("Tools", .tools)
                savedTab("Opinions", .opinions)
            }
            .padding(.top, 8)
            Divider().overlay(Color.lokipsBorder)
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .background(Color.lokipsBackground)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                VStack(spacing: 0) {
                    Text("Saved (\(posts.count))")
                        .font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk).lineLimit(1)
                    Text("Posts you've saved for later")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted).lineLimit(1)
                }
            }
        }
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
        case .posts:    postsList
        case .tools:    toolsList
        case .ideas:    ideasList
        case .opinions: SavedOpinionsList()
        }
    }

    @ViewBuilder
    private var postsList: some View {
        if isLoadingPosts && posts.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if postsError != nil && posts.isEmpty {
            errorState(postsError)
        } else if posts.isEmpty {
            EmptyStateView(
                systemImage: "bookmark",
                title: "No saved items yet",
                message: "When you save posts, they'll appear here. Save items by clicking the bookmark icon."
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

    @ViewBuilder
    private var toolsList: some View {
        if isLoadingTools && tools.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if toolsError != nil && tools.isEmpty {
            errorState(toolsError)
        } else if tools.isEmpty {
            EmptyStateView(
                systemImage: "wrench.and.screwdriver",
                title: "No saved tools",
                message: "Tap save on any tool to keep it here."
            )
        } else {
            ScrollView {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)],
                          alignment: .leading, spacing: 10) {
                    ForEach(tools) { tool in
                        AIToolCard(tool: tool, onOpen: { path.append(MoreRoute.tool(tool.id)) })
                    }
                }
                .padding(.horizontal, 12).padding(.vertical, 10)
            }
        }
    }

    @ViewBuilder
    private var ideasList: some View {
        if isLoadingIdeas && ideas.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if ideasError != nil && ideas.isEmpty {
            errorState(ideasError)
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

    private func errorState(_ message: String?) -> some View {
        Text(message ?? "Failed to load saved posts")
            .font(LokipsFont.sans(14))
            .foregroundStyle(.lokipsError)
            .multilineTextAlignment(.center)
            .padding(40)
            .frame(maxWidth: .infinity)
    }

    private func loadCurrent() async {
        switch tab {
        case .posts: await loadPosts()
        case .tools: await loadTools()
        case .ideas: await loadIdeas()
        case .opinions: break // kept by the Opinions store
        }
    }

    private func loadPosts() async {
        isLoadingPosts = posts.isEmpty
        postsError = nil
        defer { isLoadingPosts = false }
        do {
            let (saved, _) = try await postService.savedPosts()
            // Cache only: prepend would put saved (already seen) posts into the Social feed.
            feedStore.cache(saved.filter { feedStore.post(for: $0.id) == nil })
            posts = saved
        }
        catch let e as APIError { postsError = e.errorDescription }
        catch { postsError = error.localizedDescription }
    }

    private func loadTools() async {
        isLoadingTools = tools.isEmpty
        toolsError = nil
        defer { isLoadingTools = false }
        do { tools = try await toolService.savedByMe() }
        catch let e as APIError { toolsError = e.errorDescription }
        catch { toolsError = error.localizedDescription }
    }

    private func loadIdeas() async {
        isLoadingIdeas = ideas.isEmpty
        ideasError = nil
        defer { isLoadingIdeas = false }
        do { ideas = try await innovationService.list(limit: 200).filter(\.isSaved) }
        catch let e as APIError { ideasError = e.errorDescription }
        catch { ideasError = error.localizedDescription }
    }
}
