import XCTest

/// Every update is mandatory (`AppUpdateGate`): an out-of-date copy shows
/// nothing but Apple's alert, whether the App Store or the server says so.
/// Apple's lookup and the API are answered by the debug-only route stubs
/// (`UITestRoutes`); the session is the Settings tour's stub. Screenshots go
/// to $SHOT_DIR (export `TEST_RUNNER_SHOT_DIR=`).
@MainActor
final class UpdateRequiredTour: XCTestCase {

    private var shotDir: String? { ProcessInfo.processInfo.environment["SHOT_DIR"] }

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: "\(dir)/update-\(name).png"))
    }

    private let stubUser = """
    {"id":"uitest-user","name":"UI Test","username":"uitest",
     "email":"uitest@example.invalid","emailVerified":true,
     "isOnboarded":true,"status":"active","type":"individual",
     "isVerified":false,"subscriptionTier":"free"}
    """

    private func storeAnswer(_ version: String) -> [String: Any] {
        ["method": "GET", "path": "/lookup", "status": 200, "body": [
            "resultCount": 1,
            "results": [["version": version, "minimumOsVersion": "17.0",
                         "trackViewUrl": "https://apps.apple.com/app/id6795841896"]],
        ]]
    }

    private func serverRefusal(_ method: String, _ path: String) -> [String: Any] {
        ["method": method, "path": path, "status": 426, "body": [
            "statusCode": 426, "error": "UpdateRequired", "code": "UpdateRequired",
            "message": "This version of Lokips is no longer supported. Update the app from the App Store to keep using it.",
        ]]
    }

    /// iOS's notification prompt hides the app from the test until it's answered,
    /// and outlives the launch that asked.
    private func answerNotificationPrompt(within timeout: TimeInterval) {
        let deny = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.buttons["Don’t Allow"]
        if deny.waitForExistence(timeout: timeout) { deny.tap() }
    }

    private func launch(_ routes: [[String: Any]]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-LokipsUITestSettings", "-LokipsUITestRoutes"]
        let data = try! JSONSerialization.data(withJSONObject: routes)
        app.launchEnvironment = [
            "LOKIPS_UITEST_USER_JSON": stubUser,
            "LOKIPS_UITEST_ROUTES_JSON": String(decoding: data, as: UTF8.self),
        ]
        app.launch()
        return app
    }

    private func expectUpdateAlert(_ app: XCUIApplication, shot name: String) {
        let alert = app.alerts["Update Required"]
        let deadline = Date().addingTimeInterval(30)
        while !alert.exists, Date() < deadline { answerNotificationPrompt(within: 1) }
        XCTAssertTrue(alert.exists, "no Update alert")
        XCTAssertEqual(alert.buttons.count, 1, "the alert has a way past it")
        XCTAssertTrue(alert.buttons["Update"].exists, "no Update button")
        XCTAssertFalse(app.buttons["lower-nav-home"].exists, "the app is still reachable behind it")
        shot(name)
    }

    func test_aNewerAppStoreVersionStopsTheApp() {
        let app = launch([storeAnswer("99.0")])
        expectUpdateAlert(app, shot: "01-app-store-newer")
        // Coming back doesn't get round it.
        XCUIDevice.shared.press(.home)
        app.activate()
        expectUpdateAlert(app, shot: "02-after-coming-back")
    }

    func test_theServersRefusalStopsTheApp() {
        let app = launch([serverRefusal("GET", "/feed")])
        expectUpdateAlert(app, shot: "03-server-refused")
    }

    /// The button leaves for the store (Safari on the simulator), and coming
    /// back without having updated finds the alert up again.
    func test_theUpdateButtonLeavesAndTheAlertIsBackOnReturn() {
        let app = launch([storeAnswer("99.0")])
        expectUpdateAlert(app, shot: "04-before-update")
        app.alerts["Update Required"].buttons["Update"].tap()
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        XCTAssertTrue(safari.wait(for: .runningForeground, timeout: 30), "the store never opened")
        app.activate()
        expectUpdateAlert(app, shot: "05-back-without-updating")
    }

    /// The server refuses a post from an open sheet. UIKit won't present while
    /// that sheet is up or sliding away, so this is where an alert could silently
    /// fail to appear and leave a page with no way forward.
    func test_theAlertStillComesUpFromAnOpenSheet() {
        let app = launch([serverRefusal("POST", "/posts")])
        let compose = app.buttons["Compose post"]
        XCTAssertTrue(compose.waitForExistence(timeout: 40), "no Compose button")
        answerNotificationPrompt(within: 5)
        compose.tap()
        let post = app.buttons["Post"]
        XCTAssertTrue(post.waitForExistence(timeout: 10), "the sheet didn't open")
        let field = app.textViews.firstMatch
        field.tap()
        field.typeText("Hello")
        shot("06-sheet-open")
        post.tap()
        expectUpdateAlert(app, shot: "07-sheet-gone")
        XCTAssertFalse(post.exists, "the sheet outlived the app behind it")
    }

    func test_anUpToDateCopyCarriesOn() {
        let app = launch([storeAnswer("1.0.20")])
        XCTAssertTrue(app.buttons["lower-nav-home"].waitForExistence(timeout: 40), "the app didn't open")
        XCTAssertFalse(app.alerts["Update Required"].exists)
        answerNotificationPrompt(within: 5)
    }
}
