import SwiftUI
import AVKit

/// A runtime reel — backed by a real Post (`postId` set).
struct VideoReel: Identifiable {
    let id: String
    let authorId: String
    let authorName: String
    let authorHandle: String
    let authorAvatar: String?
    let video: String
    var caption: String = ""
    var likes: Int
    var reposts: Int
    var comments: Int
    var liked: Bool
    var reposted: Bool
    let postId: String?
}

// `.lokipsOpenVideos` is declared in Features/Feed/FeedVideoAutoplay.swift —
// the feed posts it (userInfo["postId"]) when a feed video is tapped; this
// screen consumes it to start the pager positioned on that post.

/// Latches the most recent `.lokipsOpenVideos` request so a `VideosView`
/// created AFTER the notification fired can still start on the right post
/// (NotificationCenter posts are synchronous; a view pushed by the same tap
/// subscribes too late to hear them).
@MainActor
final class VideosLaunch {
    static let shared = VideosLaunch()
    private var startPostId: String?
    private var token: NSObjectProtocol?

    private init() {
        token = NotificationCenter.default.addObserver(
            forName: .lokipsOpenVideos, object: nil, queue: .main
        ) { [weak self] note in
            MainActor.assumeIsolated {
                self?.startPostId = note.userInfo?["postId"] as? String
            }
        }
    }

    /// One-shot read of the pending start post.
    func consume() -> String? {
        defer { startPostId = nil }
        return startPostId
    }
}

/// Videos / Reels — vertical TikTok-style player (web `Videos.tsx`). Only real
/// video posts (full like/repost/comment/share/follow) loaded from the
/// personalized video feed (`contentType: "video"`) with cursor pagination —
/// no demo/mock clips: an empty result renders the (truthful) empty state once
/// loading settles. Tap to pause/play; loading spinner while buffering.
struct VideosView: View {
    @Binding var path: NavigationPath
    @Environment(\.dismiss) private var dismiss
    @Environment(\.feedStore) private var feedStore
    @Environment(\.authStore) private var authStore

    @State private var reels: [VideoReel] = []
    @State private var currentId: String?
    // Reels autoplay WITH sound; the rail's mute toggle is the opt-out.
    @State private var muted = false
    @State private var paused = false
    @State private var followed: Set<String> = []
    @State private var loadingReels: Set<String> = []
    /// Reels whose player hard-failed — drives the ⚠️ "Video failed to load" overlay.
    @State private var erroredReels: Set<String> = []
    /// 0..1 playback fraction per reel, reported ~4x/sec by the active player.
    @State private var progress: [String: Double] = [:]
    @State private var isLoading = true
    @State private var isLoadingMore = false
    @State private var nextCursor: String?
    /// Post id the pager should open on (feed video tap), applied once loaded.
    @State private var pendingStartPostId: String?
    /// Actions with a server call in flight ("like:<id>" / "repost:<id>").
    /// Rapid taps must not stack optimistic toggles onto unresolved requests
    /// (client bug: like/repost "taking multiple inputs").
    @State private var togglingIds: Set<String> = []
    /// Set when a push (View Post / profile) auto-paused playback, so popping
    /// back resumes — while a manual pause stays paused.
    @State private var resumeOnAppear = false

    private let postService = PostService()
    private let followService = FollowService()

