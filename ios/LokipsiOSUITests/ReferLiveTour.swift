import XCTest

/// Refer & User Fest against a REAL local backend, no stubs: real codes, a real sign-up with one, a real draw.
/// Skips unless http://localhost:4000 answers. Seed first: `DB=lokips_refer_live ios/tools/seed_refer_tour.sh`,
/// and re-seed for each run. The Simulator has no DeviceCheck, so the app doesn't report its phone there and the
/// test does it for the new friend, with the same JSON the app sends (`ReferAPITests` pins that).
@MainActor
final class ReferLiveTour: XCTestCase {
    private let api = "http://localhost:4000/api/v1"
    private let password = "ReferLive#2026x"
    private var shotDir: String? { ProcessInfo.processInfo.environment["SHOT_DIR"] }

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: "\(dir)/live-\(name).png"))
    }

    override func setUp() async throws {
        continueAfterFailure = false
        var request = URLRequest(url: URL(string: "http://localhost:4000/health")!)
        request.timeoutInterval = 3
        guard let (_, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200 else {
            throw XCTSkip("no local backend on :4000")
        }
    }

    private func launch() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLocale", "en_IN"]
        app.launch()
        return app
    }

    private func answerNotificationPrompt(within timeout: TimeInterval) {
        let deny = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.buttons["Don’t Allow"]
        if deny.waitForExistence(timeout: timeout) { deny.tap() }
    }

    private func button(_ app: XCUIApplication, containing text: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    private func visibleButton(_ app: XCUIApplication, _ label: String) -> XCUIElement {
        app.buttons.matching(identifier: label).allElementsBoundByIndex.first { $0.isHittable } ?? app.buttons[label]
    }

    private func logOutIfSignedIn(_ app: XCUIApplication) {
        let home = app.buttons["lower-nav-home"]
        let landing = app.buttons["Sign in"].firstMatch
        let deadline = Date().addingTimeInterval(40)
        while !home.exists, !landing.exists, Date() < deadline { answerNotificationPrompt(within: 1) }
        guard home.exists else { return }
        answerNotificationPrompt(within: 3)
        home.tap()
        let logOut = button(app, containing: "Log out")
        if !logOut.waitForExistence(timeout: 4) {
            answerNotificationPrompt(within: 2)
            home.tap()
        }
        XCTAssertTrue(logOut.waitForExistence(timeout: 5), "no Log out")
        logOut.tap()
        XCTAssertTrue(landing.waitForExistence(timeout: 15), "logging out didn't reach the landing page")
    }

    private func signIn(_ app: XCUIApplication, _ identifier: String) {
        logOutIfSignedIn(app)
        app.buttons["Sign in"].firstMatch.tap()
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        field.tap()
        field.typeText(identifier)
        app.buttons["Next"].firstMatch.tap()
        let secure = app.secureTextFields.firstMatch
        XCTAssertTrue(secure.waitForExistence(timeout: 10), "no password step")
        secure.tap()
        secure.typeText(password)
        app.buttons["Log in"].firstMatch.tap()
        XCTAssertTrue(app.buttons["lower-nav-home"].waitForExistence(timeout: 25), "didn't reach the app")
        answerNotificationPrompt(within: 4)
    }

    private func openHub(_ app: XCUIApplication) {
        let home = app.buttons["lower-nav-home"]
        XCTAssertTrue(home.waitForExistence(timeout: 20))
        home.tap()
        let row = button(app, containing: "Refer & User Fest")
        if !row.waitForExistence(timeout: 4) {
            answerNotificationPrompt(within: 2)
            home.tap()
        }
        XCTAssertTrue(row.waitForExistence(timeout: 5), "no row")
        row.tap()
        XCTAssertTrue(app.staticTexts["Collect the joining gift after five friends have joined and followed you."]
            .waitForExistence(timeout: 10), "no hub")
    }

    private func scrollTo(_ element: XCUIElement, in app: XCUIApplication) {
        var left = 14
        while left > 0, !(element.exists && element.isHittable) {
            app.swipeUp(velocity: .slow)
            left -= 1
        }
    }

    /// As the app does on a phone, for the account the test just made.
    private func reportPhone(_ username: String) async throws {
        var login = URLRequest(url: URL(string: "\(api)/auth/login")!)
        login.httpMethod = "POST"
        login.setValue("application/json", forHTTPHeaderField: "Content-Type")
        login.httpBody = try JSONSerialization.data(withJSONObject: ["identifier": username, "password": password])
        let (data, _) = try await URLSession.shared.data(for: login)
        let token = try XCTUnwrap((try JSONSerialization.jsonObject(with: data) as? [String: Any])?["token"] as? String)
        var device = URLRequest(url: URL(string: "\(api)/refer/device")!)
        device.httpMethod = "POST"
        device.setValue("application/json", forHTTPHeaderField: "Content-Type")
        device.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        device.httpBody = try JSONSerialization.data(withJSONObject: ["platform": "ios", "iosDeviceHash": "live-\(username)"])
        let (_, response) = try await URLSession.shared.data(for: device)
        XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 204, "the server refused the app's device call")
    }

    func test_1_theWholeJourney() async throws {
        let app = launch()
        signIn(app, "gocha")

        // Four friends so far, from the real server.
        openHub(app)
        let card = button(app, containing: "Hey Gocha! Claim your Joining gift now.")
        XCTAssertTrue(card.waitForExistence(timeout: 10), "the server's first name")
        XCTAssertTrue(app.staticTexts["4 of 5 joined · 4 of 5 followed"].exists, "the real counts")
        sleep(1)
        shot("01-hub-four-friends")
        card.tap()
        XCTAssertTrue(app.buttons["See all gifts"].waitForExistence(timeout: 10))
        let link = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'lokips.com/invite/'")).firstMatch
        XCTAssertTrue(link.exists, "no invite link")
        let code = String(link.label.dropFirst("lokips.com/invite/".count))
        XCTAssertEqual(code.count, 8, "the server's code")
        shot("02-joining-real-code")

        // The real gifts and odds.
        app.buttons["See all gifts"].tap()
        XCTAssertTrue(app.staticTexts["Netflix"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["24.4%"].firstMatch.exists, "the server's odds")
        shot("03-real-gifts")
        app.buttons["Close"].tap()

        let claimEarly = button(app, containing: "Claim reward")
        scrollTo(claimEarly, in: app)
        XCTAssertFalse(claimEarly.isEnabled, "four of five can't claim")
        XCTAssertTrue(app.staticTexts["4 of 5 so far. 1 more friend needs to join and follow you."].exists, "the server's reason")
        shot("04-reason-under-claim")

        // The fifth friend, from the real link, signed out and from a cold start.
        app.navigationBars.buttons.firstMatch.tap()
        app.navigationBars.buttons.firstMatch.tap()
        logOutIfSignedIn(app)
        let stamp = String(Int(Date().timeIntervalSince1970), radix: 36)
        let username = "zoya\(stamp)"
        app.open(URL(string: "lokips://invite/\(code)")!)
        XCTAssertTrue(app.staticTexts["Create your account"].waitForExistence(timeout: 25), "the link didn't open sign-up")
        let name = app.textFields.element(boundBy: 0)
        name.tap()
        name.typeText("Zoya Friend")
        let email = app.textFields.element(boundBy: 1)
        email.tap()
        email.typeText("\(username)@example.test")
        for (menu, option) in [("Month", "January"), ("Day", "1"), ("Year", "2000")] {
            app.buttons[menu].tap()
            let choice = app.buttons[option].firstMatch
            if !choice.waitForExistence(timeout: 2) { app.swipeUp(velocity: .slow) }
            XCTAssertTrue(choice.waitForExistence(timeout: 3), "no \(option)")
            choice.tap()
        }
        app.buttons["Next"].tap()
        XCTAssertTrue(app.staticTexts["Choose your username"].waitForExistence(timeout: 5))
        let handle = app.textFields.element(boundBy: 0)
        handle.tap()
        handle.typeText(username)
        let next = app.buttons["Next"]
        wait(for: [expectation(for: NSPredicate(format: "isEnabled == true"), evaluatedWith: next)], timeout: 10)
        next.tap()
        XCTAssertTrue(app.staticTexts["You'll need a password"].waitForExistence(timeout: 5))
        let filled = app.textFields.allElementsBoundByIndex.first { ($0.value as? String) == code.lowercased() }
        XCTAssertNotNil(filled, "the link's code should be filled in")
        shot("05-signup-code-filled")
        app.secureTextFields.firstMatch.tap()
        app.secureTextFields.firstMatch.typeText(password)
        visibleButton(app, "Create account").tap()
        XCTAssertTrue(app.staticTexts["Verify your email"].waitForExistence(timeout: 12), "the real server refused the sign-up")
        app.textFields.firstMatch.typeText("000000")

        // Onboarding, then the pop-up on the first real screen.
        XCTAssertTrue(app.staticTexts["What are you interested in?"].waitForExistence(timeout: 20), "no onboarding")
        var picked = 0
        for chip in app.scrollViews.buttons.allElementsBoundByIndex where picked < 3 && chip.isHittable {
            chip.tap()
            picked += 1
        }
        app.buttons["Next →"].tap()
        XCTAssertTrue(app.staticTexts["Follow at least 3 accounts"].waitForExistence(timeout: 10))
        for _ in 0..<3 {
            let follow = app.buttons.matching(NSPredicate(format: "label == 'Follow'")).firstMatch
            XCTAssertTrue(follow.waitForExistence(timeout: 10), "no one to follow")
            follow.tap()
            sleep(1)
        }
        app.buttons["Finish →"].tap()

        let popUp = app.staticTexts["Gocha invited you to Lokips"]
        answerNotificationPrompt(within: 6)
        XCTAssertTrue(popUp.waitForExistence(timeout: 25), "no \"invited you\" pop-up from the real server")
        sleep(1)
        shot("06-invited-popup")
        app.buttons["Follow Gocha"].tap()
        XCTAssertTrue(popUp.waitForNonExistence(timeout: 8), "the follow didn't close it")
        try await reportPhone(username)

        // Back as the inviter: five real friends, a real draw.
        signIn(app, "gocha")
        openHub(app)
        XCTAssertTrue(app.staticTexts["Ready to claim"].waitForExistence(timeout: 10), "five of five should be ready")
        sleep(1)
        shot("07-hub-ready")
        button(app, containing: "Claim your Joining gift now.").tap()
        let claim = button(app, containing: "Claim reward")
        XCTAssertTrue(app.buttons["See all gifts"].waitForExistence(timeout: 10))
        scrollTo(claim, in: app)
        XCTAssertTrue(claim.isEnabled, "the server said it can be claimed")
        claim.tap()
        XCTAssertTrue(app.staticTexts["Your gift"].waitForExistence(timeout: 5))
        sleep(1)
        app.buttons["Tap to open"].tap()
        XCTAssertTrue(app.buttons["Gift opened"].waitForExistence(timeout: 12), "the box didn't open on a real gift")
        sleep(1)
        shot("08-real-gift-opened")
        app.buttons["Close"].tap()
        XCTAssertTrue(app.staticTexts["Claimed"].waitForExistence(timeout: 10), "the page should say it's claimed")
        shot("09-page-claimed")
        app.navigationBars.buttons.firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Joining gift claimed."].waitForExistence(timeout: 10), "the hub should say so")
        shot("10-hub-claimed")
    }

    func test_2_theDiwaliGift() async throws {
        let app = launch()
        signIn(app, "diaverma")
        openHub(app)
        let card = button(app, containing: "Diwali Gift")
        XCTAssertTrue(card.waitForExistence(timeout: 10), "Diwali should be on")
        XCTAssertTrue(app.staticTexts["Ready to claim"].firstMatch.waitForExistence(timeout: 10), "ten real likes")
        sleep(1)
        shot("11-diwali-hub")
        card.tap()
        XCTAssertTrue(app.staticTexts["Ends 12 November"].waitForExistence(timeout: 10), "the real window, in India time")
        XCTAssertTrue(app.staticTexts["Desk Agent"].exists)
        XCTAssertTrue(app.staticTexts["lokips.com/tool/desk-agent"].exists)
        shot("12-diwali-page")
        let claim = button(app, containing: "Claim gift")
        scrollTo(claim, in: app)
        XCTAssertTrue(claim.isEnabled)
        claim.tap()
        XCTAssertTrue(app.staticTexts["Your gift"].waitForExistence(timeout: 5))
        sleep(1)
        app.buttons["Tap to open"].tap()
        XCTAssertTrue(app.buttons["Gift opened"].waitForExistence(timeout: 12))
        sleep(1)
        shot("13-diwali-opened")
    }
}
