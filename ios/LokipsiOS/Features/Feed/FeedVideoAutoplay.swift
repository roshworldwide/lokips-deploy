import SwiftUI
import AVFoundation

extension Notification.Name {
    static let lokipsOpenVideos = Notification.Name("LokipsOpenVideos")

    static let lokipsPauseVideos = Notification.Name("LokipsPauseVideos")

    /// The overlay that paused every video is gone (`VideoOverlay.end`): what
    /// was playing then plays on.
    static let lokipsResumeVideos = Notification.Name("LokipsResumeVideos")

    static let lokipsStopVideos = Notification.Name("LokipsStopVideos")
}

/// A screen that owns playback is up over the app — the Send sheet, which
/// plays its own preview with sound (Blank 67 P-e). Meanwhile every other video
/// holds still: the feed's inline video, a post's hero video and the Clips reel
/// pause, and anything that would start under the sheet (the feed refreshing
/// after a trip to WhatsApp, a scene-phase resume) waits instead. When it ends,
/// what was playing plays on.
@MainActor
enum VideoOverlay {
    private(set) static var isActive = false

    static func begin() {
        guard !isActive else { return }
        isActive = true
        NotificationCenter.default.post(name: .lokipsPauseVideos, object: nil)
    }

    static func end() {
        guard isActive else { return }
        isActive = false
        NotificationCenter.default.post(name: .lokipsResumeVideos, object: nil)
    }
}

/// Starts a clip once a few seconds of it are in, instead of letting AVPlayer
/// hold it back until it judges the rest will arrive in time. For a clip
/// heavier than the connection that judgement meant waiting out most of the
/// download — a 13.7 Mbit/s clip on an 8 Mbit/s link sat on the spinner past
/// 20 s (Blank 75). If the link falls behind, the player stops to catch up and
/// this starts it again once there are a few seconds more.
@MainActor
final class QuickStart {
    /// Seconds of the clip that must be in before it starts (or the rest of it).
    static let ahead: Double = 3

    private weak var player: AVPlayer?
    private weak var item: AVPlayerItem?
    private var observations: [NSKeyValueObservation] = []

    init(player: AVPlayer, item: AVPlayerItem) {
        self.player = player
        self.item = item
        let check: @Sendable () -> Void = { [weak self] in
            DispatchQueue.main.async { [weak self] in MainActor.assumeIsolated { self?.startIfBuffered() } }
        }
        observations = [
            item.observe(\.loadedTimeRanges, options: [.new]) { _, _ in check() },
            player.observe(\.timeControlStatus, options: [.new]) { _, _ in check() },
        ]
    }

    private func startIfBuffered() {
        guard let player, let item, player.currentItem === item,
              player.timeControlStatus == .waitingToPlayAtSpecifiedRate,
              player.reasonForWaitingToPlay == .toMinimizeStalls else { return }
        let now = player.currentTime().seconds
        guard now.isFinite else { return }
        let loadedEnd = item.loadedTimeRanges
            .map(\.timeRangeValue)
            .first { $0.start.seconds <= now + 0.05 && ($0.start + $0.duration).seconds > now }
            .map { ($0.start + $0.duration).seconds }
        guard let loadedEnd else { return }
        let duration = item.duration.seconds
        let wanted = duration.isFinite && duration > 0 ? min(Self.ahead, max(duration - now - 0.1, 0)) : Self.ahead
        if loadedEnd - now >= wanted { player.playImmediately(atRate: 1) }
    }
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
    /// The clip whose frames are on screen: set once the current item has
    /// played past its start, cleared whenever the clip changes. Until it's a
    /// card's own clip the card keeps its poster up (client 2026-10-08: a
    /// video card scrolled onto went black while its clip loaded — the player
    /// shows nothing until the first frame decodes, and over a slow network
    /// that took seconds).
    private(set) var renderingURL: URL?
    /// The clip whose file couldn't be played (its host is gone — every
    /// upload from before the move to S3 — or it isn't a playable video). The
    /// card then says so instead of spinning on it for ever (Blank 75).
    private(set) var failedURL: URL?
    @ObservationIgnored private var itemStatusObservation: NSKeyValueObservation?
    @ObservationIgnored private var quickStart: QuickStart?

    var isMuted: Bool = false {
        didSet { player.isMuted = isMuted }
    }

