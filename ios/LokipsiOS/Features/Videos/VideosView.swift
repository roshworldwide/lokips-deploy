import SwiftUI
import AVKit

/// A runtime reel — backed by a real Post (`postId` set) or a demo clip.
struct VideoReel: Identifiable {
    let id: String
    let authorName: String
    let authorHandle: String
    let authorAvatar: String?
    let video: String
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
        .init(id: "reel-1", authorName: "Sarah Chen", authorHandle: "sarahchen", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4", likes: 456, reposts: 89, comments: 34, liked: false, reposted: false, postId: nil),
        .init(id: "reel-2", authorName: "Marcus Lee", authorHandle: "marcuslee", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_2MB.mp4", likes: 1203, reposts: 210, comments: 88, liked: false, reposted: false, postId: nil),
        .init(id: "reel-3", authorName: "Priya Nair", authorHandle: "priyanair", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_5MB.mp4", likes: 902, reposts: 142, comments: 61, liked: false, reposted: false, postId: nil),
        .init(id: "reel-4", authorName: "Diego Torres", authorHandle: "diegot", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4", likes: 318, reposts: 44, comments: 19, liked: false, reposted: false, postId: nil),
        .init(id: "reel-5", authorName: "Aisha Khan", authorHandle: "aishak", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_2MB.mp4", likes: 2104, reposts: 388, comments: 175, liked: false, reposted: false, postId: nil),
        .init(id: "reel-6", authorName: "Tom Becker", authorHandle: "tombecker", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_5MB.mp4", likes: 76, reposts: 9, comments: 4, liked: false, reposted: false, postId: nil),
        .init(id: "reel-7", authorName: "Lina Park", authorHandle: "linapark", authorAvatar: nil, video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_1MB.mp4", likes: 540, reposts: 70, comments: 28, liked: false, reposted: false, postId: nil),
    ]
}

/// Videos / Reels — vertical TikTok-style player (web `Videos.tsx`). Real video
/// posts (with full like/repost/comment/share) appear first; demo clips fill in.
struct VideosView: View {
    @Binding var path: NavigationPath
    @Environment(\.dismiss) private var dismiss
    @Environment(\.feedStore) private var feedStore

    @State private var reels: [VideoReel] = []
    @State private var currentId: String?
    @State private var muted = true

    private let postService = PostService()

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
        .task { await load() }
    }

    private func reelPage(_ reel: VideoReel, size: CGSize) -> some View {
        ZStack {
            ReelPlayer(url: reel.video, isActive: currentId == reel.id, muted: muted)
                .frame(width: size.width, height: size.height)
                .clipped()

            LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .center, endPoint: .bottom)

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
                railButton(reel.reposted ? "arrow.2.squarepath" : "arrow.2.squarepath", count: reel.reposts,
                           tint: reel.reposted ? .lokipsSuccess : .white) { toggleRepost(reel) }
                railButton("bubble.left", count: reel.comments, tint: .white) { openComments(reel) }
                ShareLink(item: shareText(reel)) {
                    VStack(spacing: 4) {
                        Image(systemName: "square.and.arrow.up").font(.system(size: 24)).foregroundStyle(.white)
                    }.frame(width: 48)
                }
                railButton(muted ? "speaker.slash.fill" : "speaker.wave.2.fill", count: nil, tint: .white) { muted.toggle() }
            }
            .padding(.trailing, 12).padding(.bottom, 120)
            .frame(maxWidth: .infinity, alignment: .trailing)

            VStack(spacing: 10) {
                Spacer()
                HStack(spacing: 10) {
                    UserAvatar(name: reel.authorName, imageURL: reel.authorAvatar, size: 40)
                    Text(reel.authorName).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.white)
                    Spacer()
                }
                .padding(.horizontal, 16)
                if reel.postId != nil {
                    Button { openComments(reel) } label: {
                        Text("View Post →").font(LokipsFont.sans(15, .semibold)).foregroundStyle(.black)
                            .frame(maxWidth: .infinity).padding(.vertical, 12)
                            .background(.white).clipShape(Capsule())
                    }
                    .padding(.horizontal, 16)
                }
            }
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
                    id: p.id, authorName: p.authorName, authorHandle: p.authorHandle, authorAvatar: p.authorAvatar,
                    video: url, likes: p.likes, reposts: p.reposts, comments: p.comments,
                    liked: p.isLiked, reposted: p.isReposted, postId: p.id
                ))
            }
        }
        loaded.append(contentsOf: DemoReels.all)
        reels = loaded
        if currentId == nil { currentId = reels.first?.id }
    }
}

/// AVPlayerLayer-backed video view (controls-free, looping) for reels.
struct ReelPlayer: UIViewRepresentable {
    let url: String
    let isActive: Bool
    let muted: Bool

    func makeUIView(context: Context) -> PlayerUIView { PlayerUIView() }

    func updateUIView(_ view: PlayerUIView, context: Context) {
        view.configure(urlString: url)
        view.player?.isMuted = muted
        if isActive { view.player?.play() } else { view.player?.pause() }
    }

    final class PlayerUIView: UIView {
        var player: AVPlayer?
        private var current: String?
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        private var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }

        func configure(urlString: String) {
            guard current != urlString, let url = URL(string: urlString) else { return }
            current = urlString
            let p = AVPlayer(url: url)
            p.actionAtItemEnd = .none
            player = p
            playerLayer.player = p
            playerLayer.videoGravity = .resizeAspectFill
            NotificationCenter.default.addObserver(
                forName: .AVPlayerItemDidPlayToEndTime, object: p.currentItem, queue: .main
            ) { [weak p] _ in p?.seek(to: .zero); p?.play() }
        }
    }
}
