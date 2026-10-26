import XCTest
@testable import LokipsiOS

/// The Drops viewer's runtime and activity (2026-10-25).
@MainActor
final class DropsViewerRuntimeTests: XCTestCase {

    private func segment(_ kind: DropKind, start: Double, end: Double, mine: Bool = false) -> DropSegment {
        DropSegment(id: "d1", kind: kind,
                    mediaURL: URL(string: "https://example.invalid/m")!,
                    start: start, end: end, postedAt: Date(),
                    authorId: "u1", authorName: "Bapu", authorHandle: "bapu",
                    eventId: nil, isMine: mine)
    }

    // MARK: Runtime

    /// The bug behind "the drop is stuck": the composer sends 15, 30, 45 or
    /// 60 as a photo's window, and the viewer used it as the time on
    /// screen. A still frame for up to a minute reads as frozen.
    func test_aPhotoRunsForFiveSecondsWhateverTheComposerSent() {
        for window in [15.0, 30.0, 45.0, 60.0] {
            XCTAssertEqual(ViewerView.length(of: segment(.photo, start: 0, end: window)), 5,
                           "a \(Int(window))s photo window should still be 5s on screen")
        }
    }

    /// A video keeps its own window — a long upload is cut into 59-second
    /// drops, so this is `end - start`, not the file's length.
    func test_aVideoRunsForItsOwnWindow() {
        XCTAssertEqual(ViewerView.length(of: segment(.video, start: 0, end: 12)), 12)
        XCTAssertEqual(ViewerView.length(of: segment(.video, start: 59, end: 118)), 59)
    }

    /// A window the server never filled in must not divide by zero and
    /// leave the bar at NaN.
    func test_aVideoWithNoWindowStillHasALength() {
        let length = ViewerView.length(of: segment(.video, start: 0, end: 0))
        XCTAssertGreaterThan(length, 0)
        XCTAssertTrue(length.isFinite)
    }

    // MARK: Activity (A4)

    /// One list feeds both sections, so the counts can't disagree.
    func test_likersAreTheViewersWhoLiked() {
        let activity = DropActivity(viewers: [
            viewer("a", liked: true),
            viewer("b", liked: false),
            viewer("c", liked: true),
        ], loaded: true)
        XCTAssertEqual(activity.viewCount, 3)
        XCTAssertEqual(activity.likeCount, 2)
        XCTAssertEqual(activity.likers.map(\.id), ["a", "c"])
    }

    /// "Not loaded" and "nobody yet" are different things: the sheet spins
    /// for one and says so for the other.
    func test_notLoadedIsNotTheSameAsEmpty() {
        XCTAssertFalse(DropActivity().loaded)
        XCTAssertTrue(DropActivity(viewers: [], loaded: true).loaded)
    }

    /// A backend without `/drops/:id/viewers` must still settle, or the
    /// sheet spins for ever.
    func test_aBackendWithoutTheRouteStillSettles() async {
        let store = DropsStore(meId: "me", api: SilentDropsAPI())
        await store.loadActivity(segmentId: "d1")
        XCTAssertTrue(store.activity(for: "d1").loaded)
        XCTAssertEqual(store.activity(for: "d1").viewCount, 0)
    }

    private func viewer(_ id: String, liked: Bool) -> DropViewer {
        DropViewer(id: id, name: id, handle: id, avatarURL: nil, liked: liked, viewedAt: Date())
    }
}

/// The protocol's defaults answer "nothing", which is what a backend
/// missing these routes looks like.
private struct SilentDropsAPI: DropsServing {
    func loadFeed() async throws -> DropsFeed { DropsFeed(people: [], events: [], mine: []) }
    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent {
        throw CancellationError()
    }
    func deleteEvent(id: String) async throws {}
    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int,
                  meta: DropPostMeta?) async throws -> [DropSegment] { [] }
    func deleteDrop(id: String, eventId: String?) async throws {}
    func sendReply(segmentId: String, text: String) async throws {}
    func setLiked(segmentId: String, liked: Bool) async throws {}
    func markSeen(ringId: String) async throws {}
}