    var body: some View {
        Group {
            if isLoading && reels.isEmpty {
                // Still fetching: a black screen with a spinner, NOT "No Videos
                // Yet". The empty state is only truthful once the load settled.
                ZStack {
                    Color.black
                    ProgressView().tint(.white)
                }
            } else if reels.isEmpty {
                emptyState
            } else {
                pager
            }
        }
        .ignoresSafeArea()
        .background(.black)
        .toolbar(.hidden, for: .navigationBar)
        .statusBarHidden()
        .onChange(of: currentId) { oldValue, newValue in
            // Direction comes from the move within the reels array; the pager
            // itself only reports the new id.
            if let oldValue, let newValue,
               let from = reels.firstIndex(where: { $0.id == oldValue }),
               let to = reels.firstIndex(where: { $0.id == newValue }), from != to {
                Task {
                    await Analytics.shared.track(.videoSwiped, [
                        "direction": .string(to > from ? "next" : "previous"),
                    ])
                }
            }
            paused = false   // resume when swiping to a new reel
            // Android resets the bar to 0 the moment a page goes inactive.
            progress.removeAll()
            maybeLoadMore(after: newValue)
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenVideos)) { note in
            guard let postId = note.userInfo?["postId"] as? String else { return }
            pendingStartPostId = postId
            // While the initial load is in flight, `load()` applies the pending
            // start itself once the page lands (avoids racing the reels reset).
            if !isLoading { Task { await applyPendingStart() } }
        }
        .task {
            // A feed tap may have latched a start post before this view existed.
            if let latched = VideosLaunch.shared.consume() { pendingStartPostId = latched }
            await load()
        }
        // Pushing View Post / a profile over the reels must NOT leave this
        // reel's audio running under the new screen (client bug: two videos
        // audible at once). Auto-pause on cover, auto-resume on return —
        // unless the viewer had paused manually.
        .onDisappear {
            if !paused {
                paused = true
                resumeOnAppear = true
            }
        }
        .onAppear {
            if resumeOnAppear {
                paused = false
                resumeOnAppear = false
            }
        }
    }

    private var emptyState: some View {
        ZStack {
            Color.black
            VStack(spacing: 8) {
                Text("🎬").font(.system(size: 64)).padding(.bottom, 8)
                Text("No Videos Yet")
                    .font(LokipsFont.sans(24, .bold)).foregroundStyle(.white)
                Text("When users post videos on the Social feed, they'll appear here as reels.")
                    .font(LokipsFont.sans(15)).foregroundStyle(.white.opacity(0.7))
                    .multilineTextAlignment(.center)
            }
            .padding(20)
            VStack {
                HStack {
                    backButton
                    Spacer()
                }
                .padding(.horizontal, 16).padding(.top, 56)
                Spacer()
            }
        }
    }

    private var pager: some View {
        GeometryReader { geo in
            ScrollView(.vertical) {
                LazyVStack(spacing: 0) {
                    ForEach(reels) { reel in
                        reelPage(reel, size: geo.size)
                            .frame(width: geo.size.width, height: geo.size.height)
                            .id(reel.id)
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.paging)
            .scrollPosition(id: $currentId)
        }
    }

    private var backButton: some View {
        Button { dismiss() } label: {
            Image(systemName: "arrow.left").font(.system(size: 18, weight: .semibold))
                .foregroundStyle(.white).frame(width: 40, height: 40)
                .background(.black.opacity(0.35)).clipShape(Circle())
        }
    }

    private func reelPage(_ reel: VideoReel, size: CGSize) -> some View {
        let isCurrent = currentId == reel.id
        return ZStack {
            ReelPlayer(url: reel.video, isActive: isCurrent, paused: paused && isCurrent, muted: muted,
                       onLoadingChange: { loading in
                           if loading { loadingReels.insert(reel.id) } else { loadingReels.remove(reel.id) }
                       },
                       onErrorChange: { failed in
                           if failed { erroredReels.insert(reel.id) } else { erroredReels.remove(reel.id) }
                       },
                       onProgress: { fraction, duration in
                           if isCurrent {
                               progress[reel.id] = fraction
                               VideoEventTracker.shared.progress(
                                   reelId: reel.id, fraction: fraction, duration: duration
                               )
                           }
                       })
                .frame(width: size.width, height: size.height)
                .clipped()

            // Tap layer (below the controls) → pause/play.
            Color.clear.contentShape(Rectangle())
                .onTapGesture { if isCurrent { paused.toggle() } }

            LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .center, endPoint: .bottom)
                .allowsHitTesting(false)

            if isCurrent && erroredReels.contains(reel.id) {
                // Hard error overlay — mirrors web's ⚠️ "Video failed to load".
                VStack(spacing: 16) {
                    Text("⚠️").font(.system(size: 48))
                    Text("Video failed to load").font(LokipsFont.sans(16)).foregroundStyle(.white)
                }
                .allowsHitTesting(false)
            } else if isCurrent && loadingReels.contains(reel.id) {
                ProgressView().tint(.white).scaleEffect(1.4).allowsHitTesting(false)
            }
            if isCurrent && paused {
                Image(systemName: "play.fill").font(.system(size: 56)).foregroundStyle(.white.opacity(0.85))
                    .allowsHitTesting(false)
            }

            VStack {
                // Back arrow only — neither web nor Android puts anything else
                // in the reel top bar.
                HStack {
                    backButton
                    Spacer()
                }
                .padding(.horizontal, 16).padding(.top, 56)
                Spacer()
            }

            VStack(spacing: 18) {
                Spacer()
                railButton(reel.liked ? "heart.fill" : "heart", count: reel.likes,
                           tint: reel.liked ? .lokipsLike : .white) { toggleLike(reel) }
                railButton("arrow.2.squarepath", count: reel.reposts,
                           tint: reel.reposted ? .lokipsSuccess : .white) { toggleRepost(reel) }
                railButton("bubble.left", count: reel.comments, tint: .white) { openComments(reel) }
                ShareLink(item: shareURL(reel), subject: Text(shareSubject(reel))) {
                    Image(systemName: "square.and.arrow.up").font(.system(size: 24)).foregroundStyle(.white)
                        .frame(width: 48)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                railButton(muted ? "speaker.slash.fill" : "speaker.wave.2.fill", count: nil, tint: .white) { muted.toggle() }
            }
            .padding(.trailing, 12).padding(.bottom, 120)
            .frame(maxWidth: .infinity, alignment: .trailing)

            VStack(alignment: .leading, spacing: 10) {
                Spacer()
                HStack(spacing: 10) {
                    UserAvatar(name: reel.authorName, imageURL: reel.authorAvatar, size: 40)
                        .onTapGesture { openProfile(reel) }
                    // Author name only — web deliberately omits the @handle here.
                    Text(reel.authorName).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.white)
                        .onTapGesture { openProfile(reel) }
                    if reel.authorId != authStore.user?.id {
                        Button { toggleFollow(reel) } label: {
                            Text(followed.contains(reel.authorId) ? "Following" : "Follow")
                                .font(LokipsFont.sans(13, .bold))
                                .foregroundStyle(followed.contains(reel.authorId) ? .white : .black)
                                .padding(.horizontal, 14).padding(.vertical, 6)
                                .background(followed.contains(reel.authorId) ? Color.clear : .white)
                                .overlay(Capsule().stroke(.white.opacity(followed.contains(reel.authorId) ? 0.6 : 0), lineWidth: 1))
                                .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                    Spacer()
                }

                // Instagram-style caption (the post's text), truncated.
                if !reel.caption.isEmpty {
                    Text(reel.caption)
                        .font(LokipsFont.sans(14)).foregroundStyle(.white)
                        .lineLimit(2)
                        .shadow(color: .black.opacity(0.5), radius: 3, y: 1)
                        .padding(.trailing, 56)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                if reel.postId != nil {
                    Button { openComments(reel) } label: {
                        Text("View Post →").font(LokipsFont.sans(15, .semibold)).foregroundStyle(.black)
                            .frame(maxWidth: .infinity).padding(.vertical, 12)
                            .background(.white).clipShape(Capsule())
                    }
                }

                // Instagram-style playback progress — translucent-white track with
                // a solid-white fill, sitting BELOW the View Post button.
                GeometryReader { bar in
                    ZStack(alignment: .leading) {
                        Capsule().fill(.white.opacity(0.3))
                        Capsule().fill(.white)
                            .frame(width: bar.size.width * CGFloat(min(max(progress[reel.id] ?? 0, 0), 1)))
                    }
                }
                .frame(height: 3)
                .allowsHitTesting(false)
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 40)
        }
    }

    /// Rail action button. `.plain` style + an explicit full-rect content
    /// shape give a tap ONE unambiguous target: without the contentShape the
    /// transparent gaps between icon and count fell through to the
    /// pause/play layer underneath, so taps landed inconsistently (client
    /// bug: like/repost "taking multiple inputs").
    private func railButton(_ icon: String, count: Int?, tint: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 4) {
                Image(systemName: icon).font(.system(size: 24)).foregroundStyle(tint)
                if let count { Text(CompactNumber.format(count)).font(LokipsFont.sans(12, .semibold)).foregroundStyle(.white) }
            }
            .frame(width: 48)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// Canonical share link for the post via ShareLinks — the old
    /// `lokips.com/#/social?post=…` hash route no longer exists on web.
    private func shareURL(_ reel: VideoReel) -> URL {
        ShareLinks.post(reel.postId ?? reel.id)
    }
    /// The share sheet's subject line (Android's `EXTRA_SUBJECT`).
    private func shareSubject(_ reel: VideoReel) -> String {
        reel.caption.isEmpty ? "Check this video" : reel.caption
    }

    // MARK: - Interactions

    /// One tap = ONE toggle. The local `reels` counters are this screen's
    /// only display source (`reels` is never re-derived from FeedStore
    /// mid-session, so the store's own optimistic bump can't double-count
    /// here), and the in-flight guard drops taps that arrive while the
    /// previous server call is unresolved — rapid taps used to stack
    /// like/unlike requests whose responses raced each other.
    private func toggleLike(_ reel: VideoReel) {
        let key = "like:\(reel.id)"
        guard !togglingIds.contains(key),
              let i = reels.firstIndex(where: { $0.id == reel.id }) else { return }
        reels[i].liked.toggle()
        reels[i].likes += reels[i].liked ? 1 : -1
        // Only on the like, not the unlike: the spec has no video_unliked.
        // post_liked also fires from FeedStore for the post underneath — two
        // events for one tap is what the spec describes, so don't sum them.
        if reels[i].liked {
            Task { await Analytics.shared.track(.videoLiked, ["video_id": .string(reel.id)]) }
        }
        guard let pid = reel.postId else { return }
        togglingIds.insert(key)
        Task {
            await feedStore.toggleLike(pid)
            reconcileFromStore(reelId: reel.id, postId: pid)
            togglingIds.remove(key)
        }
    }

    private func toggleRepost(_ reel: VideoReel) {
        let key = "repost:\(reel.id)"
        guard !togglingIds.contains(key),
              let i = reels.firstIndex(where: { $0.id == reel.id }) else { return }
        reels[i].reposted.toggle()
        reels[i].reposts += reels[i].reposted ? 1 : -1
        guard let pid = reel.postId else { return }
        togglingIds.insert(key)
        Task {
            await feedStore.toggleRepost(pid)
            reconcileFromStore(reelId: reel.id, postId: pid)
            togglingIds.remove(key)
        }
    }

    /// After the store call settles, copy its post state back onto the reel:
    /// FeedStore rolls its optimistic bump back on server failure, and this
    /// keeps the rail from showing a like/repost that never stuck.
    private func reconcileFromStore(reelId: String, postId: String) {
        guard let p = feedStore.post(for: postId),
              let i = reels.firstIndex(where: { $0.id == reelId }) else { return }
        reels[i].liked = p.isLiked
        reels[i].likes = p.likes
        reels[i].reposted = p.isReposted
        reels[i].reposts = p.reposts
    }

    private func toggleFollow(_ reel: VideoReel) {
        let wasFollowing = followed.contains(reel.authorId)
        if wasFollowing { followed.remove(reel.authorId) } else { followed.insert(reel.authorId) }
        Task { _ = wasFollowing ? try? await followService.unfollow(reel.authorId) : try? await followService.follow(reel.authorId) }
    }

    private func openComments(_ reel: VideoReel) {
        guard let pid = reel.postId else { return }
        path.append(FeedTabView.Route.post(pid))
    }

    /// Author avatar / name → their profile (Android `onOpenProfile`).
    private func openProfile(_ reel: VideoReel) {
        guard !reel.authorHandle.isEmpty else { return }
        path.append(FeedTabView.Route.profile(reel.authorHandle))
    }

    // MARK: - Load

    private func load() async {
        defer { isLoading = false }
        // Personalized VIDEO feed: the backend returns only video posts, ranked
        // followed → interest-matched → recent (same priority algorithm as the
        // social feed).
        if let result = try? await postService.feed(.forYou, limit: 20, contentType: "video") {
            reels = result.posts.compactMap(makeReel)
            nextCursor = result.nextCursor
        }
        // Pre-seed the viewer's follow state for real authors.
        if let following = authStore.user?.followingList { followed.formUnion(following) }
        await applyPendingStart()
        if currentId == nil { currentId = reels.first?.id }
    }

    /// Fetch the next feed page when the viewer nears the end of the loaded reels.
    private func maybeLoadMore(after id: String?) {
        guard let id,
              let index = reels.firstIndex(where: { $0.id == id }),
              index >= reels.count - 3,
              nextCursor != nil,
              !isLoadingMore else { return }
        Task { await loadMore() }
    }

    private func loadMore() async {
        guard let cursor = nextCursor, !isLoadingMore else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        guard let result = try? await postService.feed(.forYou, cursor: cursor, limit: 20, contentType: "video") else { return }
        let existing = Set(reels.map(\.id))
        reels.append(contentsOf: result.posts.filter { !existing.contains($0.id) }.compactMap(makeReel))
        nextCursor = result.nextCursor
    }

    /// Position the pager on the feed-tapped post (`.lokipsOpenVideos`). If the
    /// post isn't in the loaded pages, fetch it and put it first.
    private func applyPendingStart() async {
        guard let startId = pendingStartPostId else { return }
        if reels.contains(where: { $0.id == startId }) {
            pendingStartPostId = nil
            currentId = startId
            return
        }
        if let p = try? await postService.fetch(startId),
           p.mediaType == .video,
           let reel = makeReel(p) {
            reels.insert(reel, at: 0)
            currentId = reel.id
        }
        pendingStartPostId = nil
    }

    /// Maps a video post to a reel and seeds it into the shared FeedStore
    /// (`cache`, not `prepend` — engagement sync without reordering the feed).
    private func makeReel(_ p: Post) -> VideoReel? {
        guard let url = p.heroMediaURL?.absoluteString else { return nil }
        feedStore.cache([p])
        return VideoReel(
            id: p.id, authorId: p.userId, authorName: p.authorName, authorHandle: p.authorHandle, authorAvatar: p.authorAvatar,
            video: url, caption: p.content, likes: p.likes, reposts: p.reposts, comments: p.comments,
            liked: p.isLiked, reposted: p.isReposted, postId: p.id
        )
    }
}

/// AVPlayerLayer-backed video view (controls-free, looping) for reels. Reports
/// buffering (loading spinner), hard playback failures (⚠️ overlay) and the
/// 0..1 playback fraction (progress bar).
struct ReelPlayer: UIViewRepresentable {
    let url: String
    let isActive: Bool
    let paused: Bool
    let muted: Bool
    var onLoadingChange: (Bool) -> Void = { _ in }
    var onErrorChange: (Bool) -> Void = { _ in }
    var onProgress: (Double, Double) -> Void = { _, _ in }

    func makeUIView(context: Context) -> PlayerUIView {
        let v = PlayerUIView()
        v.onLoadingChange = onLoadingChange
        v.onErrorChange = onErrorChange
        v.onProgress = onProgress
        return v
    }

    func updateUIView(_ view: PlayerUIView, context: Context) {
        view.onLoadingChange = onLoadingChange
        view.onErrorChange = onErrorChange
        view.onProgress = onProgress
        view.configure(urlString: url)
        view.player?.isMuted = muted
        if isActive && !paused { view.player?.play() } else { view.player?.pause() }
    }

    static func dismantleUIView(_ view: PlayerUIView, coordinator: ()) { view.teardown() }

    final class PlayerUIView: UIView {
        var player: AVPlayer?
        var onLoadingChange: (Bool) -> Void = { _ in }
        var onErrorChange: (Bool) -> Void = { _ in }
        var onProgress: (Double, Double) -> Void = { _, _ in }
        private var current: String?
        private var statusObs: NSKeyValueObservation?
        private var itemStatusObs: NSKeyValueObservation?
        private var timeObs: Any?
        private var noteTokens: [NSObjectProtocol] = []
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        private var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }

        func configure(urlString: String) {
            guard current != urlString, let url = URL(string: urlString) else { return }
            current = urlString
            releaseObservers()
            let p = AVPlayer(url: url)
            p.actionAtItemEnd = .none
            player = p
            playerLayer.player = p
            playerLayer.videoGravity = .resizeAspectFill
            onLoadingChange(true)
            onErrorChange(false)   // a fresh URL starts clean
            statusObs = p.observe(\.timeControlStatus, options: [.new]) { [weak self] player, _ in
                let loading = player.timeControlStatus == .waitingToPlayAtSpecifiedRate
                DispatchQueue.main.async { self?.onLoadingChange(loading) }
            }
            // Hard failure (bad URL, undecodable asset) → ⚠️ overlay instead of
            // a spinner that never resolves.
            itemStatusObs = p.currentItem?.observe(\.status, options: [.new]) { [weak self] item, _ in
                guard item.status == .failed else { return }
                DispatchQueue.main.async { self?.onLoadingChange(false); self?.onErrorChange(true) }
            }
            // Playback fraction, 4x/sec — matches Android's 250ms poll.
            timeObs = p.addPeriodicTimeObserver(
                forInterval: CMTime(seconds: 0.25, preferredTimescale: 600), queue: .main
            ) { [weak self, weak p] time in
                guard let duration = p?.currentItem?.duration, duration.isNumeric, duration.seconds > 0 else { return }
                self?.onProgress(min(max(time.seconds / duration.seconds, 0), 1), duration.seconds)
            }
            noteTokens.append(NotificationCenter.default.addObserver(
                forName: .AVPlayerItemDidPlayToEndTime, object: p.currentItem, queue: .main
            ) { [weak p] _ in p?.seek(to: .zero); p?.play() })
            noteTokens.append(NotificationCenter.default.addObserver(
                forName: .AVPlayerItemFailedToPlayToEndTime, object: p.currentItem, queue: .main
            ) { [weak self] _ in self?.onLoadingChange(false); self?.onErrorChange(true) })
        }

        func teardown() {
            releaseObservers()
            player?.pause()
        }

        /// Detaches every observer from the CURRENT player — must run before the
        /// player is replaced, or the periodic time observer leaks it.
        private func releaseObservers() {
            statusObs?.invalidate(); statusObs = nil
            itemStatusObs?.invalidate(); itemStatusObs = nil
            if let timeObs { player?.removeTimeObserver(timeObs) }
            timeObs = nil
            noteTokens.forEach { NotificationCenter.default.removeObserver($0) }
            noteTokens.removeAll()
        }
    }
}
