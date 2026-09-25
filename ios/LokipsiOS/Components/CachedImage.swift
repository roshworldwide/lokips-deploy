import SwiftUI
import Nuke
import NukeUI

struct CachedImage<Content: View>: View {
    private let url: URL?
    private let content: @MainActor @Sendable (AsyncImagePhase) -> Content

    nonisolated init(url: URL?, @ViewBuilder content: @escaping @MainActor @Sendable (AsyncImagePhase) -> Content) {
        _ = LokipsImagePipeline.setup
        self.url = url
        self.content = content
    }

    var body: some View {
        LazyImage(url: url) { state in
            content(Self.phase(for: state))
        }
    }

    private static func phase(for state: LazyImageState) -> AsyncImagePhase {
        if let image = state.image {
            return .success(image)
        }
        if let error = state.error {
            return .failure(error)
        }
        return .empty
    }
}

enum LokipsImagePipeline {
    static let setup: Void = {
        ImagePipeline.shared = ImagePipeline(configuration: .withDataCache)
    }()
}
