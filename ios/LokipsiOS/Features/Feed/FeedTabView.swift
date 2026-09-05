import SwiftUI

/// Home — a native rendering of the web Social home (`src/pages/Social.tsx`):
/// centered "Social | Web Network" pill tabs with a search icon, the feed, and a
/// blue compose FAB. "Web Network" navigates to the Tools marketplace (the web
/// `navigate(AI_NETWORK)`); the search icon switches to the Search tab.
struct FeedTabView: View {
    @Environment(\.feedStore) private var store
    @Environment(\.authStore) private var authStore
    @Environment(\.scenePhase) private var scenePhase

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

    /// Posts found by the background poll but not yet shown — newest first
    /// (server order), rendered as the floating "N new posts" pill.
    @State private var pendingNew: [Post] = []

    /// Feed video autoplay: ONE shared player for the whole feed (never one per
    /// card); the active video is the first >=60%-visible video post.
    @State private var videoController = FeedVideoPlayerController()
    @State private var activeVideoPostId: String?
    /// True only while the feed is the visible top view of its stack. Pushing
    /// ANY destination (Reels, post, profile) flips it false, which releases
    /// the shared player and blocks every re-arm path (preference updates,
    /// body re-evaluations from FeedStore changes, scene-phase resume) until
    /// the feed is back on screen — otherwise a like from the Reels screen
    /// could restart feed audio UNDER the reels (client issue 1).
    @State private var isFeedVisible = true
    /// Keeps the "Refreshing your feed…" banner visible for a beat after the
    /// 20-post checkpoint fires — a localhost-fast refresh would otherwise
    /// flash it for a single frame (it is the user-visible proof the
    /// checkpoint ran, and the UI test's oracle).
    @State private var checkpointBannerVisible = false
    /// Head post id the 20-post auto-refresh checkpoint last fired for. One
    /// checkpoint per distinct feed head: if a refresh brings nothing new the
    /// checkpoint stays disarmed and normal infinite scroll continues, so the
    /// user is never trapped re-reading the same 20 posts.
    @State private var checkpointHeadId: String?
    /// iOS 17 scroll-position binding — the RELIABLE way to move this list
    /// programmatically. ScrollViewReader.scrollTo silently no-ops against
    /// this lazy list (verified live: the viewport never moved), which also
    /// means the "N new posts" pill's old scroll never worked.
    @State private var scrollAnchor: String?
    /// Latest video-card frames + viewport height, cached so the active-video
    /// pass can re-run when the feed becomes visible again.
    @State private var videoFrames: [String: CGRect] = [:]
    @State private var feedViewportHeight: CGFloat = 0

