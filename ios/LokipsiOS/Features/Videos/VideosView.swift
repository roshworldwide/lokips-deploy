import SwiftUI
import AVKit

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

@MainActor
final class VideosLaunch {
    static let shared = VideosLaunch()
    private var startPostId: String?
    private var token: NSObjectProtocol?

    private init() {
        token = NotificationCenter.default.addObserver(
            forName: .lokipsOpenVideos, object: nil, queue: .main
        ) { [weak self] note in
            let postId = note.userInfo?["postId"] as? String
            MainActor.assumeIsolated {
                self?.startPostId = postId
            }
        }
    }

    func consume() -> String? {
        defer { startPostId = nil }
        return startPostId
    }
}

struct VideosView: View {
    @Binding var path: NavigationPath
    @Environment(\.dismiss) private var dismiss
    @Environment(\.feedStore) private var feedStore
    @Environment(\.authStore) private var authStore

    @State private var reels: [VideoReel] = []
    @State private var currentId: String?
    @State private var muted = false
    @State private var paused = false
    @State private var followed: Set<String> = []
    @State private var loadingReels: Set<String> = []
    @State private var erroredReels: Set<String> = []
    @State private var progress: [String: Double] = [:]
    @State private var isLoading = true
    @State private var isLoadingMore = false
    @State private var nextCursor: String?
    @State private var pendingStartPostId: String?
    @State private var togglingIds: Set<String> = []
    @State private var resumeOnAppear = false

    private let postService = PostService()
    private let followService = FollowService()

    var body: some View {
        Group {
            if isLoading && reels.isEmpty {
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
            if let oldValue, let newValue,
               let from = reels.firstIndex(where: { $0.id == oldValue }),
               let to = reels.firstIndex(where: { $0.id == newValue }), from != to {
                Task {
                    await Analytics.shared.track(.videoSwiped, [
                        "direction": .string(to > from ? "next" : "previous"),
                    ])
                }
            }
            paused = false
            progress.removeAll()
            maybeLoadMore(after: newValue)
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenVideos)) { note in
            guard let postId = note.userInfo?["postId"] as? String else { return }
            pendingStartPostId = postId
            if !isLoading { Task { await applyPendingStart() } }
        }
        .task {
            if let latched = VideosLaunch.shared.consume() { pendingStartPostId = latched }
            await load()
        }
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

            Color.clear.contentShape(Rectangle())
                .onTapGesture { if isCurrent { paused.toggle() } }

            LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .center, endPoint: .bottom)
                .allowsHitTesting(false)

            if isCurrent && erroredReels.contains(reel.id) {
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

    private func shareURL(_ reel: VideoReel) -> URL {
        ShareLinks.post(reel.postId ?? reel.id)
    }
    private func shareSubject(_ reel: VideoReel) -> String {
        reel.caption.isEmpty ? "Check this video" : reel.caption
    }

    private func toggleLike(_ reel: VideoReel) {
        let key = "like:\(reel.id)"
        guard !togglingIds.contains(key),
              let i = reels.firstIndex(where: { $0.id == reel.id }) else { return }
        reels[i].liked.toggle()
        reels[i].likes += reels[i].liked ? 1 : -1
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

    private func openProfile(_ reel: VideoReel) {
        guard !reel.authorHandle.isEmpty else { return }
        path.append(FeedTabView.Route.profile(reel.authorHandle))
    }

    private func load() async {
        defer { isLoading = false }
        if let result = try? await postService.feed(.forYou, limit: 20, contentType: "video") {
            reels = result.posts.compactMap(makeReel)
            nextCursor = result.nextCursor
        }
        if let following = authStore.user?.followingList { followed.formUnion(following) }
        await applyPendingStart()
        if currentId == nil { currentId = reels.first?.id }
    }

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
        private var sizeObs: NSKeyValueObservation?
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
            // Fit is the default and the safe one: a horizontal clip must never
            // be cover-cropped into this 9:16 frame (that cut the subject's
            // forehead off). Only once `presentationSize` tells us the file is
            // itself vertical do we switch to fill — see the observer below.
            playerLayer.videoGravity = .resizeAspect
            onLoadingChange(true)
            onErrorChange(false)
            // `presentationSize` is .zero until the first frame is decoded, so
            // this fires once the real dimensions are known. Mirrors web's
            // `onLoadedMetadata` → `objectFitFor(shape, 'vertical')`.
            sizeObs = p.currentItem?.observe(\.presentationSize, options: [.initial, .new]) { item, _ in
                // Classified out here, on whatever thread KVO fired on, so only
                // a Bool crosses the hop — the AVPlayerItem itself is not
                // Sendable and must not be captured into the main-queue block.
                let shape = MediaAspect.classify(size: item.presentationSize)
                let fill = MediaAspect.shouldFill(shape: shape, in: .vertical)
                // KVO does not promise the main thread, so hop first and only
                // then assert isolation — `playerLayer` is MainActor-isolated
                // UIView state and the target builds with strict concurrency.
                DispatchQueue.main.async { [weak self] in
                    MainActor.assumeIsolated {
                        self?.playerLayer.videoGravity = fill ? .resizeAspectFill : .resizeAspect
                    }
                }
            }
            statusObs = p.observe(\.timeControlStatus, options: [.new]) { [weak self] player, _ in
                let loading = player.timeControlStatus == .waitingToPlayAtSpecifiedRate
                DispatchQueue.main.async { [weak self] in self?.onLoadingChange(loading) }
            }
            itemStatusObs = p.currentItem?.observe(\.status, options: [.new]) { [weak self] item, _ in
                guard item.status == .failed else { return }
                DispatchQueue.main.async { [weak self] in self?.onLoadingChange(false); self?.onErrorChange(true) }
            }
            timeObs = p.addPeriodicTimeObserver(
                forInterval: CMTime(seconds: 0.25, preferredTimescale: 600), queue: .main
            ) { [weak self, weak p] time in
                guard let duration = p?.currentItem?.duration, duration.isNumeric, duration.seconds > 0 else { return }
                MainActor.assumeIsolated { self?.onProgress(min(max(time.seconds / duration.seconds, 0), 1), duration.seconds) }
            }
            noteTokens.append(NotificationCenter.default.addObserver(
                forName: AVPlayerItem.didPlayToEndTimeNotification, object: p.currentItem, queue: .main
            ) { [weak p] _ in p?.seek(to: .zero); p?.play() })
            noteTokens.append(NotificationCenter.default.addObserver(
                forName: AVPlayerItem.failedToPlayToEndTimeNotification, object: p.currentItem, queue: .main
            ) { [weak self] _ in MainActor.assumeIsolated { self?.onLoadingChange(false); self?.onErrorChange(true) } })
        }

        func teardown() {
            releaseObservers()
            player?.pause()
        }

        private func releaseObservers() {
            statusObs?.invalidate(); statusObs = nil
            itemStatusObs?.invalidate(); itemStatusObs = nil
            sizeObs?.invalidate(); sizeObs = nil
            if let timeObs { player?.removeTimeObserver(timeObs) }
            timeObs = nil
            noteTokens.forEach { NotificationCenter.default.removeObserver($0) }
            noteTokens.removeAll()
        }
    }
}
