import SwiftUI

/// Root of the Social tab. Three segmented feeds (For You / Following /
/// Trending) sharing the same FeedStore.
struct FeedTabView: View {
    @Environment(\.feedStore) private var store
    @Environment(\.authStore) private var authStore

    @State private var tab: PostService.FeedKind = .forYou
    @State private var path = NavigationPath()
    @State private var showCompose: Bool = false

    enum Route: Hashable {
        case post(String)         // post id
        case profile(String)      // username
        case hashtag(String)
    }

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                tabBar
                Divider()
                feedList
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Image("LokipsLogo").resizable().scaledToFill()
                        .frame(width: 30, height: 30).clipShape(Circle())
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showCompose = true } label: {
                        Image(systemName: "square.and.pencil")
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(.lokipsBlue)
                    }
                }
            }
            .navigationDestination(for: Route.self) { route in
                switch route {
                case .post(let id):
                    PostDetailView(postId: id, path: $path)
                case .profile(let username):
                    ProfileView(username: username, path: $path)
                case .hashtag(let tag):
                    HashtagFeedView(tag: tag, path: $path)
                }
            }
            .sheet(isPresented: $showCompose) {
                NavigationStack {
                    ComposePostView()
                }
            }
        }
    }

    // MARK: - Segmented tab bar

    private var tabBar: some View {
        HStack(spacing: 0) {
            tabButton("For You", kind: .forYou)
            tabButton("Following", kind: .following)
            tabButton("Trending", kind: .trending)
        }
        .frame(height: 44)
    }

    private func tabButton(_ title: String, kind: PostService.FeedKind) -> some View {
        Button {
            withAnimation(.snappy(duration: 0.18)) { tab = kind }
            // Load if empty.
            let posts = store.posts(kind)
            if posts.isEmpty {
                Task { await store.refresh(kind) }
            }
        } label: {
            VStack(spacing: 6) {
                Text(title)
                    .font(LokipsFont.sans(15, tab == kind ? .bold : .regular))
                    .foregroundStyle(tab == kind ? Color.lokipsInk : Color.lokipsMuted)
                Capsule()
                    .fill(tab == kind ? Color.lokipsBlue : Color.clear)
                    .frame(width: 32, height: 3)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // MARK: - Feed list

    private var feedList: some View {
        let state = currentState
        let posts = store.posts(tab)

        return ScrollView {
            LazyVStack(spacing: 0) {
                if state.isRefreshing && posts.isEmpty {
                    ForEach(0..<5, id: \.self) { _ in
                        PostCardSkeleton()
                        Divider()
                    }
                } else if posts.isEmpty {
                    EmptyStateView(
                        systemImage: "sparkles",
                        title: "No posts yet",
                        message: tab == .following
                            ? "Follow some people and their posts show up here."
                            : "Be the first to share something.",
                        action: ("Compose a post", { showCompose = true })
                    )
                    .padding(.top, 40)
                } else {
                    ForEach(posts) { post in
                        PostCardView(
                            postId: post.id,
                            onOpenDetail: { p in path.append(Route.post(p.id)) },
                            onOpenProfile: { handle in path.append(Route.profile(handle)) },
                            onOpenHashtag: { tag in path.append(Route.hashtag(tag)) }
                        )
                        .onAppear {
                            // Infinite scroll trigger.
                            if post.id == posts.last?.id {
                                Task { await store.loadMore(tab) }
                            }
                        }
                    }
                    if state.isLoading {
                        ProgressView().padding(20)
                    }
                }
            }
        }
        .refreshable {
            await store.refresh(tab)
        }
        .task(id: tab) {
            if store.posts(tab).isEmpty {
                await store.refresh(tab)
            }
        }
    }

    private var currentState: FeedStore.TabState {
        switch tab {
        case .forYou:    return store.forYou
        case .following: return store.following
        case .trending:  return store.trending
        }
    }
}

#Preview {
    FeedTabView()
        .environment(\.authStore, AuthStore())
        .environment(\.feedStore, FeedStore())
}
