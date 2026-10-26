import SwiftUI
import AVKit

/// One place in the Videos session. `id` is unique to the session, because
/// the server brings a video back in a later lap once nothing unviewed is
/// left; `postId` is the post it plays (likes, comments, impressions).
struct VideoReel: Identifiable {
    let id: String
    let authorId: String
    let authorName: String
    let authorHandle: String
    let authorAvatar: String?
    var authorIsVerified = false
    var authorPlan: SubscriptionTier = .free
    let video: String
    var caption: String = ""
    var likes: Int
    var reposts: Int
    var comments: Int
    var liked: Bool
    var reposted: Bool
    let postId: String
    /// The clip's shape from `mediaMeta`, for the Send preview.
    var mediaAspect: CGFloat? = nil
}

extension Array where Element == VideoReel {
    /// Keeps one account's videos from playing back to back: from `start` on,
    /// a reel by the same account as the one before it gives way to the next
    /// reel by another account. The server already scatters accounts; this
    /// repairs what the app changes (the video opened from the feed goes
    /// first, a repeat of the reel before it and unplayable posts are
    /// dropped). Reels before `start` have been seen and never move.
    mutating func separateSameAuthor(from start: Int) {
        var i = Swift.max(start, 1)
        while i < count {
            let previous = self[i - 1].authorId
            if self[i].authorId == previous,
               let j = self[(i + 1)...].firstIndex(where: { $0.authorId != previous }) {
                insert(remove(at: j), at: i)
            }
            i += 1
        }
    }

    /// Adds the next page of the session. A video the server brings back
    /// (a rewatch lap) is a new reel, except one that repeats the reel right
    /// before it (it would play twice in a row) or one still queued ahead:
    /// after reel `current` and not in `shown` (ids of reels that have been
    /// current). The next page is fetched a few reels before the end, while
    /// the ones ahead are served but not yet viewed, and the server can put
    /// those first again.
    mutating func appendPage(_ page: [VideoReel], current: Int? = nil, shown: Set<String> = []) {
        var queued: Set<String> = []
        if let current {
            for reel in self[Swift.min(current + 1, count)...] where !shown.contains(reel.id) {
                queued.insert(reel.postId)
            }
        }
        for reel in page where reel.postId != last?.postId && !queued.contains(reel.postId) {
            append(reel)
            queued.insert(reel.postId)
        }
    }
}

/// A seek the progress bar asks of the current reel's player. `serial`
/// makes each request distinct, so the player applies it exactly once.
struct ReelSeek: Equatable {
    var fraction: Double
    var serial: Int
}

