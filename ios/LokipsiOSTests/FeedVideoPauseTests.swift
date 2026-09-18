import XCTest
import AVFoundation
@testable import LokipsiOS

@MainActor
final class FeedVideoPauseTests: XCTestCase {
    private func makeController() -> FeedVideoPlayerController {
        FeedVideoPlayerController()
    }

    func test_pauseNotificationStopsPlayback() async throws {
        let controller = makeController()
        controller.player.play()
        XCTAssertGreaterThan(controller.player.rate, 0, "precondition: player is running")

        NotificationCenter.default.post(name: .lokipsPauseVideos, object: nil)
        try await Task.sleep(nanoseconds: 200_000_000)

        XCTAssertEqual(controller.player.rate, 0,
                       "the composer sheet covering the feed must pause playback")
    }

    func test_stopNotificationClearsTheItem() async throws {
        let controller = makeController()
        controller.setActive(url: URL(string: "https://example.com/clip.mp4")!)
        XCTAssertNotNil(controller.player.currentItem, "precondition: an item is loaded")

        NotificationCenter.default.post(name: .lokipsStopVideos, object: nil)
        try await Task.sleep(nanoseconds: 200_000_000)

        XCTAssertEqual(controller.player.rate, 0, "sign-out must stop playback")
        XCTAssertNil(controller.player.currentItem,
                     "sign-out must release the clip, not just pause it")
    }

    func test_resumeWithoutItemDoesNothing() {
        let controller = makeController()
        controller.resume()
        XCTAssertEqual(controller.player.rate, 0)
    }
}
