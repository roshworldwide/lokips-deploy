import CoreGraphics

/// Media aspect classification — the "Fit, don't crop" rule.
///
/// Product spec: "Lokips — Media format (video and image posts)", 1 Oct 2026.
///
/// `aspect = width / height`. The reels player, the feed card and the image
/// viewer all *contain* the media unless the file is vertical **and** the frame
/// it sits in is already vertical. A horizontal file is never cover-cropped —
/// that is what was cutting the forehead off 16:9 talking-head clips inside the
/// 9:16 player.
///
/// This is a deliberate port of `src/lib/mediaAspect.ts` (web) and
/// `core/common/MediaAspect.kt` (Android). The three carry the same two
/// thresholds and must change together, or the same upload is shaped one way on
/// one client and another way on the next.
///
/// Nothing here rejects media: the spec is explicit that a file is not refused
/// for having a "wrong" ratio, so every entry point returns `nil` or a safe
/// default rather than failing.
enum MediaAspect {
    /// `aspect <= 0.7` is treated as 9:16 vertical.
    static let verticalMax: CGFloat = 0.7

    /// `aspect >= 1.2` is treated as 16:9 horizontal.
    static let horizontalMin: CGFloat = 1.2

    /// How tall and how wide a feed card may get, whatever the file says.
    ///
    /// The spec wants the card to take "the file ratio", which is right for
    /// anything a phone camera produces but not for the long tail — a 1:4
    /// panorama screenshot would otherwise be a card several screens tall that
    /// nobody can scroll past. Inside the clamp the ratio is exact.
    static let feedCardMin: CGFloat = 9.0 / 16.0
    static let feedCardMax: CGFloat = 16.0 / 9.0

    enum Shape {
        case vertical
        case square
        case horizontal
    }

    /// The frame the media is being placed into.
    ///
    /// - `vertical`: tall regardless of the file — the full-screen reels
    ///   player. The only frame where `cover` is ever allowed.
    /// - `natural`: already sized to the media's own ratio (a feed card shaped
    ///   by `feedCardAspect`). Containing in a matched frame reads as full
    ///   bleed, because there is no leftover area to letterbox.
    enum Frame {
        case vertical
        case natural
    }

    /// Classify a known aspect. The boundaries belong to the outer buckets:
    /// 0.7 is vertical, 1.2 is horizontal.
    static func classify(aspect: CGFloat) -> Shape {
        guard aspect.isFinite, aspect > 0 else { return .square }
        if aspect <= verticalMax { return .vertical }
        if aspect >= horizontalMin { return .horizontal }
        return .square
    }

    /// Classify a size, or `nil` when the dimensions aren't known yet. Callers
    /// render the default (Fit) while this is `nil` rather than guessing a shape
    /// and snapping once the real size arrives.
    static func classify(size: CGSize) -> Shape? {
        guard size.width.isFinite, size.height.isFinite,
              size.width > 0, size.height > 0 else { return nil }
        return classify(aspect: size.width / size.height)
    }

    /// Whether this file in this frame should fill (crop) or fit (letterbox).
    ///
    /// `true` is reachable only for a vertical file in a vertical frame — the
    /// one case where filling cannot crop anything meaningful.
    static func shouldFill(shape: Shape?, in frame: Frame) -> Bool {
        frame == .vertical && shape == .vertical
    }

    /// The ratio a feed card should adopt, clamped to `feedCardMin...feedCardMax`.
    /// `nil` while the size is unknown, so the caller can hold a neutral box
    /// instead of committing to a shape it will have to undo.
    static func feedCardAspect(size: CGSize) -> CGFloat? {
        guard size.width.isFinite, size.height.isFinite,
              size.width > 0, size.height > 0 else { return nil }
        return min(max(size.width / size.height, feedCardMin), feedCardMax)
    }
}
