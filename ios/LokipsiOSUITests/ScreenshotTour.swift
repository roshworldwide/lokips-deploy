import XCTest

/// Harness-only App Store screenshot capture: drives the seeded local session
/// through Feed → Work → Notifications → Profile, writing PNGs to
/// /tmp/store-shots/. Skips cleanly when the harness session is absent (CI).
final class ScreenshotTour: XCTestCase {
    private let dir = "/tmp/store-shots"

    private func shot(_ name: String) {
        try? FileManager.default.createDirectory(
            atPath: dir, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(
            to: URL(fileURLWithPath: "\(dir)/\(name).png"))
    }

    func test_captureStoreScreens() throws {
        let app = XCUIApplication()
        app.launch()

        // Anchor on any of the seeded authors' content — the interleaved feed
        // does not guarantee the signed-in user's own post is on screen.
        let feedPost = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS 'error handling' OR label CONTAINS 'onboarding flow' OR label CONTAINS 'building in public'")
        ).firstMatch
        guard feedPost.waitForExistence(timeout: 25) else {
            throw XCTSkip("needs the seeded screenshot session (see harness notes)")
        }
        // Dismiss the first-launch notification permission alert.
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allow = springboard.alerts.buttons["Allow"]
        if allow.waitForExistence(timeout: 4) { allow.tap(); sleep(1) }
        // Apply the freshly fetched (authenticated) page if the pill is up.
        let pill = app.buttons.matching(
            NSPredicate(format: "label CONTAINS %@", "new post")
        ).firstMatch
        if pill.waitForExistence(timeout: 5) { pill.tap(); sleep(2) }
        // Ensure the viewport is at the absolute top of the list.
        app.swipeDown(); app.swipeDown()
        sleep(2) // let avatars settle
        shot("1-feed")

        func openDrawerItem(_ label: String) {
            app.navigationBars.buttons.firstMatch.tap()
            sleep(1)
            let item = app.buttons[label].firstMatch
            if item.waitForExistence(timeout: 5) { item.tap() }
            sleep(2)
        }
        func popBack() {
            let back = app.navigationBars.buttons.firstMatch
            if back.exists { back.tap() }
            sleep(1)
        }

        openDrawerItem("Work")
        _ = app.staticTexts["Senior iOS Engineer"].waitForExistence(timeout: 10)
        sleep(1)
        shot("2-work")
        popBack()

        openDrawerItem("Notifications")
        sleep(2)
        shot("3-notifications")
        popBack()

        openDrawerItem("Profile")
        _ = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS %@", "Aarav")
        ).firstMatch.waitForExistence(timeout: 10)
        sleep(2)
        shot("4-profile")
    }
}