/// True while a finger is on a video's progress bar. The sidebar's edge swipe
/// (MainTabView) is a simultaneous gesture over every screen, so without this
/// a rightward scrub from the bar's start would open the sidebar.
@MainActor
enum VideoScrub {
    static var isActive = false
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
    @State private var progress: [String: Double] = [:]
    @State private var isLoading = true
    @State private var isLoadingMore = false
    @State private var nextCursor: String?
    @State private var pendingStartPostId: String?
    @State private var togglingIds: Set<String> = []
    @State private var resumeOnAppear = false
    /// Playing when the Send sheet came up over the player (`VideoOverlay`):
    /// plays on once it's gone.
    @State private var resumeAfterOverlay = false
    /// A finger is on the current reel's progress bar (resets on cancel too).
    @GestureState private var scrubbing = false
    @State private var seek: ReelSeek?
    @State private var seekSerial = 0
    /// Numbers the reels of this session, so a video served again has its own id.
    @State private var reelSerial = 0
    /// Reels that have been current: a reel ahead of the current one that
    /// isn't in here is still queued (appendPage).
    @State private var shownReelIds: Set<String> = []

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
            seek = nil
            progress.removeAll()
            if let newValue { shownReelIds.insert(newValue) }
            warmAhead(after: newValue)
            // Every time a reel becomes current: the server keeps viewed videos
            // back until none are left unviewed, then serves the least recently
            // shown first, so each showing moves the video's last-seen time.
            if let postId = reels.first(where: { $0.id == newValue })?.postId {
                Task { await postService.logImpression(postId) }
            }
            maybeLoadMore(after: newValue)
        }
        .onChange(of: scrubbing) { _, fingerDown in
            // After this touch's other gesture callbacks: the sidebar's edge
            // swipe may end after the bar's drag.
            if !fingerDown { Task { @MainActor in VideoScrub.isActive = false } }
        }
        // A follow or unfollow made anywhere else — the author's profile
        // opened from a clip, say — reaches the session's list through
        // `AuthStore.setFollowing`; the pill follows it, both ways.
        .onChange(of: authStore.user?.followingList ?? []) { _, list in
            followed = Set(list)
        }
        .task {
            if let latched = VideosLaunch.shared.consume() { pendingStartPostId = latched }
            // Load once: coming back from a pushed screen (View Post, a profile)
            // keeps the reels, the session's cursor and the reel being watched.
            // A new request would start a new session without that reel, now viewed.
            guard reels.isEmpty else {
                await applyPendingStart()
                return
            }
            await load()
        }
        .onDisappear {
            VideoScrub.isActive = false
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
        // The Send sheet (Share on a reel) covers the player without making it
        // disappear: hold the reel while it's up, play on after.
        .onReceive(NotificationCenter.default.publisher(for: .lokipsPauseVideos)) { _ in
            guard !paused else { return }
            paused = true
            resumeAfterOverlay = true
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsResumeVideos)) { _ in
            guard resumeAfterOverlay else { return }
            resumeAfterOverlay = false
            paused = false
        }
    }

    private var emptyState: some View {
        ZStack {
            Color.black
            VStack(spacing: 8) {
                Text("🎬").font(.system(size: 64)).padding(.bottom, 8)
                Text("No Clips Yet")
                    .font(LokipsFont.sans(24, .bold)).foregroundStyle(.white)
                Text("When users post videos on the Social feed, they'll appear here as clips.")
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
            // A drag along the progress bar scrubs; it must not page the reels.
            .scrollDisabled(scrubbing)
        }
    }

    private var backButton: some View {
        Button { dismiss() } label: {
            Image(systemName: "arrow.left").font(.system(size: 18, weight: .semibold))
                .foregroundStyle(.white).frame(width: 40, height: 40)
                .background(.black.opacity(0.35)).clipShape(Circle())
        }
    }

    /// The reel after the one on screen, which reads its header ahead.
    private var upNextId: String? {
        guard let i = reels.firstIndex(where: { $0.id == currentId }), i + 1 < reels.count else { return nil }
        return reels[i + 1].id
    }

    private func reelPage(_ reel: VideoReel, size: CGSize) -> some View {
        let isCurrent = currentId == reel.id
        return ZStack {
            ReelPlayer(url: reel.video, isActive: isCurrent, isUpNext: upNextId == reel.id,
                       paused: (paused || scrubbing) && isCurrent, muted: muted,
                       seek: isCurrent ? seek : nil,
                       onLoadingChange: { loading in
                           if loading { loadingReels.insert(reel.id) } else { loadingReels.remove(reel.id) }
                       },
                       onErrorChange: { failed in
                           if failed { skip(reel) }
                       },
                       onProgress: { fraction, duration in
                           if isCurrent && !scrubbing {
                               progress[reel.id] = fraction
                               VideoEventTracker.shared.progress(
                                   reelId: reel.postId, fraction: fraction, duration: duration
                               )
                           }
                       },
                       knownAspect: reel.mediaAspect)
                .frame(width: size.width, height: size.height)
                .clipped()

            Color.clear.contentShape(Rectangle())
                .onTapGesture { if isCurrent { paused.toggle() } }

            LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .center, endPoint: .bottom)
                .allowsHitTesting(false)

            if isCurrent && loadingReels.contains(reel.id) {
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
                // Blank 67 B6: the Send screen, as for any media post — its
                // header has Copy link and WhatsApp for sharing outside Lokips.
                railButton("square.and.arrow.up", count: nil, tint: .white) { share(reel) }
                    .accessibilityLabel("Share")
                    .accessibilityIdentifier("reel-share")
                railButton(muted ? "speaker.slash.fill" : "speaker.wave.2.fill", count: nil, tint: .white) { muted.toggle() }
            }
            .padding(.trailing, 12).padding(.bottom, 120)
            .frame(maxWidth: .infinity, alignment: .trailing)

            VStack(alignment: .leading, spacing: 10) {
                Spacer()
                HStack(spacing: 10) {
                    UserAvatar(name: reel.authorName, imageURL: reel.authorAvatar, size: 40)
                        .onTapGesture { openProfile(reel) }
                    // Over video: both badges take a shadow so they survive
                    // a white frame (A3).
                    NameWithBadges(text: reel.authorName,
                                   isVerified: reel.authorIsVerified,
                                   plan: reel.authorPlan,
                                   nameFont: .lokips(15, .semibold),
                                   color: .white,
                                   overMedia: true)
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

                Button { openComments(reel) } label: {
                    Text("View Post →").font(LokipsFont.sans(15, .semibold)).foregroundStyle(.black)
                        .frame(maxWidth: .infinity).padding(.vertical, 12)
                        .background(.white).clipShape(Capsule())
                }

                progressBar(reel, isCurrent: isCurrent)
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 30)
        }
    }

    /// Scrubbable like Instagram's: drag along the bar to move through the
    /// video, or tap a point to jump there. While the finger is down the bar
    /// thickens and the video holds still; it plays on from the new spot on
    /// release (unless it was paused).
    private func progressBar(_ reel: VideoReel, isCurrent: Bool) -> some View {
        let fraction = min(max(progress[reel.id] ?? 0, 0), 1)
        let thick = isCurrent && scrubbing
        return GeometryReader { bar in
            ZStack(alignment: .leading) {
                Capsule().fill(.white.opacity(0.3))
                Capsule().fill(.white)
                    .frame(width: bar.size.width * CGFloat(fraction))
            }
            .frame(height: thick ? 7 : 3)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            // The 3 pt line is too thin to hit; the whole 24 pt strip takes the touch.
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0)
                    .updating($scrubbing) { _, fingerDown, _ in fingerDown = true }
                    .onChanged { value in
                        guard isCurrent, bar.size.width > 0 else { return }
                        scrub(reel, to: value.location.x / bar.size.width, done: false)
                    }
                    .onEnded { value in
                        guard isCurrent, bar.size.width > 0 else { return }
                        scrub(reel, to: value.location.x / bar.size.width, done: true)
                    }
            )
        }
        .frame(height: 24)
        .animation(.easeOut(duration: 0.15), value: thick)
        .accessibilityElement()
        .accessibilityLabel("Video progress")
        .accessibilityValue("\(Int((fraction * 100).rounded())) percent")
        .accessibilityIdentifier("reel-progress")
        .accessibilityAdjustableAction { direction in
            guard isCurrent else { return }
            switch direction {
            case .increment: scrub(reel, to: fraction + 0.1, done: true)
            case .decrement: scrub(reel, to: fraction - 0.1, done: true)
            @unknown default: break
            }
        }
    }

    private func scrub(_ reel: VideoReel, to fraction: Double, done: Bool) {
        let clamped = min(max(fraction, 0), 1)
        progress[reel.id] = clamped
        seekSerial += 1
        seek = ReelSeek(fraction: clamped, serial: seekSerial)
        if !done { VideoScrub.isActive = true }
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

    /// The reel holds still while the sheet is up (`.lokipsPauseVideos` above)
    /// and plays on when it closes.
    private func share(_ reel: VideoReel) {
        SendPostPresenter.shared.present(SendPostRequest(
            postId: reel.postId,
            mediaURL: URL(string: reel.video),
            isVideo: true,
            authorName: reel.authorName,
            authorHandle: reel.authorHandle,
            authorAvatar: reel.authorAvatar,
            mediaAspect: reel.mediaAspect
        ))
    }

    private func toggleLike(_ reel: VideoReel) {
        let pid = reel.postId
        let key = "like:\(pid)"
        guard !togglingIds.contains(key),
              let liked = reels.first(where: { $0.id == reel.id })?.liked else { return }
        updateReels(of: pid) { r in
            guard r.liked == liked else { return }
            r.liked = !liked
            r.likes += liked ? -1 : 1
        }
        if !liked {
            Task { await Analytics.shared.track(.videoLiked, ["video_id": .string(pid)]) }
        }
        togglingIds.insert(key)
        Task {
            await feedStore.toggleLike(pid)
            reconcileFromStore(postId: pid)
            togglingIds.remove(key)
        }
    }

    private func toggleRepost(_ reel: VideoReel) {
        let pid = reel.postId
        let key = "repost:\(pid)"
        guard !togglingIds.contains(key),
              let reposted = reels.first(where: { $0.id == reel.id })?.reposted else { return }
        updateReels(of: pid) { r in
            guard r.reposted == reposted else { return }
            r.reposted = !reposted
            r.reposts += reposted ? -1 : 1
        }
        togglingIds.insert(key)
        Task {
            await feedStore.toggleRepost(pid)
            reconcileFromStore(postId: pid)
            togglingIds.remove(key)
        }
    }

    private func reconcileFromStore(postId: String) {
        guard let p = feedStore.post(for: postId) else { return }
        updateReels(of: postId) { r in
            r.liked = p.isLiked
            r.likes = p.likes
            r.reposted = p.isReposted
            r.reposts = p.reposts
        }
    }

    /// A video can be on several reels (a rewatch lap): they show one state.
    private func updateReels(of postId: String, _ change: (inout VideoReel) -> Void) {
        for i in reels.indices where reels[i].postId == postId { change(&reels[i]) }
    }

    private func toggleFollow(_ reel: VideoReel) {
        let authorId = reel.authorId
        let wasFollowing = followed.contains(authorId)
        if wasFollowing { followed.remove(authorId) } else { followed.insert(authorId) }
        Task {
            do {
                let result = wasFollowing
                    ? try await followService.unfollow(authorId)
                    : try await followService.follow(authorId)
                if result.isFollowing { followed.insert(authorId) } else { followed.remove(authorId) }
                authStore.setFollowing(userId: authorId, following: result.isFollowing,
                                       requested: result.pending, followers: result.followers)
                if result.pending {
                    ToastCenter.shared.show("Requested to follow @\(reel.authorHandle)", systemImage: "person.badge.clock")
                }
            } catch {
                if wasFollowing { followed.insert(authorId) } else { followed.remove(authorId) }
            }
        }
    }

    private func openComments(_ reel: VideoReel) {
        path.append(FeedTabView.Route.post(reel.postId))
    }

    private func openProfile(_ reel: VideoReel) {
        guard !reel.authorHandle.isEmpty else { return }
        path.append(FeedTabView.Route.profile(reel.authorHandle))
    }

    private func load() async {
        defer { isLoading = false }
        let result = try? await postService.feed(.forYou, limit: 20, contentType: "video")
        var page = result?.posts.compactMap(makeReel) ?? []
        if let following = authStore.user?.followingList { followed = Set(following) }
        // Opened on a given clip: it goes first, settled before the pager
        // first draws. Put in front of reels already on screen, it lost to
        // the scroll view, which keeps its place on the reel showing — that
        // one stayed on screen and the clip asked for never played.
        if let startId = pendingStartPostId {
            pendingStartPostId = nil
            if let i = page.firstIndex(where: { $0.postId == startId }) {
                page.insert(page.remove(at: i), at: 0)
            } else {
                guard let start = await startReel(startId) else { return }
                page.insert(start, at: 0)
            }
        }
        reels.appendPage(page)
        reels.separateSameAuthor(from: 1)
        nextCursor = result?.nextCursor
        if currentId == nil { currentId = reels.first?.id }
    }

    /// A reel whose file won't play (deleted, or its host is gone) leaves the
    /// session instead of showing an error, so the next clip takes its place.
    /// The lazy stack builds the page below the one on screen, so a dead file
    /// is usually dropped before the viewer gets to it; if it's the one on
    /// screen, the pager moves to its neighbour first so it keeps its place.
    private func skip(_ reel: VideoReel) {
        guard let i = reels.firstIndex(where: { $0.id == reel.id }) else { return }
        if currentId == reel.id {
            currentId = i + 1 < reels.count ? reels[i + 1].id : (i > 0 ? reels[i - 1].id : nil)
        }
        reels.remove(at: i)
        loadingReels.remove(reel.id)
        maybeLoadMore(after: currentId)
    }

    /// The next `ReelAssets.ahead` reels after `id` read their header and
    /// first frame now — the up-next page's `prepare` reaches only one, and
    /// the lazy stack hasn't built the rest — so each starts at once when
    /// it's swiped to (2026-10-24). Their video isn't fetched ahead: an item
    /// on a player downloads its whole file even paused (see `PlayerUIView`),
    /// which for several reels at once starved the one being watched.
    private func warmAhead(after id: String?) {
        guard let id, let i = reels.firstIndex(where: { $0.id == id }) else { return }
        for reel in reels.dropFirst(i + 1).prefix(ReelAssets.ahead) {
            guard let url = URL(string: reel.video) else { continue }
            Task {
                _ = await ReelAssets.prepare(url)
                _ = await PosterFrameCache.image(for: url)
            }
        }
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
        guard !isLoadingMore else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        // Repeats are kept (the server's rewatch laps), so a page adds nothing
        // only when its videos repeat the last reel or are still queued ahead
        // (a small pool), or none is playable: one more fetch, rather than
        // strand the viewer on the last reel. Moving to the next reel asks again.
        for _ in 0..<2 {
            guard let cursor = nextCursor,
                  let result = try? await postService.feed(.forYou, cursor: cursor, limit: 20, contentType: "video")
            else { return }
            let before = reels.count
            reels.appendPage(
                result.posts.compactMap(makeReel),
                current: reels.firstIndex(where: { $0.id == currentId }),
                shown: shownReelIds
            )
            reels.separateSameAuthor(from: before)
            nextCursor = result.nextCursor
            if reels.count > before { return }
        }
    }

    /// Opened on a given clip while reels are already loaded (this player came
    /// back into view with one to show): it plays now, then the stream carries
    /// on. It goes right after the reel on screen and is scrolled to — in
    /// front of the reel showing, the scroll view would keep its place on that
    /// reel instead (see `load`).
    private func applyPendingStart() async {
        guard let startId = pendingStartPostId else { return }
        pendingStartPostId = nil
        if let reel = reels.first(where: { $0.postId == startId }) {
            currentId = reel.id
            return
        }
        guard let start = await startReel(startId) else { return }
        let next = currentId.flatMap { id in reels.firstIndex { $0.id == id } }.map { $0 + 1 } ?? 0
        reels.insert(start, at: min(next, reels.count))
        currentId = start.id
    }

    /// The clip the player was opened on (a feed or profile video, a Search
    /// tile, a clip shared in a chat), fetched when the loaded reels don't
    /// have it. Nil when it can't be opened — deleted, not a video, or the
    /// viewer can't see it — and the player has closed with "This post is no
    /// longer available": it never silently plays something else instead
    /// (Blank 67 P-j).
    private func startReel(_ postId: String) async -> VideoReel? {
        do {
            let p = try await postService.fetch(postId)
            // `isVideoPost`, not `mediaType == .video`: a clip from before
            // mediaType existed is still a clip.
            if p.isVideoPost, let reel = makeReel(p) { return reel }
            closeUnavailable(SharedPostCard.unavailableText)
        } catch {
            switch error as? APIError {
            case .notFound?, .forbidden?:
                closeUnavailable(SharedPostCard.unavailableText)
            default:
                closeUnavailable((error as? APIError)?.errorDescription ?? "Couldn't open this clip.")
            }
        }
        return nil
    }

    private func closeUnavailable(_ message: String) {
        ToastCenter.shared.show(message, systemImage: "eye.slash")
        dismiss()
    }

    private func makeReel(_ p: Post) -> VideoReel? {
        guard let url = p.heroMediaURL?.absoluteString else { return nil }
        feedStore.cache([p])
        reelSerial += 1
        return VideoReel(
            id: "\(p.id)#\(reelSerial)", authorId: p.userId, authorName: p.authorName, authorHandle: p.authorHandle, authorAvatar: p.authorAvatar,
            authorIsVerified: p.authorIsVerified, authorPlan: p.authorSubscriptionTier,
            video: url, caption: p.content, likes: p.likes, reposts: p.reposts, comments: p.comments,
            liked: p.isLiked, reposted: p.isReposted, postId: p.id,
            mediaAspect: p.mediaMeta.first.flatMap { $0 }?.aspect
        )
    }
}

