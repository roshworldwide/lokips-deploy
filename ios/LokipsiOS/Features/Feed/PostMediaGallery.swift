import SwiftUI

/// Renders a post's media (web parity with the multi-image layout in
/// `SinglePostPage`): a single image, a swipeable carousel with a 1/N counter
/// for multiple images, or a 16:9 video area. The video area shows the clip's
/// real first frame as its poster (AVAssetImageGenerator, cached) with a small
/// play glyph; when the feed marks this post as the active autoplay target it
/// passes `inlinePlayer` and the poster is swapped for a live, looping player
/// surface with a mute/unmute toggle lower-right.
struct PostMediaGallery: View {
    let media: [String]
    let isVideo: Bool
    /// Tapping the video area itself (not the rest of the card) — used by the
    /// feed to open the reels player positioned on this video. Nil = inert.
    var onVideoTap: (() -> Void)? = nil
    /// Feed autoplay: the shared feed-level player, non-nil ONLY while this
    /// post is the predominant visible video. Nil (the default — previews,
    /// non-feed hosts) renders the poster frame instead.
    var inlinePlayer: FeedVideoPlayerController? = nil

    @State private var index = 0

    var body: some View {
        if isVideo, let first = media.first {
            videoArea(first)
        } else if media.count == 1 {
            imageCell(media[0])
                .aspectRatio(contentMode: .fit)
                .frame(maxWidth: .infinity)
                .clipShape(RoundedRectangle(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 0.5))
                .padding(.horizontal, 16)
        } else if media.count > 1 {
            carousel
        }
    }

    private var carousel: some View {
        ZStack(alignment: .topTrailing) {
            TabView(selection: $index) {
                ForEach(Array(media.enumerated()), id: \.offset) { i, m in
                    imageCell(m).clipped().tag(i)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .aspectRatio(4 / 3, contentMode: .fit)

            Text("\(index + 1)/\(media.count)")
                .font(LokipsFont.sans(12, .semibold)).foregroundStyle(.white)
                .padding(.horizontal, 8).padding(.vertical, 3)
                .background(.black.opacity(0.55)).clipShape(Capsule())
                .padding(10)
        }
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 0.5))
        .padding(.horizontal, 16)
    }

    private func imageCell(_ s: String) -> some View {
        CachedImage(url: URL(string: s)) { phase in
            switch phase {
            case .success(let img): img.resizable().scaledToFill()
            default: Color.lokipsHover
            }
        }
        .frame(maxWidth: .infinity)
    }

    // MARK: - Video

    @ViewBuilder
    private func videoArea(_ urlString: String) -> some View {
        ZStack {
            Color.black
            if let controller = inlinePlayer {
                // Live inline surface — controller-less; taps fall through to
                // the overlay below, which keeps the tap → Reels navigation.
                FeedPlayerLayerView(player: controller.player)
            } else {
                VideoPosterView(urlString: urlString)
                Image(systemName: "play.fill")
                    .font(.system(size: 24))
                    .foregroundStyle(.white)
                    .shadow(radius: 4)
            }
        }
        .aspectRatio(16 / 9, contentMode: .fit)
        .contentShape(Rectangle())
        .onTapGesture { onVideoTap?() }
        .overlay(alignment: .bottomTrailing) {
            // Mute / unmute toggle — lower-right corner while this card is the
            // live autoplaying video. Sits ABOVE the tap area so it toggles
            // sound instead of opening Reels.
            if let controller = inlinePlayer {
                Button {
                    controller.isMuted.toggle()
                } label: {
                    Image(systemName: controller.isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                        .font(.system(size: 14))
                        .foregroundStyle(.white)
                        .frame(width: 32, height: 32)
                        .background(.black.opacity(0.65))
                        .clipShape(Circle())
                }
                .buttonStyle(.plain)
                .padding(8)
                .accessibilityLabel(controller.isMuted ? "Unmute" : "Mute")
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .padding(.horizontal, 16)
    }
}

/// Real poster frame for a video card — the clip's decoded first frame (cached
/// via `PosterFrameCache`); black while decoding or on failure.
private struct VideoPosterView: View {
    let urlString: String
    @State private var poster: UIImage?

    var body: some View {
        GeometryReader { geo in
            Group {
                if let poster {
                    Image(uiImage: poster)
                        .resizable()
                        .scaledToFill()
                } else {
                    Color.black
                }
            }
            .frame(width: geo.size.width, height: geo.size.height)
            .clipped()
        }
        .task(id: urlString) {
            guard let url = URL(string: urlString) else { return }
            poster = await PosterFrameCache.image(for: url)
        }
    }
}
