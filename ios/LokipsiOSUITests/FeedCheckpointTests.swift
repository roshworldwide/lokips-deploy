import XCTest

/// Live verification of the 20-post auto-refresh checkpoint: scrolling until
/// the 20th feed post is visible must (a) surface the "Refreshing your feed…"
/// banner at the top of the list — held on screen briefly so it is observable
/// — and (b) return the viewport there.
///
/// Harness prerequisites (arranged outside the test): an injected signed-in
/// session and 20+ seeded "Feed post #N" rows on the local backend. Feed
/// refreshes are seeded-random-shuffled (client 2026-08-17), so post NUMBERS
/// no longer map to list positions — the banner (which only renders at the
/// top, `feed-refresh-banner`) is the position-independent oracle.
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

        // .combine renders the banner as a single element whose type varies
        // (staticText on current runtimes) — match by identifier, any type.
        let banner = app.descendants(matching: .any)["feed-refresh-banner"].firstMatch
        // Swipe deeper until the checkpoint fires. Each pass checks for the
        // banner being HITTABLE — it renders only at the very top of the list,
        // so hittable banner == viewport returned to the top mid-refresh.
        var fired = false
        for _ in 0..<16 {
            app.swipeUp()
            if banner.waitForExistence(timeout: 1), banner.isHittable {
                fired = true
                break
            }
        }
        XCTAssertTrue(fired, "crossing the 20th post should scroll to the top and show the refresh banner")

        // And the feed remains usable at the top with content.
        XCTAssertTrue(anyPost.waitForExistence(timeout: 8))
    }
}
