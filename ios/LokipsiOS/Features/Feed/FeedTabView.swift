import SwiftUI

/// Home — a native rendering of the web Social home (`src/pages/Social.tsx`):
/// centered "Social | Web Network" pill tabs with a search icon, the feed, and a
/// blue compose FAB. "Web Network" navigates to the Tools marketplace (the web
/// `navigate(AI_NETWORK)`); the search icon switches to the Search tab.
struct FeedTabView: View {
    @Environment(\.feedStore) private var store
    @Environment(\.authStore) private var authStore

    /// Web mobile header callbacks (provided by the shell).
    var openDrawer: () -> Void = {}
    var unreadNotifications: Int = 0
    var openNotifications: () -> Void = {}

    /// The web home surfaces a single "Social" feed (no For-You/Following/
    /// Trending sub-tabs), so the home shows the main feed.
    private let feedKind: PostService.FeedKind = .forYou

    /// Owned by the shell (MainTabView) so drawer destinations can be pushed
    /// onto the home stack — "back" then returns to the feed, not Profile.
    @Binding var path: NavigationPath
    @State private var showCompose: Bool = false
    /// "Social | Web Network" toggles content INLINE (web SPA behavior — same
    /// shell, no push/new page).
    @State private var homeTab: HomeTab = .social

    enum HomeTab { case social, webNetwork }

    enum Route: Hashable {
        case post(String)         // post id
        case profile(String)      // username
        case hashtag(String)
    }

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                homeTabBar
                Divider().overlay(Color.lokipsBorder)
                Group {
                    switch homeTab {
                    case .social:     feedList
                    case .webNetwork: ToolsListView(path: $path, embedded: true)
                    }
                }
                // Web swaps the inline content instantly — no slide/fade transition.
                .transaction { $0.animation = nil }
            }
            .overlay(alignment: .bottomTrailing) { composeFAB }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button(action: openDrawer) {
                        Image(systemName: "line.3.horizontal")
                            .font(LokipsFont.sans(18, .semibold))
                            .foregroundStyle(.lokipsInk)
                    }
                }
                ToolbarItem(placement: .principal) {
                    Image("LokipsLogo").resizable().scaledToFill()
                        .frame(width: 30, height: 30).clipShape(Circle())
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button(action: openNotifications) {
                        Image(systemName: "bell")
                            .font(.system(size: 18))
                            .foregroundStyle(.lokipsInk)
                            .overlay(alignment: .topTrailing) {
                                if unreadNotifications > 0 {
                                    Text(unreadNotifications > 9 ? "9+" : "\(unreadNotifications)")
                                        .font(LokipsFont.sans(9, .bold))
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 4).padding(.vertical, 1)
                                        .background(Color.lokipsError)
                                        .clipShape(Capsule())
                                        .offset(x: 8, y: -6)
                                }
                            }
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
            .navigationDestination(for: MoreRoute.self) { route in
                MoreRouteView(route: route, path: $path)
            }
            .sheet(isPresented: $showCompose) {
                NavigationStack { ComposePostView() }
            }
        }
    }

    // MARK: - Home tab bar (web: Social | Web Network pills + search)

    private var homeTabBar: some View {
        ZStack {
            HStack(spacing: 8) {
                pill("Social", active: homeTab == .social) { selectHome(.social) }
                pill("Web Network", active: homeTab == .webNetwork) { selectHome(.webNetwork) }
            }
            HStack {
                Spacer()
                Button {
                    NotificationCenter.default.post(name: .lokipsOpenSearch, object: nil)
                } label: {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 18))
                        .foregroundStyle(.lokipsMuted)
                }
                .padding(.trailing, 12)
            }
        }
        .padding(.vertical, 8)
    }

    /// Switch the inline home tab with NO animation — the web swaps Social /
    /// Web Network instantly (no slide/fade of the pill or the content).
    private func selectHome(_ tab: HomeTab) {
        guard homeTab != tab else { return }
        var t = Transaction()
        t.disablesAnimations = true
        withTransaction(t) { homeTab = tab }
    }

    /// Active pill uses the web home's literal #296CD8 (Social.tsx inline style).
    private func pill(_ title: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(LokipsFont.sans(15, .medium))
                .foregroundStyle(active ? .white : Color.lokipsMuted)
                .padding(.horizontal, 24)
                .padding(.vertical, 8)
                .background(active ? Color(hex: 0x296CD8) : Color.clear)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    // MARK: - Compose FAB

    private var composeFAB: some View {
        Button {
            if homeTab == .webNetwork { path.append(MoreRoute.publishTool) }
            else { showCompose = true }
        } label: {
            Image(systemName: "plus")
                .font(LokipsFont.sans(24, .semibold))
                .foregroundStyle(.white)
                .frame(width: 56, height: 56)
                .background(Color.lokipsBlue)
                .clipShape(Circle())
                .shadow(color: .black.opacity(0.2), radius: 6, y: 2)
        }
        .padding(.trailing, 18)
        .padding(.bottom, 18)
    }

    // MARK: - Feed list

    private var feedList: some View {
        let state = currentState
        let posts = store.posts(feedKind)

        return ScrollView {
            LazyVStack(spacing: 0) {
                if !(state.isRefreshing && posts.isEmpty) {
                    SocialDiscoverSection(posts: posts, path: $path)
                }
                if state.isRefreshing && posts.isEmpty {
                    ForEach(0..<5, id: \.self) { _ in
                        PostCardSkeleton()
                        Divider()
                    }
                } else if posts.isEmpty {
                    EmptyStateView(
                        systemImage: "sparkles",
                        title: "No posts yet",
                        message: "Be the first to share something.",
                        action: ("Compose a post", { showCompose = true })
                    )
                    .padding(.top, 40)
                } else {
                    ForEach(posts.filter { !MutedWords.isMuted($0.content) && !AccountBlockStore.isHidden(userId: $0.userId) }) { post in
                        PostCardView(
                            postId: post.id,
                            onOpenDetail: { p in path.append(Route.post(p.id)) },
                            onOpenProfile: { handle in path.append(Route.profile(handle)) },
                            onOpenHashtag: { tag in path.append(Route.hashtag(tag)) }
                        )
                        .onAppear {
                            // Infinite scroll trigger.
                            if post.id == posts.last?.id {
                                Task { await store.loadMore(feedKind) }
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
            await store.refresh(feedKind)
        }
        .task {
            if store.posts(feedKind).isEmpty {
                await store.refresh(feedKind)
            }
        }
    }

    private var currentState: FeedStore.TabState {
        switch feedKind {
        case .forYou:    return store.forYou
        case .following: return store.following
        case .trending:  return store.trending
        }
    }
}

#Preview {
    FeedTabView(path: .constant(NavigationPath()))
        .environment(\.authStore, AuthStore())
        .environment(\.feedStore, FeedStore())
}
