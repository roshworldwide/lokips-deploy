import XCTest

private extension XCUIElement {
    func tapIfExists() { if exists { tap() } }
}

/// Refer & User Fest, driven in the running app. The API is answered by the debug-only route stubs (`UITestRoutes`),
/// from fixtures shaped like the live server's answers (`backend/src/routes/refer.routes.ts`); the session is the
/// Settings tour's stub. Screenshots go to $SHOT_DIR (export `TEST_RUNNER_SHOT_DIR=`) to compare with the pack's
/// `design/`; $GIFT_DIR (`TEST_RUNNER_GIFT_DIR=`) points at its `gift-images/`.
@MainActor
final class ReferTour: XCTestCase {
    private var shotDir: String? { ProcessInfo.processInfo.environment["SHOT_DIR"] }
    private var giftDir: String { ProcessInfo.processInfo.environment["GIFT_DIR"] ?? "/nonexistent" }
    private var extraArguments: [String] {
        (ProcessInfo.processInfo.environment["REFER_ARGS"] ?? "").split(separator: " ").map(String.init)
    }

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: "\(dir)/refer-\(name).png"))
    }

    private let stubUser = """
    {"id":"uitest-user","name":"Gocha Sharma","username":"gocha",
     "email":"uitest@example.invalid","emailVerified":true,
     "isOnboarded":true,"status":"active","type":"individual",
     "isVerified":false,"subscriptionTier":"free"}
    """

    // MARK: Fixtures

    private func gift(_ id: String, _ name: String, _ detail: String, _ chance: Double, _ label: String?,
                      mark: String = "image", image: String? = nil, available: Bool = true) -> [String: Any] {
        var g: [String: Any] = ["id": id, "name": name, "detail": detail, "mark": mark,
                                "chance": chance, "available": available]
        g["chanceLabel"] = label ?? NSNull()
        g["imageUrl"] = image.map { "file://\(giftDir)/\($0).png" } ?? NSNull()
        return g
    }

    /// The pack's list (A12): what the design shows.
    private var packJoiningGifts: [[String: Any]] {
        [gift("netflix", "Netflix", "1 month", 0.0067, "0.7%", image: "netflix"),
         gift("prime", "Amazon Prime", "1 month", 0.01, "1%", image: "prime"),
         gift("grok", "Grok Basic", "1 month", 0.0067, "0.7%", image: "grok"),
         gift("help40", "Developer Help", "40% off for 1 month", 0.244, "24.4%", mark: "letter"),
         gift("helpfree", "Developer Help", "1 month, free", 0.244, "24.4%", mark: "letter"),
         gift("portfolio", "Portfolio", "1 month free", 0.244, "24.4%", image: "portfolio"),
         gift("bureaucrat", "Bureaucrat", "1 month free", 0.244, "24.4%", image: "bureaucrat")]
    }

    private var packDiwaliGifts: [[String: Any]] {
        [gift("claude", "Claude Max", "Free", 0.0003, "1 in 3,000", image: "claude"),
         gift("supergrok", "SuperGrok", "Free", 0.0003, "1 in 3,000", image: "supergrok"),
         gift("helpfree", "Developer Help", "1 month, free", 0.9993, "99.9%", mark: "letter_dark")]
    }

    /// What migrations 071 and 072 seeded: the pack's list, with no logos until there's permission.
    private var liveGifts: [[String: Any]] {
        [gift("gift_joining_netflix", "Netflix", "1 month", 0.007, "0.7%"),
         gift("gift_joining_prime", "Amazon Prime", "1 month", 0.01, "1.0%"),
         gift("gift_joining_grok", "Grok Basic", "1 month", 0.007, "0.7%"),
         gift("gift_joining_devhelp_40", "Developer Help", "40% off for 1 month", 0.244, "24.4%"),
         gift("gift_joining_devhelp_free", "Developer Help", "1 month, free", 0.244, "24.4%"),
         gift("gift_joining_portfolio", "Portfolio", "1 month free", 0.244, "24.4%"),
         gift("gift_joining_bureaucrat", "Bureaucrat", "1 month free", 0.244, "24.4%")]
    }

    private func people(_ names: [String]) -> [[String: Any]] {
        names.map { ["userId": "u_\($0)", "name": $0, "handle": $0.split(separator: " ")[0].lowercased(), "avatarUrl": NSNull()] }
    }

    private let five = ["Aisha Khan", "Rohan Iyer", "Meher Kulkarni", "Kabir Das", "Sara Qureshi"]
    private let ten = ["Ananya Shah", "Rohan Iyer", "Meher Kulkarni", "Kabir Das", "Sara Qureshi",
                       "Neel Joshi", "Isha Menon", "Arjun Patel", "Zoya Khan", "Dev Nair"]

    private func route(_ path: String, _ body: Any, method: String = "GET", status: Int = 200) -> [String: Any] {
        ["method": method, "path": path, "status": status, "body": body]
    }

    private func hub(joined: Int = 3, followed: Int = 2, canClaim: Bool = false, gifts: [[String: Any]]? = nil,
                     diwali: Any = NSNull(), firstName: Any = "Gocha") -> [String: Any] {
        route("/refer", ["firstName": firstName,
                         "joining": ["joined": joined, "followed": followed, "target": 5, "canClaim": canClaim,
                                     "claim": NSNull(), "gifts": gifts ?? packJoiningGifts],
                         "diwali": diwali, "fest": ["comingSoon": true]])
    }

    private func diwaliCard(hasUpload: Bool = true, likes: Int = 6, canClaim: Bool = false) -> [String: Any] {
        ["visible": true, "endsAt": "2026-11-12T18:29:59.000Z", "hasUpload": hasUpload, "likes": likes,
         "target": 10, "canClaim": canClaim, "claim": NSNull(), "gifts": packDiwaliGifts]
    }

    private func joiningPage(joined: Int = 3, followed: Int = 2, canClaim: Bool = false, gifts: [[String: Any]]? = nil,
                             reason: Any = "3 of 5 so far. 2 more friends need to join and follow you.") -> [String: Any] {
        route("/refer/joining", ["inviteCode": "K7M2QXPA", "inviteUrl": "https://lokips.com/invite/K7M2QXPA", "target": 5,
                                 "joined": people(Array(five.prefix(joined))), "followed": people(Array(five.prefix(followed))),
                                 "gifts": gifts ?? packJoiningGifts, "canClaim": canClaim,
                                 "reason": canClaim ? NSNull() : reason, "claim": NSNull()])
    }

    private func diwaliPage(upload: Bool = true, likes: Int = 10, canClaim: Bool = true, ended: Bool = false) -> [String: Any] {
        var up: Any = NSNull()
        if upload {
            up = ["id": "t_55", "name": "Desk Agent", "kind": "tool", "url": "https://lokips.com/tool/desk-agent"]
        }
        return route("/refer/diwali", ["startsAt": "2026-11-02T18:30:00.000Z", "endsAt": "2026-11-12T18:29:59.000Z",
                                       "ended": ended, "upload": up, "likes": people(Array(ten.prefix(likes))),
                                       "target": 10, "gifts": packDiwaliGifts, "canClaim": canClaim,
                                       "reason": canClaim ? NSNull() : "Publish a tool, agent or project on Web Network first.",
                                       "claim": NSNull()])
    }

    private var claimAnswer: [String: Any] {
        route("/refer/joining/claim",
              ["id": "rcl_1", "gift": gift("gift_joining_portfolio", "Portfolio", "1 month free", 0, nil),
               "claimedAt": "2026-11-07T05:30:00.000Z",
               "deliveryNote": "Your Portfolio plan is on until 7 Dec 2026.",
               "status": "active"], method: "POST")
    }

    private func refusal(_ path: String, _ message: String) -> [String: Any] {
        route(path, ["statusCode": 409, "code": "Conflict", "error": "Conflict", "message": message], method: "POST", status: 409)
    }

    // MARK: Driving

    private func launch(_ routes: [[String: Any]], arguments: [String] = [], signedOut: Bool = false) -> XCUIApplication {
        let app = XCUIApplication()
        // An Indian phone's formats ("12 Nov"), whatever the simulator is set to.
        app.launchArguments = ["-LokipsUITestSettings", "-LokipsUITestRoutes", "-AppleLocale", "en_IN"]
            + extraArguments + arguments
        let data = try! JSONSerialization.data(withJSONObject: routes)
        var environment = ["LOKIPS_UITEST_ROUTES_JSON": String(decoding: data, as: UTF8.self)]
        if !signedOut { environment["LOKIPS_UITEST_USER_JSON"] = stubUser }
        app.launchEnvironment = environment
        app.launch()
        if signedOut { logOutIfSignedIn(app) }
        return app
    }

    /// A sign-up that reached the end leaves its session behind, which would hide the landing page from the next test.
    private func logOutIfSignedIn(_ app: XCUIApplication) {
        let home = app.buttons["lower-nav-home"]
        let landing = app.buttons["Create account"]
        let deadline = Date().addingTimeInterval(30)
        while !home.exists, !landing.exists, Date() < deadline { sleep(1) }
        guard home.exists else { return }
        answerNotificationPrompt(within: 3)
        home.tap()
        let logOut = button(app, containing: "Log out")
        XCTAssertTrue(logOut.waitForExistence(timeout: 5), "no Log out")
        logOut.tap()
        XCTAssertTrue(landing.waitForExistence(timeout: 15), "logging out didn't reach the landing page")
    }

    /// iOS's notification prompt hides the app from the test until it's answered, and outlives the launch that asked.
    private func answerNotificationPrompt(within timeout: TimeInterval) {
        let deny = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.buttons["Don’t Allow"]
        if deny.waitForExistence(timeout: timeout) { deny.tap() }
    }

    private func button(_ app: XCUIApplication, containing text: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    private func openDrawer(_ app: XCUIApplication) {
        let home = app.buttons["lower-nav-home"]
        XCTAssertTrue(home.waitForExistence(timeout: 40), "the app didn't open")
        answerNotificationPrompt(within: 4)
        home.tap()
        // The prompt can arrive just as this taps, and swallow it.
        if !button(app, containing: "Developer Consult").waitForExistence(timeout: 4) {
            answerNotificationPrompt(within: 2)
            home.tap()
        }
    }

    private func openHub(_ app: XCUIApplication) {
        openDrawer(app)
        let row = button(app, containing: "Refer & User Fest")
        XCTAssertTrue(row.waitForExistence(timeout: 5), "no row in the side menu")
        row.tap()
        XCTAssertTrue(app.staticTexts["Collect the joining gift after five friends have joined and followed you."]
            .waitForExistence(timeout: 10), "the hub didn't open")
    }

    private func text(_ app: XCUIApplication, _ value: String) -> XCUIElement { app.staticTexts[value] }

    private func openJoining(_ app: XCUIApplication) {
        let card = button(app, containing: "Claim your Joining gift now.")
        XCTAssertTrue(card.waitForExistence(timeout: 10), "no Joining card")
        card.tap()
        XCTAssertTrue(text(app, "See all gifts").waitForExistence(timeout: 10) || app.buttons["See all gifts"].waitForExistence(timeout: 5),
                      "the page didn't open")
    }

    private func scrollTo(_ element: XCUIElement, in app: XCUIApplication, swipes: Int = 12) {
        var left = swipes
        while left > 0, !(element.exists && element.isHittable) {
            app.swipeUp(velocity: .slow)
            left -= 1
        }
    }

    // MARK: The boss's spec

    /// Named Refer & User Fest, with the supplied icon, directly above More.
    func test_01_theRowIsInTheSideMenuDirectlyAboveMore() {
        let app = launch([hub(gifts: liveGifts), joiningPage(gifts: liveGifts)])
        openDrawer(app)
        let row = button(app, containing: "Refer & User Fest")
        XCTAssertTrue(row.waitForExistence(timeout: 5), "no row in the side menu")
        let consult = button(app, containing: "Developer Consult")
        let more = button(app, containing: "More")
        XCTAssertTrue(consult.exists)
        XCTAssertTrue(more.exists)
        // Directly: nothing between it and either neighbour.
        XCTAssertEqual(row.frame.minY, consult.frame.maxY, accuracy: 1, "not right below Developer Consult")
        XCTAssertEqual(more.frame.minY, row.frame.maxY, accuracy: 1, "not right above More")
        XCTAssertEqual(row.label, "Refer & User Fest", "what VoiceOver reads")
        shot("01-side-menu")

        row.tap()
        XCTAssertTrue(text(app, "Refer & User Fest").waitForExistence(timeout: 10), "the row didn't open the hub")
        XCTAssertFalse(row.exists && row.isHittable, "the drawer stayed open")
    }

    // MARK: Against the design

    func test_02_theHub() {
        let app = launch([hub(diwali: diwaliCard()), joiningPage()])
        openHub(app)
        XCTAssertTrue(button(app, containing: "Hey Gocha! Claim your Joining gift now.").waitForExistence(timeout: 10))
        XCTAssertTrue(text(app, "3 of 5 joined · 2 of 5 followed").exists)
        XCTAssertTrue(text(app, "Diwali Gift").exists)
        XCTAssertTrue(text(app, "6 of 10 likes · Ends 12 Nov").exists, "the end date should read in India time")
        XCTAssertTrue(text(app, "User Fest").exists)
        XCTAssertTrue(text(app, "Coming soon").exists)
        sleep(1)       // the box is open from 0.7 s to 2.3 s
        shot("02-hub")
    }

    func test_03_theHubWhenEverythingIsReady() {
        let app = launch([hub(joined: 5, followed: 5, canClaim: true, diwali: diwaliCard(likes: 10, canClaim: true))])
        openHub(app)
        XCTAssertTrue(text(app, "Ready to claim").waitForExistence(timeout: 10))
        XCTAssertTrue(text(app, "Claim gift").exists)
        sleep(1)
        shot("03-hub-ready")
    }

    func test_04_theJoiningPage() {
        let app = launch([hub(), joiningPage()])
        openHub(app)
        openJoining(app)
        XCTAssertTrue(text(app, "Joining gift").exists)
        XCTAssertTrue(text(app, "lokips.com/invite/K7M2QXPA").exists, "the link shows without https://")
        sleep(1)
        shot("04-joining-top")

        app.buttons["Copy invite link"].tap()
        XCTAssertTrue(text(app, "Invite link copied.").waitForExistence(timeout: 3), "no toast after Copy")
        shot("05-joining-copied")

        let claim = button(app, containing: "Claim reward")
        scrollTo(claim, in: app)
        XCTAssertFalse(claim.isEnabled, "Claim must wait for the server's canClaim")
        XCTAssertTrue(text(app, "3 of 5 so far. 2 more friends need to join and follow you.").exists,
                      "the server's reason should show under the button")
        XCTAssertTrue(text(app, "Aisha Khan").exists || text(app, "Waiting").exists)
        shot("06-joining-bottom")
    }

    func test_05_seeAllGifts() {
        let app = launch([hub(), joiningPage()])
        openHub(app)
        openJoining(app)
        app.buttons["See all gifts"].tap()
        XCTAssertTrue(text(app, "Gifts").waitForExistence(timeout: 5))
        XCTAssertTrue(text(app, "Netflix").exists)
        XCTAssertTrue(text(app, "24.4%").firstMatch.exists, "the odds must show")
        sleep(1)
        shot("07-gifts")
        app.buttons["Close"].tap()
        XCTAssertTrue(text(app, "Gifts").waitForNonExistence(timeout: 3), "Close didn't close it")
    }

    func test_06_claimingOpensTheBoxOnTheServersGift() {
        let app = launch([hub(joined: 5, followed: 5, canClaim: true), joiningPage(joined: 5, followed: 5, canClaim: true), claimAnswer])
        openHub(app)
        XCTAssertTrue(text(app, "Ready to claim").waitForExistence(timeout: 10))
        openJoiningWhenReady(app)
        let claim = button(app, containing: "Claim reward")
        scrollTo(claim, in: app)
        XCTAssertTrue(claim.isEnabled)
        shot("08-joining-ready")
        claim.tap()
        XCTAssertTrue(text(app, "Your gift").waitForExistence(timeout: 5))
        XCTAssertTrue(text(app, "Tap to open").firstMatch.exists)
        sleep(1)
        shot("09-ceremony")
        app.buttons["Tap to open"].tap()
        XCTAssertTrue(text(app, "Portfolio").firstMatch.waitForExistence(timeout: 8), "the box didn't open on the gift")
        XCTAssertTrue(text(app, "Your Portfolio plan is on until 7 Dec 2026.").exists)
        sleep(1)
        shot("10-opened")
        app.buttons["Close"].tap()
        XCTAssertTrue(text(app, "Your gift").waitForNonExistence(timeout: 3))
    }

    private func openJoiningWhenReady(_ app: XCUIApplication) {
        button(app, containing: "Claim your Joining gift now.").tap()
        XCTAssertTrue(app.buttons["See all gifts"].waitForExistence(timeout: 10), "the page didn't open")
    }

    /// A12 step 5: the server says no. The pop-up closes and its words show.
    func test_07_aRefusedClaimClosesAndSaysWhy() {
        let app = launch([hub(joined: 5, followed: 5, canClaim: true), joiningPage(joined: 5, followed: 5, canClaim: true),
                          refusal("/refer/joining/claim", "You've already claimed this gift.")])
        openHub(app)
        XCTAssertTrue(text(app, "Ready to claim").waitForExistence(timeout: 10))
        openJoiningWhenReady(app)
        let claim = button(app, containing: "Claim reward")
        scrollTo(claim, in: app)
        claim.tap()
        XCTAssertTrue(text(app, "Your gift").waitForExistence(timeout: 5))
        sleep(1)
        app.buttons["Tap to open"].tap()
        XCTAssertTrue(text(app, "You've already claimed this gift.").waitForExistence(timeout: 8), "no toast with the server's words")
        shot("11-refused")
        XCTAssertFalse(text(app, "Your gift").exists, "the pop-up should have closed")
    }

    /// A12 step 6: the claim failed in a way that might have drawn a gift, so it offers another try.
    func test_08_aServerFailureOffersATryAgain() {
        let app = launch([hub(joined: 5, followed: 5, canClaim: true), joiningPage(joined: 5, followed: 5, canClaim: true),
                          route("/refer/joining/claim", ["message": "boom"], method: "POST", status: 500)])
        openHub(app)
        XCTAssertTrue(text(app, "Ready to claim").waitForExistence(timeout: 10))
        openJoiningWhenReady(app)
        let claim = button(app, containing: "Claim reward")
        scrollTo(claim, in: app)
        claim.tap()
        XCTAssertTrue(text(app, "Your gift").waitForExistence(timeout: 5))
        sleep(1)
        app.buttons["Tap to open"].tap()
        XCTAssertTrue(text(app, "Couldn't open your gift. Tap to try again.").waitForExistence(timeout: 8))
        shot("12-try-again")
        XCTAssertTrue(text(app, "Your gift").exists, "the pop-up must stay open")
    }

    func test_09_theDiwaliPage() {
        let app = launch([hub(diwali: diwaliCard(likes: 10, canClaim: true)), diwaliPage()])
        openHub(app)
        let card = button(app, containing: "Diwali Gift")
        XCTAssertTrue(card.waitForExistence(timeout: 10))
        card.tap()
        XCTAssertTrue(text(app, "Have an idea? Let's build it together.").waitForExistence(timeout: 10))
        XCTAssertTrue(text(app, "Ends 12 November").exists, "the page shows the long date")
        XCTAssertTrue(text(app, "lokips.com/tool/desk-agent").exists)
        sleep(1)
        shot("13-diwali-top")
        let claim = button(app, containing: "Claim gift")
        scrollTo(claim, in: app, swipes: 15)
        XCTAssertTrue(claim.isEnabled)
        shot("14-diwali-mid")
        scrollTo(text(app, "What is Developer Help?"), in: app)
        XCTAssertTrue(text(app, "What is Developer Help?").exists)
        shot("15-diwali-bottom")
    }

    func test_10_diwaliWithNoUploadOpensPublish() {
        let app = launch([hub(diwali: diwaliCard(hasUpload: false, likes: 0)), diwaliPage(upload: false, likes: 0, canClaim: false)])
        openHub(app)
        XCTAssertTrue(text(app, "Upload a tool to start · Ends 12 Nov").waitForExistence(timeout: 10))
        button(app, containing: "Diwali Gift").tap()
        let upload = app.buttons["Upload on Web Network"]
        XCTAssertTrue(upload.waitForExistence(timeout: 10))
        shot("16-diwali-no-upload")
        upload.tap()
        XCTAssertFalse(upload.waitForExistence(timeout: 3) && upload.isHittable, "Upload on Web Network didn't go anywhere")
        shot("17-publish-opened")
    }

    func test_11_diwaliEnded() {
        let app = launch([hub(diwali: diwaliCard()), diwaliPage(canClaim: false, ended: true)])
        openHub(app)
        button(app, containing: "Diwali Gift").tap()
        XCTAssertTrue(text(app, "The Diwali Gift has ended.").waitForExistence(timeout: 10))
        shot("18-diwali-ended")
        app.buttons["Back"].firstMatch.tap()
        XCTAssertTrue(text(app, "User Fest").waitForExistence(timeout: 5), "Back should lead to the hub")
    }

    func test_12_userFest() {
        let app = launch([hub()])
        openHub(app)
        let card = button(app, containing: "User Fest")
        XCTAssertTrue(card.waitForExistence(timeout: 10))
        card.tap()
        let back = app.buttons["Back to Refer & User Fest"]
        XCTAssertTrue(back.waitForExistence(timeout: 5))
        XCTAssertTrue(text(app, "Coming soon").exists)
        shot("19-fest")
        back.tap()
        XCTAssertTrue(text(app, "Collect the joining gift after five friends have joined and followed you.").waitForExistence(timeout: 5))
    }

    // MARK: Against the live server's shapes

    /// What's on the server: the pack's gifts, `mark: image` with no address yet. Each tile must draw its letter.
    func test_13_whatTheServerSendsToday() {
        let app = launch([hub(joined: 0, followed: 0, gifts: liveGifts),
                          joiningPage(joined: 0, followed: 0, gifts: liveGifts,
                                      reason: "Share your invite link — 5 friends need to join and follow you.")])
        openHub(app)
        XCTAssertTrue(button(app, containing: "Hey Gocha!").waitForExistence(timeout: 10))
        sleep(1)
        shot("20-live-hub")
        openJoining(app)
        app.buttons["See all gifts"].tap()
        XCTAssertTrue(text(app, "1.0%").waitForExistence(timeout: 5))
        XCTAssertTrue(text(app, "Netflix").exists)
        XCTAssertTrue(text(app, "N").exists, "Netflix's tile should read N, not a blank")
        XCTAssertTrue(text(app, "D").firstMatch.exists, "Developer Help's tile")
        shot("21-live-gifts")
    }

    func test_14_noFirstNameNoGreeting() {
        let app = launch([hub(firstName: NSNull())])
        openHub(app)
        XCTAssertTrue(button(app, containing: "Claim your Joining gift now.").waitForExistence(timeout: 10))
        XCTAssertFalse(button(app, containing: "Hey").exists)
    }

    func test_15_aFailedLoadSaysSoAndOffersTryAgain() {
        let app = launch([route("/refer", ["message": "boom"], status: 500)])
        openHub(app)
        XCTAssertTrue(text(app, "Couldn't load this.").waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Try again"].exists)
        shot("22-error")
    }

    // MARK: Getting around

    func test_16_theHeaderAndBackLeadHome() {
        let app = launch([hub(), joiningPage()])
        openHub(app)
        openJoining(app)
        let title = button(app, containing: "Refer & User Fest")
        XCTAssertTrue(title.exists, "the header's title")
        title.tap()
        XCTAssertTrue(text(app, "Collect the joining gift after five friends have joined and followed you.").waitForExistence(timeout: 5),
                      "the title should go back to the hub")
        app.navigationBars.buttons.firstMatch.tap()
        XCTAssertTrue(app.buttons["lower-nav-home"].waitForExistence(timeout: 5), "the hub's back should leave the section")
    }

    func test_17_aPersonRowOpensTheirProfile() {
        let app = launch([hub(), joiningPage()])
        openHub(app)
        openJoining(app)
        let aisha = button(app, containing: "Aisha Khan")
        scrollTo(aisha, in: app)
        XCTAssertTrue(aisha.exists)
        aisha.tap()
        XCTAssertFalse(aisha.waitForExistence(timeout: 2) && aisha.isHittable, "the row didn't open anything")
        shot("23-profile-opened")
    }

    func test_18_notificationLinksOpenTheHubThenThePage() {
        let app = launch([hub(), joiningPage()])
        XCTAssertTrue(app.buttons["lower-nav-home"].waitForExistence(timeout: 40))
        answerNotificationPrompt(within: 4)
        app.open(URL(string: "lokips://refer/joining")!)
        XCTAssertTrue(app.buttons["See all gifts"].waitForExistence(timeout: 10), "the link didn't reach the page")
        app.navigationBars.buttons.firstMatch.tap()
        XCTAssertTrue(text(app, "Collect the joining gift after five friends have joined and followed you.").waitForExistence(timeout: 5),
                      "back from the page should show the hub")
    }

    func test_19_anInviteLinkSignedInOpensTheInviter() {
        let app = launch([route("/invites/abcd1234", ["inviter": ["userId": "u_42", "firstName": "Gocha", "name": "Gocha Sharma", "handle": "gocha", "avatarUrl": NSNull()]])])
        XCTAssertTrue(app.buttons["lower-nav-home"].waitForExistence(timeout: 40))
        answerNotificationPrompt(within: 4)
        app.open(URL(string: "lokips://invite/abcd1234")!)
        XCTAssertTrue(app.buttons["lower-nav-home"].waitForNonExistence(timeout: 8), "the inviter's profile didn't open")
        shot("24-invite-signed-in")
    }

    /// The app's older links (post, profile, tool) go through the same path. On iOS 27 `app.open` relaunches the app,
    /// so these link tests are cold launches, and one that raced the first screen failed about a third of the time.
    /// Worth repeating with `-test-iterations` after touching any of this.
    func test_31_theAppsOtherLinksStillOpen() {
        let app = launch([hub()])
        XCTAssertTrue(app.buttons["lower-nav-home"].waitForExistence(timeout: 40))
        answerNotificationPrompt(within: 4)
        app.open(URL(string: "lokips://lokips.com/profile/meher")!)
        XCTAssertTrue(text(app, "The account @meher doesn't exist on Lokips.").waitForExistence(timeout: 10),
                      "the profile link didn't reach its screen")
    }

    // MARK: The "invited you" pop-up

    private var inviter: [String: Any] {
        route("/invites/abcd1234", ["inviter": ["userId": "u_42", "firstName": "Meher", "name": "Meher Kulkarni", "handle": "meher", "avatarUrl": NSNull()]])
    }

    func test_20_theInvitedPopUpNotNow() {
        let app = launch([inviter], arguments: ["-refer.showInvitedBy", "abcd1234"])
        XCTAssertTrue(text(app, "Meher invited you to Lokips").waitForExistence(timeout: 40), "no pop-up")
        answerNotificationPrompt(within: 2)
        XCTAssertTrue(text(app, "Follow Meher to help them unlock their joining gift.").exists)
        sleep(1)
        shot("25-invited")
        app.buttons["Not now"].tap()
        XCTAssertTrue(text(app, "Meher invited you to Lokips").waitForNonExistence(timeout: 3))
    }

    func test_21_theInvitedPopUpFollows() {
        let app = launch([inviter, route("/follows/u_42", ["isFollowing": true, "pending": false, "followers": 1], method: "POST")],
                         arguments: ["-refer.showInvitedBy", "abcd1234"])
        let follow = app.buttons["Follow Meher"]
        XCTAssertTrue(follow.waitForExistence(timeout: 40), "no Follow button")
        answerNotificationPrompt(within: 2)
        follow.tap()
        XCTAssertTrue(follow.waitForNonExistence(timeout: 5), "the pop-up should close after following")
    }

    // MARK: Sign-up (A14, B10)

    private func fieldNamed(_ app: XCUIApplication, holding value: String) -> XCUIElement? {
        app.textFields.allElementsBoundByIndex.first { ($0.value as? String) == value }
    }

    /// The landing page's own "Create account" lies behind the sign-up sheet, so `firstMatch` is the wrong one.
    private func visibleButton(_ app: XCUIApplication, _ label: String) -> XCUIElement {
        app.buttons.matching(identifier: label).allElementsBoundByIndex.first { $0.isHittable } ?? app.buttons[label]
    }

    /// Everything up to the password step, where the code field is. Signed out, from a link or not.
    private func signUpToPasswordStep(_ app: XCUIApplication, viaLink: Bool = true) {
        XCTAssertTrue(app.buttons["Create account"].waitForExistence(timeout: 30), "no landing page")
        answerNotificationPrompt(within: 2)
        if viaLink {
            app.open(URL(string: "lokips://invite/abcd1234")!)
        } else {
            app.buttons["Create account"].tap()
        }
        XCTAssertTrue(text(app, "Create your account").waitForExistence(timeout: 10), "sign-up didn't open")
        let name = app.textFields.element(boundBy: 0)
        name.tap()
        name.typeText("Friend One")
        let email = app.textFields.element(boundBy: 1)
        email.tap()
        email.typeText("friend@example.com")
        for (menu, option) in [("Month", "January"), ("Day", "1"), ("Year", "2020")] {
            app.buttons[menu].tap()
            let choice = app.buttons[option].firstMatch
            XCTAssertTrue(choice.waitForExistence(timeout: 3), "no \(option)")
            choice.tap()
        }
        app.buttons["Next"].tap()
        XCTAssertTrue(text(app, "Choose your username").waitForExistence(timeout: 5))
        let username = app.textFields.element(boundBy: 0)
        username.tap()
        username.typeText("friendone")
        let next = app.buttons["Next"]
        let enabled = NSPredicate(format: "isEnabled == true")
        wait(for: [expectation(for: enabled, evaluatedWith: next)], timeout: 8)
        next.tap()
        XCTAssertTrue(text(app, "You'll need a password").waitForExistence(timeout: 5))
    }

    private var signUpRoutes: [[String: Any]] {
        [route("/invites/abcd1234", ["inviter": ["userId": "u_42", "firstName": "Meher", "name": "Meher Kulkarni", "handle": "meher", "avatarUrl": NSNull()]]),
         route("/invites/wrongcode", ["statusCode": 404, "code": "NotFound", "error": "Not Found", "message": "invite code not found"], status: 404),
         route("/auth/username-available", ["available": true, "reason": NSNull()]),
         route("/follows/u_42", ["isFollowing": true, "pending": false, "followers": 1], method: "POST"),
         route("/auth/signup", ["pending": true, "email": "friend@example.com", "expiresAt": 1893456000000], method: "POST"),
         route("/auth/email-verify/confirm",
               ["ok": true, "token": "uitest-token",
                "user": ["id": "uitest-friend", "name": "Friend One", "username": "friendone",
                         "email": "friend@example.com", "emailVerified": true, "isOnboarded": true,
                         "status": "active", "type": "individual", "isVerified": false, "subscriptionTier": "free"]],
               method: "POST")]
    }

    func test_23_aLinkFillsTheCodeAndAWrongCodeWaits() {
        let app = launch(signUpRoutes, signedOut: true)
        signUpToPasswordStep(app)

        XCTAssertNotNil(fieldNamed(app, holding: "abcd1234"), "the link's code should be filled in")
        shot("26-signup-code")

        app.secureTextFields.firstMatch.tap()
        app.secureTextFields.firstMatch.typeText("Str0ng!Passw0rd-xyz")

        // A wrong code: nothing is sent, and it says so under the field.
        let field = fieldNamed(app, holding: "abcd1234")!
        field.tap()
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 8) + "wrongcode")
        visibleButton(app, "Create account").tap()
        XCTAssertTrue(text(app, "This invite code isn't valid.").waitForExistence(timeout: 8), "no error for a wrong code")
        XCTAssertTrue(text(app, "You'll need a password").exists, "sign-up should wait")
        shot("27-signup-wrong-code")

        // Fixed: it goes through, to the emailed code.
        let again = fieldNamed(app, holding: "wrongcode")!
        again.tap()
        again.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 9) + "abcd1234")
        XCTAssertFalse(text(app, "This invite code isn't valid.").exists, "the error should clear on editing")
        visibleButton(app, "Create account").tap()
        XCTAssertTrue(text(app, "Verify your email").waitForExistence(timeout: 8), "a valid code should sign up")
        shot("28-signup-verify")

        // The emailed code: the account exists now, and the first screen shows who invited them, once.
        app.textFields.firstMatch.typeText("000000")
        let popUp = text(app, "Meher invited you to Lokips")
        XCTAssertTrue(popUp.waitForExistence(timeout: 15), "no \"invited you\" pop-up after signing up with a code")
        shot("31-signup-invited")
        app.buttons["Follow Meher"].tap()
        XCTAssertTrue(popUp.waitForNonExistence(timeout: 5))
        XCTAssertTrue(app.buttons["lower-nav-home"].waitForExistence(timeout: 5), "the app should carry on underneath")
    }

    /// The field is optional: an empty one signs up too.
    func test_24_noCodeStillSignsUp() {
        var routes = signUpRoutes
        routes.removeAll { ($0["path"] as? String)?.hasPrefix("/invites") == true }
        let app = launch(routes, signedOut: true)
        signUpToPasswordStep(app, viaLink: false)
        XCTAssertNil(fieldNamed(app, holding: "abcd1234"), "the field should start empty")
        app.secureTextFields.firstMatch.tap()
        app.secureTextFields.firstMatch.typeText("Str0ng!Passw0rd-xyz")
        visibleButton(app, "Create account").tap()
        XCTAssertTrue(text(app, "Verify your email").waitForExistence(timeout: 8), "no code should still sign up")
    }

    /// A link that arrives while sign-up is already open, on a step before the code field exists.
    func test_27_aLinkDuringSignUpIsNotLost() {
        let app = launch(signUpRoutes, signedOut: true)
        XCTAssertTrue(app.buttons["Create account"].waitForExistence(timeout: 30), "no landing page")
        answerNotificationPrompt(within: 2)
        app.buttons["Create account"].tap()
        XCTAssertTrue(text(app, "Create your account").waitForExistence(timeout: 10))
        app.open(URL(string: "lokips://invite/abcd1234")!)
        sleep(1)
        let name = app.textFields.element(boundBy: 0)
        name.tap()
        name.typeText("Friend One")
        let email = app.textFields.element(boundBy: 1)
        email.tap()
        email.typeText("friend@example.com")
        for (menu, option) in [("Month", "January"), ("Day", "1"), ("Year", "2020")] {
            app.buttons[menu].tap()
            let choice = app.buttons[option].firstMatch
            XCTAssertTrue(choice.waitForExistence(timeout: 3), "no \(option)")
            choice.tap()
        }
        app.buttons["Next"].tap()
        XCTAssertTrue(text(app, "Choose your username").waitForExistence(timeout: 5))
        let username = app.textFields.element(boundBy: 0)
        username.tap()
        username.typeText("friendone")
        let next = app.buttons["Next"]
        wait(for: [expectation(for: NSPredicate(format: "isEnabled == true"), evaluatedWith: next)], timeout: 8)
        next.tap()
        XCTAssertTrue(text(app, "You'll need a password").waitForExistence(timeout: 5))
        XCTAssertNotNil(fieldNamed(app, holding: "abcd1234"), "the link's code was lost")
    }

    // MARK: The flag, and the menu around the row

    /// E18: flag off, no row and nothing new from the links.
    func test_25_withTheFlagOffThereIsNoRow() {
        let app = launch([hub()], arguments: ["-refer_v1", "<false/>"])
        openDrawer(app)
        XCTAssertTrue(button(app, containing: "Developer Consult").waitForExistence(timeout: 5))
        XCTAssertFalse(button(app, containing: "Refer & User Fest").exists, "the row should be hidden")
        app.buttons["Close"].firstMatch.tapIfExists()
    }

    /// The new row pushed More down: it must stay reachable on every phone.
    func test_26_moreStillOpens() {
        let app = launch([hub()])
        openDrawer(app)
        let more = button(app, containing: "More")
        XCTAssertTrue(more.waitForExistence(timeout: 5))
        shot("29-menu-before-scrolling")
        // The list scrolls: a drag has to bring all of More into view, on any phone at any text size.
        let settings = button(app, containing: "Settings & Privacy")
        var left = 8
        repeat {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.5))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.15)))
            left -= 1
        } while (!more.exists || more.frame.maxY > settings.frame.minY + 1) && left > 0
        XCTAssertLessThanOrEqual(more.frame.maxY, settings.frame.minY + 1, "More stays cut off")
        shot("29-menu-more")
        more.tap()
        XCTAssertTrue(app.buttons["Help Centre"].waitForExistence(timeout: 5), "More didn't open")
        shot("30-menu-more-open")
    }

    /// This follow counts toward the inviter's gift, so a failure must not look like success.
    func test_28_aFailedFollowKeepsThePopUpOpen() {
        let app = launch([inviter, route("/follows/u_42", ["message": "boom"], method: "POST", status: 500)],
                         arguments: ["-refer.showInvitedBy", "abcd1234"])
        let follow = app.buttons["Follow Meher"]
        XCTAssertTrue(follow.waitForExistence(timeout: 40), "no Follow button")
        answerNotificationPrompt(within: 2)
        follow.tap()
        XCTAssertTrue(text(app, "Couldn't follow Meher. Try again.").waitForExistence(timeout: 5), "no word of the failure")
        XCTAssertTrue(follow.isEnabled, "they should be able to try again")
        shot("32-follow-failed")
    }

    /// A pasted link is what a friend will really have, and it must count as the code.
    func test_29_aPastedLinkWorksAsTheCode() {
        let app = launch(signUpRoutes, signedOut: true)
        signUpToPasswordStep(app, viaLink: false)
        app.secureTextFields.firstMatch.tap()
        app.secureTextFields.firstMatch.typeText("Str0ng!Passw0rd-xyz")
        let field = app.textFields.firstMatch
        field.tap()
        field.typeText("lokips.com/invite/ABCD1234")
        visibleButton(app, "Create account").tap()
        XCTAssertTrue(text(app, "Verify your email").waitForExistence(timeout: 8), "a pasted link should work")
    }

    /// A link with the login sheet up: it has to go before sign-up can open.
    func test_30_aLinkOverTheLoginSheetStillOpensSignUp() {
        let app = launch(signUpRoutes, signedOut: true)
        XCTAssertTrue(app.buttons["Create account"].waitForExistence(timeout: 30), "no landing page")
        answerNotificationPrompt(within: 2)
        app.buttons["Sign in"].firstMatch.tap()
        sleep(1)
        app.open(URL(string: "lokips://invite/abcd1234")!)
        XCTAssertTrue(text(app, "Create your account").waitForExistence(timeout: 10), "sign-up didn't open over login")
        shot("33-signup-over-login")
    }

    /// The code no longer resolves: no pop-up, nothing in the way.
    func test_22_aDeadCodeShowsNoPopUp() {
        let app = launch([route("/invites/abcd1234", ["statusCode": 404, "code": "NotFound", "error": "Not Found", "message": "invite code not found"], status: 404)],
                         arguments: ["-refer.showInvitedBy", "abcd1234"])
        XCTAssertTrue(app.buttons["lower-nav-home"].waitForExistence(timeout: 40))
        answerNotificationPrompt(within: 4)
        XCTAssertFalse(text(app, "invited you to Lokips").exists)
        XCTAssertTrue(app.buttons["lower-nav-home"].isHittable)
    }
}
