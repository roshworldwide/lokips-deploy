import SwiftUI

struct FeedTabView: View {
    @Environment(\.feedStore) private var store
    @Environment(\.authStore) private var authStore
    @Environment(\.scenePhase) private var scenePhase

    var openDrawer: () -> Void = {}
    var unreadNotifications: Int = 0
    var openNotifications: () -> Void = {}
    var unreadMessages: Int = 0
    var openDrops: () -> Void = {}
    var openSearch: () -> Void = {}
    var openMessages: () -> Void = {}
    /// The drawer is open over this page: the feed leaves the accessibility
    /// tree (set here, inside the NavigationStack — the modifier doesn't cross
    /// into a hosted tab). VoiceOver focus is kept inside the drawer by its
    /// .isModal trait (MainTabView), which also covers the lower nav bar and
    /// compose button that the dim layer blocks for touch.
    var behindDrawer: Bool = false
    /// Drops lies over this page (MainTabView): the feed is off screen, as when
    /// another tab shows — out of the accessibility tree, its video stopped, a
    /// due new feed left for when it's back.
    var covered: Bool = false

    private let feedKind: PostService.FeedKind = .forYou

    @Binding var path: NavigationPath
    /// The Refer & User Fest screens are registered on this stack, the one the side menu pushes onto.
    let referStore: ReferStore
    @State private var showCompose: Bool = false

    @State private var videoController = FeedVideoPlayerController()
    @State private var activeVideoPostId: String?
    @State private var isFeedVisible = true
    /// The visible refresh after the app reopens (see `reopenRefresh`).
    @State private var reopenRefreshing = false
    @State private var videoFrames: [String: CGRect] = [:]
    @State private var feedViewportHeight: CGFloat = 0

