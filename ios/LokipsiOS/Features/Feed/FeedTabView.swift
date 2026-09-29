import SwiftUI

struct FeedTabView: View {
    @Environment(\.feedStore) private var store
    @Environment(\.authStore) private var authStore
    @Environment(\.scenePhase) private var scenePhase

    var openDrawer: () -> Void = {}
    var unreadNotifications: Int = 0
    var openNotifications: () -> Void = {}
    var unreadMessages: Int = 0
    var openSearch: () -> Void = {}
    var openMessages: () -> Void = {}
    var openProfile: () -> Void = {}
    /// The drawer is open over this page: the feed leaves the accessibility
    /// tree (set here, inside the NavigationStack — the modifier doesn't cross
    /// into a hosted tab). VoiceOver focus is kept inside the drawer by its
    /// .isModal trait (MainTabView), which also covers the lower nav bar and
    /// compose button that the dim layer blocks for touch.
    var behindDrawer: Bool = false

    private let feedKind: PostService.FeedKind = .forYou

    @Binding var path: NavigationPath
    @State private var showCompose: Bool = false

    @State private var pendingNew: [Post] = []

    @State private var videoController = FeedVideoPlayerController()
    @State private var activeVideoPostId: String?
    @State private var isFeedVisible = true
    @State private var checkpointBannerVisible = false
    @State private var checkpointHeadId: String?
    @State private var scrollAnchor: String?
    @State private var videoFrames: [String: CGRect] = [:]
    @State private var feedViewportHeight: CGFloat = 0

    private struct CheckpointRowFramePreferenceKey: PreferenceKey {
        static let defaultValue: CGRect? = nil
        static func reduce(value: inout CGRect?, nextValue: () -> CGRect?) {
            value = nextValue() ?? value
        }
    }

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
                    unreadMessages: unreadMessages,
                    openDrawer: openDrawer,
                    openSearch: openSearch,
                    openVideos: { path.append(MoreRoute.videos) },
                    openMessages: openMessages,
                    openProfile: openProfile
                )
            }
            .accessibilityHidden(behindDrawer)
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
                        Color.clear.frame(height: 1).id("feed-top")
                        if (state.isRefreshing || checkpointBannerVisible) && !posts.isEmpty {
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
                                feedRow(post, index: index, lastId: posts.last?.id, proxy: proxy)
                            }
                            if state.isLoading {
                                HStack(spacing: 8) {
                                    ProgressView().tint(.lokipsBlue)
                                    Text("Loading more posts…")
                                        .font(LokipsFont.sans(13))
                                        .foregroundStyle(.lokipsMuted)
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 20)
                            } else if state.error != nil {
                                FeedErrorView(
                                    message: "Could not load more: \(state.error?.errorDescription ?? "Failed to load feed.")",
                                    isRetrying: state.isLoading,
                                    onRetry: { Task { await store.loadMore(feedKind) } }
                                )
                                .padding(16)
                            } else if !state.hasMore {
                                CaughtUpSection(
                                    isRefreshing: state.isRefreshing,
                                    onRefresh: { Task { await refreshFeed() } }
                                )
                            }
                        }
                    }
                    .scrollTargetLayout()
                }
                .scrollPosition(id: $scrollAnchor, anchor: .top)
                .coordinateSpace(name: "feed")
                .onPreferenceChange(CheckpointRowFramePreferenceKey.self) { frame in
                    guard let frame,
                          frame.minY < geo.size.height, frame.maxY > 0 else { return }
                    Task { @MainActor in autoCheckpointRefresh() }
                }
                .onPreferenceChange(FeedVideoFramesPreferenceKey.self) { frames in
                    videoFrames = frames
                    feedViewportHeight = geo.size.height
                    updateActiveVideo()
                }
                .overlay(alignment: .top) {
                    if !pendingNew.isEmpty {
                        newPostsPill()
                    }
                }
                .refreshable { await refreshFeed() }
            }
        }
        .task {
            if store.posts(feedKind).isEmpty
                || Date().timeIntervalSince(store.lastFullRefreshAt) > 120 {
                await refreshFeed()
            }
        }
        .task(id: scenePhase) {
            guard scenePhase == .active else { return }
            if Date().timeIntervalSince(store.lastFullRefreshAt) > 120, isFeedVisible {
                await refreshFeed()
            }
            while !Task.isCancelled {
                await pollForNewPosts()
                try? await Task.sleep(nanoseconds: 45_000_000_000)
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
    }

    @ViewBuilder
    private func feedRow(_ post: Post, index: Int, lastId: String?, proxy: ScrollViewProxy) -> some View {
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
        .background {
            if index + 1 == 20 {
                GeometryReader { rowGeo in
                    Color.clear.preference(
                        key: CheckpointRowFramePreferenceKey.self,
                        value: rowGeo.frame(in: .named("feed"))
                    )
                }
            }
        }
        .onAppear {
            if post.id == lastId {
                Task { await store.loadMore(feedKind) }
            }
        }
        if (index + 1) % 10 == 0 {
            WhoToFollowCard(path: $path)
        }
    }

    private func autoCheckpointRefresh() {
        let state = currentState
        let head = store.posts(feedKind).first?.id
        guard !state.isRefreshing, let head, head != checkpointHeadId else { return }
        checkpointHeadId = head
        withAnimation(.easeInOut(duration: 0.3)) { scrollAnchor = head }
        checkpointBannerVisible = true
        Task {
            await refreshFeed()
            try? await Task.sleep(nanoseconds: 450_000_000)
            let newHead = store.posts(feedKind).first?.id ?? head
            withAnimation(.easeInOut(duration: 0.3)) { scrollAnchor = newHead }
            try? await Task.sleep(nanoseconds: 900_000_000)
            withAnimation { checkpointBannerVisible = false }
        }
    }

    private func refreshFeed() async {
        await store.refresh(feedKind)
        pendingNew = []
    }

    private func pollForNewPosts() async {
        let state = currentState
        guard !state.isRefreshing, !state.postIds.isEmpty else { return }
        guard let fresh = try? await store.peekNewPosts(feedKind), !fresh.isEmpty else { return }
        let myId = authStore.user?.id
        let buffered = Set(pendingNew.map(\.id))
        let newOnes = fresh.filter {
            $0.userId != myId &&
            !buffered.contains($0.id) &&
            !MutedWords.isMuted($0.content) &&
            !AccountBlockStore.isHidden(userId: $0.userId)
        }
        guard !newOnes.isEmpty else { return }
        pendingNew = newOnes + pendingNew
    }

    private func newPostsPill() -> some View {
        Button {
            store.prependAll(pendingNew, into: feedKind)
            pendingNew = []
            if let newest = store.posts(feedKind).first?.id {
                withAnimation { scrollAnchor = newest }
            }
        } label: {
            HStack(spacing: 6) {
                Image(systemName: "arrow.up")
                    .font(.system(size: 12, weight: .bold))
                Text(pendingNew.count == 1 ? "1 new post" : "\(pendingNew.count) new posts")
                    .font(LokipsFont.sans(13, .semibold))
            }
            .foregroundStyle(.white)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .background(Color.lokipsBlue)
            .clipShape(Capsule())
            .shadow(color: .black.opacity(0.2), radius: 4, y: 2)
        }
        .buttonStyle(.plain)
        .padding(.top, 10)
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
    FeedTabView(path: .constant(NavigationPath()))
        .environment(\.authStore, AuthStore())
        .environment(\.feedStore, FeedStore())
}
