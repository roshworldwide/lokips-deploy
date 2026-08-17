import XCTest

/// THROWAWAY harness (excluded from normal runs by never being in -only-testing
/// selections): navigates to the Premium paywall and writes a PNG straight to
/// the host filesystem for the App Store review-screenshot upload.
final class PaywallScreenshotHold: XCTestCase {
    func test_holdPaywall() throws {
        let app = XCUIApplication()
        app.launch()
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 15)
        sleep(2)
        let drawerButton = app.navigationBars.buttons.firstMatch
        if drawerButton.exists { drawerButton.tap() }
        sleep(1)
        let premium = app.staticTexts["Executive Room"]
        guard premium.waitForExistence(timeout: 5) else {
            throw XCTSkip("needs an injected signed-in session (screenshot harness only)")
        }
        premium.tap()
        sleep(3) // let products/prices settle
        let shot = XCUIScreen.main.screenshot()
        try shot.pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/lokips-paywall.png"))
    }
}
