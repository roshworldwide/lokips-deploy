import SwiftUI
import Nuke

/// The replied-to post's media in the reply composer, shown the way the feed
/// shows it: a photo at its own shape, several photos to swipe through with a
/// counter, a video as a frame of itself that plays right here — with sound —
/// on a tap, and pauses on the next.
///
/// The composer used to draw a video as a plain black box with a play mark
/// (nothing of the clip at all) and a photo as a 140 pt strip cropped out of
/// the middle of only the first picture, so replying from the feed to a photo
/// or video post showed none of what was being replied to (Blank 74).
struct ReplyQuotedMedia: View {
    let media: [String]
    let isVideo: Bool
    /// Tallest the media gets, so the reply field stays in reach.
    var maxHeight: CGFloat = 220

    @State private var availableWidth: CGFloat = 0
    @State private var stills: [String: UIImage] = [:]
    @State private var page = 0
    @State private var player: FeedVideoPlayerController?
    @State private var playing = false
    /// This preview paused the app's other videos (the feed's, a post's hero
    /// video) while it plays: they play on when it closes.
    @State private var holdsOtherVideos = false

    var body: some View {
        content
            .frame(maxWidth: .infinity, alignment: .leading)
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width in
                if width > 0 { availableWidth = width }
            }
            .onDisappear { stopPlayback() }
    }

    @ViewBuilder
    private var content: some View {
        if availableWidth <= 0 {
            Color.clear.frame(height: 1)
        } else if isVideo, let first = media.first {
            video(first)
        } else if media.count > 1 {
            carousel
        } else if let first = media.first {
            photo(first)
        }
    }

    /// The media's own shape inside the column: as wide as it allows, no
    /// taller than `maxHeight` (a tall picture gets narrower instead).
    private func boxSize(aspect: CGFloat?) -> CGSize {
        let aspect = aspect ?? 16.0 / 9.0
        let width = availableWidth
        let height = min(width / aspect, maxHeight)
        return CGSize(width: min(width, height * aspect), height: height)
    }

    private func photo(_ urlString: String) -> some View {
        let still = stills[urlString]
        let size = boxSize(aspect: still.flatMap { MediaAspect.feedCardAspect(size: $0.size) })
        return ZStack {
            Color.lokipsHover
            if let still {
                Image(uiImage: still).resizable().scaledToFit()
            }
        }
        .frame(width: size.width, height: size.height)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 0.5))
        .task(id: urlString) { await loadPhoto(urlString) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Photo")
        .accessibilityAddTraits(.isImage)
    }

    private var carousel: some View {
        let width = availableWidth
        let height = min(width * 3 / 4, maxHeight)
        return TabView(selection: $page) {
            ForEach(Array(media.enumerated()), id: \.offset) { index, urlString in
                ZStack {
                    Color.lokipsHover
                    if let still = stills[urlString] {
                        Image(uiImage: still).resizable().scaledToFit()
                    }
                }
                .task(id: urlString) { await loadPhoto(urlString) }
                .tag(index)
            }
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
        .frame(width: width, height: height)
        .overlay(alignment: .topTrailing) {
            Text("\(page + 1)/\(media.count)")
                .font(LokipsFont.sans(12, .semibold)).foregroundStyle(.white)
                .padding(.horizontal, 8).padding(.vertical, 3)
                .background(.black.opacity(0.55)).clipShape(Capsule())
                .padding(10)
        }
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 0.5))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Photo \(page + 1) of \(media.count)")
        .accessibilityAddTraits(.isImage)
    }

    private func video(_ urlString: String) -> some View {
        let still = stills[urlString]
        let size = boxSize(aspect: still.flatMap { MediaAspect.feedCardAspect(size: $0.size) })
        // The still stays up until the player shows this clip's own frames.
        let showingFrames = player != nil && player?.renderingURL == URL(string: urlString)
        return ZStack {
            Color.black
            if let still {
                Image(uiImage: still).resizable().scaledToFit()
            }
            if let player {
                FeedPlayerLayerView(player: player.player, background: .clear)
                    .opacity(showingFrames ? 1 : 0)
            }
            if !playing {
                Image(systemName: "play.fill")
                    .font(.system(size: 28))
                    .foregroundStyle(.white)
                    .shadow(color: .black.opacity(0.45), radius: 4)
            } else if !showingFrames {
                ProgressView().tint(.white).shadow(radius: 4)
            }
        }
        .frame(width: size.width, height: size.height)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .contentShape(Rectangle())
        .onTapGesture { togglePlayback(urlString) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(playing ? "Pause video" : "Play video")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { togglePlayback(urlString) }
        .overlay(alignment: .bottomTrailing) {
            if let player {
                Button {
                    player.isMuted.toggle()
                } label: {
                    Image(systemName: player.isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                        .font(.system(size: 13))
                        .foregroundStyle(.white)
                        .frame(width: 30, height: 30)
                        .background(.black.opacity(0.65))
                        .clipShape(Circle())
                }
                .buttonStyle(.plain)
                .padding(8)
                .accessibilityLabel(player.isMuted ? "Unmute" : "Mute")
            }
        }
        .task(id: urlString) {
            guard stills[urlString] == nil, let url = URL(string: urlString) else { return }
            if let poster = await PosterFrameCache.image(for: url), !Task.isCancelled {
                stills[urlString] = poster
            }
        }
    }

    private func togglePlayback(_ urlString: String) {
        if let player {
            if playing { player.pause() } else { player.resume() }
            playing.toggle()
            return
        }
        guard let url = URL(string: urlString) else { return }
        // Nothing else plays over it while it does.
        if !VideoOverlay.isActive {
            VideoOverlay.begin()
            holdsOtherVideos = true
        }
        let controller = FeedVideoPlayerController(ownsOverlay: true)
        controller.isMuted = false
        controller.setActive(url: url)
        player = controller
        playing = true
    }

    private func stopPlayback() {
        player?.release()
        player = nil
        playing = false
        if holdsOtherVideos {
            holdsOtherVideos = false
            VideoOverlay.end()
        }
    }

    /// Through the app's image pipeline (`CachedImage` uses the same one), so a
    /// photo the feed already showed comes straight from its cache.
    private func loadPhoto(_ urlString: String) async {
        guard stills[urlString] == nil, let url = URL(string: urlString) else { return }
        _ = LokipsImagePipeline.setup
        let image: UIImage?
        if let hit = ImagePipeline.shared.cache[url] {
            image = hit.image
        } else {
            image = try? await ImagePipeline.shared.image(for: url)
        }
        guard let image, !Task.isCancelled else { return }
        stills[urlString] = image
    }
}
