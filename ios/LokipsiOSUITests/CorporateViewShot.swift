import XCTest

final class CorporateViewShot: XCTestCase {
    private func shot(_ name: String) {
        try? FileManager.default.createDirectory(atPath: "/tmp/corpview", withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(
            to: URL(fileURLWithPath: "/tmp/corpview/\(name).png"))
    }

    func test_profileOffersCorporateViewBanner() throws {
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

        let banner = app.buttons.matching(
            NSPredicate(format: "label CONTAINS %@", "Corporate View")
        ).firstMatch
        for _ in 0..<8 { if banner.exists && banner.isHittable { break }; app.swipeUp() }
        XCTAssertTrue(banner.waitForExistence(timeout: 5), "profile must offer the Corporate View banner")

        XCTAssertTrue(
            banner.label.contains("The full professional record"),
            "banner should carry the Android subtitle, got: \(banner.label)"
        )
        shot("1-banner")

        banner.tap()
        sleep(3)
        shot("2-after-tap")
        XCTAssertFalse(
            app.staticTexts["Jaggu AI"].exists,
            "the banner must link out, not push the native Corporate View screen"
        )
    }
}
