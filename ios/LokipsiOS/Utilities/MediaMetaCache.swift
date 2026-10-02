import Foundation

/// One media item's intrinsic shape, as sent to `POST /posts`.
///
/// Media spec §2: "On upload store width, height, and for video also duration."
/// Mirrors the web app's `MeasuredMedia` and Android's `MediaMeta`.
struct MediaMeta: Encodable, Sendable, Equatable {
    var width: Int
    var height: Int
    /// Seconds, video only.
    var duration: Double?
}

/// Remembers what an upload turned out to be, keyed by the URL it returned, so
/// post creation can attach dimensions without every composer threading them
/// through its own state.
///
/// The alternative — carrying a parallel array through `ComposePostView`, the
/// reply composers and the media picker — touches several screens to move a
/// value that is already uniquely identified by the URL the upload just handed
/// back. Keying on that URL means the payload builder can look it up at the
/// moment it assembles `media`, and a composer that knows nothing about
/// dimensions still posts them correctly.
///
/// Bounded, because a long session of uploads should not grow without limit. A
/// miss is harmless: the post simply carries no dimensions, exactly as before.
actor MediaMetaCache {
    static let shared = MediaMetaCache()

    private var store: [String: MediaMeta] = [:]
    /// Insertion order, oldest first — `Dictionary` has none of its own.
    private var order: [String] = []
    private let limit = 100

    /// Record what an upload turned out to be.
    func remember(url: String, meta: MediaMeta) {
        guard !url.isEmpty else { return }
        if store[url] == nil { order.append(url) }
        store[url] = meta
        while order.count > limit {
            let oldest = order.removeFirst()
            store.removeValue(forKey: oldest)
        }
    }

    /// Convenience for the upload path: stores only when a usable pair arrived.
    func remember(response: UploadResponse) {
        guard let w = response.width, let h = response.height, w > 0, h > 0 else { return }
        remember(url: response.url, meta: MediaMeta(width: w, height: h, duration: response.duration))
    }

    /// The `mediaMeta` array for a post's `media`, aligned index-for-index, or
    /// `nil` when nothing is known about any of it.
    ///
    /// `nil` rather than an array of nulls keeps the key off the payload
    /// entirely in the common case, so a post with no measured media encodes
    /// exactly what it did before this existed.
    func meta(for urls: [String]) -> [MediaMeta?]? {
        guard !urls.isEmpty else { return nil }
        let out = urls.map { store[$0] }
        return out.contains(where: { $0 != nil }) ? out : nil
    }
}
