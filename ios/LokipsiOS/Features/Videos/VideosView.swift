import SwiftUI
import AVKit

/// A demo reel (web `getDemoReels()` — public Big Buck Bunny samples).
struct DemoReel: Identifiable, Hashable {
    let id: String
    let authorName: String
    let authorHandle: String
    let video: String
    let likes: Int
    let reposts: Int
    let comments: Int

    static let all: [DemoReel] = [
        .init(id: "reel-1", authorName: "Sarah Chen", authorHandle: "sarahchen", video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4", likes: 456, reposts: 89, comments: 34),
        .init(id: "reel-2", authorName: "Marcus Lee", authorHandle: "marcuslee", video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_2MB.mp4", likes: 1203, reposts: 210, comments: 88),
        .init(id: "reel-3", authorName: "Priya Nair", authorHandle: "priyanair", video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_5MB.mp4", likes: 902, reposts: 142, comments: 61),
        .init(id: "reel-4", authorName: "Diego Torres", authorHandle: "diegot", video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4", likes: 318, reposts: 44, comments: 19),
        .init(id: "reel-5", authorName: "Aisha Khan", authorHandle: "aishak", video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_2MB.mp4", likes: 2104, reposts: 388, comments: 175),
        .init(id: "reel-6", authorName: "Tom Becker", authorHandle: "tombecker", video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_5MB.mp4", likes: 76, reposts: 9, comments: 4),
        .init(id: "reel-7", authorName: "Lina Park", authorHandle: "linapark", video: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_1MB.mp4", likes: 540, reposts: 70, comments: 28),
    ]
}

/// Videos / Reels — vertical TikTok-style player (web `Videos.tsx`).
struct VideosView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var currentId: String?
    @State private var muted = true
    @State private var liked: Set<String> = []

    private let reels = DemoReel.all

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
        .onAppear { if currentId == nil { currentId = reels.first?.id } }
    }

    private func reelPage(_ reel: DemoReel, size: CGSize) -> some View {
        ZStack {
            ReelPlayer(url: reel.video, isActive: currentId == reel.id, muted: muted)
                .frame(width: size.width, height: size.height)
                .clipped()

            LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .center, endPoint: .bottom)

            // Top bar: back + counter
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

            // Right action rail
            VStack(spacing: 18) {
                Spacer()
                railButton(liked.contains(reel.id) ? "heart.fill" : "heart",
                           count: reel.likes + (liked.contains(reel.id) ? 1 : 0),
                           tint: liked.contains(reel.id) ? .lokipsLike : .white) {
                    if liked.contains(reel.id) { liked.remove(reel.id) } else { liked.insert(reel.id) }
                }
                railButton("arrow.2.squarepath", count: reel.reposts, tint: .white) {}
                railButton("bubble.left", count: reel.comments, tint: .white) {}
                railButton("square.and.arrow.up", count: nil, tint: .white) {}
                railButton(muted ? "speaker.slash.fill" : "speaker.wave.2.fill", count: nil, tint: .white) { muted.toggle() }
            }
            .padding(.trailing, 12).padding(.bottom, 120)
            .frame(maxWidth: .infinity, alignment: .trailing)

            // Bottom: author + view post
            VStack(spacing: 10) {
                Spacer()
                HStack(spacing: 10) {
                    UserAvatar(name: reel.authorName, imageURL: nil, size: 40)
                    Text(reel.authorName).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.white)
                    Text("Follow").font(LokipsFont.sans(13, .bold)).foregroundStyle(.white)
                        .padding(.horizontal, 14).padding(.vertical, 6)
                        .overlay(Capsule().stroke(.white, lineWidth: 1))
                    Spacer()
                }
                .padding(.horizontal, 16)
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

    private func idx(_ reel: DemoReel) -> Int { reels.firstIndex(of: reel) ?? 0 }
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
