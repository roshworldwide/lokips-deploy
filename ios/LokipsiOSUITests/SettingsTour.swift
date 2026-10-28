import XCTest

/// Opens every visible settings row, on every page, and comes back — the
/// tour that would have caught the 1.0.20 (60) crash, where tapping any row
/// killed the app on the push.
///
/// Driven by `lokips-settings-schema.json`, so a row added to the schema is
/// walked here without anyone remembering to add it.
///
/// It runs against a **stub session**: `-LokipsUITestSettings` makes a debug
/// build open signed in and answer `GET /me/settings` from the fixture
/// below (`UITestStubs`, compiled out of Release). No account, no password,
/// no token — the fixtures live here, in the test target, and travel in the
/// launch environment.
@MainActor
final class SettingsTour: XCTestCase {

    // MARK: Fixtures

    /// An obviously fake person. Nothing here is a real account.
    /// `RootView` gates the signed-in app on a verified, onboarded,
    /// active individual account — so the stub is all four. Still nothing
    /// real: no password, no token, and an id nobody could mistake.
    private let stubUser = """
    {"id":"uitest-user","name":"UI Test","username":"uitest",
     "email":"uitest@example.invalid","emailVerified":true,
     "isOnboarded":true,"status":"active","type":"individual",
     "isVerified":false,"subscriptionTier":"free"}
    """

    private var schema: [String: Any] {
        let url = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("LokipsiOS/Features/Settings/lokips-settings-schema.json")
        let data = (try? Data(contentsOf: url)) ?? Data()
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }

    private var pages: [[String: Any]] { schema["pages"] as? [[String: Any]] ?? [] }

    private func rows(of page: [String: Any]) -> [[String: Any]] {
        (page["groups"] as? [[String: Any]] ?? []).flatMap { $0["rows"] as? [[String: Any]] ?? [] }
    }

    /// Everything any row asks for, so the tour sees the whole tree rather
    /// than the handful of rows today's server supports.
    private var everyCapability: [String] {
        var out: Set<String> = []
        for page in pages {
            for row in rows(of: page) {
                out.formUnion(row["requires"] as? [String] ?? [])
                if let key = row["key"] as? String, (row["scope"] as? String) != "device" {
                    out.insert(key)
                }
            }
        }
        return out.sorted()
    }

    private var settingsAnswer: String {
        let supported = everyCapability.map { "\"\($0)\"" }.joined(separator: ",")
        return """
        {"values":{},"supported":[\(supported)],
         "summaries":{"two_step":"off","passkeys":0,"sessions":2,
                      "identities":[],"plan":"free","verification":"not_verified",
                      "lists":{"blocked":0,"muted":0},"muted_words":0,"interests":0,
                      "account_status":"good"},
         "timeZone":"Asia/Kolkata"}
        """
    }

