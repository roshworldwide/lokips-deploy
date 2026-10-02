import SwiftUI
import AVFoundation

extension Notification.Name {
    static let lokipsOpenVideos = Notification.Name("LokipsOpenVideos")

    static let lokipsPauseVideos = Notification.Name("LokipsPauseVideos")

    static let lokipsStopVideos = Notification.Name("LokipsStopVideos")
}

let feedVideoMinVisibleFraction: CGFloat = 0.6

struct FeedVideoFramesPreferenceKey: PreferenceKey {
    static var defaultValue: [String: CGRect] { [:] }
    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) {
        value.merge(nextValue()) { _, new in new }
    }
}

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

@MainActor
@Observable
final class FeedVideoPlayerController {
    let player = AVPlayer()
    private(set) var activeURL: URL?

    var isMuted: Bool = false {
        didSet { player.isMuted = isMuted }
    }

    private var loopObserver: NSObjectProtocol?
    @ObservationIgnored private nonisolated(unsafe) var pauseObserver: NSObjectProtocol?
    @ObservationIgnored private nonisolated(unsafe) var stopObserver: NSObjectProtocol?

    init() {
        player.volume = 1
        player.actionAtItemEnd = .none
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
        loopObserver = NotificationCenter.default.addObserver(
            forName: AVPlayerItem.didPlayToEndTimeNotification, object: item, queue: .main
        ) { [weak player] _ in
            player?.seek(to: .zero)
            player?.play()
        }
        player.isMuted = isMuted
        player.play()
    }

    func pause() { player.pause() }

    func resume() {
        if player.currentItem != nil { player.play() }
    }

    func release() { setActive(url: nil) }
}

struct FeedPlayerLayerView: UIViewRepresentable {
    let player: AVPlayer

    func makeUIView(context: Context) -> PlayerLayerHostView {
        let view = PlayerLayerHostView()
        view.isUserInteractionEnabled = false
        view.backgroundColor = .black
        // Always fit. The feed card is sized to the clip's own ratio by
        // `PostMediaGallery`, so fitting paints edge to edge with no bars —
        // and when the ratio was clamped, bars beat cropping the subject.
        // This is a `natural` frame in `MediaAspect` terms, never a vertical
        // one, so fill is not reachable here.
        view.playerLayer.videoGravity = .resizeAspect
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

enum PosterFrameCache {
    nonisolated(unsafe) private static let cache = NSCache<NSURL, UIImage>()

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
