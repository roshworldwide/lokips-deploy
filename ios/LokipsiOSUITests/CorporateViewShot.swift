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
        // Web-parity chrome: the branded bar, the Jaggu panel and the tab strip.
        XCTAssertTrue(app.staticTexts["corporateview.lokips"].exists, "branded top bar should render")
        XCTAssertTrue(app.staticTexts["Jaggu AI"].exists, "Jaggu AI panel should render")
        for t in ["Experience", "Education", "Certifications", "Skills"] {
            XCTAssertTrue(app.buttons[t].exists, "tab strip should offer \(t)")
        }
        XCTAssertTrue(app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS %@", "Founder & iOS Engineer")).firstMatch.exists,
            "current role should render")

        app.swipeUp(); app.swipeUp()
        sleep(2)
        shot("2-jaggu-and-tabs")
        app.swipeUp(); app.swipeUp()
        sleep(2)
        shot("3-experience-cards")

        // QR panel from the branded bar (web parity: the showQR dropdown).
        let qr = app.navigationBars.buttons.element(boundBy: 1)
        if qr.exists { qr.tap(); sleep(2); shot("4-qr") }
    }
}
