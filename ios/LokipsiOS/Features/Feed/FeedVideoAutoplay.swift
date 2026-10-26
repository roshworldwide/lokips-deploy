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
    /// The clip already given one fresh asset after a failure, so the second
    /// failure is believed (`failed(_:)`).
    @ObservationIgnored private var retriedURL: URL?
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
    private var stallObserver: NSObjectProtocol?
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
    ///
    /// B8 of `Lokips_Settings_iOS.md`: inline autoplay in the feed also
    /// obeys "Autoplay videos" and Data saver. A player that owns the
    /// overlay is a preview somebody opened on purpose (the Send sheet), so
    /// it is not autoplay and the setting doesn't touch it.
    private var mayPlay: Bool {
        ownsOverlay ? true : (!VideoOverlay.isActive && MediaPolicy.shouldAutoplay)
    }

    func setActive(url: URL?) {
        guard url != activeURL else { return }
        activeURL = url
        retriedURL = nil
        // A clean slate per activation: a card that failed once gets its
        // spinner and its one retry back when it comes round again, rather
        // than reading "Video unavailable" before anything has been tried.
        failedURL = nil
        attach(url)
    }

    /// Builds the item for `url` and starts it. Separate from `setActive` so
    /// a retry can rebuild on the same URL, which `setActive` would refuse.
    private func attach(_ url: URL?) {
        renderingURL = nil
        itemStatusObservation = nil
        quickStart = nil
        for observer in [loopObserver, stallObserver].compactMap({ $0 }) {
            NotificationCenter.default.removeObserver(observer)
        }
        loopObserver = nil
        stallObserver = nil
        guard let url else {
            player.pause()
            player.replaceCurrentItem(with: nil)
            return
        }
        // A fresh asset each time, never a reused one: a clip URL redirects
        // to an S3 link signed for an hour, and an asset holding an expired
        // link fails at once (the same trap Clips hit on 2026-10-24).
        let item = AVPlayerItem(asset: AVURLAsset(url: url))
        // Only a failed item reports anything; the URL crosses the hop, not the item.
        itemStatusObservation = item.observe(\.status, options: [.new]) { [weak self] item, _ in
            guard item.status == .failed else { return }
            DispatchQueue.main.async { [weak self] in
                MainActor.assumeIsolated { self?.failed(url) }
            }
        }
        // A load that stalls out reports here and nowhere else — the item's
        // status stays `.unknown`, so without this a clip starved of
        // bandwidth sat on its spinner for ever instead of being retried.
        stallObserver = NotificationCenter.default.addObserver(
            forName: AVPlayerItem.failedToPlayToEndTimeNotification, object: item, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.failed(url) }
        }
        // B8: "Captions on videos" is a track selection, nothing more.
        MediaPolicy.applyCaptions(to: item)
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

    /// This clip wouldn't play. The first failure is retried once on a fresh
    /// asset, as Clips already does: a clip can fail for a reason that has
    /// nothing to do with the file — an expired signed link, or a load
    /// starved out while other cards were fetching their posters — and
    /// "Video unavailable" is a dead end with no way to ask again. Only the
    /// second failure is shown.
    private func failed(_ url: URL) {
        guard activeURL == url else { return }
        guard retriedURL == url else {
            retriedURL = url
            attach(url)
            return
        }
        failedURL = url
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

/// The first frame of a clip, for the still under a video card.
///
/// Making one means opening the clip over the network and reading its first
/// frame, so this is **expensive, and it competes with the clip that is
/// actually trying to play**. Two rules keep that under control, and both
/// exist because of profiles:
///
/// 1. **One job per URL.** The cache used to be checked on the way in and
///    written on the way out with nothing in between, so two callers asking
///    at the same time each opened their own `AVURLAsset` and each pulled
///    the file down. Since the card started taking its shape from the clip
///    (2026-10-25) there are exactly two such callers per card —
///    `VideoPosterView` for the still and `videoArea` for the ratio — so
///    every card with no stored size doubled its downloads overnight. On a
///    creator's profile, where most posts are video and everything posted
///    before that change has no stored size, that was enough to starve the
///    one clip autoplaying: it timed out and the card read "Video
///    unavailable", while the cards around it kept their black box and play
///    mark because no poster ever arrived.
/// 2. **At most two at once.** A `LazyVStack` builds a few rows ahead, and
///    without a cap a fast scroll still opens one reader per row. The same
///    starvation in slower motion — and the same bug this file's 2026-10-24
///    note describes, which laziness alone only narrowed.
actor PosterFrameCache {
    private static let shared = PosterFrameCache()

    private let cache = NSCache<NSURL, UIImage>()
    private var inFlight: [URL: Task<UIImage?, Never>] = [:]
    private var running = 0
    private var waiting: [CheckedContinuation<Void, Never>] = []
    /// Low on purpose: the point is to leave bandwidth for the clip playing.
    private let maxConcurrent: Int
    private let generator: @Sendable (URL) async -> UIImage?

    init(maxConcurrent: Int = 2,
         generator: @escaping @Sendable (URL) async -> UIImage? = PosterFrameCache.generate) {
        self.maxConcurrent = maxConcurrent
        self.generator = generator
    }

    static func image(for url: URL) async -> UIImage? {
        await shared.image(for: url)
    }

    #if DEBUG
    /// A cache of its own with the real generator swapped out, so the two
    /// rules above can be tested without a video or a network.
    static func forTesting(maxConcurrent: Int = 2,
                           generator: @escaping @Sendable (URL) async -> UIImage?) -> PosterFrameCache {
        PosterFrameCache(maxConcurrent: maxConcurrent, generator: generator)
    }

    func poster(for url: URL) async -> UIImage? { await image(for: url) }
    #endif

    /// Already made, without waiting — lets a caller that only wants the
    /// clip's shape take it from a poster another view has already fetched.
    static func cached(_ url: URL) async -> UIImage? {
        await shared.cached(url)
    }

    private func cached(_ url: URL) -> UIImage? { cache.object(forKey: url as NSURL) }

    private func image(for url: URL) async -> UIImage? {
        if let hit = cache.object(forKey: url as NSURL) { return hit }
        if let existing = inFlight[url] { return await existing.value }

        let task = Task<UIImage?, Never> { [weak self] in
            guard let self else { return nil }
            await self.acquire()
            let image = await self.generator(url)
            await self.release()
            return image
        }
        inFlight[url] = task
        let image = await task.value
        inFlight[url] = nil
        if let image { cache.setObject(image, forKey: url as NSURL) }
        return image
    }

    private func acquire() async {
        if running < maxConcurrent {
            running += 1
            return
        }
        await withCheckedContinuation { waiting.append($0) }
        running += 1
    }

    private func release() {
        running -= 1
        guard !waiting.isEmpty else { return }
        waiting.removeFirst().resume()
    }

    static func generate(_ url: URL) async -> UIImage? {
        let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 1280, height: 1280)
        guard let cg = try? await generator.image(at: .zero).image else { return nil }
        return UIImage(cgImage: cg)
    }
}