    /// Frame of the 20th feed row in the feed's coordinate space — the
    /// checkpoint must fire on actual VISIBILITY, not LazyVStack
    /// materialization, which runs a couple of rows ahead of the viewport.
    private struct CheckpointRowFramePreferenceKey: PreferenceKey {
        static let defaultValue: CGRect? = nil
        static func reduce(value: inout CGRect?, nextValue: () -> CGRect?) {
            value = nextValue() ?? value
        }
    }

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
                feedList
            }
            .overlay(alignment: .bottomTrailing) { composeFAB }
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
                    // A hashtag opens the SAME results a typed search does
                    // (client 2026-08-10).
                    SearchResultsScreen(query: "#\(tag)", path: $path)
                }
            }
            .navigationDestination(for: MoreRoute.self) { route in
                MoreRouteView(route: route, path: $path)
            }
            .sheet(isPresented: $showCompose) {
                NavigationStack { ComposePostView() }
            }
            // A sheet does NOT fire onDisappear on its presenter, so without
            // this the composer slid up over a still-playing, still-audible
            // clip (client 2026-08-21).
            .onChange(of: showCompose) { _, presented in
                if presented {
                    videoController.pause()
                } else if isFeedVisible {
                    videoController.resume()
                }
            }
        }
    }

    // MARK: - Home tab bar (web: Social | Web Network pills + search)

    private var homeTabBar: some View {
        ZStack {
            HStack(spacing: 8) {
                // "Social" is always the active home tab; "Web Network" pushes the
                // Tools marketplace (web's navigate(AI_NETWORK) on pill tap).
                // PARITY-NOTE: this was the last caller of `ToolsListView(embedded:)`
                // — that flag (ToolsListView.swift:12/49) is now unused and can be
                // dropped by whoever owns that file.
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
                .padding(.trailing, 12)
            }
        }
        .padding(.vertical, 8)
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
            showCompose = true
        } label: {
            Image(systemName: "plus")
                .font(LokipsFont.sans(24, .semibold))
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

    // MARK: - Feed list

    /// Ordered, filtered (muted/blocked) posts for the tab. Thread
    /// continuations never render as standalone feed rows — the server now
    /// excludes them, and this also covers cached pages fetched before that
    /// (client 2026-08-18, issue 4; web FeedList does the same).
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
                        // 1pt, not 0: ScrollViewReader.scrollTo against a
                        // zero-sized view is unreliable (silent no-op).
                        Color.clear.frame(height: 1).id("feed-top")
                        // The client's "loading button from top": whenever a
                        // refresh runs over existing content (open, foreground
                        // return, 20-post checkpoint, pull), say so instead of
                        // silently swapping posts underneath the reader.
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
                            // Error state — feed call failed and nothing is cached.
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
                                // Load-more failure row.
                                FeedErrorView(
                                    message: "Could not load more: \(state.error?.errorDescription ?? "Failed to load feed.")",
                                    isRetrying: state.isLoading,
                                    onRetry: { Task { await store.loadMore(feedKind) } }
                                )
                                .padding(16)
                            } else if !state.hasMore {
                                // End of feed — "You're all caught up".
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
                    // Fire once the 20th row is genuinely on screen: reading
                    // 20 posts deep returns the reader to the top with the
                    // refresh banner and a fresh feed. Armed once per feed
                    // head — a refresh that brings nothing new leaves normal
                    // infinite scroll in place instead of trapping the reader.
                    guard let frame,
                          frame.minY < geo.size.height, frame.maxY > 0 else { return }
                    // Preference callbacks run during layout — hop out of the
                    // pass before mutating scroll state.
                    Task { @MainActor in autoCheckpointRefresh() }
                }
                .onPreferenceChange(FeedVideoFramesPreferenceKey.self) { frames in
                    videoFrames = frames
                    feedViewportHeight = geo.size.height
                    updateActiveVideo()
                }
                // Floating "N new posts" pill — tapping prepends the buffered
                // posts and returns to the top of the feed.
                .overlay(alignment: .top) {
                    if !pendingNew.isEmpty {
                        newPostsPill()
                    }
                }
                .refreshable { await refreshFeed() }
            }
        }
        .task {
            // Opening the APP refreshes (client 2026-08-20) — but returning to
            // Social from another tab or page must NOT (client 2026-08-17).
            // The store-level timestamp survives view recreation, so only a
            // cold start (empty store) or genuine staleness refreshes here.
            if store.posts(feedKind).isEmpty
                || Date().timeIntervalSince(store.lastFullRefreshAt) > 120 {
                await refreshFeed()
            }
        }
        // Poll page 1 every ~45s, but ONLY while the app is foregrounded.
        // Re-entering .active restarts the task, which polls immediately —
        // doubling as the on-resume refresh check (Android parity).
        .task(id: scenePhase) {
            guard scenePhase == .active else { return }
            // Coming back to a stale foreground = "opening the app": run the
            // full visible refresh. A quick app-switch keeps the gentler
            // new-posts pill flow instead of yanking anything.
            if Date().timeIntervalSince(store.lastFullRefreshAt) > 120, isFeedVisible {
                await refreshFeed()
            }
            while !Task.isCancelled {
                await pollForNewPosts()
                try? await Task.sleep(nanoseconds: 45_000_000_000)
            }
        }
        // Pause inline video on app background, resume on return — but only
        // resume when the feed is actually the visible screen (this view stays
        // in the NavigationStack hierarchy while covered, so its onChange
        // still fires under a pushed Reels screen).
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background, .inactive: videoController.pause()
            case .active: if isFeedVisible { videoController.resume() }
            @unknown default: break
            }
        }
        // Re-arm autoplay when the feed comes back on screen (pop from a push).
        .onAppear {
            isFeedVisible = true
            updateActiveVideo()
        }
        // Fires on ANY push over the feed too, not just tab switches: hard
        // release so nothing can keep sounding under the covering screen.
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
                // Opens the Videos reel positioned at this post.
                // PARITY-TODO(2H): VideosView consumes .lokipsOpenVideos startPostId
                NotificationCenter.default.post(
                    name: .lokipsOpenVideos, object: nil, userInfo: ["postId": p.id]
                )
                path.append(MoreRoute.videos)
            },
            inlinePlayer: post.id == activeVideoPostId ? videoController : nil
        )
        .background {
            // Report this video card's frame (viewport space) for autoplay.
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
            // 20-post auto-refresh checkpoint (client 2026-08-20): report this
            // row's frame; the checkpoint fires only when it actually enters
            // the viewport (materialization runs ahead of what the user sees).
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
            // Infinite scroll trigger.
            if post.id == lastId {
                Task { await store.loadMore(feedKind) }
            }
        }
        // "Who to follow" is interleaved after every 10th post (10, 20, 30, …),
        // rather than shown once at the top of the feed.
        if (index + 1) % 10 == 0 {
            WhoToFollowCard(path: $path)
        }
    }

    // MARK: - Feed freshness (poll + pill)

    /// Scroll-depth checkpoint: fires when the 20th post becomes visible.
    /// Scrolls to the top FIRST (so the refresh banner is what the user sees),
    /// then refreshes. `checkpointHeadId` keeps it one-shot per feed head.
    private func autoCheckpointRefresh() {
        let state = currentState
        let head = store.posts(feedKind).first?.id
        guard !state.isRefreshing, let head, head != checkpointHeadId else { return }
        checkpointHeadId = head
        // Immediately + again after the refresh settles: the first move can
        // lose to in-flight swipe deceleration; the second is authoritative.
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
        // A full refresh already surfaced everything new — the pill would be stale.
        pendingNew = []
    }

    /// One background poll of page 1. Buffers posts that are (a) not already in
    /// the tab, (b) not the viewer's own, (c) not muted/blocked, (d) not already
    /// buffered. No-op while the initial load/refresh is still settling.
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
        // Newer polls return newer posts — keep them ahead of the older buffer.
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

    // MARK: - Video autoplay

    private func updateActiveVideo() {
        // HARD GATE: while another screen covers the feed, a FeedStore update
        // (e.g. a like made on the Reels screen) re-evaluates this body and
        // can re-fire the frame preference — (re)starting playback here would
        // put feed audio UNDER the reels. Never arm the player unless the
        // feed is the visible top view; make sure it stays released instead.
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

// MARK: - Error / caught-up sections

/// Retry card shown when a feed call failed — port of web's FeedErrorState.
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

/// Persistent end-of-feed banner — port of web's "You're all caught up" section.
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
