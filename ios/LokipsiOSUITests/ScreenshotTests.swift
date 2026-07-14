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

        app.buttons["Next"].firstMatch.tap(); _ = app.buttons["revealPassword"].waitForExistence(timeout: 4); app.buttons["revealPassword"].tap()   // SecureField → TextField
        let pwd = app.textFields.allElementsBoundByIndex.last
        pwd?.tap(); pwd?.typeText("Lokips@2026")

        app.buttons["Log in"].firstMatch.tap()

        // Success → reaches the feed (the app hides the tab bar, so the drawer
        // hamburger is the "logged-in" signal). Only possible if the token persisted.
        XCTAssertTrue(app.buttons["line.3.horizontal"].waitForExistence(timeout: 25),
                      "login should reach the feed — token must persist after sign-in")
        sleep(2)
        snap("12-logged-in")
    }

    /// Captures the restyled feed surfaces: feed → post detail → compose.
    func test_captureFeedSurfaces() {
        dismissSystemDialogs()
        if app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) {
            app.buttons["Sign in"].tap()
            let user = app.textFields["Email, or username"]
            guard user.waitForExistence(timeout: 5) else { return }
            user.tap(); user.typeText("qa_reviewer")
            app.buttons["Next"].firstMatch.tap(); _ = app.buttons["revealPassword"].waitForExistence(timeout: 4); app.buttons["revealPassword"].tap()
            let pwd = app.textFields.allElementsBoundByIndex.last
            pwd?.tap(); pwd?.typeText("Lokips@2026")
            app.buttons["Log in"].firstMatch.tap()
        }
        guard app.tabBars.firstMatch.waitForExistence(timeout: 25) else { return }
        sleep(4)                       // let the feed load
        dismissSystemDialogs()
        snap("20-feed")

        // Open a post's detail (tap the card body region, avoiding buttons).
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.55, dy: 0.34)).tap()
        sleep(3)
        snap("21-detail")

        // Back → compose.
        if app.navigationBars.buttons.firstMatch.exists { app.navigationBars.buttons.firstMatch.tap(); sleep(1) }
        let compose = app.buttons["square.and.pencil"]
        if compose.waitForExistence(timeout: 3) { compose.tap() }
        else if app.navigationBars.buttons.count > 1 { app.navigationBars.buttons.element(boundBy: 1).tap() }
        sleep(2)
        snap("22-compose")
    }

    /// Captures the new shell: feed (web header, no tab bar) + the nav drawer.
    func test_captureShell() {
        dismissSystemDialogs()
        if app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) {
            app.buttons["Sign in"].tap()
            let user = app.textFields["Email, or username"]
            guard user.waitForExistence(timeout: 5) else { return }
            user.tap(); user.typeText("qa_reviewer")
            app.buttons["Next"].firstMatch.tap(); _ = app.buttons["revealPassword"].waitForExistence(timeout: 4); app.buttons["revealPassword"].tap()
            let pwd = app.textFields.allElementsBoundByIndex.last
            pwd?.tap(); pwd?.typeText("Lokips@2026")
            app.buttons["Log in"].firstMatch.tap()
        }
        sleep(5); dismissSystemDialogs()
        snap("31-home-shell")

        // Open the drawer via the hamburger (leading nav button).
        let hamburger = app.buttons["line.3.horizontal"]
        if hamburger.waitForExistence(timeout: 3) { hamburger.tap() }
        else { app.navigationBars.buttons.firstMatch.tap() }
        sleep(2)
        snap("30-drawer")
    }

    /// Captures Batch 3 screens reached via the nav drawer.
    func test_captureBatch3() {
        dismissSystemDialogs()
        if app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) {
            app.buttons["Sign in"].tap()
            let user = app.textFields["Email, or username"]
            guard user.waitForExistence(timeout: 5) else { return }
            user.tap(); user.typeText("qa_reviewer")
            app.buttons["Next"].firstMatch.tap(); _ = app.buttons["revealPassword"].waitForExistence(timeout: 4); app.buttons["revealPassword"].tap()
            let pwd = app.textFields.allElementsBoundByIndex.last
            pwd?.tap(); pwd?.typeText("Lokips@2026")
            app.buttons["Log in"].firstMatch.tap()
        }
        sleep(5); dismissSystemDialogs()

        func openDrawer() {
            if app.buttons["line.3.horizontal"].exists {
                app.buttons["line.3.horizontal"].tap()
            } else {
                let s = app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.5))
                let e = app.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.5))
                s.press(forDuration: 0.05, thenDragTo: e)
            }
            sleep(1)
        }

        openDrawer()
        if app.buttons["Profile"].waitForExistence(timeout: 3) { app.buttons["Profile"].tap() }
        sleep(3); snap("40-profile")

        openDrawer()
        if app.buttons["Notifications"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Notifications"].firstMatch.tap() }
        sleep(2); snap("42-notifications")

        openDrawer()
        if app.buttons["Messages"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Messages"].firstMatch.tap() }
        sleep(2); snap("41-messages")
    }

    /// Verifies the Web Network inline toggle + captures Batch 4 screens.
    func test_captureBatch4() {
        dismissSystemDialogs()
        if app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) {
            app.buttons["Sign in"].tap()
            let user = app.textFields["Email, or username"]
            guard user.waitForExistence(timeout: 5) else { return }
            user.tap(); user.typeText("qa_reviewer")
            app.buttons["Next"].firstMatch.tap(); _ = app.buttons["revealPassword"].waitForExistence(timeout: 4); app.buttons["revealPassword"].tap()
            let pwd = app.textFields.allElementsBoundByIndex.last
            pwd?.tap(); pwd?.typeText("Lokips@2026")
            app.buttons["Log in"].firstMatch.tap()
        }
        sleep(5); dismissSystemDialogs()

        // Web Network — inline toggle (NO back button should appear).
        if app.buttons["Web Network"].firstMatch.waitForExistence(timeout: 4) {
            app.buttons["Web Network"].firstMatch.tap(); sleep(3); snap("50-webnetwork")
            app.buttons["Social"].tap(); sleep(1)   // back to feed inline
        }

        func openDrawer() {
            if app.buttons["line.3.horizontal"].exists { app.buttons["line.3.horizontal"].tap() }
            else {
                let s = app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.5))
                let e = app.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.5))
                s.press(forDuration: 0.05, thenDragTo: e)
            }
            sleep(1)
        }

        openDrawer()
        if app.buttons["Executive Room"].waitForExistence(timeout: 3) { app.buttons["Executive Room"].tap() }
        sleep(3); snap("51-premium")

        openDrawer()
        if app.buttons["Settings & Privacy"].waitForExistence(timeout: 3) { app.buttons["Settings & Privacy"].tap() }
        sleep(2); snap("52-settings")
    }

    /// Captures the screens flagged in the bug report (spacing + nav issues).
    func test_captureReportedIssues() {
        dismissSystemDialogs()
        if app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) {
            app.buttons["Sign in"].tap()
            let user = app.textFields["Email, or username"]
            guard user.waitForExistence(timeout: 5) else { return }
            user.tap(); user.typeText("qa_reviewer")
            app.buttons["Next"].firstMatch.tap(); _ = app.buttons["revealPassword"].waitForExistence(timeout: 4); app.buttons["revealPassword"].tap()
            let pwd = app.textFields.allElementsBoundByIndex.last
            pwd?.tap(); pwd?.typeText("Lokips@2026")
            app.buttons["Log in"].firstMatch.tap()
        }
        // Tab bar is hidden in this app — wait for a feed element instead.
        _ = app.buttons["Web Network"].waitForExistence(timeout: 25)
        _ = app.buttons["line.3.horizontal"].waitForExistence(timeout: 5)
        sleep(4); dismissSystemDialogs()
        snap("59-feed-start")

        func openDrawer() {
            if app.buttons["line.3.horizontal"].exists { app.buttons["line.3.horizontal"].tap() }
            else {
                let s = app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.5))
                let e = app.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.5))
                s.press(forDuration: 0.05, thenDragTo: e)
            }
            sleep(1)
        }

        // Web Network (issue 1)
        if app.buttons["Web Network"].firstMatch.waitForExistence(timeout: 4) {
            app.buttons["Web Network"].firstMatch.tap(); sleep(3); snap("60-webnetwork")
            if app.buttons["Social"].exists { app.buttons["Social"].tap(); sleep(1) }
        }

        // Saved (issue 5)
        openDrawer()
        if app.buttons["Saved"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Saved"].firstMatch.tap() }
        sleep(2); snap("61-saved")
        // Back behaviour (issue 8): where does back land?
        if app.navigationBars.buttons.firstMatch.exists { app.navigationBars.buttons.firstMatch.tap(); sleep(2); snap("62-after-back-from-saved") }

        // Finance Office (issue 7)
        openDrawer()
        if app.buttons["Finance Office"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Finance Office"].firstMatch.tap() }
        sleep(2); snap("63-finance")

        // Notifications (issue 6)
        openDrawer()
        if app.buttons["Notifications"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Notifications"].firstMatch.tap() }
        sleep(2); snap("64-notifications")

        // New Message (issue 3)
        openDrawer()
        if app.buttons["Messages"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Messages"].firstMatch.tap() }
        sleep(2)
        if app.buttons["square.and.pencil"].waitForExistence(timeout: 3) { app.buttons["square.and.pencil"].tap() }
        else if app.navigationBars.buttons.element(boundBy: 1).exists { app.navigationBars.buttons.element(boundBy: 1).tap() }
        sleep(2); snap("65-new-message")
    }

    /// Captures the typewriter Web Network search + the Videos reel (Follow + player).
    func test_captureVideoAndSearch() {
        dismissSystemDialogs()
        if app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) {
            app.buttons["Sign in"].tap()
            let user = app.textFields["Email, or username"]
            guard user.waitForExistence(timeout: 5) else { return }
            user.tap(); user.typeText("qa_reviewer")
            app.buttons["Next"].firstMatch.tap(); _ = app.buttons["revealPassword"].waitForExistence(timeout: 4); app.buttons["revealPassword"].tap()
            let pwd = app.textFields.allElementsBoundByIndex.last
            pwd?.tap(); pwd?.typeText("Lokips@2026")
            app.buttons["Log in"].firstMatch.tap()
        }
        _ = app.buttons["Web Network"].firstMatch.waitForExistence(timeout: 25)
        sleep(3); dismissSystemDialogs()

        if app.buttons["Web Network"].firstMatch.waitForExistence(timeout: 4) {
            app.buttons["Web Network"].firstMatch.tap(); sleep(2); snap("80-webnet-typing-a")
            sleep(2); snap("81-webnet-typing-b")
            if app.buttons["Social"].firstMatch.exists { app.buttons["Social"].firstMatch.tap(); sleep(1) }
        }

        func openDrawer() {
            if app.buttons["line.3.horizontal"].exists { app.buttons["line.3.horizontal"].tap() }
            else {
                let s = app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.5))
                let e = app.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.5))
                s.press(forDuration: 0.05, thenDragTo: e)
            }
            sleep(1)
        }

        openDrawer()
        if app.buttons["Videos"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Videos"].firstMatch.tap() }
        sleep(4); snap("82-videos")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)).tap()
        sleep(1); snap("83-videos-paused")
    }

    /// Captures the rebuilt tabbed Settings page (Account / Privacy / Content / About).
    func test_captureSettings() {
        dismissSystemDialogs()
        if app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) {
            app.buttons["Sign in"].tap()
            let user = app.textFields["Email, or username"]
            guard user.waitForExistence(timeout: 5) else { return }
            user.tap(); user.typeText("qa_reviewer")
            app.buttons["Next"].firstMatch.tap(); _ = app.buttons["revealPassword"].waitForExistence(timeout: 4); app.buttons["revealPassword"].tap()
            let pwd = app.textFields.allElementsBoundByIndex.last
            pwd?.tap(); pwd?.typeText("Lokips@2026")
            app.buttons["Log in"].firstMatch.tap()
        }
        _ = app.buttons["line.3.horizontal"].waitForExistence(timeout: 25)
        sleep(3); dismissSystemDialogs()

        if app.buttons["line.3.horizontal"].exists { app.buttons["line.3.horizontal"].tap() }
        sleep(1)
        if app.buttons["Settings & Privacy"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Settings & Privacy"].firstMatch.tap() }
        sleep(2); snap("90-settings-account")
        if app.buttons["Privacy"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Privacy"].firstMatch.tap() }
        sleep(1); snap("91-settings-privacy")
        if app.buttons["Content"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Content"].firstMatch.tap() }
        sleep(1); snap("92-settings-content")
        // Scroll the tab bar to reach About, then capture it.
        app.swipeLeft(); sleep(1)
        if app.staticTexts["About"].firstMatch.exists { app.staticTexts["About"].firstMatch.tap(); sleep(1); snap("93-settings-about") }
    }

    /// Regression: a freshly-composed post (and video) must appear in the
    /// author's own Profile → Posts without a manual refresh.
    func test_postShowsInProfile() {
        dismissSystemDialogs()
        if app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) {
            app.buttons["Sign in"].tap()
            let user = app.textFields["Email, or username"]
            guard user.waitForExistence(timeout: 5) else { return }
            user.tap(); user.typeText("qa_reviewer")
            app.buttons["Next"].firstMatch.tap(); _ = app.buttons["revealPassword"].waitForExistence(timeout: 4); app.buttons["revealPassword"].tap()
            let pwd = app.textFields.allElementsBoundByIndex.last
            pwd?.tap(); pwd?.typeText("Lokips@2026")
            app.buttons["Log in"].firstMatch.tap()
        }
        _ = app.buttons["line.3.horizontal"].waitForExistence(timeout: 25)
        sleep(3); dismissSystemDialogs()

        let marker = "QAcheck\(Int.random(in: 100000...999999))"

        func drawerTap(_ label: String) {
            if app.buttons["line.3.horizontal"].exists { app.buttons["line.3.horizontal"].tap(); sleep(1) }
            if app.buttons[label].firstMatch.waitForExistence(timeout: 3) { app.buttons[label].firstMatch.tap() }
            sleep(2)
        }

        // 1. Prime the profile so it's loaded + kept alive (the bug's precondition).
        drawerTap("Profile")
        // 2. Back to the feed.
        drawerTap("Social")

        // 3. Compose a uniquely-identifiable post.
        let add = app.buttons["Add"].firstMatch
        if add.waitForExistence(timeout: 3) { add.tap() }
        else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.88, dy: 0.92)).tap() }
        sleep(1)
        let editor = app.textViews.firstMatch.waitForExistence(timeout: 4)
            ? app.textViews.firstMatch : app.textFields.firstMatch
        editor.tap(); editor.typeText(marker)
        if app.buttons["Post"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Post"].firstMatch.tap() }
        sleep(3)

        // 4. Return to the profile — the new post must be there.
        drawerTap("Profile")
        let found = app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", marker))
            .firstMatch.waitForExistence(timeout: 8)
        snap("96-profile-after-post")
        XCTAssertTrue(found, "New post '\(marker)' should appear in the author's profile")
    }

    /// Captures the four fixes: feed (no share count), drawer (no Finance
    /// Office), Web Network card (share button), tool detail (publisher + Try Now).
    func test_captureFixes() {
        dismissSystemDialogs()
        if app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) {
            app.buttons["Sign in"].tap()
            let user = app.textFields["Email, or username"]
            guard user.waitForExistence(timeout: 5) else { return }
            user.tap(); user.typeText("qa_reviewer")
            app.buttons["Next"].firstMatch.tap(); _ = app.buttons["revealPassword"].waitForExistence(timeout: 4); app.buttons["revealPassword"].tap()
            let pwd = app.textFields.allElementsBoundByIndex.last
            pwd?.tap(); pwd?.typeText("Lokips@2026")
            app.buttons["Log in"].firstMatch.tap()
        }
        _ = app.buttons["line.3.horizontal"].waitForExistence(timeout: 25)
        sleep(3); dismissSystemDialogs()
        snap("A0-feed-no-share-count")

        // Drawer — Finance Office should be gone.
        if app.buttons["line.3.horizontal"].exists { app.buttons["line.3.horizontal"].tap() }
        sleep(1); snap("A1-drawer-no-finance")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap(); sleep(1)

        // Web Network — card with share button.
        if app.buttons["Web Network"].firstMatch.waitForExistence(timeout: 4) {
            app.buttons["Web Network"].firstMatch.tap(); sleep(3); snap("A2-webnet-card-share")
            // First tool card → detail (publisher header + Try Now).
            let firstTool = app.staticTexts["LegalLens"].firstMatch
            if firstTool.waitForExistence(timeout: 4) { firstTool.tap() }
            else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.27, dy: 0.42)).tap() }
            sleep(3); snap("A3-tool-detail")
        }
    }

    private func loginQA() {
        dismissSystemDialogs()
        if app.staticTexts["It Starts Here"].waitForExistence(timeout: 6) {
            app.buttons["Sign in"].tap()
            let user = app.textFields["Email, or username"]
            guard user.waitForExistence(timeout: 5) else { return }
            user.tap(); user.typeText("qa_reviewer")
            app.buttons["Next"].firstMatch.tap(); _ = app.buttons["revealPassword"].waitForExistence(timeout: 4); app.buttons["revealPassword"].tap()
            let pwd = app.textFields.allElementsBoundByIndex.last
            pwd?.tap(); pwd?.typeText("Lokips@2026")
            app.buttons["Log in"].firstMatch.tap()
        }
        _ = app.buttons["line.3.horizontal"].waitForExistence(timeout: 25)
        sleep(3); dismissSystemDialogs()
    }

    /// Tool detail (header/stats/tags/cards), publish-on-web, and the More popup.
    func test_captureToolDetail2() {
        loginQA()
        if app.buttons["Web Network"].firstMatch.waitForExistence(timeout: 4) {
            app.buttons["Web Network"].firstMatch.tap(); sleep(3)
            let firstTool = app.staticTexts["LegalLens"].firstMatch
            if firstTool.waitForExistence(timeout: 4) { firstTool.tap() }
            else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.27, dy: 0.42)).tap() }
            sleep(3); snap("T0-tool-detail-top")
            app.swipeUp(); sleep(1); snap("T1-tool-detail-cards")
            app.swipeUp(); sleep(1); snap("T2-tool-detail-bottom")
            // Back to Web Network, then publish FAB → web-redirect screen.
            app.navigationBars.buttons.element(boundBy: 0).tap(); sleep(2)
            let add = app.buttons["Add"].firstMatch
            if add.waitForExistence(timeout: 3) { add.tap() }
            else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.88, dy: 0.92)).tap() }
            sleep(2); snap("T3-publish-on-web")
        }
    }

    /// Drawer "More" opens a popup menu.
    func test_captureMorePopup() {
        loginQA()
        if app.buttons["line.3.horizontal"].exists { app.buttons["line.3.horizontal"].tap() }
        sleep(1)
        if app.buttons["More"].firstMatch.waitForExistence(timeout: 3) { app.buttons["More"].firstMatch.tap() }
        sleep(1); snap("T4-more-popup")
    }

    /// Captures the tool-detail tab strip: Overview / Comments / Libraries /
    /// Collaborators.
    func test_captureToolTabs() {
        loginQA()
        dismissSystemDialogs()
        if app.buttons["Web Network"].firstMatch.waitForExistence(timeout: 15) {
            app.buttons["Web Network"].firstMatch.tap(); sleep(3)
            let firstTool = app.staticTexts["LegalLens"].firstMatch
            if firstTool.waitForExistence(timeout: 4) { firstTool.tap() }
            else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.27, dy: 0.42)).tap() }
            sleep(3)
            app.swipeUp(); app.swipeUp(); sleep(1)
            if app.buttons["Overview"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Overview"].firstMatch.tap() }
            sleep(1); snap("U0-tab-overview")
            if app.buttons["Comments"].firstMatch.exists { app.buttons["Comments"].firstMatch.tap() }
            sleep(1); snap("U1-tab-comments")
            if app.buttons["Libraries"].firstMatch.exists { app.buttons["Libraries"].firstMatch.tap() }
            sleep(1); snap("U2-tab-libraries")
            if app.buttons["Collaborators"].firstMatch.exists { app.buttons["Collaborators"].firstMatch.tap() }
            sleep(1); snap("U3-tab-collaborators")
        }
    }

    /// Captures the rebuilt auth flows from the logged-out landing:
    /// Login 2-step, Signup wizard step 1, CreateCompany wizard step 1.
    func test_captureAuthFlows() {
        dismissSystemDialogs()
        guard app.staticTexts["It Starts Here"].waitForExistence(timeout: 10) else { return }
        snap("AUTH-00-landing")

        // Login: step 1 (identifier) → Next → step 2 (password)
        app.buttons["Sign in"].firstMatch.tap(); sleep(1); snap("AUTH-01-login-step1")
        let lid = app.textFields["Email, or username"]
        if lid.waitForExistence(timeout: 4) { lid.tap(); lid.typeText("qa_reviewer") }
        if app.buttons["Next"].firstMatch.waitForExistence(timeout: 3) { app.buttons["Next"].firstMatch.tap() }
        sleep(1); snap("AUTH-02-login-step2")
        app.swipeDown(velocity: .fast); sleep(1)

        // Signup wizard — step 1 (name, email, DOB)
        if app.buttons["Create account"].firstMatch.waitForExistence(timeout: 3) {
            app.buttons["Create account"].firstMatch.tap()
        }
        sleep(1); snap("AUTH-03-signup-step1")
        app.swipeDown(velocity: .fast); sleep(1)

        // CreateCompany wizard — step 1 (basic information)
        if app.buttons["Company"].firstMatch.waitForExistence(timeout: 3) {
            app.buttons["Company"].firstMatch.tap()
        }
        sleep(1); snap("AUTH-04-company-step1")
    }

    /// Captures the batch fixes: social discover, composer toolbar, web network.
    func test_captureBatchFixes() {
        loginQA()
        sleep(1); snap("FIX-0-social-discover")
        // Composer toolbar
        let add = app.buttons["Add"].firstMatch
        if add.waitForExistence(timeout: 4) { add.tap() }
        else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.88, dy: 0.92)).tap() }
        sleep(2); snap("FIX-1-composer")
        app.swipeDown(velocity: .fast); sleep(1)
        // Web Network (search row + tool cards)
        if app.buttons["Web Network"].firstMatch.waitForExistence(timeout: 4) {
            app.buttons["Web Network"].firstMatch.tap(); sleep(3); snap("FIX-2-webnetwork")
        }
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
