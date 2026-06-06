import XCTest

/// Best-effort screenshot capture for the review: landing → login → feed → tabs.
/// Run on demand with the seeded dev backend up:
///   env -u GIT_CONFIG_COUNT -u GIT_CONFIG_KEY_0 -u GIT_CONFIG_VALUE_0 \
///     xcodebuild test -scheme LokipsiOS -only-testing:LokipsiOSUITests/ScreenshotTests …
/// then export attachments from the .xcresult.
///
/// This is a capture tool, not a correctness gate — it never asserts/fails, it
/// just snaps whatever it can reach. (XCUITest can't reliably type into the
/// SwiftUI SecureField + `.password` content type, so the automated walk may
/// stop at the login form; the data layer of every screen is covered by
/// `LokipsiOSTests/LiveDecodeTests` instead.)
final class ScreenshotTests: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() {
        continueAfterFailure = true
        app.launch()
    }

    func test_captureMainSurfaces() {
        dismissSystemDialogs()
        snap("01-landing")

        let tabBar = app.tabBars.firstMatch
        if !tabBar.waitForExistence(timeout: 2) {
            attemptSignIn()
        }
        guard tabBar.waitForExistence(timeout: 15) else { return }
        sleep(3)
        snap("03-feed")

        for (i, tab) in ["Search", "Messages", "Activity", "Profile", "Social"].enumerated() {
            let button = tabBar.buttons[tab]
            guard button.waitForExistence(timeout: 3) else { continue }
            button.tap()
            sleep(2)
            snap(String(format: "%02d-tab-%@", 4 + i, tab.lowercased()))
        }
    }

    /// Capture the restyled auth sheets (welcome buttons are tappable — no
    /// SecureField typing needed).
    func test_captureAuthSheets() {
        dismissSystemDialogs()
        guard app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) else { return }
        snap("01-welcome")

        if app.buttons["Create account"].waitForExistence(timeout: 3) {
            app.buttons["Create account"].tap()
            sleep(1)
            snap("10-signup")
            app.swipeDown(velocity: .fast)   // dismiss the sheet
            sleep(1)
        }
        if app.buttons["Sign in"].waitForExistence(timeout: 3) {
            app.buttons["Sign in"].tap()
            sleep(1)
            snap("11-login")
        }
    }

    /// End-to-end proof that login works + the token persists (the "can't log
    /// in" fix). Uses the eye toggle to reveal the password so typeText works
    /// (XCUITest can't type into a SecureField).
    func test_loginReachesFeed() {
        dismissSystemDialogs()
        guard app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) else { return }
        app.buttons["Sign in"].tap()

        let user = app.textFields["Email, or username"]
        XCTAssertTrue(user.waitForExistence(timeout: 5), "login form should appear")
        user.tap(); user.typeText("qa_reviewer")

        app.buttons["revealPassword"].tap()   // SecureField → TextField
        let pwd = app.textFields.allElementsBoundByIndex.last
        pwd?.tap(); pwd?.typeText("Lokips@2026")

        let submits = app.buttons.matching(NSPredicate(format: "label == %@", "Sign in")).allElementsBoundByIndex
        (submits.last ?? app.buttons["Sign in"].firstMatch).tap()

        // Success → reaches the main tab bar (only possible if the token persisted).
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 25),
                      "login should reach the feed — token must persist after sign-in")
        sleep(2)
        snap("12-logged-in")
    }

    private func attemptSignIn() {
        let landingSignIn = app.buttons["Sign in"].firstMatch
        if landingSignIn.waitForExistence(timeout: 5) { landingSignIn.tap() }

        let user = app.textFields["Username or email"]
        guard user.waitForExistence(timeout: 5) else { return }
        user.tap()
        user.typeText("qa_reviewer")

        let pwd = app.secureTextFields.firstMatch
        if pwd.waitForExistence(timeout: 3) {
            pwd.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5)).tap()
            app.typeText("Lokips@2026")
        }
        snap("02-login-form")

        let signIns = app.buttons.matching(NSPredicate(format: "label == %@", "Sign in")).allElementsBoundByIndex
        (signIns.last ?? app.buttons["Sign in"].firstMatch).tap()
    }

    private func dismissSystemDialogs() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for label in ["Allow", "Don't Allow", "OK", "Continue"] {
            let button = springboard.buttons[label]
            if button.waitForExistence(timeout: 4) { button.tap(); return }
        }
    }

    private func snap(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
