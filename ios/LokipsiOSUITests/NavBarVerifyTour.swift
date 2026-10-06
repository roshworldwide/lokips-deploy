import XCTest

/// Harness tour for the lower nav bar (Home · Clips · Opinions · Messages —
/// Search is the header's magnifying glass, Profile is in the sidebar) on
/// Social, and since Blank 70 on the inbox and the Opinions home too, the
/// Clubs removal, and the Blank 70 checks (test_b70_*, which also need
/// `tools/seed_b70_tour.sh`). Needs the real backend
/// on localhost:4000, or `TEST_RUNNER_API_ORIGIN` (NODE_ENV=development, a throwaway local database) seeded
/// by `tools/seed_navbar_tour.sh`; skips when the backend isn't reachable, so it
/// is CI-safe.
/// Screenshots (and a few accessibility dumps) go to $SHOT_DIR when set —
/// export `TEST_RUNNER_SHOT_DIR=` in xcodebuild's environment (a KEY=value
/// build-setting argument does not reach the runner).
/// `TEST_RUNNER_NAVTOUR_THEME=dark` repeats the tour in dark mode;
/// `TEST_RUNNER_NAVTOUR_TEXT=xxxl` repeats it at the largest accessibility
/// text size (screenshots then carry an `xxxl-` prefix).
@MainActor
final class NavBarVerifyTour: XCTestCase {
    private let barIds = ["lower-nav-home", "lower-nav-videos", "lower-nav-opinions", "lower-nav-messages"]
    private let identifier = "navtester"
    private let password = "NavTest#2026x"
    private var app = XCUIApplication()
    private var notes: [String] = []

