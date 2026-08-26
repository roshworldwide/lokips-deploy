import XCTest

/// Client spec 2026-08-24: the danger zone must offer BOTH actions, each
/// behind a reason + password + confirmation. Skips without the harness.
final class AccountLifecycleShot: XCTestCase {
    private func shot(_ name: String) {
        try? FileManager.default.createDirectory(atPath: "/tmp/acct", withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(
            to: URL(fileURLWithPath: "/tmp/acct/\(name).png"))
    }

    func test_dangerZoneOffersBothFlows() throws {
        let app = XCUIApplication()
        app.launch()
        let anyPost = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS 'error handling' OR label CONTAINS 'building in public'")
        ).firstMatch
        guard anyPost.waitForExistence(timeout: 25) else { throw XCTSkip("needs the seeded harness session") }
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.buttons["Allow"]
        if allow.waitForExistence(timeout: 4) { allow.tap(); sleep(1) }

        app.navigationBars.buttons.firstMatch.tap(); sleep(1)
        let settings = app.buttons["Settings & Privacy"].firstMatch
        guard settings.waitForExistence(timeout: 5) else { throw XCTSkip("settings row not found") }
        settings.tap(); sleep(3)

        // Danger zone lives at the bottom of the Account tab.
        let deactivate = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Deactivate Account")).firstMatch
        for _ in 0..<12 { if deactivate.exists && deactivate.isHittable { break }; app.swipeUp() }
        XCTAssertTrue(deactivate.exists, "Settings must offer Deactivate Account")
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Delete Account")).firstMatch.exists,
                      "Settings must offer Delete Account")
        shot("1-danger-zone")

        // Deactivate sheet: explanation, required reason, password.
        deactivate.tap(); sleep(2)
        shot("2-deactivate-sheet")
        XCTAssertTrue(app.staticTexts["Just taking a break"].exists, "reason options must render")
        XCTAssertTrue(app.secureTextFields.firstMatch.exists, "password confirmation must be required")
        // The action stays disabled until a reason AND a password are supplied.
        let confirmButton = app.buttons["Deactivate"].firstMatch
        XCTAssertTrue(confirmButton.exists)
        XCTAssertFalse(confirmButton.isEnabled, "must not be actionable with no reason or password")

        app.buttons["Cancel"].firstMatch.tap(); sleep(1)

        // Delete sheet: the 31-day warning and its own reason set.
        let del = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Delete Account")).firstMatch
        for _ in 0..<10 { if del.exists && del.isHittable { break }; app.swipeUp() }
        del.tap(); sleep(2)
        shot("3-delete-sheet")
        XCTAssertTrue(app.staticTexts["This is permanent after 31 days"].exists,
                      "the 31-day grace warning must be prominent")
        XCTAssertTrue(app.staticTexts["Your @username will NEVER be reusable"].exists)
        XCTAssertTrue(app.staticTexts["I have privacy concerns"].exists, "delete has its own reason set")
    }
}
