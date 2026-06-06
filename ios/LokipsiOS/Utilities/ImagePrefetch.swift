import Foundation

/// Warms `URLCache.shared` for upcoming feed images so they render instantly
/// when the user scrolls into them.
///
/// The feed renders images via SwiftUI `AsyncImage`, which reads through
/// `URLSession.shared` → `URLCache.shared`. Firing a background GET for the
/// next page's images primes exactly that cache. (We deliberately warm
/// URLCache rather than Nuke's own image cache, because the views use
/// AsyncImage — Nuke's prefetcher would fill a cache nothing here reads.)
enum ImagePrefetch {
    /// Fire-and-forget GETs for any not-yet-cached image URLs.
    static func warm(_ urls: [URL]) {
        for url in urls where URLCache.shared.cachedResponse(for: URLRequest(url: url)) == nil {
            URLSession.shared.dataTask(with: url).resume()
        }
    }
}
