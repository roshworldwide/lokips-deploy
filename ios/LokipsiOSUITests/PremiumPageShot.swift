import XCTest

@MainActor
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

        let terms = app.buttons["Terms of Use"]
        for _ in 0..<12 {
            if terms.exists && terms.isHittable { break }
            app.swipeUp()
        }
        sleep(2)
        shot("2-legal-footer")

        for _ in 0..<12 { if app.staticTexts["Monthly"].isHittable { break }; app.swipeDown() }
        let yearlyToggle = app.buttons.matching(
            NSPredicate(format: "label CONTAINS %@", "Yearly")
        ).firstMatch
        XCTAssertTrue(yearlyToggle.waitForExistence(timeout: 5), "billing toggle must offer Yearly")
        yearlyToggle.tap()
        sleep(2)
        shot("3-yearly")
        XCTAssertTrue(app.staticTexts["\u{20B9}458"].exists,
                      "yearly Portfolio card should headline the per-month equivalent \u{20B9}458")
        XCTAssertTrue(app.buttons.matching(
            NSPredicate(format: "label CONTAINS %@", "Save up to \u{20B9}989")).firstMatch.exists,
            "billing toggle must quote a real saving")

        let company = app.buttons.matching(
            NSPredicate(format: "label CONTAINS %@", "Company")
        ).firstMatch
        if company.exists { company.tap(); sleep(2); shot("4-company") }

        for _ in 0..<12 { if app.buttons["Terms of Use"].isHittable { break }; app.swipeUp() }
        XCTAssertTrue(app.buttons["Terms of Use"].exists, "paywall must link Terms of Use")
        XCTAssertTrue(app.buttons["Privacy Policy"].exists, "paywall must link Privacy Policy")
        XCTAssertTrue(app.buttons["Restore Purchases"].exists, "paywall must offer Restore")
    }
}