struct ReelPlayer: UIViewRepresentable {
    let url: String
    let isActive: Bool
    /// The reel right after the one on screen: its header and first frame are
    /// read ahead, so it starts at once, but not its video (see `PlayerUIView`).
    var isUpNext: Bool = false
    let paused: Bool
    let muted: Bool
    var seek: ReelSeek? = nil
    var onLoadingChange: (Bool) -> Void = { _ in }
    var onErrorChange: (Bool) -> Void = { _ in }
    var onProgress: (Double, Double) -> Void = { _, _ in }
    /// The clip's shape from the post's stored `mediaMeta`, when it has one,
    /// so fit or fill is right before the first frame is decoded.
    var knownAspect: CGFloat? = nil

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
        view.configure(urlString: url, knownAspect: knownAspect)
        view.setActive(isActive)
        if isUpNext { view.prepare() }
        view.player?.isMuted = muted
        if let seek, seek.serial != view.appliedSeekSerial {
            view.appliedSeekSerial = seek.serial
            view.seek(toFraction: seek.fraction)
        }
        if isActive && !paused { view.player?.play() } else { view.player?.pause() }
    }

    static func dismantleUIView(_ view: PlayerUIView, coordinator: ()) { view.teardown() }

    /// One reel page's player.
    ///
    /// Only the reel on screen holds a loaded `AVPlayerItem`. An item attached
    /// to a player downloads its whole file even while paused — a paused clip
    /// fetched all 13 MB of a 40 s video in 20 s, and a forward-buffer cap
    /// doesn't stop that for a plain MP4. Every page the lazy stack built did
    /// it at once (Blank 75: 136 MB in two minutes of Clips), so on a phone's
    /// link the clip being watched starved and sat on the loading spinner.
    /// Pages off screen now hold no item, so they download nothing; the reel
    /// up next reads only its header and first frame, which is what lets it
    /// start at once — and shows its still instead of black while it does.
    final class PlayerUIView: UIView {
        var player: AVPlayer?
        var onLoadingChange: (Bool) -> Void = { _ in }
        var onErrorChange: (Bool) -> Void = { _ in }
        var onProgress: (Double, Double) -> Void = { _, _ in }
        var appliedSeekSerial = 0
        private var seekTarget: CMTime?
        private var isSeeking = false
        private var current: String?
        private var isActiveReel = false
        private var prepared = false
        /// This clip has failed once and been given a fresh asset (`failed`).
        private var retried = false
        /// Bumped by every `attachItem`, so a failure reported for an item
        /// that has since been replaced is ignored.
        private var attachSerial = 0
        private var posterLoading = false
        private let posterView = UIImageView()
        private var statusObs: NSKeyValueObservation?
        private var itemStatusObs: NSKeyValueObservation?
        private var sizeObs: NSKeyValueObservation?
        private var readyObs: NSKeyValueObservation?
        private var quickStart: QuickStart?
        private var timeObs: Any?
        private var noteTokens: [NSObjectProtocol] = []
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        private var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }

        override init(frame: CGRect) {
            super.init(frame: frame)
            posterView.contentMode = .scaleAspectFit
            posterView.clipsToBounds = true
            posterView.isUserInteractionEnabled = false
            posterView.translatesAutoresizingMaskIntoConstraints = false
            addSubview(posterView)
            NSLayoutConstraint.activate([
                posterView.leadingAnchor.constraint(equalTo: leadingAnchor),
                posterView.trailingAnchor.constraint(equalTo: trailingAnchor),
                posterView.topAnchor.constraint(equalTo: topAnchor),
                posterView.bottomAnchor.constraint(equalTo: bottomAnchor),
            ])
        }

        required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

        func configure(urlString: String, knownAspect: CGFloat? = nil) {
            guard current != urlString, URL(string: urlString) != nil else { return }
            detachItem()
            current = urlString
            prepared = false
            retried = false
            posterLoading = false
            posterView.image = nil
            posterView.isHidden = false
            if player == nil {
                let p = AVPlayer()
                p.actionAtItemEnd = .none
                player = p
                playerLayer.player = p
            }
            // Fit is the default and the safe one: a horizontal clip must never
            // be cover-cropped into this 9:16 frame (that cut the subject's
            // forehead off). Only once the clip's own size says it is itself
            // vertical do we switch to fill. The stored size says so up front
            // (the still and the player then start in their final shape); a
            // clip without one waits for `presentationSize` below.
            let fill = knownAspect.map { MediaAspect.shouldFill(shape: MediaAspect.classify(aspect: $0), in: .vertical) } ?? false
            playerLayer.videoGravity = fill ? .resizeAspectFill : .resizeAspect
            posterView.contentMode = fill ? .scaleAspectFill : .scaleAspectFit
            if isActiveReel { attachItem() }
        }

        func setActive(_ active: Bool) {
            guard active != isActiveReel else { return }
            isActiveReel = active
            if active { attachItem() } else { detachItem() }
        }

        /// The reel up next: reads the clip's header (so a file that can't
        /// play is skipped before the viewer gets to it) and its first frame,
        /// nothing more.
        func prepare() {
            guard !prepared, !isActiveReel, let current, let url = URL(string: current) else { return }
            prepared = true
            loadPoster(url)
            Task { @MainActor [weak self] in
                var playable = await ReelAssets.prepare(url)
                // A no from a cached asset may be that asset's own stale
                // failure (see `ReelAssets`): ask once more on a fresh one.
                if !playable {
                    ReelAssets.forget(url)
                    playable = await ReelAssets.prepare(url)
                }
                guard let self, self.current == current else { return }
                if !playable { self.onErrorChange(true) }
            }
        }

        private func loadPoster(_ url: URL) {
            guard !posterLoading, posterView.image == nil else { return }
            posterLoading = true
            let wanted = url.absoluteString
            Task { @MainActor [weak self] in
                let still = await PosterFrameCache.image(for: url)
                guard let self, self.current == wanted, let still else { return }
                self.posterView.image = still
                self.posterView.contentMode = Self.fills(still.size) ? .scaleAspectFill : .scaleAspectFit
            }
        }

        private static func fills(_ size: CGSize) -> Bool {
            MediaAspect.shouldFill(shape: MediaAspect.classify(size: size), in: .vertical)
        }

        private func attachItem() {
            guard let player, player.currentItem == nil, let current, let url = URL(string: current) else { return }
            loadPoster(url)
            seekTarget = nil
            isSeeking = false
            attachSerial += 1
            let serial = attachSerial
            let item = AVPlayerItem(asset: ReelAssets.asset(for: url))
            // B8: "Captions on videos" — a track selection, nothing else.
            // Autoplay deliberately isn't read here: Clips is a reel the
            // person opened to watch, and it has no manual play control, so
            // "Never" would leave a page of frozen frames with no way out
            // (`docs/settings-ios.md`).
            MediaPolicy.applyCaptions(to: item)
            onLoadingChange(true)
            onErrorChange(false)
            // `presentationSize` is .zero until the first frame is decoded, so
            // this fires once the real dimensions are known. Mirrors web's
            // `onLoadedMetadata` → `objectFitFor(shape, 'vertical')`.
            sizeObs = item.observe(\.presentationSize, options: [.initial, .new]) { item, _ in
                // Classified out here, on whatever thread KVO fired on, so only
                // a Bool crosses the hop — the AVPlayerItem itself is not
                // Sendable and must not be captured into the main-queue block.
                // Zero (no frame decoded yet) says nothing: keep what
                // `configure` chose from the stored size.
                guard MediaAspect.classify(size: item.presentationSize) != nil else { return }
                let fill = Self.fills(item.presentationSize)
                // KVO does not promise the main thread, so hop first and only
                // then assert isolation — `playerLayer` is MainActor-isolated
                // UIView state and the target builds with strict concurrency.
                DispatchQueue.main.async { [weak self] in
                    MainActor.assumeIsolated {
                        self?.playerLayer.videoGravity = fill ? .resizeAspectFill : .resizeAspect
                    }
                }
            }
            // The still stays up until the clip's own frames are on screen.
            readyObs = playerLayer.observe(\.isReadyForDisplay, options: [.initial, .new]) { layer, _ in
                let ready = layer.isReadyForDisplay
                DispatchQueue.main.async { [weak self] in
                    MainActor.assumeIsolated {
                        if ready, self?.player?.currentItem != nil { self?.posterView.isHidden = true }
                    }
                }
            }
            statusObs = player.observe(\.timeControlStatus, options: [.new]) { [weak self] player, _ in
                let loading = player.timeControlStatus == .waitingToPlayAtSpecifiedRate
                DispatchQueue.main.async { [weak self] in self?.onLoadingChange(loading) }
            }
            itemStatusObs = item.observe(\.status, options: [.new]) { [weak self] item, _ in
                guard item.status == .failed else { return }
                DispatchQueue.main.async { [weak self] in self?.failed(serial) }
            }
            timeObs = player.addPeriodicTimeObserver(
                forInterval: CMTime(seconds: 0.25, preferredTimescale: 600), queue: .main
            ) { [weak self, weak player] time in
                guard let duration = player?.currentItem?.duration, duration.isNumeric, duration.seconds > 0 else { return }
                MainActor.assumeIsolated {
                    // Mid-seek times are stale: the bar already shows where the finger put it.
                    guard self?.isSeeking == false else { return }
                    self?.onProgress(min(max(time.seconds / duration.seconds, 0), 1), duration.seconds)
                }
            }
            noteTokens.append(NotificationCenter.default.addObserver(
                forName: AVPlayerItem.didPlayToEndTimeNotification, object: item, queue: .main
            ) { [weak player] _ in player?.seek(to: .zero); player?.play() })
            noteTokens.append(NotificationCenter.default.addObserver(
                forName: AVPlayerItem.failedToPlayToEndTimeNotification, object: item, queue: .main
            ) { [weak self] _ in MainActor.assumeIsolated { self?.failed(serial) } })
            quickStart = QuickStart(player: player, item: item)
            player.replaceCurrentItem(with: item)
        }

        /// The clip on screen failed. The first failure is retried on a fresh
        /// asset before the reel is given up (`skip`): a cached asset can fail
        /// at once for reasons that aren't the file's — its signed media link
        /// has expired, or a passing network or decoder error stuck to it —
        /// and skipping on that ran the pager through several playable clips
        /// in a row as it opened, before one played.
        private func failed(_ serial: Int) {
            guard serial == attachSerial else { return }
            guard !retried, isActiveReel, let current, let url = URL(string: current) else {
                onLoadingChange(false)
                onErrorChange(true)
                return
            }
            retried = true
            ReelAssets.forget(url)
            detachItem()
            attachItem()
        }

        /// Off screen: the item goes, and with it its download.
        private func detachItem() {
            releaseObservers()
            guard let player, player.currentItem != nil else { return }
            player.pause()
            player.replaceCurrentItem(with: nil)
            posterView.isHidden = false
            onLoadingChange(false)
        }

        /// Frame-accurate seeks, one in flight at a time, always chasing the
        /// latest target: a fast drag shows frames as it goes instead of
        /// queueing stale seeks behind each other.
        func seek(toFraction fraction: Double) {
            guard let duration = player?.currentItem?.duration,
                  duration.isNumeric, duration.seconds > 0 else { return }
            seekTarget = CMTime(seconds: min(max(fraction, 0), 1) * duration.seconds, preferredTimescale: 600)
            if !isSeeking { seekToTarget() }
        }

        private func seekToTarget() {
            guard let player, let target = seekTarget else {
                isSeeking = false
                return
            }
            isSeeking = true
            seekTarget = nil
            player.seek(to: target, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in
                DispatchQueue.main.async { [weak self] in self?.seekToTarget() }
            }
        }

        func teardown() {
            releaseObservers()
            player?.pause()
            player?.replaceCurrentItem(with: nil)
        }

        private func releaseObservers() {
            statusObs?.invalidate(); statusObs = nil
            itemStatusObs?.invalidate(); itemStatusObs = nil
            sizeObs?.invalidate(); sizeObs = nil
            readyObs?.invalidate(); readyObs = nil
            quickStart = nil
            if let timeObs { player?.removeTimeObserver(timeObs) }
            timeObs = nil
            noteTokens.forEach { NotificationCenter.default.removeObserver($0) }
            noteTokens.removeAll()
        }
    }
}