    private var env: [String: String] { ProcessInfo.processInfo.environment }
    /// The local backend the app under test talks to: build the app with the
    /// matching `API_BASE_URL=<origin>/api/v1` when it isn't localhost:4000.
    private var apiOrigin: String { env["API_ORIGIN"] ?? "http://localhost:4000" }
    /// Where tools/serve_clips.py serves clip1.mp4 … clip40.mp4 (`TEST_RUNNER_CLIP_BASE`).
    private var clipBase: String { env["CLIP_BASE"] ?? "http://localhost:8765" }
    private var shotDir: String? { env["SHOT_DIR"] }
    private var xxxl: Bool { env["NAVTOUR_TEXT"] == "xxxl" }
    private var prefix: String { xxxl ? "xxxl-" : "" }

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = prefix + name
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: "\(dir)/\(prefix)\(name).png"))
    }

    private func dump(_ name: String) {
        guard let dir = shotDir else { return }
        try? app.debugDescription.write(toFile: "\(dir)/\(prefix)\(name).txt", atomically: true, encoding: .utf8)
    }

    /// Free-form observations, rewritten to $SHOT_DIR/[xxxl-]notes.txt as they come.
    private func note(_ line: String) {
        notes.append(line)
        print("NAVTOUR: \(line)")
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? notes.joined(separator: "\n").write(toFile: "\(dir)/\(prefix)notes.txt", atomically: true, encoding: .utf8)
    }

    private func bar(_ id: String) -> XCUIElement { app.buttons[id].firstMatch }

    private func assertBarShown(_ context: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(bar("lower-nav-home").waitForExistence(timeout: 8), "bar missing on \(context)", file: file, line: line)
        for id in barIds {
            XCTAssertTrue(bar(id).exists && bar(id).isHittable, "\(id) not visible on \(context)", file: file, line: line)
        }
    }

    /// The bar marks the page you're on, and only that one, as selected.
    private func assertCurrent(_ id: String, on context: String, file: StaticString = #filePath, line: UInt = #line) {
        for other in barIds {
            XCTAssertEqual(bar(other).isSelected, other == id,
                           "\(other) \(other == id ? "isn't" : "is") the current item on \(context)", file: file, line: line)
        }
    }

    private func assertBarHidden(_ context: String, file: StaticString = #filePath, line: UInt = #line) {
        for id in barIds {
            let el = bar(id)
            XCTAssertFalse(el.exists && el.isHittable, "\(id) must not show on \(context)", file: file, line: line)
        }
    }

    /// A sixth TabView tab once sent Activity and Profile into UIKit's "More"
    /// controller: a second navigation bar with a "More" back button on top.
    private func noMoreController(_ context: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertFalse(app.navigationBars["More"].exists, "a UIKit More navigation bar wraps \(context)", file: file, line: line)
        let moreBack = app.navigationBars.buttons.matching(NSPredicate(format: "identifier == 'BackButton' AND label == 'More'")).firstMatch
        XCTAssertFalse(moreBack.exists, "\(context) has a 'More' back button", file: file, line: line)
    }

    private func noClubs(_ context: String, file: StaticString = #filePath, line: UInt = #line) {
        let club = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS[c] 'club'")).firstMatch
        XCTAssertFalse(club.exists, "found a Clubs element on \(context): \(club.exists ? club.label : "")",
                       file: file, line: line)
    }

    private var drawerOpen: Bool {
        let settings = app.buttons["Settings & Privacy"].firstMatch
        return settings.exists && settings.isHittable
    }

    private func closeDrawer() {
        for _ in 0..<2 where drawerOpen {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.96, dy: 0.5)).tap()
            sleep(1)
        }
    }

    /// The drawer's own gesture: a rightward drag starting within 60 pt of the
    /// left edge. Starts at 32 pt (on any screen width — 8% was 66 pt on an
    /// iPad) so it isn't a screen-edge pan.
    private func edgeSwipeOpenDrawer() {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.55)).withOffset(CGVector(dx: 32, dy: 0))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.75, dy: 0.55))
        start.press(forDuration: 0.05, thenDragTo: end)
        sleep(1)
    }

    /// From any tab: the top-left avatar opens the drawer, whose "Social" row
    /// returns to the landing page.
    private func backToSocial() {
        if !drawerOpen {
            // On Opinions the feed's avatar is under the page: take the one on top.
            let avatars = app.buttons.matching(NSPredicate(format: "label == 'Open navigation'"))
            if avatars.firstMatch.waitForExistence(timeout: 5) {
                (avatars.allElementsBoundByIndex.first(where: \.isHittable) ?? avatars.firstMatch).tap()
            }
            sleep(1)
        }
        let social = app.buttons["Social"].firstMatch
        if social.waitForExistence(timeout: 5), social.isHittable { social.tap() }
        sleep(1)
    }

    /// From the Social page: Home opens the sidebar, then one of its rows.
    private func openFromSidebar(_ row: String, file: StaticString = #filePath, line: UInt = #line) {
        if !drawerOpen { bar("lower-nav-home").tap(); sleep(1) }
        let target = app.buttons[row].firstMatch
        XCTAssertTrue(target.waitForExistence(timeout: 5) && target.isHittable, "sidebar row \(row) missing", file: file, line: line)
        target.tap()
        sleep(1)
    }

    /// Standard nav-bar back button, or the Videos screen's floating arrow —
    /// never the root's "Open navigation" avatar, which would open the drawer.
    private func goBack() {
        let navBack = app.navigationBars.buttons
            .matching(NSPredicate(format: "label != 'Open navigation' AND identifier != 'feed-header-search'")).firstMatch
        if navBack.exists, navBack.isHittable, navBack.frame.minX < 100 {
            navBack.tap()
        } else {
            // Each Videos page has its arrow: take the one on screen.
            let arrows = app.buttons.matching(NSPredicate(
                format: "identifier == 'arrow.left' OR label IN {'Back', 'Left', 'Left Arrow', 'arrow.left', 'Go Back'}"
            )).allElementsBoundByIndex
            if let arrow = arrows.first(where: { $0.exists && $0.isHittable }) { arrow.tap() } else { app.swipeRight() }
        }
        sleep(1)
    }

    private func signInIfNeeded() {
        let signIn = app.buttons["Sign in"].firstMatch
        let home = bar("lower-nav-home")
        for _ in 0..<30 where !signIn.exists && !home.exists { sleep(1) }

        if home.exists {
            // A Keychain token minted against a since-dropped database 401s on
            // the first authenticated request, which clears it and drops the
            // app to the signed-out screen — let that bounce happen first.
            if signIn.waitForExistence(timeout: 8) {
                note("stale session: the app came up signed in, a 401 bounced it to the sign-in screen")
            }
        }
        if home.exists, !signIn.exists {
            // Signed in already — make sure it's the seeded account.
            home.tap(); sleep(1)
            let mine = app.buttons["Log out @\(identifier)"].firstMatch
            if mine.waitForExistence(timeout: 3) {
                note("session already signed in as @\(identifier)")
                closeDrawer(); return
            }
            let other = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Log out @'")).firstMatch
            if other.exists { note("signed in as another account (\(other.label)) — logging out"); other.tap() }
            XCTAssertTrue(signIn.waitForExistence(timeout: 15), "log out didn't return to the sign-in screen")
        }
        guard signIn.exists else { return }
        note("signing in via the UI as \(identifier)")
        shot("00-signed-out")
        signIn.tap()
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        field.tap(); field.typeText(identifier)
        app.buttons["Next"].firstMatch.tap()
        let secure = app.secureTextFields.firstMatch
        XCTAssertTrue(secure.waitForExistence(timeout: 10), "password step didn't appear")
        secure.tap(); secure.typeText(password)
        app.buttons["Log in"].firstMatch.tap()
        XCTAssertTrue(home.waitForExistence(timeout: 20), "didn't land on the Social page after logging in")
    }

    private func dismissSystemAlerts() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for label in ["Allow", "Don’t Allow", "OK"] {
            let button = springboard.alerts.buttons[label]
            if button.waitForExistence(timeout: 2) { button.tap(); sleep(1); return }
        }
    }

    func test_lowerNavBarTour() async throws {
        var req = URLRequest(url: URL(string: "\(apiOrigin)/health")!)
        req.timeoutInterval = 3
        guard let (_, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200 else {
            throw XCTSkip("needs the local backend on \(apiOrigin) with the seeded navtester account")
        }

        if let theme = env["NAVTOUR_THEME"] {
            app.launchArguments += ["-lokips_theme", theme]
        }
        if xxxl {
            app.launchArguments += ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        }
        app.launch()
        signInIfNeeded()
        dismissSystemAlerts()
        closeDrawer()

        // 01 — landing Social page: four items, FAB above the bar, Messages badge.
        let seededPost = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'filler post'")).firstMatch
        XCTAssertTrue(seededPost.waitForExistence(timeout: 20), "seeded feed didn't load")
        dismissSystemAlerts()
        let pill = app.buttons.matching(NSPredicate(format: "label CONTAINS 'new post'")).firstMatch
        if pill.exists { pill.tap(); sleep(1) }
        assertBarShown("Social landing")
        let items = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'lower-nav-'"))
        XCTAssertEqual(items.count, 4, "the bar must have exactly four items")
        let xs = barIds.map { bar($0).frame.midX }
        XCTAssertEqual(xs, xs.sorted(), "items must read Home, Videos, Opinions, Messages left to right")
        XCTAssertEqual(barIds.map { bar($0).label }.map { $0.components(separatedBy: ",").first ?? $0 },
                       ["Home", "Clips", "Opinions", "Messages"])
        // (a) every bar button is a full-size touch target.
        for id in barIds {
            let frame = bar(id).frame
            XCTAssertGreaterThanOrEqual(frame.height, 44, "\(id) is only \(frame.height) pt tall")
            note("\(id) frame \(frame)")
        }
        let window = app.windows.firstMatch.frame
        let home = bar("lower-nav-home")
        XCTAssertGreaterThan(home.frame.minY, window.height * 0.8, "the bar must sit at the bottom of the screen")
        let fab = app.buttons["Compose post"].firstMatch
        let fabReady = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == true AND hittable == true"), object: fab)
        XCTAssertEqual(XCTWaiter().wait(for: [fabReady], timeout: 8), .completed, "compose FAB missing")
        XCTAssertLessThanOrEqual(fab.frame.maxY, home.frame.minY, "compose FAB overlaps the bar: \(fab.frame) vs \(home.frame)")
        let messages = bar("lower-nav-messages")
        let badged = NSPredicate(format: "label CONTAINS 'unread'")
        let badgeExp = XCTNSPredicateExpectation(predicate: badged, object: messages)
        XCTAssertEqual(XCTWaiter().wait(for: [badgeExp], timeout: 15), .completed,
                       "Messages badge missing, label: \(messages.label)")
        // The design's icons (2026-10-02), from the asset catalog.
        for (id, icon) in zip(barIds, ["NavHome", "NavVideos", "NavOpinions", "NavMessages"]) {
            XCTAssertTrue(bar(id).images[icon].exists, "bar \(id) icon isn't \(icon)")
        }
        let headerSearch = app.buttons["feed-header-search"].firstMatch
        XCTAssertTrue(headerSearch.exists, "header search button lost its identifier")
        XCTAssertEqual(headerSearch.label, "Search", "header search button label")
        sleep(1)
        shot("01-social-landing")
        dump("01-social-landing")

        // Scroll to the end: the end-of-feed card must sit above the bar, not under it.
        let refresh = app.buttons["Refresh Feed"].firstMatch
        for _ in 0..<30 where !(refresh.exists && refresh.isHittable) { app.swipeUp(); usleep(300_000) }
        // Hittable can come a swipe before the end (the button half under the
        // bar); settle at the very end before checking it clears the bar.
        app.swipeUp()
        app.swipeUp()
        sleep(2)
        XCTAssertTrue(refresh.exists, "end-of-feed card not reached")
        if refresh.exists {
            XCTAssertLessThanOrEqual(refresh.frame.maxY, home.frame.minY, "end of feed hidden behind the bar")
        }
        assertBarShown("Social landing (scrolled)")
        shot("01b-social-scrolled-to-end")
        let top = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Latest from Priya'")).firstMatch
        for _ in 0..<30 where !(top.exists && top.isHittable) { app.swipeDown(); usleep(200_000) }
        sleep(1)

        // 02 — Home opens the sidebar; Videos row icon; More menu has no Clubs.
        home.tap()
        sleep(1)
        XCTAssertTrue(drawerOpen, "Home didn't open the sidebar")
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Log out @'")).firstMatch.exists)
        let videosRow = app.buttons["Clips"].firstMatch
        XCTAssertTrue(videosRow.exists, "drawer Videos row missing")
        XCTAssertTrue(videosRow.images["NavVideos"].exists, "drawer Videos icon isn't the bar's NavVideos play circle")
        XCTAssertFalse(app.images["play.rectangle"].exists, "old play.rectangle icon still on screen")
        noClubs("drawer")
        // (d) with the sidebar open the page behind it — bar and compose button
        // included — can't be tapped; the drawer's own rows can. (VoiceOver is
        // kept inside the drawer by its .isModal trait, which XCUITest can't
        // observe: it still lists the covered bar, so check hittability only.)
        for id in barIds {
            let el = bar(id)
            XCTAssertFalse(el.exists && el.isHittable, "\(id) is still hittable behind the open sidebar")
            note("sidebar open: \(id) exists=\(el.exists) hittable=\(el.exists && el.isHittable)")
        }
        let coveredFab = app.buttons["Compose post"].firstMatch
        XCTAssertFalse(coveredFab.exists && coveredFab.isHittable, "compose FAB hittable behind the sidebar")
        XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'filler post'")).count, 0,
                       "feed posts are still in the accessibility tree behind the sidebar")
        // At the largest text sizes the drawer scrolls, so lower rows exist but
        // sit below the fold.
        for row in ["Social", "Clips", "Web Network", "Messages", "Profile"] {
            let el = app.buttons[row].firstMatch
            XCTAssertTrue(el.exists && (xxxl || el.isHittable), "drawer row \(row) not hittable")
        }
        shot("02a-drawer-open")
        dump("02a-drawer-open")
        let more = app.buttons["More"].firstMatch
        XCTAssertTrue(more.exists)
        if !more.isHittable { app.swipeUp(); sleep(1) }
        more.tap()
        sleep(1)
        let helpCentre = app.buttons["Help Centre"].firstMatch
        XCTAssertTrue(helpCentre.waitForExistence(timeout: 5), "More menu didn't open")
        XCTAssertTrue(app.buttons["Ads Office"].firstMatch.exists)
        XCTAssertFalse(app.buttons["Clubs"].firstMatch.exists, "More menu still lists Clubs")
        noClubs("drawer More menu")
        shot("02b-drawer-more-menu")
        dump("02b-drawer-more-menu")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.96, dy: 0.5)).tap()
        sleep(1)
        closeDrawer()
        XCTAssertFalse(drawerOpen, "drawer didn't close")

        // 03 — Videos: bar gone; back brings it back.
        bar("lower-nav-videos").tap()
        sleep(2)
        let noVideos = app.staticTexts["No Clips Yet"].firstMatch
        XCTAssertTrue(noVideos.waitForExistence(timeout: 8), "Videos didn't open")
        assertBarHidden("Videos")
        shot("03a-videos")
        dump("03a-videos")
        goBack()
        assertBarShown("Social after returning from Videos")
        shot("03b-back-from-videos")
        // The rest is navigation logic that doesn't depend on text size; the
        // XXXL pass is about the bar's layout, covered above.
        if xxxl { return }

        // 03c — (b) the fixed drawer scenario: Videos (bar) → sidebar →
        // Messages → sidebar → Social must land on the feed with its bar
        // (before the fix it returned to the Videos screen).
        bar("lower-nav-videos").tap()
        XCTAssertTrue(noVideos.waitForExistence(timeout: 8), "Videos didn't open (scenario b)")
        edgeSwipeOpenDrawer()
        XCTAssertTrue(drawerOpen, "the left-edge swipe on Videos didn't open the sidebar")
        shot("03c-videos-sidebar-open")
        // Guard against a false pass: the swipe must not have popped Videos.
        closeDrawer()
        XCTAssertTrue(noVideos.waitForExistence(timeout: 3), "the left-edge swipe popped the Videos screen")
        assertBarHidden("Videos after closing the sidebar")
        edgeSwipeOpenDrawer()
        XCTAssertTrue(drawerOpen, "the second left-edge swipe on Videos didn't open the sidebar")
        app.buttons["Messages"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Messages"].firstMatch.waitForExistence(timeout: 8),
                      "drawer Messages didn't open the inbox")
        sleep(1)
        noMoreController("Messages (from the Videos sidebar)")
        shot("03d-messages-from-videos-sidebar")
        backToSocial()
        XCTAssertFalse(noVideos.exists, "drawer Social returned to the Videos screen instead of the landing page")
        assertBarShown("Social via the sidebar after Videos → Messages")
        XCTAssertTrue(seededPost.waitForExistence(timeout: 8), "feed not shown after Videos → Messages → Social")
        shot("03e-social-after-videos-messages")

        // 04 — Search (the header's magnifying glass): bar gone; results carry
        // no Clubs section.
        app.buttons["feed-header-search"].firstMatch.tap()
        let search = app.textFields["Search for people, topics, or AI tools..."].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 8), "Search screen didn't open")
        assertBarHidden("Search")
        noMoreController("Search")
        shot("04a-search")
        search.tap()
        search.typeText("navbar")
        sleep(3)
        noClubs("search suggestions")
        shot("04b-search-suggestions")
        search.typeText("\n")
        sleep(4)
        XCTAssertTrue(app.buttons["Posts"].firstMatch.exists || app.staticTexts["Posts"].firstMatch.exists,
                      "search results didn't load")
        noClubs("search results")
        assertBarHidden("Search results")
        shot("04c-search-results")
        dump("04c-search-results")
        let people = app.buttons["People"].firstMatch
        if people.exists { people.tap(); sleep(2); noClubs("search People results"); shot("04d-search-people") }
        let exitResults = app.navigationBars.buttons.firstMatch
        if exitResults.exists { exitResults.tap(); sleep(1) }

        // 05 — back to Social via the drawer; a post detail hides the bar.
        backToSocial()
        assertBarShown("Social via drawer")
        XCTAssertTrue(seededPost.waitForExistence(timeout: 8))
        // The lazy feed keeps rows that scrolled away in the tree, so take a
        // post text that is on screen between the header and the bar, and tap
        // its plain first line — the text ends in a #hashtag link.
        let barTop = bar("lower-nav-home").frame.minY
        let onScreen = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'filler post' OR label BEGINSWITH 'Latest from Priya'"))
            .allElementsBoundByIndex
            .first { $0.frame.minY > 200 && $0.frame.maxY < barTop && $0.isHittable }
        XCTAssertNotNil(onScreen, "no seeded post visible between the header and the bar")
        (onScreen ?? seededPost).coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.2)).tap()
        sleep(2)
        XCTAssertTrue(app.navigationBars["Post"].firstMatch.waitForExistence(timeout: 8), "post detail didn't open")
        assertBarHidden("post detail")
        shot("05-post-detail")
        goBack()
        assertBarShown("Social after post detail")

        // 06 — Web Network pill.
        app.buttons["Web Network"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Web Network"].firstMatch.waitForExistence(timeout: 8), "Web Network didn't open")
        sleep(1)
        assertBarHidden("Web Network")
        shot("06-web-network")
        goBack()
        assertBarShown("Social after Web Network")

        // 07 — Messages (Blank 70): the inbox keeps the bar, with Messages
        // current; a chat replaces it; the bar's Clips opens on the inbox's
        // stack; Home goes back to Social.
        bar("lower-nav-messages").tap()
        XCTAssertTrue(app.navigationBars["Messages"].firstMatch.waitForExistence(timeout: 8), "inbox didn't open")
        sleep(2)
        assertBarShown("Messages inbox")
        assertCurrent("lower-nav-messages", on: "the inbox")
        noMoreController("Messages")
        shot("07-messages")
        dump("07-messages")
        let chat = firstHittable(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Priya Sharma'")))
        XCTAssertNotNil(chat, "no conversation with Priya in Messages")
        chat?.tap()
        XCTAssertTrue(app.staticTexts["@priyasharma"].firstMatch.waitForExistence(timeout: 10), "the chat didn't open")
        sleep(1)
        assertBarHidden("a chat")
        shot("07a-chat-no-bar")
        goBack()
        assertBarShown("the inbox after a chat")
        assertCurrent("lower-nav-messages", on: "the inbox after a chat")
        bar("lower-nav-videos").tap()
        XCTAssertTrue(noVideos.waitForExistence(timeout: 8), "the inbox bar's Clips didn't open Clips")
        assertBarHidden("Clips from the inbox")
        goBack()
        XCTAssertTrue(app.navigationBars["Messages"].firstMatch.waitForExistence(timeout: 8), "back from Clips didn't return to the inbox")
        assertBarShown("the inbox after Clips")
        bar("lower-nav-home").tap()
        XCTAssertTrue(seededPost.waitForExistence(timeout: 8), "the inbox bar's Home didn't go to Social")
        XCTAssertFalse(drawerOpen, "Home from the inbox opened the sidebar instead of Social")
        assertBarShown("Social after the inbox bar's Home")
        assertCurrent("lower-nav-home", on: "Social")
        shot("07c-social-from-inbox-home")

        // 07b — Opinions (Blank 70): its home keeps the bar, with Opinions
        // current; a pushed page (My Opinions) replaces it; the drawer avatar
        // is still there.
        bar("lower-nav-opinions").tap()
        XCTAssertTrue(app.buttons["My Opinions"].firstMatch.waitForExistence(timeout: 8), "Opinions didn't open")
        sleep(1)
        assertBarShown("the Opinions home")
        assertCurrent("lower-nav-opinions", on: "the Opinions home")
        // Clear of the bar: the create button sits above it.
        let create = app.buttons["opinions-create-topic"].firstMatch
        XCTAssertTrue(create.exists && create.isHittable, "Create a topic isn't reachable over the bar")
        XCTAssertLessThanOrEqual(create.frame.maxY, bar("lower-nav-home").frame.minY + 1, "Create a topic overlaps the bar")
        // The feed's avatar is still under the Opinions screens: one must be on top.
        let avatars = app.buttons.matching(NSPredicate(format: "label == 'Open navigation'")).allElementsBoundByIndex
        XCTAssertTrue(avatars.contains(where: \.isHittable), "Opinions has no drawer avatar")
        noMoreController("Opinions")
        shot("07b-opinions")
        dump("07b-opinions")
        app.buttons["My Opinions"].firstMatch.tap()
        sleep(2)
        assertBarHidden("My Opinions")
        shot("07d-my-opinions-no-bar")
        goBack()
        XCTAssertTrue(app.buttons["My Opinions"].firstMatch.waitForExistence(timeout: 8), "back didn't return to the Opinions home")
        assertBarShown("the Opinions home after My Opinions")
        // Opinions → Messages → Opinions → Home, all from the bar.
        bar("lower-nav-messages").tap()
        XCTAssertTrue(app.navigationBars["Messages"].firstMatch.waitForExistence(timeout: 8), "the Opinions bar's Messages didn't open the inbox")
        XCTAssertFalse(app.buttons["My Opinions"].firstMatch.exists, "Opinions is still over the inbox")
        assertCurrent("lower-nav-messages", on: "the inbox from Opinions")
        bar("lower-nav-opinions").tap()
        XCTAssertTrue(app.buttons["My Opinions"].firstMatch.waitForExistence(timeout: 8), "the inbox bar's Opinions didn't open Opinions")
        assertCurrent("lower-nav-opinions", on: "Opinions from the inbox")
        bar("lower-nav-videos").tap()
        XCTAssertTrue(noVideos.waitForExistence(timeout: 8), "the Opinions bar's Clips didn't open Clips")
        XCTAssertFalse(app.buttons["My Opinions"].firstMatch.exists, "Opinions is still over Clips")
        goBack()
        XCTAssertTrue(seededPost.waitForExistence(timeout: 8), "back from Clips (opened from Opinions) didn't land on Social")
        assertBarShown("Social after Clips from Opinions")
        bar("lower-nav-opinions").tap()
        XCTAssertTrue(app.buttons["My Opinions"].firstMatch.waitForExistence(timeout: 8), "Opinions didn't open again")
        bar("lower-nav-home").tap()
        XCTAssertTrue(seededPost.waitForExistence(timeout: 8), "the Opinions bar's Home didn't go to Social")
        XCTAssertFalse(app.buttons["My Opinions"].firstMatch.exists, "Opinions is still showing after Home")
        XCTAssertFalse(drawerOpen, "Home from Opinions opened the sidebar instead of Social")
        assertBarShown("Social after Opinions")
        assertCurrent("lower-nav-home", on: "Social after Opinions")

        // 08 — Profile (from the sidebar): own profile, no Clubs tab.
        openFromSidebar("Profile")
        let handle = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "@\(identifier)")).firstMatch
        XCTAssertTrue(handle.waitForExistence(timeout: 10), "own profile didn't open")
        sleep(2)
        assertBarHidden("Profile")
        // An individual's tabs: Posts · Projects · Reposts (About Us is company-only).
        for tab in ["Posts", "Projects", "Reposts"] {
            XCTAssertTrue(app.buttons[tab].firstMatch.exists, "profile tab \(tab) missing")
        }
        XCTAssertFalse(app.buttons["Clubs"].firstMatch.exists, "profile still has a Clubs tab")
        noClubs("own profile")
        noMoreController("Profile")
        shot("08-profile")
        dump("08-profile")

        // 08b — (c) the sidebar's Profile always opens your own profile, even when
        // another profile was left pushed on the Profile tab's stack. A deep
        // link pushes Priya onto that stack; her envelope button jumps to
        // Messages without popping it.
        app.open(URL(string: "lokips://lokips.com/profile/priyasharma")!)
        let priya = app.staticTexts.matching(NSPredicate(format: "label CONTAINS '@priyasharma'")).firstMatch
        XCTAssertTrue(priya.waitForExistence(timeout: 10), "deep link didn't open Priya's profile")
        sleep(2)
        shot("08b-priya-pushed-on-profile-tab")
        let envelope = app.buttons.matching(identifier: "envelope").firstMatch
        XCTAssertTrue(envelope.exists, "Priya's profile has no message button")
        envelope.tap()
        let thread = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'did the new bottom bar land'")).firstMatch
        XCTAssertTrue(thread.waitForExistence(timeout: 10), "the conversation with Priya didn't open")
        sleep(1)
        goBack()
        XCTAssertTrue(app.navigationBars["Messages"].firstMatch.waitForExistence(timeout: 8), "didn't get back to the inbox")
        backToSocial()
        assertBarShown("Social before the Profile check")
        openFromSidebar("Profile")
        XCTAssertTrue(handle.waitForExistence(timeout: 10), "sidebar Profile didn't open @\(identifier)'s profile")
        sleep(2)
        XCTAssertFalse(priya.exists, "sidebar Profile reopened the stale @priyasharma profile instead of your own")
        XCTAssertTrue(app.buttons["Open navigation"].firstMatch.exists, "sidebar Profile didn't land on the Profile tab's root")
        noMoreController("Profile (sidebar, after a stale stack)")
        shot("08c-sidebar-profile-after-stale-stack")
        backToSocial()
        assertBarShown("Social after Profile")

        // 09 — Notifications (bell).
        let bell = app.navigationBars.buttons.element(boundBy: app.navigationBars.buttons.count - 1)
        bell.tap()
        XCTAssertTrue(app.navigationBars["Notifications"].firstMatch.waitForExistence(timeout: 8), "notifications didn't open")
        sleep(2)
        assertBarHidden("Notifications")
        noMoreController("Notifications")
        shot("09-notifications")
        backToSocial()
        assertBarShown("Social after Notifications")

        // 10 — a drawer "more" route replaces what the feed stack held:
        // Videos (drawer) → sidebar → Web Network → back lands on the feed.
        home.tap()
        sleep(1)
        XCTAssertTrue(drawerOpen, "Home didn't open the sidebar (step 10)")
        app.buttons["Clips"].firstMatch.tap()
        XCTAssertTrue(noVideos.waitForExistence(timeout: 8), "drawer Videos didn't open Videos")
        edgeSwipeOpenDrawer()
        XCTAssertTrue(drawerOpen, "the left-edge swipe on Videos didn't open the sidebar (step 10)")
        app.buttons["Web Network"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Web Network"].firstMatch.waitForExistence(timeout: 8),
                      "drawer Web Network didn't open")
        sleep(1)
        goBack()
        XCTAssertFalse(noVideos.exists, "back from Web Network returned to Videos: the drawer route stacked")
        assertBarShown("Social after drawer Videos → Web Network → back")
        shot("10-social-final")
    }

    // MARK: - Followers / Following lists open the tapped profile

    // Every stack a profile can be opened from: the Social feed, a chat in
    // Messages, the Profile tab and Search. (2026-10-02: from a chat, tapping
    // someone in a Followers / Following list showed SwiftUI's "no destination"
    // warning screen instead of their profile.)

    private func launchSignedIn() async throws {
        var req = URLRequest(url: URL(string: "\(apiOrigin)/health")!)
        req.timeoutInterval = 3
        guard let (_, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200 else {
            throw XCTSkip("needs the local backend on \(apiOrigin) with the seeded navtester account")
        }
        app.launch()
        signInIfNeeded()
        dismissSystemAlerts()
        closeDrawer()
    }

    /// On a profile: open its Followers or Following list, tap `target` in
    /// it, and expect `target`'s own profile — not an error screen.
    private func openFromList(_ list: String, target: (name: String, handle: String), context: String,
                              file: StaticString = #filePath, line: UInt = #line) {
        // The count ("2 Following"), not the follow button, whose label can be
        // just "Following" — tapping that would unfollow.
        let count = app.buttons.matching(NSPredicate(format: "label ENDSWITH %@ AND label != %@", list, list)).firstMatch
        XCTAssertTrue(count.waitForExistence(timeout: 15), "\(context): no \(list) count on the profile", file: file, line: line)
        count.tap()
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "@\(target.handle)")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15), "\(context): @\(target.handle) missing from the \(list) list",
                      file: file, line: line)
        shot("follow-\(context)-1-list")
        row.tap()
        let opened = app.navigationBars[target.name].waitForExistence(timeout: 15)
        sleep(1)
        shot("follow-\(context)-2-tapped")
        XCTAssertTrue(opened, "\(context): tapping @\(target.handle) in \(list) didn't open their profile", file: file, line: line)
        XCTAssertFalse(app.staticTexts["Couldn't load this profile"].exists, "\(context): profile load error", file: file, line: line)
        XCTAssertFalse(app.staticTexts["User not found"].exists, "\(context): user not found", file: file, line: line)
    }

    private func firstHittable(_ query: XCUIElementQuery) -> XCUIElement? {
        _ = query.firstMatch.waitForExistence(timeout: 20)
        return query.allElementsBoundByIndex.first { $0.exists && $0.isHittable }
    }

    func test_followList_fromSocialFeed() async throws {
        try await launchSignedIn()
        let author = firstHittable(app.buttons.matching(NSPredicate(format: "label == 'Priya Sharma'")))
        XCTAssertNotNil(author, "no post by Priya on screen in the feed")
        author?.tap()
        XCTAssertTrue(app.navigationBars["Priya Sharma"].waitForExistence(timeout: 15), "Priya's profile didn't open from the feed")
        openFromList("Following", target: ("Arjun Mehta", "arjunmehta"), context: "feed")
    }

    func test_followList_fromMessages() async throws {
        try await launchSignedIn()
        bar("lower-nav-messages").tap()
        let chat = firstHittable(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Priya Sharma'")))
        XCTAssertNotNil(chat, "no conversation with Priya in Messages")
        chat?.tap()
        let header = app.staticTexts["@priyasharma"].firstMatch
        XCTAssertTrue(header.waitForExistence(timeout: 15), "the chat header with @priyasharma is missing")
        header.tap()
        XCTAssertTrue(app.navigationBars["Priya Sharma"].waitForExistence(timeout: 15), "Priya's profile didn't open from the chat")
        openFromList("Followers", target: ("Arjun Mehta", "arjunmehta"), context: "messages")
        // The same stack takes a post opened from that profile, too. Tap the
        // text's first line: it ends in a #hashtag link, which opens a search.
        let post = firstHittable(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Arjun filler post'")))
        XCTAssertNotNil(post, "none of Arjun's posts on screen")
        post?.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.12)).tap()
        let opened = app.navigationBars["Post"].waitForExistence(timeout: 15)
        shot("follow-messages-3-post")
        XCTAssertTrue(opened, "messages: a post on a profile opened from a chat didn't open")
    }

    func test_followList_fromProfileTab() async throws {
        try await launchSignedIn()
        openFromSidebar("Profile")
        openFromList("Following", target: ("Priya Sharma", "priyasharma"), context: "profile-tab")
    }

    func test_followList_fromSearch() async throws {
        try await launchSignedIn()
        app.buttons["feed-header-search"].firstMatch.tap()
        let search = app.textFields["Search for people, topics, or AI tools..."].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 8), "Search screen didn't open")
        search.tap()
        search.typeText("priya\n")
        let people = app.buttons["People"].firstMatch
        if people.waitForExistence(timeout: 10) { people.tap() }
        let person = firstHittable(app.buttons.matching(NSPredicate(format: "label CONTAINS '@priyasharma'")))
        XCTAssertNotNil(person, "Priya isn't in the People results")
        person?.tap()
        XCTAssertTrue(app.navigationBars["Priya Sharma"].waitForExistence(timeout: 15), "Priya's profile didn't open from Search")
        openFromList("Followers", target: ("Arjun Mehta", "arjunmehta"), context: "search")
    }

    // MARK: - Blank 65: Clips in Search

    // Needs the clips too: `tools/seed_clips.sh` after seed_navbar_tour.sh
    // (40 videos captioned "Clip N: … #cricket", every third "… #beach").

    private let searchPlaceholder = "Search for people, topics, or AI tools..."

    private func openSearch(file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        app.buttons["feed-header-search"].firstMatch.tap()
        let field = app.textFields[searchPlaceholder].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 8), "Search screen didn't open", file: file, line: line)
        return field
    }

    /// A tab on screen by its title. The browse tabs' labels start with their
    /// icon's name ("Line Chart, Trending"); the results tabs' are the title.
    private func tab(_ title: String) -> XCUIElement? {
        let query = app.buttons.matching(NSPredicate(format: "label == %@ OR label ENDSWITH %@", title, ", \(title)"))
        return query.allElementsBoundByIndex.first { $0.exists && $0.isHittable }
    }

    private var tiles: [XCUIElement] {
        app.buttons.matching(identifier: "clip-tile").allElementsBoundByIndex
            .filter(\.exists)
            .sorted { ($0.frame.minY, $0.frame.minX) < ($1.frame.minY, $1.frame.minX) }
    }

    /// The grid's top row, once it has loaded (the labels: "Play clip: <caption>").
    private func topRow(file: StaticString = #filePath, line: UInt = #line) -> [String] {
        let tile = app.buttons["clip-tile"].firstMatch
        XCTAssertTrue(tile.waitForExistence(timeout: 15), "no clip tiles", file: file, line: line)
        sleep(1)
        return tiles.prefix(3).map(\.label)
    }

    /// Every tile's label, scrolling the grid to its end, then back to the top.
    private func allClipLabels() -> [String] {
        var seen: [String] = []
        for _ in 0..<12 {
            let before = seen.count
            for t in tiles where !seen.contains(t.label) { seen.append(t.label) }
            if seen.count == before { break }
            app.swipeUp()
            sleep(1)
        }
        for _ in 0..<12 { app.swipeDown(velocity: .fast) }
        sleep(1)
        return seen
    }

    private func caption(_ tileLabel: String) -> String {
        tileLabel.hasPrefix("Play clip: ") ? String(tileLabel.dropFirst("Play clip: ".count)) : tileLabel
    }

    /// The caption of the clip filling the player now.
    private func playingCaption() -> String? {
        let screen = app.windows.firstMatch.frame
        return app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Clip '")).allElementsBoundByIndex
            .first { $0.exists && $0.isHittable && screen.contains(CGPoint(x: $0.frame.midX, y: $0.frame.midY)) }?
            .label
    }

    func test_searchClipsGrid() async throws {
        try await launchSignedIn()
        // Clips nobody has watched yet, more than two grids' worth, so the
        // check below holds whatever earlier tests played (unplayed clips come
        // first; played ones only once those run out).
        let stamp = Int(Date().timeIntervalSince1970)
        for i in 1...25 {
            try await apiPost(as: i % 2 == 0 ? "priyasharma" : "arjunmehta", "Clip grid \(stamp) no. \(i)",
                              video: "\(clipBase)/clip\(i).mp4")
        }
        _ = openSearch()
        // Before a search: Trending | News | Clips, and no People.
        for title in ["Trending", "News", "Clips"] {
            XCTAssertNotNil(tab(title), "Search has no \(title) tab")
        }
        XCTAssertNil(tab("People"), "Search still has a People tab before a search")
        let tabs = ["Trending", "News", "Clips"].compactMap { tab($0)?.frame.minX }
        XCTAssertEqual(tabs, tabs.sorted(), "the tabs aren't in the order Trending | News | Clips")
        shot("b65-01-search")

        tab("Clips")?.tap()
        let first = topRow()
        sleep(2) // first frames
        shot("b65-02-clips-grid")
        dump("b65-02-clips-grid")
        let firstSet = allClipLabels()
        note("clips grid: \(firstSet.count) clips; top row \(first.map(caption))")
        XCTAssertGreaterThanOrEqual(firstSet.count, 20, "the Clips grid has fewer than 20 clips")
        // Three across, 9:16.
        let row = tiles.prefix(3)
        XCTAssertEqual(Set(row.map { Int($0.frame.minY) }).count, 1, "the top row isn't three tiles side by side")
        if let t = row.first {
            XCTAssertEqual(t.frame.height / t.frame.width, 16.0 / 9.0, accuracy: 0.05, "tiles aren't 9:16")
            XCTAssertLessThan(t.frame.width, app.windows.firstMatch.frame.width / 3 + 1, "more than a third wide")
        }

        // A tap plays that clip in the Clips player, and the stream goes on.
        let picked = try XCTUnwrap(tiles.dropFirst().first, "no second tile")
        let pickedCaption = caption(picked.label)
        picked.tap()
        let playing = app.staticTexts[pickedCaption].firstMatch
        XCTAssertTrue(playing.waitForExistence(timeout: 10), "the player didn't open on \(pickedCaption)")
        sleep(2)
        XCTAssertEqual(playingCaption(), pickedCaption, "the player isn't showing the tapped clip")
        shot("b65-03-player-at-tapped-clip")
        var played = [pickedCaption]
        app.swipeUp()
        sleep(2)
        let next = playingCaption()
        XCTAssertNotNil(next, "no clip after scrolling on")
        XCTAssertNotEqual(next, pickedCaption, "scrolling didn't move on to another clip")
        if let next { played.append(next) }
        shot("b65-04-player-next-clip")
        note("played from the grid: \(played)")

        // Back on Search: a new set, without what was just played.
        goBack()
        let back = topRow()
        let backSet = allClipLabels()
        note("back from the player: \(backSet.count) clips; top row \(back.map(caption))")
        XCTAssertNotEqual(back, first, "coming back to Search didn't bring a new set of clips")
        XCTAssertGreaterThanOrEqual(backSet.count, 20)
        for clip in played {
            XCTAssertFalse(backSet.map(caption).contains(clip), "\(clip) was played but came back while unplayed clips are left")
        }
        shot("b65-05-clips-back-from-player")

        // Another tab and back: a new set again.
        tab("Trending")?.tap()
        sleep(1)
        tab("Clips")?.tap()
        let second = topRow()
        let secondSet = allClipLabels()
        note("after a tab switch: \(secondSet.count) clips; top row \(second.map(caption))")
        XCTAssertNotEqual(second, back, "switching tabs didn't bring a new set of clips")
        XCTAssertGreaterThanOrEqual(secondSet.count, 20)
        for clip in played {
            XCTAssertFalse(secondSet.map(caption).contains(clip), "\(clip) was played but came back while unplayed clips are left")
        }
        shot("b65-05b-clips-after-tab-switch")

        // Leaving Search and opening it again: another new set.
        backToSocial()
        assertBarShown("Social after Search")
        _ = openSearch()
        if let clipsTab = tab("Clips") { clipsTab.tap() }
        let third = topRow()
        note("search opened again: top row \(third.map(caption))")
        XCTAssertNotEqual(third, second, "opening Search again didn't bring a new set of clips")
        shot("b65-06-clips-search-reopened")
    }

    func test_searchResultsClips() async throws {
        try await launchSignedIn()
        let field = openSearch()
        field.tap()
        field.typeText("beach\n")
        let posts = app.buttons["Posts"].firstMatch
        XCTAssertTrue(posts.waitForExistence(timeout: 10), "no search results")
        sleep(2)
        let titles = ["Posts", "People", "Tools", "Clips"]
        let frames = titles.map { tab($0)?.frame.minX ?? -1 }
        XCTAssertFalse(frames.contains(-1), "results tabs: \(zip(titles, frames).map { "\($0)=\($1)" })")
        XCTAssertEqual(frames, frames.sorted(), "the results tabs aren't Posts | People | Tools | Clips")
        XCTAssertNil(tab("Web Network"), "the results still have a Web Network tab")
        XCTAssertFalse(app.staticTexts["Who to follow"].exists, "the results still show Who to follow")
        shot("b65-07-results-posts")

        tab("Clips")?.tap()
        _ = topRow()
        sleep(2)
        shot("b65-08-results-clips")
        let found = allClipLabels().map(caption)
        note("results clips for 'beach': \(found)")
        XCTAssertEqual(found.count, 13, "13 seeded clips have #beach")
        XCTAssertTrue(found.allSatisfy { $0.localizedCaseInsensitiveContains("beach") }, "a clip without 'beach': \(found)")

        let picked = try XCTUnwrap(tiles.first, "no tile")
        let pickedCaption = caption(picked.label)
        picked.tap()
        XCTAssertTrue(app.staticTexts[pickedCaption].firstMatch.waitForExistence(timeout: 10),
                      "the player didn't open on \(pickedCaption)")
        sleep(2)
        XCTAssertEqual(playingCaption(), pickedCaption, "the player isn't showing the tapped clip")
        shot("b65-09-results-player")
        app.swipeUp()
        sleep(2)
        XCTAssertNotEqual(playingCaption(), pickedCaption, "scrolling didn't move on to another clip")
        goBack()

        // A #hashtag query finds clips too (its main search is hashtag-only).
        let clear = app.buttons["Clear"].firstMatch
        XCTAssertTrue(clear.waitForExistence(timeout: 5), "no Clear button in the search field")
        clear.tap()
        field.tap()
        field.typeText("#cricket\n")
        XCTAssertTrue(posts.waitForExistence(timeout: 10), "no results for #cricket")
        sleep(2)
        tab("Clips")?.tap()
        _ = topRow()
        let cricket = allClipLabels().map(caption)
        note("results clips for '#cricket': \(cricket.count)")
        XCTAssertEqual(cricket.count, 27, "27 seeded clips have #cricket")
        XCTAssertTrue(cricket.allSatisfy { $0.contains("#cricket") }, "a clip without #cricket")
        shot("b65-10-results-hashtag-clips")
    }

    // MARK: - The "N new posts" pill and the reopen refresh

    /// Posts as one of the seeded accounts, straight through the local API
    /// (`video`: a clip's URL, which makes it a video post).
    private func apiPost(as handle: String, _ content: String, video: String? = nil) async throws {
        func call(_ path: String, _ body: [String: Any], token: String? = nil) async throws -> [String: Any] {
            var req = URLRequest(url: URL(string: "\(apiOrigin)/api/v1\(path)")!)
            req.httpMethod = "POST"
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
            let (data, _) = try await URLSession.shared.data(for: req)
            return (try JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
        }
        let login = try await call("/auth/login", ["identifier": handle, "password": password])
        let token = try XCTUnwrap(login["token"] as? String, "couldn't log in as \(handle)")
        var post: [String: Any] = ["content": content]
        if let video { post["media"] = [video]; post["mediaType"] = "video" }
        let created = try await call("/posts", post, token: token)
        XCTAssertNotNil(created["post"], "posting as \(handle) failed: \(created)")
    }

    func test_newPostsPill() async throws {
        try await launchSignedIn()
        let firstPost = firstHittable(app.buttons.matching(NSPredicate(format: "label == 'Priya Sharma' OR label == 'Arjun Mehta'")))
        XCTAssertNotNil(firstPost, "the feed has no posts")
        let pill = app.buttons["feed-new-posts-pill"].firstMatch
        XCTAssertFalse(pill.exists, "a pill with nothing new")

        let stamp = Int(Date().timeIntervalSince1970)
        let one = "Pill check one \(stamp)"
        let two = "Pill check two \(stamp)"
        try await apiPost(as: "priyasharma", one)
        try await apiPost(as: "arjunmehta", two)
        // The feed asks when it comes back into view (and every 2 minutes).
        _ = openSearch()
        backToSocial()
        XCTAssertTrue(pill.waitForExistence(timeout: 10), "no new posts pill after two new posts")
        XCTAssertEqual(pill.label, "2 new posts")
        XCTAssertLessThan(pill.frame.minY, app.windows.firstMatch.frame.height * 0.3, "the pill isn't at the top")
        shot("pill-01-shown")

        pill.tap()
        let top = app.staticTexts[two].firstMatch
        XCTAssertTrue(top.waitForExistence(timeout: 10), "the newest post isn't in the feed after the tap")
        sleep(1)
        XCTAssertFalse(pill.exists, "the pill stayed after its tap")
        let second = app.staticTexts[one].firstMatch
        XCTAssertTrue(second.exists, "the other new post isn't in the feed")
        XCTAssertLessThan(top.frame.minY, second.frame.minY, "the new posts aren't newest first")
        XCTAssertLessThan(top.frame.minY, app.windows.firstMatch.frame.height * 0.4, "the new posts aren't at the top")
        shot("pill-02-after-tap")

        // Pulling down from the top still refreshes: a new feed, without the
        // posts just seen.
        sleep(2) // long enough on screen to count as seen
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25))
        start.press(forDuration: 0.1, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.8)),
                    withVelocity: .slow, thenHoldForDuration: 0.6)
        var swapped = false
        for _ in 0..<20 where !swapped {
            swapped = !top.exists || top.frame.minY > 400
            if !swapped { usleep(500_000) }
        }
        XCTAssertTrue(swapped, "pulling down didn't bring a new feed (the seen post is still on top)")
        sleep(1)
        XCTAssertNotNil(firstHittable(app.buttons.matching(NSPredicate(format: "label == 'Priya Sharma' OR label == 'Arjun Mehta'"))),
                        "no posts after pulling to refresh")
        XCTAssertFalse(pill.exists, "a pill after pulling to refresh")
        shot("pill-03-after-pull")
    }

    /// Whether any of `query` is on screen, by its frame: isHittable fails the
    /// test outright on a row that is mid-swap.
    private func onScreen(_ query: XCUIElementQuery) -> Bool {
        let screen = app.windows.firstMatch.frame
        return query.allElementsBoundByIndex.contains {
            $0.exists && !$0.frame.isEmpty && screen.contains(CGPoint(x: $0.frame.midX, y: $0.frame.midY))
        }
    }

    func test_reopenRefreshesVisibly() async throws {
        try await launchSignedIn()
        let authors = app.buttons.matching(NSPredicate(format: "label == 'Priya Sharma' OR label == 'Arjun Mehta'"))
        XCTAssertNotNil(firstHittable(authors), "the feed has no posts")
        sleep(2)
        shot("reopen-01-before")
        XCUIDevice.shared.press(.home)
        sleep(3)
        app.activate()
        // The chip is up for about a second: watch for it closely (a wait
        // polls only once a second), and take it as soon as it shows.
        let opened = Date()
        let chip = app.descendants(matching: .any)["feed-reopen-refresh"].firstMatch
        var seenAt: Date?
        while seenAt == nil, Date().timeIntervalSince(opened) < 4 {
            if chip.exists { seenAt = Date() } else { usleep(50_000) }
        }
        XCTAssertNotNil(seenAt, "no visible refresh after reopening the app")
        if let seenAt {
            shot("reopen-02-refreshing")
            // The feed that was left is still on screen under it.
            XCTAssertTrue(onScreen(authors), "the old feed wasn't on screen while it refreshed")
            while chip.exists, Date().timeIntervalSince(seenAt) < 8 { usleep(50_000) }
            XCTAssertFalse(chip.exists, "the refresh never finished")
            note(String(format: "reopen: refresh shown %.1f s after the app opened, for about %.1f s",
                        seenAt.timeIntervalSince(opened), Date().timeIntervalSince(seenAt)))
        }
        sleep(1)
        XCTAssertTrue(onScreen(authors), "no posts after the reopen refresh")
        shot("reopen-03-after")
    }

    // MARK: - Blank 70

    /// The local API as `handle` (navtester and the seeded friends share a password).
    @discardableResult
    private func api(_ method: String, _ path: String, _ body: [String: Any]? = nil,
                     as handle: String? = nil) async throws -> [String: Any] {
        var token: String?
        if let handle {
            let login = try await api("POST", "/auth/login", ["identifier": handle, "password": password])
            token = try XCTUnwrap(login["token"] as? String, "couldn't log in as \(handle)")
        }
        var req = URLRequest(url: URL(string: "\(apiOrigin)/api/v1\(path)")!)
        req.httpMethod = method
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, _) = try await URLSession.shared.data(for: req)
        return (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
    }

    /// Seconds until `text` shows up on screen, nil if it doesn't within `timeout`.
    private func secondsUntilShown(_ text: String, timeout: TimeInterval) -> TimeInterval? {
        let el = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
        let start = Date()
        while Date().timeIntervalSince(start) < timeout {
            if el.exists { return Date().timeIntervalSince(start) }
            usleep(100_000)
        }
        return nil
    }

    /// Blank 70 (6): a message from the other person shows up in the open chat
    /// by itself, within seconds — also after the chat was covered (a profile
    /// pushed over it, the app in the background) and came back, which used
    /// to stop its refresh for good. What arrives on screen is read.
    func test_b70_liveChat() async throws {
        try await launchSignedIn()
        let me = try await api("POST", "/auth/login", ["identifier": identifier, "password": password])
        let myId = try XCTUnwrap((me["user"] as? [String: Any])?["id"] as? String)
        let convo = try await api("POST", "/conversations", ["targetUserId": myId], as: "priyasharma")
        let conversationId = try XCTUnwrap(convo["conversationId"] as? String, "no conversation: \(convo)")
        let stamp = Int(Date().timeIntervalSince1970) % 1_000_000
        func send(_ text: String) async throws {
            let sent = try await api("POST", "/conversations/\(conversationId)/messages", ["body": text], as: "priyasharma")
            XCTAssertNotNil(sent["message"], "sending as Priya failed: \(sent)")
        }

        bar("lower-nav-messages").tap()
        let chat = firstHittable(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Priya Sharma'")))
        XCTAssertNotNil(chat, "no conversation with Priya in Messages")
        chat?.tap()
        let header = app.staticTexts["@priyasharma"].firstMatch
        XCTAssertTrue(header.waitForExistence(timeout: 10), "the chat didn't open")
        sleep(3)

        // 1 — the chat open: no back, no refresh, no tab switch.
        let first = "Live one \(stamp)"
        try await send(first)
        let t1 = secondsUntilShown(first, timeout: 8)
        note("live chat: open chat showed a new message after \(t1.map { String(format: "%.1f s", $0) } ?? "never")")
        XCTAssertNotNil(t1, "a message sent to the open chat didn't show up by itself")
        XCTAssertLessThanOrEqual(t1 ?? 99, 5, "the open chat took too long to show a new message")
        shot("b70-chat-01-live")

        // The chat is on screen, so what arrived is read: no unread left.
        sleep(1)
        let list = try await api("GET", "/conversations", as: identifier)
        let row = (list["conversations"] as? [[String: Any]])?.first { $0["id"] as? String == conversationId }
        XCTAssertEqual(row?["unreadCount"] as? Int, 0, "a message seen in the open chat still counts as unread")

        // 2 — after a profile was pushed over the chat and popped.
        header.tap()
        XCTAssertTrue(app.navigationBars["Priya Sharma"].waitForExistence(timeout: 10), "Priya's profile didn't open from the chat")
        goBack()
        XCTAssertTrue(header.waitForExistence(timeout: 8), "back didn't return to the chat")
        sleep(1)
        let second = "Live two \(stamp)"
        try await send(second)
        let t2 = secondsUntilShown(second, timeout: 8)
        note("live chat: after a profile and back, \(t2.map { String(format: "%.1f s", $0) } ?? "never")")
        XCTAssertNotNil(t2, "after coming back from a profile the chat stopped showing new messages")
        XCTAssertLessThanOrEqual(t2 ?? 99, 5)
        shot("b70-chat-02-after-profile")

        // 3 — a message that came while the app was in the background is
        // there as soon as it's back.
        XCUIDevice.shared.press(.home)
        sleep(2)
        let third = "Live three \(stamp)"
        try await send(third)
        app.activate()
        let t3 = secondsUntilShown(third, timeout: 8)
        note("live chat: back from the background, \(t3.map { String(format: "%.1f s", $0) } ?? "never")")
        XCTAssertNotNil(t3, "a message sent while the app was away didn't show when it came back")
        XCTAssertLessThanOrEqual(t3 ?? 99, 4)
        // ...and it keeps going afterwards.
        let fourth = "Live four \(stamp)"
        try await send(fourth)
        let t4 = secondsUntilShown(fourth, timeout: 8)
        XCTAssertNotNil(t4, "the chat stopped updating after the app came back")
        XCTAssertLessThanOrEqual(t4 ?? 99, 5)
        shot("b70-chat-03-after-background")
    }

    /// Blank 70 (4): a post shows 260 characters before "Show more" (it was 140).
    /// Seeded by tools/seed_b70_tour.sh: Priya's 300-character "B70 long post"
    /// and 250-character "B70 medium post".
    func test_b70_postShowMoreAt260() async throws {
        try await launchSignedIn()
        let long = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'B70 long post'")).firstMatch
        let medium = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'B70 medium post'")).firstMatch
        for _ in 0..<6 where !(long.exists && medium.exists) { app.swipeUp(); sleep(1) }
        XCTAssertTrue(long.waitForExistence(timeout: 10), "the seeded 300-character post isn't in the feed")
        XCTAssertTrue(medium.exists, "the seeded 250-character post isn't in the feed")

        // The 250-character post shows whole, with no Show more.
        XCTAssertEqual(medium.label.count, 250, "the 250-character post was cut: \(medium.label.count)")
        XCTAssertTrue(medium.label.hasSuffix("DONE"))
        // The 300-character one: its first 260 characters, then Show more.
        XCTAssertEqual(long.label.count, 261, "the long post doesn't show exactly 260 characters (+ …): \(long.label.count)")
        XCTAssertTrue(long.label.hasSuffix("X…"), "the cut isn't at character 260")
        XCTAssertFalse(long.label.contains("TAILEND"))
        let showMore = app.buttons.matching(NSPredicate(format: "label == 'Show more'"))
        XCTAssertEqual(showMore.count, 1, "only the 300-character post should have Show more (the 250 one had it at 140)")
        let more = try XCTUnwrap(showMore.allElementsBoundByIndex.first)
        XCTAssertGreaterThan(more.frame.minY, long.frame.minY, "Show more isn't under the long post")
        if long.frame.maxY > bar("lower-nav-home").frame.minY - 60 { app.swipeUp(); sleep(1) }
        shot("b70-post-01-collapsed")
        more.tap()
        sleep(1)
        let expanded = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'B70 long post'")).firstMatch
        XCTAssertEqual(expanded.label.count, 300, "Show more didn't show the whole post")
        XCTAssertTrue(expanded.label.contains("TAILEND"))
        XCTAssertTrue(app.buttons["Show less"].firstMatch.exists, "no Show less once expanded")
        shot("b70-post-02-expanded")
    }

    /// Blank 70 (7): on the Web Network page a catalogue tool's logo fills the
    /// card's banner instead of sitting small in the middle of it.
    func test_b70_toolLogoFillsBanner() async throws {
        try await launchSignedIn()
        app.buttons["Web Network"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Web Network"].firstMatch.waitForExistence(timeout: 8), "Web Network didn't open")
        let banners = app.otherElements.matching(identifier: "tool-logo-banner")
        let logos = app.images.matching(identifier: "tool-logo")
        let start = Date()
        while logos.count < 2, Date().timeIntervalSince(start) < 20 { usleep(250_000) }
        sleep(2)
        dump("b70-tools-01")
        shot("b70-tools-01-cards")
        XCTAssertGreaterThanOrEqual(logos.count, 2, "no catalogue logos loaded on the Web Network cards")
        var checked = 0, filled = 0
        for logo in logos.allElementsBoundByIndex where logo.exists && !logo.frame.isEmpty {
            guard let banner = banners.allElementsBoundByIndex.first(where: {
                $0.frame.insetBy(dx: -1, dy: -1).contains(logo.frame)
            }) else { continue }
            let b = banner.frame, l = logo.frame
            note("tool logo \(l.size) in banner \(b.size)")
            XCTAssertEqual(b.width / b.height, 16.0 / 9.0, accuracy: 0.05, "the banner isn't 16:9")
            // Full height (on its own colour) or nearly (8 pt each side on
            // white) — it used to be the banner less 28 pt each side. Only a
            // 16 px favicon stops short, at 48 pt (ToolLogoBanner.maxUpscale).
            if l.height >= b.height - 16.5 { filled += 1 } else {
                XCTAssertEqual(l.height, 48, accuracy: 0.5, "a logo sits small in its banner: \(l.size) in \(b.size)")
            }
            XCTAssertEqual(l.midX, b.midX, accuracy: 1)
            checked += 1
        }
        XCTAssertGreaterThanOrEqual(checked, 2, "couldn't match logos to their banners")
        XCTAssertGreaterThanOrEqual(filled, checked - 1, "only a 16 px favicon may stop short of the banner's height")
        app.swipeUp()
        sleep(2)
        shot("b70-tools-02-more-cards")
    }

    /// Blank 70 (3): Search's Clips tab and the clip tiles' corner badge use
    /// the app's Clips icon (the lower nav bar's and the sidebar's play circle)
    /// — screenshots for the visual check; the icon itself is pinned by
    /// Blank70Tests. The tiles need clips: three posted here (their videos
    /// needn't load — the badge sits on the black tile either way).
    func test_b70_searchClipsIcon() async throws {
        try await launchSignedIn()
        let stamp = Int(Date().timeIntervalSince1970)
        for i in 1...3 {
            try await apiPost(as: "arjunmehta", "B70 clip \(stamp) no. \(i)", video: "\(clipBase)/clip\(i).mp4")
        }
        _ = openSearch()
        XCTAssertNotNil(tab("Clips"), "Search has no Clips tab")
        shot("b70-search-01-tabs")
        tab("Clips")?.tap()
        XCTAssertTrue(app.buttons["clip-tile"].firstMatch.waitForExistence(timeout: 10), "no clip tiles")
        sleep(1)
        shot("b70-search-02-clip-tiles")
        // For comparison: the sidebar's Clips row and the bar's Clips item.
        backToSocial()
        bar("lower-nav-home").tap()
        XCTAssertTrue(app.buttons["Clips"].firstMatch.waitForExistence(timeout: 5), "the sidebar has no Clips row")
        shot("b70-search-03-sidebar-reference")
        closeDrawer()
    }
}
