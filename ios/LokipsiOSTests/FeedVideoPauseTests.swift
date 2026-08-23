import XCTest
import AVFoundation
@testable import LokipsiOS

/// Client 2026-08-21, issue 4: a video must not keep playing once something
/// covers the feed. A `.sheet` (the composer) does not fire `onDisappear` on
/// its presenter, and an auth-phase root swap can outrun it, so the shared
/// player listens for explicit pause/stop broadcasts.
@MainActor
final class FeedVideoPauseTests: XCTestCase {
    /// A short silent clip written to a temp file — enough for the player to
    /// accept an item; the assertions are about rate/item, not decoding.
    private func makeController() -> FeedVideoPlayerController {
        FeedVideoPlayerController()
    }

    func test_pauseNotificationStopsPlayback() async throws {
        let controller = makeController()
        controller.player.play()
        XCTAssertGreaterThan(controller.player.rate, 0, "precondition: player is running")

        NotificationCenter.default.post(name: .lokipsPauseVideos, object: nil)
        // The observer hops to the main queue; yield so it lands.
        try await Task.sleep(nanoseconds: 200_000_000)

        XCTAssertEqual(controller.player.rate, 0,
                       "the composer sheet covering the feed must pause playback")
    }

    func test_stopNotificationClearsTheItem() async throws {
        let controller = makeController()
        // Any URL will do: setActive only has to install an item.
        controller.setActive(url: URL(string: "https://example.com/clip.mp4")!)
        XCTAssertNotNil(controller.player.currentItem, "precondition: an item is loaded")

        NotificationCenter.default.post(name: .lokipsStopVideos, object: nil)
        try await Task.sleep(nanoseconds: 200_000_000)

        XCTAssertEqual(controller.player.rate, 0, "sign-out must stop playback")
        XCTAssertNil(controller.player.currentItem,
                     "sign-out must release the clip, not just pause it")
    }

    /// `resume()` is what the composer's dismissal calls; it must be a no-op
    /// when nothing is loaded rather than starting a phantom playback.
    func test_resumeWithoutItemDoesNothing() {
        let controller = makeController()
        controller.resume()
        XCTAssertEqual(controller.player.rate, 0)
    }
}