/// The Clips player's assets, one per clip URL, the last few kept: the reel
/// up next reads its header into the same asset the player then plays, so
/// starting it costs no second round of header reads.
///
/// An asset is kept for `maxAge` only. A clip URL redirects to a signed S3
/// link that expires after an hour, and an asset keeps the link it was
/// redirected to — reused later in the app's life (Clips opened again), it
/// fails at once although the clip is fine, and the player skipped it.
@MainActor
enum ReelAssets {
    private static var assets: [URL: (asset: AVURLAsset, made: Date)] = [:]
    private static var order: [URL] = []
    private static let maxAge: TimeInterval = 10 * 60
    /// Reels read ahead of the current one (`VideosView.warmAhead`). The
    /// cache keeps 6 assets, so the current reel, these and the ones just
    /// left all fit.
    static let ahead = 3

    static func asset(for url: URL) -> AVURLAsset {
        if let hit = assets[url], Date().timeIntervalSince(hit.made) < maxAge { return hit.asset }
        forget(url)
        let asset = AVURLAsset(url: url)
        assets[url] = (asset, Date())
        order.append(url)
        if order.count > 6 { assets[order.removeFirst()] = nil }
        return asset
    }

    /// Drops a clip's asset, so the next use starts on a fresh one.
    static func forget(_ url: URL) {
        assets[url] = nil
        order.removeAll { $0 == url }
    }

    /// Whether the clip can play at all, read from its header only (a gone
    /// host or a non-video file says no).
    static func prepare(_ url: URL) async -> Bool {
        (try? await asset(for: url).load(.isPlayable)) ?? false
    }
}
