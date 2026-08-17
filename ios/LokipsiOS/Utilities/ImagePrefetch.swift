import Foundation
import Nuke

/// Warms the shared Nuke pipeline for upcoming feed images so they render
/// instantly when the user scrolls into them.
///
/// The app renders images through `CachedImage` (NukeUI's `LazyImage` over
/// `ImagePipeline.shared`, memory + disk cache) — so prefetching goes through
/// Nuke's `ImagePrefetcher`, which fills exactly the cache the views read.
/// (This used to warm `URLCache.shared` for `AsyncImage`; after the
/// `CachedImage` migration nothing read that cache anymore.)
enum ImagePrefetch {
    private static let prefetcher: ImagePrefetcher = {
        _ = LokipsImagePipeline.setup
        let p = ImagePrefetcher(pipeline: .shared)
        p.priority = .low
        return p
    }()

    /// Fire-and-forget prefetch into the shared pipeline's caches.
    static func warm(_ urls: [URL]) {
        guard !urls.isEmpty else { return }
        prefetcher.startPrefetching(with: urls)
    }
}
