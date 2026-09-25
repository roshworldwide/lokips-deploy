import XCTest

@MainActor
final class FeedCheckpointTests: XCTestCase {
    func test_scrollingTwentyPostsDeepFiresTheTopRefresh() throws {
        let app = XCUIApplication()
        app.launch()

        let anyPost = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS %@", "Feed post #")
        ).firstMatch
        guard anyPost.waitForExistence(timeout: 15) else {
            throw XCTSkip("needs the injected qa session + seeded 'Feed post #N' rows (see harness notes)")
        }

        let banner = app.descendants(matching: .any)["feed-refresh-banner"].firstMatch
        var fired = false
        for _ in 0..<16 {
            app.swipeUp()
            if banner.waitForExistence(timeout: 1), banner.isHittable {
                fired = true
                break
            }
        }
        XCTAssertTrue(fired, "crossing the 20th post should scroll to the top and show the refresh banner")

        XCTAssertTrue(anyPost.waitForExistence(timeout: 8))
    }
}
