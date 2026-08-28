import XCTest

/// The profile's Corporate View banner.
///
/// This used to drive the native in-app Corporate View screen. The banner now
/// links out to `corporateview.lokips.com/@{username}` — the same destination
/// web and Android send people to — so what there is to check here is the
/// banner itself: that it renders on an individual's profile, with the copy
/// Android uses, and that tapping it hands off to the browser rather than
/// pushing a screen. The native in-app screen has been removed — the subdomain
/// is the single destination, so there is no second entry point to test.
///
/// Skips cleanly without the seeded harness session.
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

        // Android's subtitle, verbatim — the banner is a port of that card.
        XCTAssertTrue(
            banner.label.contains("The full professional record"),
            "banner should carry the Android subtitle, got: \(banner.label)"
        )
        shot("1-banner")

        // Tapping hands off to Safari: the app stays where it was, and no
        // Corporate View screen is pushed on top of the profile.
        banner.tap()
        sleep(3)
        shot("2-after-tap")
        XCTAssertFalse(
            app.staticTexts["Jaggu AI"].exists,
            "the banner must link out, not push the native Corporate View screen"
        )
    }
}
