import XCTest

/// Live verification of the 20-post auto-refresh checkpoint (client
/// 2026-08-20): when the 20th feed post scrolls into view, the list must
/// return to the top by itself (with a refresh).
///
/// Prerequisites (arranged by the harness): the simulator container holds a
/// signed-in session and the local backend's feed serves the seeded
/// "Feed post #1…#24" rows newest-first — the top post is #24, the 20th is #5.
///
/// The checkpoint is deliberately one-shot per feed head (a quiet feed must
/// not trap the reader in the first 20 posts), so the test approaches the
/// crossing carefully instead of swiping blindly past it: get near row 18,
/// then take single swipes with a generous wait after each, so the FIRST
/// crossing is always the one observed.
final class FeedCheckpointTests: XCTestCase {
    func test_scrollingTwentyPostsDeepReturnsToTop() throws {
        let app = XCUIApplication()
        app.launch()

        let topPost = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS %@", "post #24 for")
        ).firstMatch
        // Harness prerequisites (injected session + seeded local backend) are
        // arranged outside the test. Without them — e.g. in CI — skip rather
        // than fail: this suite verifies behavior, not the environment.
        guard topPost.waitForExistence(timeout: 15) else {
            throw XCTSkip("needs the injected qa session + seeded 'Feed post #N' rows (see harness notes)")
        }

        // Approach: swipe until row ~18 (post #7) is materialized. The
        // checkpoint hasn't fired yet — it triggers on row 20 (post #5).
        let nearCrossing = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS %@", "post #7 for")
        ).firstMatch
        var approachSwipes = 0
        while !nearCrossing.exists && approachSwipes < 25 {
            app.swipeUp()
            approachSwipes += 1
        }
        XCTAssertTrue(nearCrossing.exists, "should get near the 20th post within 25 swipes (used \(approachSwipes))")

        // Cross: single swipes with a wait after each. The swipe that
        // materializes row 20 fires the checkpoint, which animates back to
        // the top — detected as the newest post becoming visible again with
        // no downward swipe from us.
        var autoReturned = false
        for _ in 0..<4 {
            app.swipeUp()
            if topPost.waitForExistence(timeout: 5), topPost.isHittable {
                autoReturned = true
                break
            }
        }
        XCTAssertTrue(autoReturned, "crossing the 20th post should auto-return the feed to the top")
    }
}
