#if DEBUG
import SwiftUI
import UIKit

/// DEBUG builds only — never in Release or TestFlight. Launched with
/// `-dropsComposerTour`, the app skips sign-in and opens the Drops composer
/// straight away on a plain colour image drawn here, with a Drops service
/// that never touches the network. `DropsComposerTour` in LokipsiOSUITests
/// drives it.
enum DropsComposerTourLaunch {
    static var isRequested: Bool {
        ProcessInfo.processInfo.arguments.contains("-dropsComposerTour")
    }
}

struct DropsComposerTour: View {
    @State private var store = DropsStore(meId: "tour", api: TourDropsService())
    @State private var open = true

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            VStack(spacing: 16) {
                Text("Composer closed")
                    .foregroundStyle(.white)
                    .accessibilityIdentifier("tour.closed")
                Button("Open composer") { open = true }
                    .accessibilityIdentifier("tour.open")
            }
            .opacity(open ? 0 : 1)
        }
        .fullScreenCover(isPresented: $open) {
            ComposerView(store: store, eventId: nil, previewImage: Self.image)
        }
    }

    /// A plain 9:16 colour, drawn at runtime: no bundled photo.
    static let image: UIImage = UIGraphicsImageRenderer(size: CGSize(width: 1080, height: 1920)).image { context in
        UIColor(red: 0.18, green: 0.46, blue: 0.86, alpha: 1).setFill()
        context.fill(CGRect(x: 0, y: 0, width: 1080, height: 1920))
    }
}

/// Answers everything with nothing; posting is refused, so a tour can't
/// leave a drop anywhere.
private struct TourDropsService: DropsServing {
    func loadFeed() async throws -> DropsFeed { DropsFeed(people: [], events: [], mine: []) }
    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent {
        throw URLError(.notConnectedToInternet)
    }
    func deleteEvent(id: String) async throws {}
    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int, meta: DropPostMeta?) async throws -> [DropSegment] {
        throw URLError(.notConnectedToInternet)
    }
    func deleteDrop(id: String, eventId: String?) async throws {}
    func sendReply(segmentId: String, text: String) async throws {}
    func setLiked(segmentId: String, liked: Bool) async throws {}
    func markSeen(ringId: String) async throws {}

    /// No GIPHY, unless the launch names some GIPHY ids
    /// (`DROPS_TOUR_GIPHY_IDS=id1,id2`): then those, as the server would
    /// send them, drawn from GIPHY's public CDN. No key is involved.
    func gifs(query: String, offset: Int) async throws -> DropGifPage {
        let ids = (ProcessInfo.processInfo.environment["DROPS_TOUR_GIPHY_IDS"] ?? "")
            .split(separator: ",").map(String.init).filter(DropGiphy.isID)
        guard !ids.isEmpty else { return .off }
        let results = ids.compactMap { id in
            URL(string: "https://media.giphy.com/media/\(id)/200w.webp").map {
                DropGiphyResult(id: id, title: "Tour \(id)", url: $0, width: 200, height: 200)
            }
        }
        return DropGifPage(enabled: true, gifs: offset == 0 ? results : [], next: nil)
    }
}
#endif