    /// This player belongs to the overlay itself (the Send preview): the
    /// overlay's pause and resume don't apply to it.
    private let ownsOverlay: Bool
    /// Playing (or due to start) when an overlay paused it: plays on when the
    /// overlay ends.
    @ObservationIgnored private var resumeAfterOverlay = false

    private var loopObserver: NSObjectProtocol?
    @ObservationIgnored private nonisolated(unsafe) var pauseObserver: NSObjectProtocol?
    @ObservationIgnored private nonisolated(unsafe) var resumeObserver: NSObjectProtocol?
    @ObservationIgnored private nonisolated(unsafe) var stopObserver: NSObjectProtocol?
    @ObservationIgnored private nonisolated(unsafe) var timeObserver: Any?
    /// The player again, for `deinit` (nonisolated) to take the observer off.
    @ObservationIgnored private nonisolated(unsafe) var observedPlayer: AVPlayer?

    init(ownsOverlay: Bool = false) {
        self.ownsOverlay = ownsOverlay
        player.volume = 1
        player.actionAtItemEnd = .none
        observedPlayer = player
        timeObserver = player.addPeriodicTimeObserver(
            forInterval: CMTime(value: 1, timescale: 10), queue: .main
        ) { [weak self] time in
            MainActor.assumeIsolated {
                guard let self, let url = self.activeURL, self.renderingURL != url,
                      time.seconds > 0, self.player.currentItem?.status == .readyToPlay else { return }
                self.renderingURL = url
                if self.failedURL == url { self.failedURL = nil }
            }
        }
        stopObserver = NotificationCenter.default.addObserver(
            forName: .lokipsStopVideos, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.release() }
        }
        guard !ownsOverlay else { return }
        pauseObserver = NotificationCenter.default.addObserver(
            forName: .lokipsPauseVideos, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                if self.player.rate != 0 { self.resumeAfterOverlay = true }
                self.pause()
            }
        }
        resumeObserver = NotificationCenter.default.addObserver(
            forName: .lokipsResumeVideos, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, self.resumeAfterOverlay else { return }
                self.resumeAfterOverlay = false
                self.resume()
            }
        }
    }

    deinit {
        for observer in [pauseObserver, resumeObserver, stopObserver].compactMap({ $0 }) {
            NotificationCenter.default.removeObserver(observer)
        }
        if let timeObserver { observedPlayer?.removeTimeObserver(timeObserver) }
    }

    /// Whether this player may start now, or must wait for an overlay to end.
    private var mayPlay: Bool { ownsOverlay || !VideoOverlay.isActive }

    func setActive(url: URL?) {
        guard url != activeURL else { return }
        activeURL = url
        renderingURL = nil
        itemStatusObservation = nil
        quickStart = nil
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
        // Only a failed item reports anything; the URL crosses the hop, not the item.
        itemStatusObservation = item.observe(\.status, options: [.new]) { [weak self] item, _ in
            guard item.status == .failed else { return }
            DispatchQueue.main.async { [weak self] in
                MainActor.assumeIsolated {
                    guard let self, self.activeURL == url else { return }
                    self.failedURL = url
                }
            }
        }
        quickStart = QuickStart(player: player, item: item)
        player.replaceCurrentItem(with: item)
        loopObserver = NotificationCenter.default.addObserver(
            forName: AVPlayerItem.didPlayToEndTimeNotification, object: item, queue: .main
        ) { [weak player] _ in
            player?.seek(to: .zero)
            player?.play()
        }
        player.isMuted = isMuted
        if mayPlay {
            player.play()
        } else {
            resumeAfterOverlay = true
        }
    }

    func pause() { player.pause() }

    func resume() {
        guard player.currentItem != nil else { return }
        if mayPlay {
            player.play()
        } else {
            resumeAfterOverlay = true
        }
    }

    func release() {
        resumeAfterOverlay = false
        setActive(url: nil)
    }
}

struct FeedPlayerLayerView: UIViewRepresentable {
    let player: AVPlayer
    /// Clear lets a poster drawn underneath show until the first frame does
    /// (the Send preview), instead of a black flash.
    var background: UIColor = .black

    func makeUIView(context: Context) -> PlayerLayerHostView {
        let view = PlayerLayerHostView()
        view.isUserInteractionEnabled = false
        view.backgroundColor = background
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
