import SwiftUI
import AVFoundation

// MARK: - Open-the-reels notification

extension Notification.Name {
    /// Posted when a feed/detail video is tapped: opens the Videos reel
    /// positioned at that post. `userInfo["postId"]` carries the post id.
    // PARITY-TODO(2H): VideosView consumes .lokipsOpenVideos startPostId
    static let lokipsOpenVideos = Notification.Name("LokipsOpenVideos")

    /// Pause any inline video that is currently sounding. Posted whenever
    /// something covers the feed WITHOUT unmounting it — a sheet presentation
    /// does not fire `onDisappear` on its presenter, so the composer used to
    /// slide up over a still-playing, still-audible clip (client 2026-08-21).
    static let lokipsPauseVideos = Notification.Name("LokipsPauseVideos")

    /// Hard stop: pause AND drop the item. Posted when the feed is being torn
    /// down for reasons `onDisappear` may not cover in time — chiefly an auth
    /// phase change swapping the root out for Login/Signup.
    static let lokipsStopVideos = Notification.Name("LokipsStopVideos")
}

// MARK: - Visibility tracking

/// A feed video item must be at least this fraction on-screen to autoplay.
let feedVideoMinVisibleFraction: CGFloat = 0.6

/// Video-post frames (in the feed's scroll-viewport coordinate space) keyed by
/// post id — reported by each video card, reduced by the feed.
struct FeedVideoFramesPreferenceKey: PreferenceKey {
    static var defaultValue: [String: CGRect] { [:] }
    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) {
        value.merge(nextValue()) { _, new in new }
    }
}

/// Which video post should autoplay: the FIRST (in feed order) visible video
/// item whose bounds are >= 60% inside the viewport. Mirrors Android's
/// `rememberActiveVideoPostId`.
func activeFeedVideoPostId(
    frames: [String: CGRect],
    viewportHeight: CGFloat,
    orderedVideoIds: [String]
) -> String? {
    guard viewportHeight > 0 else { return nil }
    for id in orderedVideoIds {
        guard let frame = frames[id], frame.height > 0 else { continue }
        let visible = max(0, min(frame.maxY, viewportHeight) - max(frame.minY, 0))
        if visible / frame.height >= feedVideoMinVisibleFraction { return id }
    }
    return nil
}

// MARK: - Shared feed player

/// The ONE AVPlayer shared by every feed card (memory: never one per card).
/// Full volume + looping + no controls; `setActive(url:)` swaps the clip (nil
/// pauses and clears). The owning screen releases it on disappear and pauses
/// it on scene-phase background (Android `rememberFeedVideoPlayer` parity).
@MainActor
@Observable
final class FeedVideoPlayerController {
    let player = AVPlayer()
    private(set) var activeURL: URL?

    /// Mute state for the lower-right toggle. Autoplay starts WITH sound
    /// (volume 1) — product decision mirrored from Android.
    var isMuted: Bool = false {
        didSet { player.isMuted = isMuted }
    }

    private var loopObserver: NSObjectProtocol?
    // nonisolated so `deinit` (a nonisolated context) can unregister them.
    // They are only ever assigned once, in init.
    private nonisolated(unsafe) var pauseObserver: NSObjectProtocol?
    private nonisolated(unsafe) var stopObserver: NSObjectProtocol?

    init() {
        player.volume = 1
        player.actionAtItemEnd = .none
        // Global overlays (composer sheet) and root swaps (sign-out) announce
        // themselves here rather than every presenter reaching for a player.
        pauseObserver = NotificationCenter.default.addObserver(
            forName: .lokipsPauseVideos, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.pause() }
        }
        stopObserver = NotificationCenter.default.addObserver(
            forName: .lokipsStopVideos, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.release() }
        }
    }

    deinit {
        for observer in [pauseObserver, stopObserver].compactMap({ $0 }) {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    func setActive(url: URL?) {
        guard url != activeURL else { return }
        activeURL = url
        if let loopObserver {
            NotificationCenter.default.removeObserver(loopObserver)
            self.loopObserver = nil
        }
        guard let url else {
            player.pause()
            player.replaceCurrentItem(with: nil)
            return
        }
        let item = AVPlayerItem(url: url)
        player.replaceCurrentItem(with: item)
        // Loop one — seek back to zero when the clip ends.
        loopObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main
        ) { [weak player] _ in
            player?.seek(to: .zero)
            player?.play()
        }
        player.isMuted = isMuted
        player.play()
    }

    /// Pause on app background — keeps the current item so `resume()` restores.
    func pause() { player.pause() }

    /// Resume playback (only meaningful while a clip is loaded).
    func resume() {
        if player.currentItem != nil { player.play() }
    }

    /// Stop + clear — call when the owning screen leaves.
    func release() { setActive(url: nil) }
}

// MARK: - Player surface

/// Controller-less AVPlayerLayer surface for inline feed playback (fills its
/// bounds, aspect-fill). Taps pass through to SwiftUI overlays.
struct FeedPlayerLayerView: UIViewRepresentable {
    let player: AVPlayer

    func makeUIView(context: Context) -> PlayerLayerHostView {
        let view = PlayerLayerHostView()
        view.isUserInteractionEnabled = false
        view.backgroundColor = .black
        view.playerLayer.videoGravity = .resizeAspectFill
        view.playerLayer.player = player
        return view
    }

    func updateUIView(_ view: PlayerLayerHostView, context: Context) {
        view.playerLayer.player = player
    }

    static func dismantleUIView(_ view: PlayerLayerHostView, coordinator: ()) {
        view.playerLayer.player = nil
    }

    final class PlayerLayerHostView: UIView {
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
    }
}

// MARK: - Poster frames

/// Real first-frame posters for video cards (instead of a static placeholder).
/// Decoded once per URL via AVAssetImageGenerator and cached in-memory.
enum PosterFrameCache {
    private static let cache = NSCache<NSURL, UIImage>()

    static func image(for url: URL) async -> UIImage? {
        if let hit = cache.object(forKey: url as NSURL) { return hit }
        let asset = AVURLAsset(url: url)
        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 1280, height: 1280)
        do {
            let cg = try await generator.image(at: .zero).image
            let image = UIImage(cgImage: cg)
            cache.setObject(image, forKey: url as NSURL)
            return image
        } catch {
            return nil
        }
    }
}
