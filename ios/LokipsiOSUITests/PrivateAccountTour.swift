import XCTest

/// Private accounts v2 (`docs/private-accounts-ios.md`, Part E), against a
/// stub of a server with `private_account_v2` on. No server sends the new
/// fields yet, so `-LokipsUITestRoutes` (debug builds only) answers the
/// calls from the fixtures below. The session is the Settings tour's stub;
/// nothing here is a real account.
///
/// The viewer is S: signed in, not following @quotes (P, private).
/// Screenshots go to $SHOT_DIR (export `TEST_RUNNER_SHOT_DIR=`).
@MainActor
final class PrivateAccountTour: XCTestCase {

    private var shotDir: String? { ProcessInfo.processInfo.environment["SHOT_DIR"] }

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: "\(dir)/private-\(name).png"))
    }

    // MARK: Fixtures

    private let stubUser = """
    {"id":"uitest-user","name":"UI Test","username":"uitest",
     "email":"uitest@example.invalid","emailVerified":true,
     "isOnboarded":true,"status":"active","type":"individual",
     "isVerified":false,"subscriptionTier":"free"}
    """

    /// P as a server with the flag on sends it to S (C2).
    private let quotes: [String: Any] = [
        "id": "uitest-p", "username": "quotes", "name": "Quotes", "bio": "A private test account.",
        "isPrivate": true, "isFollowing": false, "isFollowRequested": false, "followsYou": false,
        "followers": 12, "following": 3, "createdAt": 1_767_225_600_000,
        "viewerCanMessage": false, "messageBlockReason": "private", "viewerCanSeeFollowLists": false,
    ]

    private let post: [String: Any] = [
        "id": "uitest-post", "userId": "uitest-p", "authorName": "Quotes", "authorHandle": "quotes",
        "content": "A post from a private account, open to everyone.",
        "media": ["https://stub.invalid/photo.jpg"], "mediaType": "image", "hashtags": [],
        "replySettings": ["permission": "everyone", "canChange": false],
        "timestamp": "1h", "createdAt": 1_767_225_600_000, "likes": 0, "reposts": 0, "comments": 0,
    ]

    /// A row loaded before its owner changed a setting: not dimmed, so only
    /// the server can refuse it (E9).
    private let recipients: [[String: Any]] = [
        ["id": "uitest-p", "name": "Quotes", "username": "quotes",
         "isPrivate": true, "viewerCanMessage": false, "messageBlockReason": "private"],
        ["id": "uitest-n", "name": "Nobody", "username": "nobody",
         "isPrivate": false, "viewerCanMessage": false, "messageBlockReason": "settings"],
        ["id": "uitest-o", "name": "Open Person", "username": "openperson"],
    ]

    /// An account whose profile says nothing new, so its list opens the old
    /// way, and the server then refuses the list itself (E11).
    private let listGuard: [String: Any] = [
        "id": "uitest-l", "username": "listguard", "name": "List Guard", "isPrivate": false,
        "followers": 4, "following": 2, "createdAt": 1_767_225_600_000,
    ]

    /// What today's server sends a non-follower of a private account: the
    /// locked stub, with none of the new fields (E1).
    private let oldStub: [String: Any] = [
        "id": "uitest-old", "username": "oldprivate", "name": "Old Private",
        "isPrivate": true, "isLocked": true, "isFollowing": false, "isFollowRequested": false,
        "followsYou": false,
    ]

    /// The viewer's own profile: private, with the new fields (E4).
    private let me: [String: Any] = [
        "id": "uitest-user", "username": "uitest", "name": "UI Test", "isPrivate": true,
        "followers": 1, "following": 1, "createdAt": 1_767_225_600_000,
        "viewerCanMessage": false, "viewerCanSeeFollowLists": true,
    ]

    private func routes(_ extra: [[String: Any]]) -> String {
        let list: [[String: Any]] = extra + [
            ["method": "GET", "path": "/users/oldprivate", "status": 200,
             "body": ["user": oldStub, "isLocked": true]],
            ["method": "GET", "path": "/users/quotes", "status": 200, "body": ["user": quotes]],
            ["method": "GET", "path": "/posts/by-user/uitest-p", "status": 200, "body": ["posts": [post]]],
            ["method": "GET", "path": "/posts/reposts-by-user/uitest-p", "status": 200, "body": ["posts": []]],
            ["method": "GET", "path": "/share-recipients", "status": 200, "body": ["recipients": recipients]],
            ["method": "GET", "path": "/users/search", "status": 200, "body": ["users": [quotes]]],
            ["method": "POST", "path": "/conversations", "status": 403, "body": [
                "statusCode": 403, "error": "Forbidden", "code": "recipient_private",
                "message": "@openperson only accepts messages from approved followers.",
            ]],
            ["method": "GET", "path": "/users/listguard", "status": 200, "body": ["user": listGuard]],
            ["method": "GET", "path": "/users/uitest-l/followers", "status": 403, "body": [
                "statusCode": 403, "error": "Forbidden", "code": "lists_private", "message": "This list is private.",
            ]],
            ["method": "GET", "path": "/users/uitest-l/following", "status": 403, "body": [
                "statusCode": 403, "error": "Forbidden", "code": "lists_private", "message": "This list is private.",
            ]],
        ]
        let data = try! JSONSerialization.data(withJSONObject: list)
        return String(decoding: data, as: UTF8.self)
    }

    /// `extraRoutes` come first, so they win over the shared ones.
    private func launchedApp(settings: String? = nil, extraRoutes: [[String: Any]] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-LokipsUITestSettings", "-LokipsUITestRoutes"]
        // The app's own theme setting, for the dark-mode pass (E22):
        // export TEST_RUNNER_PRIVATE_TOUR_THEME=dark.
        if let theme = ProcessInfo.processInfo.environment["PRIVATE_TOUR_THEME"] {
            app.launchArguments += ["-lokips_theme", theme]
        }
        // Text size for the accessibility pass (E21), e.g.
        // export TEST_RUNNER_PRIVATE_TOUR_TEXT_SIZE=UICTContentSizeCategoryAccessibilityXXXL.
        if let size = ProcessInfo.processInfo.environment["PRIVATE_TOUR_TEXT_SIZE"] {
            app.launchArguments += ["-UIPreferredContentSizeCategoryName", size]
        }
        var env = ["LOKIPS_UITEST_USER_JSON": stubUser, "LOKIPS_UITEST_ROUTES_JSON": routes(extraRoutes)]
        if let settings { env["LOKIPS_UITEST_SETTINGS_JSON"] = settings }
        app.launchEnvironment = env
        app.launch()
        XCTAssertTrue(app.buttons["lower-nav-home"].waitForExistence(timeout: 40),
                      "the app didn't reach a signed-in screen")
        dismissSystemAlerts()
        return app
    }

    private func dismissSystemAlerts() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for label in ["Don't Allow", "Allow"] {
            let button = springboard.alerts.buttons[label]
            if button.waitForExistence(timeout: 3) { button.tap(); return }
        }
    }

    private func openProfile(_ handle: String, in app: XCUIApplication) {
        app.open(URL(string: "https://lokips.com/@\(handle)")!)
        XCTAssertTrue(app.staticTexts["@\(handle)"].waitForExistence(timeout: 15), "@\(handle)'s profile didn't open")
    }

    private func any(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any)[id]
    }

    private func count(_ label: String, in app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }

    /// The Can't message alert: its title and text, then OK.
    private func expectAlert(_ title: String, _ message: String, in app: XCUIApplication, shot name: String) {
        let alert = app.alerts[title]
        XCTAssertTrue(alert.waitForExistence(timeout: 10), "no \"\(title)\" alert")
        XCTAssertTrue(alert.staticTexts[message].exists, "the alert doesn't say \"\(message)\"")
        shot(name)
        alert.buttons["OK"].tap()
        XCTAssertFalse(alert.waitForExistence(timeout: 2))
    }

    // MARK: E2: S opens P's profile

    func test_aNonFollowerSeesThePostsButNotTheListsOrTheEnvelope() {
        let app = launchedApp()
        openProfile("quotes", in: app)

        let lock = any(app, "profile-private-lock")
        XCTAssertTrue(lock.exists, "no lock after the handle")
        XCTAssertEqual(lock.label, "Private account")
        XCTAssertTrue(app.staticTexts["A private test account."].exists, "the bio is missing")
        XCTAssertTrue(app.staticTexts["A post from a private account, open to everyone."].waitForExistence(timeout: 10),
                      "the post didn't show")
        XCTAssertFalse(app.staticTexts["This account is private"].exists, "the private card is still there")
        XCTAssertFalse(any(app, "profile-message").exists, "the envelope shows for someone who can't message")
        XCTAssertTrue(app.buttons["Follow"].exists, "Follow is missing")
        shot("01-profile")

        count("Followers", in: app).tap()
        XCTAssertTrue(app.staticTexts["Followers are private"].waitForExistence(timeout: 5), "no locked sheet")
        XCTAssertTrue(app.staticTexts["Only @quotes and their approved followers can see who follows them."].exists
                      || any(app, "private-list-message").label.contains("can see who follows them"))
        shot("02-followers-sheet")
        XCTAssertTrue(app.buttons["private-list-ok"].isHittable, "OK is out of reach")
        app.buttons["private-list-ok"].tap()
        XCTAssertFalse(app.staticTexts["Followers are private"].waitForExistence(timeout: 2), "OK didn't close it")
        XCTAssertTrue(app.staticTexts["@quotes"].exists, "the sheet pushed a screen instead")

        count("Following", in: app).tap()
        XCTAssertTrue(app.staticTexts["Following is private"].waitForExistence(timeout: 5))
        shot("03-following-sheet")
        XCTAssertTrue(app.buttons["private-list-ok"].isHittable, "OK is out of reach")
        app.buttons["private-list-ok"].tap()
        XCTAssertFalse(app.staticTexts["Following is private"].waitForExistence(timeout: 2))

        for tab in ["Projects", "Reposts"] {
            app.buttons[tab].firstMatch.tap()
            XCTAssertFalse(app.staticTexts["This account is private"].waitForExistence(timeout: 2),
                           "the private card is on \(tab)")
        }
        XCTAssertTrue(app.staticTexts["No reposts yet."].waitForExistence(timeout: 5), "Reposts didn't load")
    }

    // MARK: E4: P on their own profile

    func test_theOwnerSeesTheLockAndTheirLists() {
        let app = launchedApp(extraRoutes: [
            ["method": "GET", "path": "/users/uitest", "status": 200, "body": ["user": me]],
            ["method": "GET", "path": "/users/uitest-user/followers", "status": 200, "body": ["users": []]],
            ["method": "GET", "path": "/users/uitest-user/following", "status": 200, "body": ["users": []]],
        ])
        openProfile("uitest", in: app)
        XCTAssertTrue(any(app, "profile-private-lock").exists, "no lock on the owner's own profile")
        shot("16-own-profile")
        count("Followers", in: app).tap()
        XCTAssertFalse(app.buttons["private-list-ok"].waitForExistence(timeout: 2), "the owner got the locked sheet")
        XCTAssertTrue(app.staticTexts["No followers"].waitForExistence(timeout: 10), "the owner's list didn't open")
    }

    // MARK: E9: a refusal inside a chat leaves no failed bubble

    func test_aRefusedMessageInAChatLeavesNoBubble() {
        let conversation = "uitest-conv"
        let app = launchedApp(extraRoutes: [
            ["method": "POST", "path": "/conversations", "status": 200,
             "body": ["conversationId": conversation, "created": true]],
            ["method": "GET", "path": "/conversations/\(conversation)/messages", "status": 200, "body": [
                "messages": [], "nextCursor": NSNull(),
                "participants": [["id": "uitest-o", "name": "Open Person", "username": "openperson"],
                                 ["id": "uitest-user", "name": "UI Test", "username": "uitest"]],
            ]],
            ["method": "POST", "path": "/conversations/\(conversation)/messages", "status": 403, "body": [
                "statusCode": 403, "error": "Forbidden", "code": "request_pending",
                "message": "@openperson hasn't accepted your message request yet.",
            ]],
        ])
        app.buttons["lower-nav-messages"].tap()
        let compose = app.navigationBars.buttons["Compose"]
        XCTAssertTrue(compose.waitForExistence(timeout: 10))
        compose.tap()
        let row = app.buttons["new-message-row-openperson"]
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.tap()

        let field = any(app, "composer-field")
        XCTAssertTrue(field.waitForExistence(timeout: 15), "the chat didn't open")
        field.tap()
        field.typeText("Hello there")
        any(app, "composer-send").tap()
        expectAlert("Can't send yet", "@openperson hasn't accepted your message request yet.",
                    in: app, shot: "17-chat-refused")
        XCTAssertFalse(any(app, "message-retry").exists, "a failed bubble was left behind")
        XCTAssertFalse(app.staticTexts["Hello there"].exists, "the refused message is still in the chat")
        shot("18-chat-after-refusal")
    }

    // MARK: E8, E9: Send to

    func test_sendToDimsWhoCantBeMessagedAndShowsTheServersRefusal() {
        let app = launchedApp()
        openProfile("quotes", in: app)
        let share = app.buttons["post-share"].firstMatch
        XCTAssertTrue(share.waitForExistence(timeout: 10), "no share button on the post")
        share.tap()

        let quotesRow = app.buttons["send-row-quotes"]
        XCTAssertTrue(quotesRow.waitForExistence(timeout: 10), "@quotes isn't in Send to")
        XCTAssertTrue(quotesRow.label.contains("Private account"), "the row says \(quotesRow.label)")
        XCTAssertTrue(app.buttons["send-row-nobody"].label.contains("Not accepting messages"))
        shot("04-send-to")
        quotesRow.tap()
        expectAlert("Can't message @quotes", "@quotes only accepts messages from approved followers.",
                    in: app, shot: "05-send-to-alert")
        XCTAssertEqual(quotesRow.value as? String, "Not selected", "a dimmed row was picked")

        app.buttons["send-row-nobody"].tap()
        expectAlert("Can't message @nobody", "@nobody isn't accepting messages from you.",
                    in: app, shot: "06-send-to-settings-alert")

        app.buttons["send-row-openperson"].tap()
        app.buttons["send-submit"].tap()
        expectAlert("Can't message @openperson", "@openperson only accepts messages from approved followers.",
                    in: app, shot: "07-send-to-refused")
        let refused = app.buttons["send-row-openperson"]
        XCTAssertEqual(refused.value as? String, "Not selected", "the refused person is still picked")
        XCTAssertTrue(refused.label.contains("Private account"), "the refused row isn't dimmed: \(refused.label)")
        XCTAssertFalse(app.staticTexts["send-error"].exists, "a failure line was left behind")
        refused.tap()
        expectAlert("Can't message @openperson", "@openperson only accepts messages from approved followers.",
                    in: app, shot: "07b-send-to-refused-again")
    }

    // MARK: E7, E9, E15: New message

    func test_newMessageDimsWhoCantBeMessagedAndShowsTheServersRefusal() {
        let app = launchedApp()
        app.buttons["lower-nav-messages"].tap()
        let compose = app.navigationBars.buttons["Compose"]
        XCTAssertTrue(compose.waitForExistence(timeout: 10), "no compose button")
        compose.tap()

        let quotesRow = app.buttons["new-message-row-quotes"]
        XCTAssertTrue(quotesRow.waitForExistence(timeout: 10), "@quotes isn't offered")
        XCTAssertTrue(quotesRow.label.contains("Private account"), "the row says \(quotesRow.label)")
        XCTAssertTrue(app.buttons["new-message-row-nobody"].label.contains("Not accepting messages"))
        shot("08-new-message")
        quotesRow.tap()
        expectAlert("Can't message @quotes", "@quotes only accepts messages from approved followers.",
                    in: app, shot: "09-new-message-alert")
        XCTAssertTrue(app.navigationBars["New message"].exists, "a chat opened")

        app.buttons["new-message-row-openperson"].tap()
        expectAlert("Can't message @openperson", "@openperson only accepts messages from approved followers.",
                    in: app, shot: "10-new-message-refused")
        XCTAssertTrue(app.navigationBars["New message"].exists, "a chat opened")

        let search = app.textFields["Search people..."]
        search.tap()
        search.typeText("quotes")
        let result = app.buttons["new-message-row-quotes"]
        XCTAssertTrue(result.waitForExistence(timeout: 10))
        XCTAssertTrue(result.label.contains("Private account"))
        result.tap()
        expectAlert("Can't message @quotes", "@quotes only accepts messages from approved followers.",
                    in: app, shot: "11-new-message-search-alert")
    }

    // MARK: E11: a list the server refuses

    func test_aRefusedListShowsTheLockedScreen() {
        let app = launchedApp()
        openProfile("listguard", in: app)
        XCTAssertFalse(any(app, "profile-private-lock").exists, "a public account shows a lock")
        XCTAssertTrue(any(app, "profile-message").exists, "an old-style profile lost its envelope")
        count("Followers", in: app).tap()
        XCTAssertTrue(app.staticTexts["Followers are private"].waitForExistence(timeout: 10),
                      "the refused list didn't show the locked screen")
        XCTAssertFalse(app.buttons["private-list-ok"].exists, "the screen has an OK button")
        shot("12-locked-list-screen")
        count("Following", in: app).tap()
        XCTAssertTrue(app.staticTexts["Following is private"].waitForExistence(timeout: 5))
    }

    // MARK: E1: an old server keeps today's profile

    func test_anOldServerKeepsTodaysPrivateCard() {
        let app = launchedApp()
        openProfile("oldprivate", in: app)
        XCTAssertTrue(app.staticTexts["This account is private"].waitForExistence(timeout: 10),
                      "the old private card is gone before the server changed")
        XCTAssertTrue(app.staticTexts["Follow @oldprivate to see their posts."].exists)
        XCTAssertTrue(any(app, "profile-message").exists, "the envelope went before the server changed")
        XCTAssertTrue(any(app, "profile-private-lock").exists, "no lock after the handle")
        shot("14-old-server-profile")

        count("Followers", in: app).tap()
        XCTAssertFalse(app.buttons["private-list-ok"].waitForExistence(timeout: 2),
                       "the count opened the new sheet on an old server")
        XCTAssertTrue(app.staticTexts["Follow @oldprivate to see their followers and following."]
                        .waitForExistence(timeout: 10), "the list screen lost its old card")
    }

    // MARK: E19: the settings text

    private var settingsAnswer: String {
        """
        {"values":{"privacy.private_account":true,"messages.who":"everyone"},
         "supported":["privacy.private_account","messages.who","drops.audience","mentions.who",
                      "messages.media_from_non_followers","checkup"],
         "summaries":{"account_status":"good"},"timeZone":"Asia/Kolkata"}
        """
    }

    func test_theNewSettingsText() throws {
        let app = launchedApp(settings: settingsAnswer)
        app.buttons["lower-nav-home"].tap()
        let settings = app.buttons["Settings & Privacy"].firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 10))
        settings.tap()

        let privacy = app.buttons.matching(NSPredicate(format: "label == %@ OR label BEGINSWITH %@", "Privacy", "Privacy, ")).firstMatch
        XCTAssertTrue(privacy.waitForExistence(timeout: 15), "no Privacy row")
        privacy.tap()
        let subtitle = "Your profile, posts and reposts stay public. Only approved followers can message you, see your drops, and see who follows you and who you follow. New follows become requests."
        let row = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", subtitle)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10), "the Private account switch doesn't show the new description")
        shot("13-settings-private-account")
    }

    func test_thePrivacyCheckupsFirstStep() {
        let app = launchedApp(settings: settingsAnswer)
        app.buttons["lower-nav-home"].tap()
        let settings = app.buttons["Settings & Privacy"].firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 10))
        settings.tap()

        let checkup = app.buttons.matching(NSPredicate(format: "label == %@ OR label BEGINSWITH %@",
                                                       "Privacy Checkup", "Privacy Checkup, ")).firstMatch
        var swipes = 0
        while !(checkup.exists && checkup.isHittable) && swipes < 8 {
            app.swipeUp()
            swipes += 1
        }
        XCTAssertTrue(checkup.exists, "no Privacy Checkup row")
        checkup.tap()
        XCTAssertTrue(app.staticTexts["Who can reach you"].waitForExistence(timeout: 10), "step 1's title")
        XCTAssertTrue(app.staticTexts["Choose who can message you and see your drops and lists."].exists,
                      "step 1's description")
        XCTAssertFalse(app.staticTexts["Who sees your posts and drops"].exists)
        shot("15-checkup-step-1")
    }
}
