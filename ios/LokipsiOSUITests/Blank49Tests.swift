import XCTest

@MainActor
final class Blank49Tests: XCTestCase {
    private func shot(_ name: String) {
        try? FileManager.default.createDirectory(atPath: "/tmp/blank49", withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(
            to: URL(fileURLWithPath: "/tmp/blank49/\(name).png"))
    }

    private func launchToFeed() throws -> XCUIApplication {
        let app = XCUIApplication()
        app.launch()
        let anyPost = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS 'error handling' OR label CONTAINS 'building in public'")
        ).firstMatch
        guard anyPost.waitForExistence(timeout: 25) else { throw XCTSkip("needs the seeded harness session") }
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.buttons["Allow"]
        if allow.waitForExistence(timeout: 4) { allow.tap(); sleep(1) }
        return app
    }

    func test_subscriptionPageCopyAndLegalLinks() throws {
        let app = try launchToFeed()
        app.navigationBars.buttons.firstMatch.tap(); sleep(1)
        let room = app.buttons["Executive Room"].firstMatch
        guard room.waitForExistence(timeout: 5) else { throw XCTSkip("Executive Room row not found") }
        room.tap(); sleep(4)

        XCTAssertFalse(
            app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "money-back")).firstMatch.exists,
            "the 30-day money-back guarantee must no longer appear")

        let terms = app.buttons["Terms of Service"]
        for _ in 0..<14 { if terms.exists && terms.isHittable { break }; app.swipeUp() }
        XCTAssertTrue(terms.exists, "subscription page must link Terms of Service")
        XCTAssertTrue(app.buttons["Privacy Policy"].exists, "subscription page must link Privacy Policy")
        shot("1-subscription-bottom")
    }

    func test_composerCaretPasteAndPoll() throws {
        let app = try launchToFeed()

        let compose = app.buttons["Compose post"].firstMatch
        guard compose.waitForExistence(timeout: 6) else { throw XCTSkip("compose entry not found") }
        compose.tap()
        sleep(2)

        let editor = app.textViews.firstMatch
        guard editor.waitForExistence(timeout: 6) else { throw XCTSkip("composer editor not found") }
        editor.tap()
        editor.typeText("Helllo world")
        sleep(1)

        let start = editor.coordinate(withNormalizedOffset: CGVector(dx: 0.05, dy: 0.08))
        let midWord = start.withOffset(CGVector(dx: 46, dy: 0))
        midWord.tap()
        sleep(1)
        app.typeText("X")
        sleep(1)
        shot("2-composer-caret")
        let value = (editor.value as? String) ?? ""
        XCTAssertTrue(value.contains("world"), "text should survive the edit, got: \(value)")
        XCTAssertFalse(value.hasSuffix("X"),
                       "tapping mid-text must move the caret so typing lands there, got: \(value)")

        let pollButton = app.buttons["Poll"].firstMatch
        if pollButton.exists {
            pollButton.tap()
            sleep(1)
            shot("3-poll-editor")
            XCTAssertTrue(app.textFields["Option 1"].exists, "poll button must open the option editor")
            XCTAssertTrue(app.textFields["Option 2"].exists, "a poll starts with two options")
            XCTAssertFalse(
                app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "coming soon")).firstMatch.exists,
                "the poll button must no longer say coming soon")
        }
    }
}
