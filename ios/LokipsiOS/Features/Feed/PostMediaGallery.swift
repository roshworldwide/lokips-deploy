import SwiftUI

struct PostMediaGallery: View {
    let media: [String]
    let isVideo: Bool
    var onVideoTap: (() -> Void)? = nil
    var inlinePlayer: FeedVideoPlayerController? = nil
    /// The post's `mediaMeta`: each item's size, stored when it was posted
    /// (already rotated to how it displays).
    var mediaMeta: [MediaDimensions?] = []

    @State private var index = 0
    // The clip's own ratio, clamped for the feed, measured from the poster
    // frame. Only for a post with no stored size (written before mediaMeta):
    // nil until the frame resolves, which renders as the neutral 16:9 box.
    @State private var videoAspect: CGFloat?

    /// The card's shape from the stored size, known before anything loads —
    /// so a tall clip is a tall card from the first frame instead of a 16:9
    /// box that snaps tall once the video's first frame has been decoded.
    private var storedVideoAspect: CGFloat? {
        guard let meta = mediaMeta.first ?? nil else { return nil }
        return MediaAspect.feedCardAspect(size: CGSize(width: meta.width, height: meta.height))
    }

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
            // Fit, not fill. Filling cropped a wide photo into whatever box the
            // caller gave it — the media spec forbids cover-cropping a
            // horizontal file anywhere. For the single-image case below this
            // also means SwiftUI sizes the cell from the photo's own intrinsic
            // ratio, so the card shape follows the file for free.
            case .success(let img): img.resizable().scaledToFit()
            default: Color.lokipsHover
            }
        }
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder
    private func videoArea(_ urlString: String) -> some View {
        ZStack {
            Color.black
            // The poster stays under the player until the player shows this
            // clip's own frames (client 2026-10-08: scrolled onto, a video
            // card went black while its clip loaded) — and meanwhile a spinner
            // says it's coming, where the play mark otherwise sits.
            VideoPosterView(urlString: urlString)
            if let controller = inlinePlayer {
                let showing = controller.renderingURL != nil && controller.renderingURL == URL(string: urlString)
                let failed = controller.failedURL != nil && controller.failedURL == URL(string: urlString)
                FeedPlayerLayerView(player: controller.player, background: .clear)
                    .opacity(showing ? 1 : 0)
                if failed {
                    // Its file can't be played — the spinner used to stay up for ever.
                    VStack(spacing: 8) {
                        Image(systemName: "video.slash.fill").font(.system(size: 26))
                        Text("Video unavailable").font(LokipsFont.sans(14, .semibold))
                    }
                    .foregroundStyle(.white)
                    .shadow(radius: 4)
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel("Video unavailable")
                } else if !showing {
                    ProgressView()
                        .tint(.white)
                        .shadow(radius: 4)
                        .accessibilityLabel("Loading video")
                }
            } else {
                Image(systemName: "play.fill")
                    .font(.system(size: 24))
                    .foregroundStyle(.white)
                    .shadow(radius: 4)
            }
        }
        // Card shape follows the clip: a 9:16 video gets a tall card, a 16:9
        // one a wide card. Locking this to 16/9 — which it used to be — turned
        // every vertical video into a thin letterboxed strip.
        .aspectRatio(storedVideoAspect ?? videoAspect ?? 16 / 9, contentMode: .fit)
        // Without a stored size: measured from the poster frame rather than
        // the player, because the player is only attached while this post is
        // the active autoplay target. `PosterFrameCache` memoises, so this
        // shares the fetch with `VideoPosterView` below instead of decoding
        // twice, and `appliesPreferredTrackTransform` means the size is
        // already rotated to display orientation.
        .task(id: urlString) {
            guard storedVideoAspect == nil, let url = URL(string: urlString) else { return }
            if let poster = await PosterFrameCache.image(for: url) {
                videoAspect = MediaAspect.feedCardAspect(size: poster.size)
            }
        }
        .contentShape(Rectangle())
        .onTapGesture { onVideoTap?() }
        .overlay(alignment: .bottomTrailing) {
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
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("post-video")
        .padding(.horizontal, 16)
    }
}

private struct VideoPosterView: View {
    let urlString: String
    @State private var poster: UIImage?

    var body: some View {
        GeometryReader { geo in
            Group {
                if let poster {
                    Image(uiImage: poster)
                        .resizable()
                        // The video area now carries the clip's own ratio, so
                        // fitting paints edge to edge. Filling would crop the
                        // poster away from the frame the player itself fits to,
                        // making the still and the playing video disagree.
                        .scaledToFit()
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
