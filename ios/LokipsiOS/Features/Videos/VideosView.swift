import SwiftUI
import AVKit

/// A runtime reel — backed by a real Post (`postId` set) or a demo clip.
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

/// Demo clips (web `getDemoReels()` — public Big Buck Bunny samples). Shown when
/// there are no real video posts yet so the player is never empty.
enum DemoReels {
    static let all: [VideoReel] = [
        .init(id: "reel-1", authorId: "demo-sarahchen", authorName: "Sarah Chen", authorHandle: "sarahchen", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4", caption: "Check out our new AI model in action! Real-time object detection running at 60fps. 🚀", likes: 456, reposts: 89, comments: 34, liked: false, reposted: false, postId: nil),
        .init(id: "reel-2", authorId: "demo-marcuslee", authorName: "Marcus Lee", authorHandle: "marcuslee", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_2MB.mp4", caption: "Built this dashboard in 2 hours using our new component library. What do you think?", likes: 1203, reposts: 210, comments: 88, liked: false, reposted: false, postId: nil),
        .init(id: "reel-3", authorId: "demo-priyanair", authorName: "Priya Nair", authorHandle: "priyanair", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_5MB.mp4", caption: "Voice cloning demo — input any text and hear it in any voice. The future of TTS is here! 🎙️", likes: 902, reposts: 142, comments: 61, liked: false, reposted: false, postId: nil),
        .init(id: "reel-4", authorId: "demo-diegot", authorName: "Diego Torres", authorHandle: "diegot", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4", caption: "Startup pitch day! Here is our 60-second elevator pitch for the AI marketplace.", likes: 318, reposts: 44, comments: 19, liked: false, reposted: false, postId: nil),
        .init(id: "reel-5", authorId: "demo-aishak", authorName: "Aisha Khan", authorHandle: "aishak", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_2MB.mp4", caption: "Fine-tuning a model live — watch the loss curve drop in real time. 📉", likes: 2104, reposts: 388, comments: 175, liked: false, reposted: false, postId: nil),
        .init(id: "reel-6", authorId: "demo-tombecker", authorName: "Tom Becker", authorHandle: "tombecker", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_5MB.mp4", caption: "Shipping a feature end-to-end before lunch. Let's go. 🛠️", likes: 76, reposts: 9, comments: 4, liked: false, reposted: false, postId: nil),
        .init(id: "reel-7", authorId: "demo-linapark", authorName: "Lina Park", authorHandle: "linapark", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_1MB.mp4", caption: "Designing the new onboarding flow in Figma → production in a day. ✨", likes: 540, reposts: 70, comments: 28, liked: false, reposted: false, postId: nil),
    ]
}

/// Videos / Reels — vertical TikTok-style player (web `Videos.tsx`). Real video
/// posts (full like/repost/comment/share/follow) appear first; demo clips fill in.
/// Tap to pause/play; loading spinner while buffering.
struct VideosView: View {
    @Binding var path: NavigationPath
    @Environment(\.dismiss) private var dismiss
    @Environment(\.feedStore) private var feedStore
    @Environment(\.authStore) private var authStore

    @State private var reels: [VideoReel] = []
    @State private var currentId: String?
    @State private var muted = true
    @State private var paused = false
    @State private var followed: Set<String> = []
    @State private var loadingReels: Set<String> = []

    private let postService = PostService()
    private let followService = FollowService()

    var body: some View {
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
        .ignoresSafeArea()
        .background(.black)
        .toolbar(.hidden, for: .navigationBar)
        .statusBarHidden()
        .onChange(of: currentId) { _, _ in paused = false }   // resume when swiping to a new reel
        .task { await load() }
    }

    private func reelPage(_ reel: VideoReel, size: CGSize) -> some View {
        let isCurrent = currentId == reel.id
        return ZStack {
            ReelPlayer(url: reel.video, isActive: isCurrent, paused: paused && isCurrent, muted: muted,
                       onLoadingChange: { loading in
                           if loading { loadingReels.insert(reel.id) } else { loadingReels.remove(reel.id) }
                       })
                .frame(width: size.width, height: size.height)
                .clipped()

            // Tap layer (below the controls) → pause/play.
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
                    Button { dismiss() } label: {
                        Image(systemName: "arrow.left").font(.system(size: 18, weight: .semibold))
                            .foregroundStyle(.white).frame(width: 40, height: 40)
                            .background(.black.opacity(0.35)).clipShape(Circle())
                    }
                    Spacer()
                    Text("\(idx(reel) + 1) / \(reels.count)")
                        .font(LokipsFont.sans(13, .semibold)).foregroundStyle(.white)
                        .padding(.horizontal, 10).padding(.vertical, 5)
                        .background(.black.opacity(0.35)).clipShape(Capsule())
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
                ShareLink(item: shareText(reel)) {
                    Image(systemName: "square.and.arrow.up").font(.system(size: 24)).foregroundStyle(.white)
                        .frame(width: 48)
                }
                railButton(muted ? "speaker.slash.fill" : "speaker.wave.2.fill", count: nil, tint: .white) { muted.toggle() }
            }
            .padding(.trailing, 12).padding(.bottom, 120)
            .frame(maxWidth: .infinity, alignment: .trailing)

            VStack(alignment: .leading, spacing: 10) {
                Spacer()
                HStack(spacing: 10) {
                    UserAvatar(name: reel.authorName, imageURL: reel.authorAvatar, size: 40)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(reel.authorName).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.white)
                        Text("@\(reel.authorHandle)").font(LokipsFont.sans(13)).foregroundStyle(.white.opacity(0.85))
                    }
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
        }
    }

    private func idx(_ reel: VideoReel) -> Int { reels.firstIndex(where: { $0.id == reel.id }) ?? 0 }
    private func shareText(_ reel: VideoReel) -> String { "Watch \(reel.authorName)'s video on Lokips" }

    // MARK: - Interactions

    private func toggleLike(_ reel: VideoReel) {
        guard let i = reels.firstIndex(where: { $0.id == reel.id }) else { return }
        reels[i].liked.toggle()
        reels[i].likes += reels[i].liked ? 1 : -1
        if let pid = reel.postId { Task { await feedStore.toggleLike(pid) } }
    }

    private func toggleRepost(_ reel: VideoReel) {
        guard let i = reels.firstIndex(where: { $0.id == reel.id }) else { return }
        reels[i].reposted.toggle()
        reels[i].reposts += reels[i].reposted ? 1 : -1
        if let pid = reel.postId { Task { await feedStore.toggleRepost(pid) } }
    }

    private func toggleFollow(_ reel: VideoReel) {
        let wasFollowing = followed.contains(reel.authorId)
        if wasFollowing { followed.remove(reel.authorId) } else { followed.insert(reel.authorId) }
        // Real authors (from a post) hit the backend; demo authors stay local.
        if reel.postId != nil, !reel.authorId.hasPrefix("demo-") {
            Task { _ = wasFollowing ? try? await followService.unfollow(reel.authorId) : try? await followService.follow(reel.authorId) }
        }
    }

    private func openComments(_ reel: VideoReel) {
        guard let pid = reel.postId else { return }
        path.append(FeedTabView.Route.post(pid))
    }

    // MARK: - Load

    private func load() async {
        var loaded: [VideoReel] = []
        if let result = try? await postService.feed(.forYou, limit: 50) {
            for p in result.posts where p.mediaType == .video {
                guard let url = p.heroMediaURL?.absoluteString else { continue }
                if feedStore.post(for: p.id) == nil { feedStore.prepend(p) }
                loaded.append(VideoReel(
                    id: p.id, authorId: p.userId, authorName: p.authorName, authorHandle: p.authorHandle, authorAvatar: p.authorAvatar,
                    video: url, caption: p.content, likes: p.likes, reposts: p.reposts, comments: p.comments,
                    liked: p.isLiked, reposted: p.isReposted, postId: p.id
                ))
            }
        }
        loaded.append(contentsOf: DemoReels.all)
        reels = loaded
        if currentId == nil { currentId = reels.first?.id }
        // Pre-seed the viewer's follow state for real authors.
        if let following = authStore.user?.followingList { followed.formUnion(following) }
    }
}

/// AVPlayerLayer-backed video view (controls-free, looping) for reels. Reports
/// buffering so the player can show a loading spinner.
struct ReelPlayer: UIViewRepresentable {
    let url: String
    let isActive: Bool
    let paused: Bool
    let muted: Bool
    var onLoadingChange: (Bool) -> Void = { _ in }

    func makeUIView(context: Context) -> PlayerUIView {
        let v = PlayerUIView()
        v.onLoadingChange = onLoadingChange
        return v
    }

    func updateUIView(_ view: PlayerUIView, context: Context) {
        view.onLoadingChange = onLoadingChange
        view.configure(urlString: url)
        view.player?.isMuted = muted
        if isActive && !paused { view.player?.play() } else { view.player?.pause() }
    }

    static func dismantleUIView(_ view: PlayerUIView, coordinator: ()) { view.teardown() }

    final class PlayerUIView: UIView {
        var player: AVPlayer?
        var onLoadingChange: (Bool) -> Void = { _ in }
        private var current: String?
        private var statusObs: NSKeyValueObservation?
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        private var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }

        func configure(urlString: String) {
            guard current != urlString, let url = URL(string: urlString) else { return }
            current = urlString
            statusObs?.invalidate()
            let p = AVPlayer(url: url)
            p.actionAtItemEnd = .none
            player = p
            playerLayer.player = p
            playerLayer.videoGravity = .resizeAspectFill
            onLoadingChange(true)
            statusObs = p.observe(\.timeControlStatus, options: [.new]) { [weak self] player, _ in
                let loading = player.timeControlStatus == .waitingToPlayAtSpecifiedRate
                DispatchQueue.main.async { self?.onLoadingChange(loading) }
            }
            NotificationCenter.default.addObserver(
                forName: .AVPlayerItemDidPlayToEndTime, object: p.currentItem, queue: .main
            ) { [weak p] _ in p?.seek(to: .zero); p?.play() }
        }

        func teardown() {
            statusObs?.invalidate()
            player?.pause()
            NotificationCenter.default.removeObserver(self)
        }
    }
}
