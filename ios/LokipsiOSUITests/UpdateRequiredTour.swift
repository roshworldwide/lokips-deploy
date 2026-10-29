import XCTest

/// Every update is mandatory (`AppUpdateGate`): an out-of-date copy shows
/// nothing but the Update page, whether the App Store or the server says so.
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

    private func expectUpdatePage(_ app: XCUIApplication, shot name: String) {
        let page = app.descendants(matching: .any)["update-required"]
        XCTAssertTrue(page.waitForExistence(timeout: 30), "no Update page")
        XCTAssertTrue(app.staticTexts["Update Lokips"].exists)
        XCTAssertTrue(app.buttons["update-required-button"].exists, "no Update button")
        XCTAssertFalse(app.buttons["lower-nav-home"].exists, "the app is still reachable behind it")
        shot(name)
    }

    func test_aNewerAppStoreVersionStopsTheApp() {
        let app = launch([storeAnswer("99.0")])
        expectUpdatePage(app, shot: "01-app-store-newer")
        // Coming back doesn't get round it.
        XCUIDevice.shared.press(.home)
        app.activate()
        expectUpdatePage(app, shot: "02-after-coming-back")
    }

    func test_theServersRefusalStopsTheApp() {
        let app = launch([
            ["method": "GET", "path": "/feed", "status": 426, "body": [
                "statusCode": 426, "error": "UpdateRequired", "code": "UpdateRequired",
                "message": "This version of Lokips is no longer supported. Update the app from the App Store to keep using it.",
            ]],
        ])
        expectUpdatePage(app, shot: "03-server-refused")
    }

    func test_anUpToDateCopyCarriesOn() {
        let app = launch([storeAnswer("1.0.20")])
        XCTAssertTrue(app.buttons["lower-nav-home"].waitForExistence(timeout: 40), "the app didn't open")
        XCTAssertFalse(app.descendants(matching: .any)["update-required"].exists)
    }
}
