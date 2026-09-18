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
