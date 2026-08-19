import XCTest

/// Harness probe: open Executive Room (the subscriptions page) and capture it,
/// including the legal footer at the bottom. Skips without the seeded session.
final class PremiumPageShot: XCTestCase {
    private func shot(_ name: String) {
        try? FileManager.default.createDirectory(atPath: "/tmp/premium-shots", withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(
            to: URL(fileURLWithPath: "/tmp/premium-shots/\(name).png"))
    }

    func test_captureSubscriptionsPage() throws {
        let app = XCUIApplication()
        app.launch()
        let anyPost = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS 'error handling' OR label CONTAINS 'building in public'")
        ).firstMatch
        guard anyPost.waitForExistence(timeout: 25) else {
            throw XCTSkip("needs the seeded harness session")
        }
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.buttons["Allow"]
        if allow.waitForExistence(timeout: 4) { allow.tap(); sleep(1) }

        app.navigationBars.buttons.firstMatch.tap()
        sleep(1)
        let room = app.buttons["Executive Room"].firstMatch
        guard room.waitForExistence(timeout: 5) else { throw XCTSkip("Executive Room row not found") }
        room.tap()
        sleep(4)
        shot("1-top")

        // Stop as soon as the disclosure block is actually on screen so the
        // capture shows its formatting rather than scrolling past it.
        let terms = app.buttons["Terms of Use"]
        for _ in 0..<12 {
            if terms.exists && terms.isHittable { break }
            app.swipeUp()
        }
        sleep(2)
        shot("2-legal-footer")

        XCTAssertTrue(app.buttons["Terms of Use"].exists, "paywall must link Terms of Use")
        XCTAssertTrue(app.buttons["Privacy Policy"].exists, "paywall must link Privacy Policy")
        XCTAssertTrue(app.buttons["Restore Purchases"].exists, "paywall must offer Restore")
    }
}