    enum Route: Hashable {
        case post(String)
        case profile(String)
        case hashtag(String)
    }

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                homeTabBar
                Divider().overlay(Color.lokipsBorder)
                feedList
            }
            .overlay(alignment: .bottomTrailing) { composeFAB }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                LowerNavBar(
                    page: .home,
                    unreadMessages: unreadMessages,
                    openHome: openDrawer,
                    openClips: { path.append(MoreRoute.videos) },
                    openDrops: openDrops,
                    openSearch: openSearch,
                    openMessages: openMessages
                )
            }
            .accessibilityHidden(behindDrawer || covered)
            .task { await Analytics.shared.track(.feedViewed, ["source": .string(feedKind.analyticsSource)]) }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    DrawerAvatar(action: openDrawer)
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
                    SearchResultsScreen(query: "#\(tag)", path: $path)
                }
            }
            .navigationDestination(for: MoreRoute.self) { route in
                MoreRouteView(route: route, path: $path)
            }
            .referDestinations(store: referStore)
            .sheet(isPresented: $showCompose) {
                NavigationStack { ComposePostView() }
            }
            .onChange(of: showCompose) { _, presented in
                if presented {
                    videoController.pause()
                } else if isFeedVisible {
                    videoController.resume()
                }
            }
        }
    }

    private var homeTabBar: some View {
        ZStack {
            HStack(spacing: 8) {
                pill("Social", active: true) {}
                pill("Web Network", active: false) { path.append(MoreRoute.tools) }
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
                .accessibilityLabel("Search")
                .accessibilityIdentifier("feed-header-search")
                .padding(.trailing, 12)
            }
        }
        .padding(.vertical, 8)
    }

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

    private var composeFAB: some View {
        Button {
            showCompose = true
        } label: {
            // A fixed-size glyph: it sits in a fixed 56 pt circle, so it must not
            // grow with Dynamic Type (at the accessibility sizes it overflowed).
            Image(systemName: "plus")
                .font(.system(size: 24, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 56, height: 56)
                .background(Color.lokipsBlue)
                .clipShape(Circle())
                .shadow(color: .black.opacity(0.2), radius: 6, y: 2)
        }
        .accessibilityLabel("Compose post")
        .padding(.trailing, 18)
        .padding(.bottom, 18)
    }

    private var visiblePosts: [Post] {
        store.posts(feedKind).filter {
            ($0.threadId == nil || $0.isThreadHead) &&
            !MutedWords.isMuted($0.content) &&
            !AccountBlockStore.isHidden(userId: $0.userId)
        }
    }

    private var feedList: some View {
        let state = currentState
        let posts = visiblePosts

        return GeometryReader { geo in
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 0) {
                        if state.isRefreshing && !posts.isEmpty && !reopenRefreshing {
                            HStack(spacing: 8) {
                                ProgressView().tint(.lokipsBlue)
                                Text("Refreshing your feed…")
                                    .font(LokipsFont.sans(13, .semibold))
                                    .foregroundStyle(.lokipsMuted)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .background(Color.lokipsHover)
                            .accessibilityElement(children: .combine)
                            .accessibilityIdentifier("feed-refresh-banner")
                            .transition(.move(edge: .top).combined(with: .opacity))
                        }
                        if state.isRefreshing && posts.isEmpty {
                            ForEach(0..<5, id: \.self) { _ in
                                PostCardSkeleton()
                                Divider()
                            }
                        } else if state.error != nil && posts.isEmpty {
                            FeedErrorView(
                                message: state.error?.errorDescription ?? "Failed to load feed.",
                                isRetrying: state.isRefreshing,
                                onRetry: { Task { await refreshFeed() } }
                            )
                            .padding(16)
                        } else if posts.isEmpty {
                            EmptyStateView(
                                systemImage: "sparkles",
                                title: "No posts yet",
                                message: "Be the first to share something.",
                                action: ("Compose a post", { showCompose = true })
                            )
                            .padding(.top, 40)
                        } else {
                            ForEach(Array(posts.enumerated()), id: \.element.id) { index, post in
                                feedRow(post, index: index)
                            }
                            // One feed per load (at most 20 posts): its end offers a new
                            // feed instead of loading more.
                            if state.error != nil {
                                FeedErrorView(
                                    message: "Could not refresh: \(state.error?.errorDescription ?? "Failed to load feed.")",
                                    isRetrying: state.isRefreshing,
                                    onRetry: { Task { await refreshFeed() } }
                                )
                                .padding(16)
                            } else {
                                CaughtUpSection(
                                    isRefreshing: state.isRefreshing,
                                    onRefresh: { Task { await refreshFeed() } }
                                )
                            }
                        }
                    }
                }
                .coordinateSpace(name: "feed")
                .onPreferenceChange(FeedVideoFramesPreferenceKey.self) { frames in
                    videoFrames = frames
                    feedViewportHeight = geo.size.height
                    updateActiveVideo()
                }
                // In a task of its own: the refresh redraws the feed, and SwiftUI
                // cancels the pull's task when that happens mid-refresh — the
                // request then never went out and the feed stayed as it was.
                .refreshable { await Task { await refreshFeed() }.value }
                // A new scroll view for each new feed, so it's read from the top
                // (a failed refresh keeps the old one where it was). Opening at
                // the top means only the rows there are laid out and reported as
                // viewed: scrolling the old view up after the swap laid the new
                // rows out at the old offset first, and they reported before the
                // jump. A post the feed brings back (the fallback to seen posts)
                // also gets a fresh card, which reports again once on screen.
                .id(store.feedRound)
            }
        }
        .overlay(alignment: .top) { feedTopOverlay }
        // A new feed, the same way the Refresh button gets one: the first
        // time the feed is on screen, and every time the app is opened again
        // (FeedStore.newFeedDue): at once if the feed is on screen, else when it
        // next is — visibly, over the feed that was left. Coming back from a
        // post or another tab keeps the feed, however long it took.
        .task {
            if store.takeNewFeedDue(feedKind) { await reopenRefresh() }
        }
        .onChange(of: store.newFeedDue) { _, due in
            guard due, isFeedVisible, store.takeNewFeedDue(feedKind) else { return }
            Task { await reopenRefresh() }
        }
        // The "N new posts" pill: ask as soon as the feed is in view (back from
        // a page, a tab or a tag), then every 2 minutes while it stays there.
        .task(id: isFeedVisible) {
            guard isFeedVisible else { return }
            await store.checkNewPosts()
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(120))
                if Task.isCancelled { return }
                await store.checkNewPosts()
            }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background, .inactive: videoController.pause()
            case .active: if isFeedVisible { videoController.resume() }
            @unknown default: break
            }
        }
        .onAppear {
            isFeedVisible = true
            updateActiveVideo()
        }
        .onDisappear {
            isFeedVisible = false
            activeVideoPostId = nil
            videoController.release()
        }
        // Covered and uncovered by Drops: the same as disappearing and
        // appearing (a due new feed included).
        .onChange(of: covered) { _, isCovered in
            if isCovered {
                isFeedVisible = false
                activeVideoPostId = nil
                videoController.release()
            } else {
                isFeedVisible = true
                updateActiveVideo()
                if store.takeNewFeedDue(feedKind) { Task { await reopenRefresh() } }
            }
        }
    }

    @ViewBuilder
    private func feedRow(_ post: Post, index: Int) -> some View {
        let isVideoPost = post.mediaType == .video && !post.media.isEmpty
        PostCardView(
            postId: post.id,
            onOpenDetail: { p in path.append(Route.post(p.id)) },
            onOpenProfile: { handle in path.append(Route.profile(handle)) },
            onOpenHashtag: { tag in path.append(Route.hashtag(tag)) },
            onOpenVideo: { p in
                NotificationCenter.default.post(
                    name: .lokipsOpenVideos, object: nil, userInfo: ["postId": p.id]
                )
                path.append(MoreRoute.videos)
            },
            inlinePlayer: post.id == activeVideoPostId ? videoController : nil
        )
        .background {
            if isVideoPost {
                GeometryReader { proxy in
                    Color.clear.preference(
                        key: FeedVideoFramesPreferenceKey.self,
                        value: [post.id: proxy.frame(in: .named("feed"))]
                    )
                }
            }
        }
        if (index + 1) % 10 == 0 {
            WhoToFollowCard(path: $path)
        }
    }

    private func refreshFeed() async {
        await store.refresh(feedKind)
    }

    /// The app opened again: the feed that was left stays on screen under a
    /// "Refreshing your feed…" chip for about a second, then the new feed
    /// replaces it from the top (client spec 2026-10-03). With nothing on
    /// screen yet it's a plain first load.
    private func reopenRefresh() async {
        guard !visiblePosts.isEmpty else { return await refreshFeed() }
        withAnimation(.easeOut(duration: 0.2)) { reopenRefreshing = true }
        try? await Task.sleep(for: .milliseconds(600))
        await store.refresh(feedKind)
        withAnimation(.easeOut(duration: 0.2)) { reopenRefreshing = false }
    }

    /// The pill's tap: a new feed with the posts it announced first.
    private func refreshFromPill() async {
        await store.refresh(feedKind, since: store.servedAt)
    }

    private var newPostsLabel: String {
        let n = store.newPosts.count
        if n == 1 { return "1 new post" }
        return "\(n > 99 ? "99+" : String(n)) new posts"
    }

    /// Pinned to the top of the feed, wherever it's scrolled: the reopen
    /// refresh chip, or else Twitter-style "N new posts" with the authors.
    @ViewBuilder
    private var feedTopOverlay: some View {
        if reopenRefreshing {
            HStack(spacing: 8) {
                ProgressView().tint(.white)
                Text("Refreshing your feed…")
                    .font(LokipsFont.sans(13, .semibold))
                    .foregroundStyle(.white)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(Color.lokipsBlue, in: Capsule())
            .shadow(color: .black.opacity(0.15), radius: 6, y: 2)
            .padding(.top, 10)
            .transition(.move(edge: .top).combined(with: .opacity))
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("feed-reopen-refresh")
        } else if store.newPosts.count > 0 && !currentState.isRefreshing {
            Button { Task { await refreshFromPill() } } label: {
                HStack(spacing: 8) {
                    Image(systemName: "arrow.up").font(.system(size: 13, weight: .bold))
                    if !store.newPosts.authors.isEmpty {
                        HStack(spacing: -8) {
                            ForEach(store.newPosts.authors) { author in
                                // On white, as in the feed: the initials' tint is see-through.
                                UserAvatar(name: author.name, imageURL: author.avatar, size: 24)
                                    .background(Circle().fill(Color.white))
                                    .overlay(Circle().stroke(Color.lokipsBlue, lineWidth: 2))
                            }
                        }
                    }
                    Text(newPostsLabel).font(LokipsFont.sans(14, .semibold))
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 14)
                .padding(.vertical, 7)
                .background(Color.lokipsBlue, in: Capsule())
                .shadow(color: .black.opacity(0.18), radius: 6, y: 2)
            }
            .buttonStyle(.plain)
            .padding(.top, 10)
            .transition(.move(edge: .top).combined(with: .opacity))
            .accessibilityLabel(newPostsLabel)
            .accessibilityHint("Shows them at the top of your feed")
            .accessibilityIdentifier("feed-new-posts-pill")
        }
    }

    private func updateActiveVideo() {
        guard isFeedVisible else {
            activeVideoPostId = nil
            videoController.release()
            return
        }
        guard feedViewportHeight > 0 else { return }
        let posts = visiblePosts
        let orderedVideoIds = posts
            .filter { $0.mediaType == .video && !$0.media.isEmpty }
            .map(\.id)
        let active = activeFeedVideoPostId(
            frames: videoFrames,
            viewportHeight: feedViewportHeight,
            orderedVideoIds: orderedVideoIds
        )
        guard active != activeVideoPostId else { return }
        activeVideoPostId = active
        let url = active
            .flatMap { id in posts.first(where: { $0.id == id })?.media.first }
            .flatMap(URL.init(string:))
        videoController.setActive(url: url)
    }

    private var currentState: FeedStore.TabState {
        switch feedKind {
        case .forYou:    return store.forYou
        case .following: return store.following
        case .trending:  return store.trending
        }
    }
}

