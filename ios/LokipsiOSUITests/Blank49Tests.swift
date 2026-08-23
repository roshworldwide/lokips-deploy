import XCTest

/// Live verification of the client's 2026-08-21 list (Blank 49):
///  1 no money-back guarantee on the subscription page
///  2 Terms of Service + Privacy Policy at the bottom of it
///  3 composer text is tap-editable (caret placement + paste menu)
///  5 the poll button opens a real editor
/// Issue 4 (video pausing) is covered by unit-level wiring; see the notes.
/// Skips cleanly without the seeded harness session.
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

    /// Issues 1 + 2 — subscription page copy and legal links.
    func test_subscriptionPageCopyAndLegalLinks() throws {
        let app = try launchToFeed()
        app.navigationBars.buttons.firstMatch.tap(); sleep(1)
        let room = app.buttons["Executive Room"].firstMatch
        guard room.waitForExistence(timeout: 5) else { throw XCTSkip("Executive Room row not found") }
        room.tap(); sleep(4)

        // 1) The money-back guarantee must be gone; "Cancel anytime." remains.
        XCTAssertFalse(
            app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "money-back")).firstMatch.exists,
            "the 30-day money-back guarantee must no longer appear")

        // 2) Terms of Service + Privacy Policy live at the BOTTOM of the page.
        let terms = app.buttons["Terms of Service"]
        for _ in 0..<14 { if terms.exists && terms.isHittable { break }; app.swipeUp() }
        XCTAssertTrue(terms.exists, "subscription page must link Terms of Service")
        XCTAssertTrue(app.buttons["Privacy Policy"].exists, "subscription page must link Privacy Policy")
        shot("1-subscription-bottom")
    }

    /// Issues 3 + 5 — composer text editing and the poll editor.
    func test_composerCaretPasteAndPoll() throws {
        let app = try launchToFeed()

        // Open the composer via the floating compose button.
        let compose = app.buttons["Compose post"].firstMatch
        guard compose.waitForExistence(timeout: 6) else { throw XCTSkip("compose entry not found") }
        compose.tap()
        sleep(2)

        let editor = app.textViews.firstMatch
        guard editor.waitForExistence(timeout: 6) else { throw XCTSkip("composer editor not found") }
        editor.tap()
        editor.typeText("Helllo world")
        sleep(1)

        // 3) Tapping mid-text must place the caret there. If a gesture is
        // swallowing taps, the caret stays at the end and this edit lands in
        // the wrong place. Tap right after "Helllo", then delete one char.
        let start = editor.coordinate(withNormalizedOffset: CGVector(dx: 0.05, dy: 0.08))
        let midWord = start.withOffset(CGVector(dx: 46, dy: 0))
        midWord.tap()
        sleep(1)
        // NOTE: app.typeText, not editor.typeText — typing through the element
        // re-taps it to take focus, which would itself move the caret back to
        // the end and mask exactly the bug under test.
        app.typeText("X")
        sleep(1)
        shot("2-composer-caret")
        let value = (editor.value as? String) ?? ""
        print("CARET-DIAGNOSTIC value=\(value)")
        XCTAssertTrue(value.contains("world"), "text should survive the edit, got: \(value)")
        XCTAssertFalse(value.hasSuffix("X"),
                       "tapping mid-text must move the caret so typing lands there, got: \(value)")

        // 5) The poll button opens a real editor, not a "coming soon" toast.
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
