import XCTest

/// Live check of the native Corporate View: reach it from the profile's
/// "Professional Details" row and confirm the document actually renders.
/// Skips cleanly without the seeded harness session.
final class CorporateViewShot: XCTestCase {
    private func shot(_ name: String) {
        try? FileManager.default.createDirectory(atPath: "/tmp/corpview", withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(
            to: URL(fileURLWithPath: "/tmp/corpview/\(name).png"))
    }

    func test_corporateViewRendersFromProfile() throws {
        let app = XCUIApplication()
        app.launch()
        let anyPost = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS 'error handling' OR label CONTAINS 'building in public'")
        ).firstMatch
        guard anyPost.waitForExistence(timeout: 25) else { throw XCTSkip("needs the seeded harness session") }
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.buttons["Allow"]
        if allow.waitForExistence(timeout: 4) { allow.tap(); sleep(1) }

        app.navigationBars.buttons.firstMatch.tap(); sleep(1)
        let profile = app.buttons["Profile"].firstMatch
        guard profile.waitForExistence(timeout: 5) else { throw XCTSkip("Profile row not found") }
        profile.tap()
        sleep(3)

        // The entry point web renders as ProfessionalDetailsDropdown.
        let entry = app.buttons.matching(
            NSPredicate(format: "label CONTAINS %@", "Professional Details")
        ).firstMatch
        for _ in 0..<8 { if entry.exists && entry.isHittable { break }; app.swipeUp() }
        XCTAssertTrue(entry.waitForExistence(timeout: 5), "profile must offer the Corporate View entry point")
        entry.tap()
        sleep(4)
        shot("1-header")

        // The seeded document must actually be on screen — not an empty shell.
        XCTAssertTrue(app.staticTexts["Corporate View"].exists || app.navigationBars["Corporate View"].exists,
                      "should land on Corporate View")
        XCTAssertTrue(app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS %@", "Founder & iOS Engineer")).firstMatch.exists,
            "current role should render")

        for _ in 0..<4 { app.swipeUp() }
        sleep(1)
        shot("2-experience")
        for _ in 0..<5 { app.swipeUp() }
        sleep(1)
        shot("3-skills-and-links")
    }
}
