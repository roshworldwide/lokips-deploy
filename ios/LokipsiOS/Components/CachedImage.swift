import SwiftUI
import Nuke
import NukeUI

/// Drop-in, cache-backed replacement for SwiftUI's `AsyncImage`.
///
/// `AsyncImage` reads through `URLSession.shared` and has no useful image
/// cache in practice — avatars and post media visibly re-download every time a
/// screen appears (the "images reload on every page switch" complaint). This
/// wrapper renders through NukeUI's `LazyImage` instead, on a shared Nuke
/// pipeline with an aggressive disk cache (`.withDataCache`), so images come
/// back instantly on page switches and survive app relaunches.
///
/// The surface mirrors the phase-based `AsyncImage` initializer the app uses
/// everywhere, so call sites keep their exact `switch phase { … }` bodies:
///
///     CachedImage(url: url) { phase in
///         switch phase {
///         case .success(let image): image.resizable().scaledToFill()
///         default: placeholder
///         }
///     }
///
/// As with `AsyncImage`, the closure receives a plain SwiftUI `Image` on
/// success — the caller applies `.resizable()` / content mode / clipping, so
/// swapping the two changes nothing visually.
struct CachedImage<Content: View>: View {
    private let url: URL?
    private let content: (AsyncImagePhase) -> Content

    init(url: URL?, @ViewBuilder content: @escaping (AsyncImagePhase) -> Content) {
        // Force the one-time shared-pipeline setup before the first request.
        _ = LokipsImagePipeline.setup
        self.url = url
        self.content = content
    }

    var body: some View {
        LazyImage(url: url) { state in
            content(Self.phase(for: state))
        }
    }

    /// Maps NukeUI's `LazyImageState` onto the `AsyncImagePhase` vocabulary the
    /// call sites already speak: loaded → `.success`, failed → `.failure`,
    /// loading / no URL → `.empty`.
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

/// One-time configuration of Nuke's shared pipeline. Deliberately a NON-generic
/// enum: statics on the generic `CachedImage<Content>` would run once per
/// `Content` specialization. A `static let` initializer is lazy and
/// thread-safe, so the first `CachedImage` created anywhere in the app
/// performs the setup exactly once.
///
/// `.withDataCache` stores original downloaded image data on disk (Nuke's own
/// `DataCache`, ~150 MB) in addition to the in-memory decoded-image cache —
/// avatars and post media persist across relaunches instead of re-downloading.
/// Setting `ImagePipeline.shared` (rather than a private pipeline) means any
/// future Nuke consumer — e.g. an `ImagePrefetcher` warming the feed — reads
/// and fills the same cache these views use. Internal (not private) so
/// `ImagePrefetch` can guarantee the setup ran before its first prefetch.
enum LokipsImagePipeline {
    static let setup: Void = {
        ImagePipeline.shared = ImagePipeline(configuration: .withDataCache)
    }()
}