struct FeedErrorView: View {
    let message: String
    var isRetrying: Bool = false
    var onRetry: () -> Void = {}

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 26))
                .foregroundStyle(.lokipsError)
            Text(message)
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsError)
                .multilineTextAlignment(.center)
            Button {
                onRetry()
            } label: {
                HStack(spacing: 8) {
                    if isRetrying {
                        ProgressView().tint(.white).scaleEffect(0.8)
                    } else {
                        Image(systemName: "arrow.clockwise").font(.system(size: 14))
                    }
                    Text("Tap to retry").font(LokipsFont.sans(14, .medium))
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 18)
                .padding(.vertical, 10)
                .background(Color.lokipsError)
                .clipShape(Capsule())
            }
            .disabled(isRetrying)
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity)
        .padding(24)
        .background(Color.lokipsError.opacity(0.10))
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsError.opacity(0.4), lineWidth: 1))
    }
}

private struct CaughtUpSection: View {
    let isRefreshing: Bool
    var onRefresh: () -> Void

    var body: some View {
        VStack(spacing: 6) {
            Image(systemName: "checkmark")
                .font(.system(size: 22))
                .foregroundStyle(.lokipsMuted)
                .frame(width: 48, height: 48)
                .background(Color.lokipsHover)
                .clipShape(Circle())
            Text("You're all caught up")
                .font(LokipsFont.sans(18, .bold))
                .foregroundStyle(.lokipsInk)
            Text("You have seen all new posts. Refresh for more content.")
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
            Button {
                onRefresh()
            } label: {
                HStack(spacing: 8) {
                    if isRefreshing {
                        ProgressView().tint(.white).scaleEffect(0.8)
                    }
                    Text(isRefreshing ? "Refreshing…" : "Refresh Feed")
                        .font(LokipsFont.sans(14, .bold))
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 24)
                .padding(.vertical, 10)
                .background(isRefreshing ? Color.lokipsBlueDisabled : Color.lokipsBlue)
                .clipShape(Capsule())
            }
            .disabled(isRefreshing)
            .buttonStyle(.plain)
            .padding(.top, 10)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 40)
        .padding(.horizontal, 20)
    }
}

#Preview {
    FeedTabView(path: .constant(NavigationPath()), referStore: ReferSession().store)
        .environment(\.authStore, AuthStore())
        .environment(\.feedStore, FeedStore())
}
