import Foundation
import Nuke

enum ImagePrefetch {
    private static let prefetcher: ImagePrefetcher = {
        _ = LokipsImagePipeline.setup
        let p = ImagePrefetcher(pipeline: .shared)
        p.priority = .low
        return p
    }()

    static func warm(_ urls: [URL]) {
        guard !urls.isEmpty else { return }
        prefetcher.startPrefetching(with: urls)
    }
}

extension ImagePrefetch {
    /// A list of posts the viewer hasn't scrolled to yet (Search's News and
    /// results, 2026-10-24): their photos and avatars start loading now, so
    /// they're in when the rows come into view. A video post gets only its
    /// still (`PosterFrameCache`: header and first frame), and only the first
    /// few — never the video file, which the image pipeline would download
    /// whole, starving the clip that's playing (Blank 75).
    @MainActor
    static func warm(posts: [Post]) {
        var urls: [URL] = []
        var clips: [URL] = []
        for post in posts {
            if post.isVideoPost {
                if let hero = post.heroMediaURL { clips.append(hero) }
            } else {
                urls += post.media.compactMap(URL.init(string:))
            }
            if let avatar = post.authorAvatar, let url = URL(string: avatar) { urls.append(url) }
        }
        warm(urls)
        for url in clips.prefix(6) {
            Task { _ = await PosterFrameCache.image(for: url) }
        }
    }
}