    private func launchedApp() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-LokipsUITestSettings"]
        app.launchEnvironment = [
            "LOKIPS_UITEST_USER_JSON": stubUser,
            "LOKIPS_UITEST_SETTINGS_JSON": settingsAnswer,
        ]
        app.launch()
        return app
    }

    // MARK: The tour

    /// The push permission alert lands over the feed on a fresh simulator
    /// and swallows the first tap.
    private func dismissSystemAlerts() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for label in ["Don't Allow", "Allow"] {
            let button = springboard.alerts.buttons[label]
            if button.waitForExistence(timeout: 3) { button.tap(); return }
        }
    }

    private func openSettings(_ app: XCUIApplication) throws {
        // On Social, Home is the page you're on, so it opens the side menu
        // (`LowerNavBar`). Its identifier is stable; the avatar's isn't.
        let home = app.buttons["lower-nav-home"]
        XCTAssertTrue(home.waitForExistence(timeout: 40), "the app didn't reach a signed-in screen")
        dismissSystemAlerts()
        home.tap()

        let settings = app.buttons["Settings & Privacy"].firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 10), "no Settings & Privacy row in the side menu")
        settings.tap()
        XCTAssertTrue(app.navigationBars["Settings & Privacy"].waitForExistence(timeout: 15),
                      "the new settings screen didn't open")
    }

    /// Back out of a pushed page. The settings back button carries no
    /// label, and `navigationBars.buttons.firstMatch` doesn't reliably find
    /// it, so this falls back to the edge swipe — which is what left the
    /// first run of this tour stranded on the Privacy page.
    private func back(_ app: XCUIApplication) {
        let button = app.navigationBars.buttons.element(boundBy: 0)
        if button.exists && button.isHittable {
            button.tap()
        } else {
            let edge = app.coordinate(withNormalizedOffset: CGVector(dx: 0.01, dy: 0.5))
            let across = app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5))
            edge.press(forDuration: 0.05, thenDragTo: across)
        }
        _ = app.navigationBars.firstMatch.waitForExistence(timeout: 3)
    }

    /// True once the root settings list is on screen again.
    ///
    /// Identified by its nav bar, not by one of its rows: a row that has
    /// been scrolled out of view looks exactly like a row that isn't there,
    /// and the first version of this walked straight back out to the side
    /// menu because of it.
    @discardableResult
    private func returnToRoot(_ app: XCUIApplication, within steps: Int = 5) -> Bool {
        for _ in 0..<steps {
            if app.navigationBars["Settings & Privacy"].exists { return true }
            // Backed out too far: the side menu is up, so go in again.
            let row = app.buttons["Settings & Privacy"].firstMatch
            if row.exists && row.isHittable {
                row.tap()
                _ = app.navigationBars["Settings & Privacy"].waitForExistence(timeout: 5)
                continue
            }
            back(app)
        }
        return app.navigationBars["Settings & Privacy"].exists
    }

    /// Puts the list back at the top, so a row above the current scroll
    /// position is still findable.
    private func scrollToTop(_ app: XCUIApplication) {
        let list = app.scrollViews.firstMatch
        guard list.exists else { return }
        for _ in 0..<6 { list.swipeDown() }
    }

    func test_everySettingsRowOpensAndComesBack() throws {
        let app = launchedApp()
        try openSettings(app)

        var opened = 0
        for page in pages {
            guard (page["platforms"] as? [String] ?? []).contains("ios") else { continue }
            let pageId = page["id"] as? String ?? "?"

            // Get to the page: the root's own rows are already here.
            if pageId != "root" {
                guard let entry = rootRow(linkingTo: pageId),
                      let title = entry["title"] as? String else { continue }
                guard tap(title, in: app) else { continue }
                XCTAssertEqual(app.state, .runningForeground, "died opening the \(pageId) page")
            }

            for row in rows(of: page) {
                guard (row["platforms"] as? [String] ?? []).contains("ios"),
                      let title = row["title"] as? String else { continue }
                let type = row["type"] as? String ?? ""
                guard type == "link" || type == "choice" else { continue }
                // An external link leaves the app; not this tour's business.
                if (row["to"] as? String)?.hasPrefix("url:") == true { continue }
                guard tap(title, in: app) else { continue }

                opened += 1
                // The crash took the app down on the push, so this is the
                // assertion that matters.
                XCTAssertEqual(app.state, .runningForeground,
                               "the app died opening \"\(title)\" on \(pageId)")
                back(app)
                XCTAssertEqual(app.state, .runningForeground,
                               "the app died coming back from \"\(title)\"")
                // Each row is walked from a known place, so one row that
                // opens something unexpected can't strand the rest.
                if pageId == "root" { returnToRoot(app) }
            }

            if pageId != "root" { returnToRoot(app) }
        }

        if opened <= 20 {
            // Say what was actually on screen, so a failure here is a
            // diagnosis rather than a number.
            let labels = app.buttons.allElementsBoundByIndex.prefix(40).map { $0.label }
            let texts = app.staticTexts.allElementsBoundByIndex.prefix(30).map { $0.label }
            XCTFail("""
                the tour opened \(opened) rows. Buttons on screen: \(labels)
                Texts: \(texts)
                """)
        }
    }

    /// The Privacy Checkup is a full-screen flow, not a push.
    func test_thePrivacyCheckupOpensAndCloses() throws {
        let app = launchedApp()
        try openSettings(app)
        guard tap("Privacy Checkup", in: app) else {
            throw XCTSkip("the checkup row isn't shown")
        }
        XCTAssertEqual(app.state, .runningForeground, "the app died opening the Privacy Checkup")
        let close = app.buttons["Close"].firstMatch
        if close.waitForExistence(timeout: 5) { close.tap() }
        XCTAssertEqual(app.state, .runningForeground)
    }

    // MARK: Plumbing

    private func rootRow(linkingTo pageId: String) -> [String: Any]? {
        guard let root = pages.first(where: { $0["id"] as? String == "root" }) else { return nil }
        return rows(of: root).first { ($0["to"] as? String) == "page:\(pageId)" }
    }

    /// Finds a row by title, scrolling if it isn't on screen yet. False when
    /// the row isn't there at all, which `supported` makes legitimate.
    ///
    /// A settings row is **one** accessibility element (A8), so its label is
    /// the title, the subtitle and the value run together — `buttons["Drops"]`
    /// matches almost nothing. Matching the start of the label is what finds
    /// a row, with the comma guarding against "Privacy" hitting "Privacy
    /// Checkup".
    private func tap(_ title: String, in app: XCUIApplication) -> Bool {
        let predicate = NSPredicate(format: "label == %@ OR label BEGINSWITH %@", title, "\(title), ")
        let cell = app.buttons.matching(predicate).firstMatch
        if !(cell.exists && cell.isHittable) { scrollToTop(app) }
        var swipes = 0
        while !(cell.exists && cell.isHittable) && swipes < 8 {
            app.swipeUp()
            swipes += 1
        }
        guard cell.exists, cell.isHittable else { return false }
        cell.tap()
        return true
    }
}
