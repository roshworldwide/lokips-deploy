import XCTest

/// Harness tour for the lower nav bar (Home · Clips · Opinions · Messages —
/// Search is the header's magnifying glass, Profile is in the sidebar) on
/// Social, since Blank 70 on the inbox and the Opinions home too, and since
/// 1.0.19 on Search (Home current, as the FrostGlass mock draws it), the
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

        // 04 — Search (the header's magnifying glass): the bar, Home current (the
        // FrostGlass mock, 1.0.19), out of the way while typing; results carry
        // no Clubs section.
        app.buttons["feed-header-search"].firstMatch.tap()
        let search = app.textFields["Search people, topics, AI tools"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 8), "Search screen didn't open")
        assertBarShown("Search")
        assertCurrent("lower-nav-home", on: "Search")
        noMoreController("Search")
        shot("04a-search")
        search.tap()
        search.typeText("navbar")
        sleep(3)
        assertBarHidden("Search while typing")
        noClubs("search suggestions")
        shot("04b-search-suggestions")
        search.typeText("\n")
        sleep(4)
        XCTAssertTrue(app.buttons["Posts"].firstMatch.exists || app.staticTexts["Posts"].firstMatch.exists,
                      "search results didn't load")
        noClubs("search results")
        assertBarShown("Search results")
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
        let search = app.textFields["Search people, topics, AI tools"].firstMatch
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

    private let searchPlaceholder = "Search people, topics, AI tools"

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

    // MARK: - Blank 71 (client 2026-10-08)
    // Seeds: seed_navbar_tour.sh + seed_opinions_tour.sh + seed_b71_tour.sh, the
    // backend behind tools/delay_proxy.py (the inbox check holds its list back).
    // test_b71_feedVideo… instead needs seed_clips.sh served slowly (see it).

    private func proxyDelay(_ prefix: String, ms: Int) async throws {
        var req = URLRequest(url: URL(string: "\(apiOrigin)/__delay")!)
        req.httpMethod = "POST"
        req.httpBody = try JSONSerialization.data(withJSONObject: ["prefix": prefix, "ms": ms])
        guard let (_, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200 else {
            throw XCTSkip("needs tools/delay_proxy.py in front of the backend at \(apiOrigin)")
        }
    }

    /// Every request of `user`'s (by its session token), its logout aside, held `ms`.
    private func proxyHold(user: String, ms: Int) async throws {
        var req = URLRequest(url: URL(string: "\(apiOrigin)/__delay")!)
        req.httpMethod = "POST"
        req.httpBody = try JSONSerialization.data(withJSONObject: ["user": user, "ms": ms])
        guard let (_, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200 else {
            throw XCTSkip("needs tools/delay_proxy.py in front of the backend at \(apiOrigin)")
        }
    }

    private func proxyReset() async { await Self.resetProxy(at: apiOrigin) }

    private nonisolated static func resetProxy(at origin: String) async {
        var req = URLRequest(url: URL(string: "\(origin)/__delay/reset")!)
        req.httpMethod = "POST"
        _ = try? await URLSession.shared.data(for: req)
    }

    /// On screen between the top bar and the bottom of the window. From one
    /// snapshot: an element scrolling away between two queries fails a test.
    private func isVisible(_ element: XCUIElement) -> Bool {
        guard let snapshot = try? element.snapshot() else { return false }
        let window = app.windows.firstMatch.frame
        let f = snapshot.frame
        return !f.isEmpty && f.midY > 110 && f.midY < window.maxY - 60 && f.midX > 0 && f.midX < window.maxX
    }

    /// Blank 71 (1): the Messages page before its list arrives keeps the lower
    /// nav bar at the bottom — it sat in the middle of the screen until the
    /// inbox loaded.
    func test_b71_inboxBarStaysAtTheBottomWhileTheListLoads() async throws {
        // Signed in first; then the app opened again with its inbox loads (at
        // launch, and the page's own) held back.
        try await launchSignedIn()
        app.terminate()
        try await proxyDelay("/api/v1/conversations", ms: 15000)
        let origin = apiOrigin
        addTeardownBlock { await Self.resetProxy(at: origin) }
        app.launch()
        XCTAssertTrue(bar("lower-nav-home").waitForExistence(timeout: 20), "the app didn't open signed in")
        dismissSystemAlerts()
        bar("lower-nav-messages").tap()
        XCTAssertTrue(app.navigationBars["Messages"].firstMatch.waitForExistence(timeout: 8), "inbox didn't open")
        let spinner = app.activityIndicators.firstMatch
        XCTAssertTrue(spinner.waitForExistence(timeout: 5), "the inbox had loaded already: nothing to check")
        let window = app.windows.firstMatch.frame
        let home = bar("lower-nav-home")
        XCTAssertTrue(home.waitForExistence(timeout: 3), "no bar on the loading inbox")
        assertBarShown("the inbox while its list loads")
        XCTAssertGreaterThan(home.frame.minY, window.maxY - 120,
                             "the bar sits mid-screen while the inbox loads: \(home.frame) in \(window)")
        note("inbox loading: bar at y \(home.frame.minY) of \(window.height)")
        shot("b71-inbox-1-loading")
        let barTop = home.frame.minY

        await proxyReset()
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Priya Sharma'")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 30), "the list never came")
        XCTAssertEqual(bar("lower-nav-home").frame.minY, barTop, accuracy: 1, "the bar moved when the list came")
        shot("b71-inbox-2-loaded")
    }

    /// Blank 71 (2): a chat opens at its latest message and stays there — it
    /// opened at the top of the page and scrolled down a moment later, every
    /// time. An older page loading above doesn't move the list either.
    /// The seed's chat: "B71 message 01" … "60"; the first page is 11–60.
    func test_b71_chatOpensAtItsLatestMessage() async throws {
        try await launchSignedIn()
        let origin = apiOrigin
        addTeardownBlock { await Self.resetProxy(at: origin) }
        bar("lower-nav-messages").tap()
        for round in 1...3 {
            // The third time, the messages take 2.5 s to come, as over a
            // phone's network: they still land at the latest one.
            if round == 3 { try await proxyDelay("/api/v1/conversations/", ms: 2500) }
            let chat = firstHittable(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Priya Sharma'")))
            XCTAssertNotNil(chat, "no chat with Priya")
            chat?.tap()
            watchChatOpening(round: round, seconds: round == 3 ? 7 : 5)
            if round == 3 { await proxyReset() }
            goBack()
            XCTAssertTrue(app.navigationBars["Messages"].firstMatch.waitForExistence(timeout: 8))
        }

        // Older messages: scroll to the top and load the page before; what was
        // at the top stays where it was.
        let chat = firstHittable(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Priya Sharma'")))
        chat?.tap()
        XCTAssertTrue(app.staticTexts["B71 message 60"].firstMatch.waitForExistence(timeout: 10))
        let loadOlder = app.buttons["Load older messages"].firstMatch
        for _ in 0..<12 where !isVisible(loadOlder) { app.swipeDown(); usleep(300_000) }
        XCTAssertTrue(isVisible(loadOlder), "couldn't scroll up to Load older messages")
        let top = app.staticTexts["B71 message 11"].firstMatch
        XCTAssertTrue(isVisible(top), "message 11 should be at the top of the first page")
        let before = top.frame.minY
        loadOlder.tap()
        let older = app.staticTexts["B71 message 10"].firstMatch
        XCTAssertTrue(older.waitForExistence(timeout: 10), "the older page didn't load")
        sleep(1)
        XCTAssertTrue(isVisible(top), "loading older messages moved the list away from where it was")
        note("load older: message 11 at y \(before) before, \(top.frame.minY) after")
        XCTAssertFalse(isVisible(app.staticTexts["B71 message 60"].firstMatch), "it jumped back to the bottom")
        shot("b71-chat-3-older-loaded")
    }

    /// Blank 71 (2), with what real chats have: shared clips and photos whose
    /// size is known only once their media loads — slowly here. The latest
    /// message (the chat photo) is on screen from the start and stays put
    /// while the cards above it take their size. Needs seed_share_tour.sh run
    /// after seed_b71_tour.sh (its cards and photo are the chat's latest), its
    /// media served slowly: `serve_clips.py <media> 8766 2000 150`.
    func test_b71_chatWithSharesOpensAndStaysAtItsLatest() async throws {
        try await launchSignedIn()
        bar("lower-nav-messages").tap()
        // The row's middle: beside a short preview ("📷 Photo") it's empty
        // space, which a tap used to fall through. (Her avatar opens her photo.)
        let header = app.staticTexts["@priyasharma"].firstMatch
        let row = firstHittable(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Priya Sharma, '")))
        XCTAssertNotNil(row, "no chat with Priya")
        row?.tap()
        let opened = header.waitForExistence(timeout: 5)
        XCTAssertTrue(opened, "a tap on the middle of the row didn't open the chat")
        if !opened { app.staticTexts["Priya Sharma"].firstMatch.tap(); _ = header.waitForExistence(timeout: 5) }
        XCTAssertTrue(header.exists, "the chat didn't open")
        let photo = app.descendants(matching: .any).matching(identifier: "chat-photo").firstMatch
        let early = app.staticTexts["B71 message 12"].firstMatch
        let window = app.windows.firstMatch.frame
        let start = Date()
        var firstSeen: TimeInterval?
        var bottoms: [CGFloat] = []
        var earlyShown = false
        while Date().timeIntervalSince(start) < 10 {
            if let snap = try? photo.snapshot(), snap.frame.midY > 110, snap.frame.maxY < window.maxY {
                if firstSeen == nil { firstSeen = Date().timeIntervalSince(start) }
                bottoms.append(snap.frame.maxY)
            }
            if isVisible(early) { earlyShown = true }
            usleep(150_000)
        }
        note("chat with shares: photo seen after \(firstSeen.map { String(format: "%.2f s", $0) } ?? "never"), "
             + "bottom y \(bottoms.min() ?? -1)…\(bottoms.max() ?? -1) over \(bottoms.count) looks, early shown \(earlyShown)")
        shot("b71-chat-shares-opened")
        XCTAssertNotNil(firstSeen, "the latest message (the photo) never showed")
        XCTAssertFalse(earlyShown, "the chat showed its older messages first")
        XCTAssertLessThan((bottoms.max() ?? 0) - (bottoms.min() ?? 0), 2,
                          "the latest message moved while the cards above it loaded — the chat didn't stay at its latest")
    }

    /// From the tap on a chat: watches its first seconds.
    private func watchChatOpening(round: Int, seconds: TimeInterval = 5, file: StaticString = #filePath, line: UInt = #line) {
        let latest = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'B71 message 60'")).firstMatch
        let early = ["B71 message 11", "B71 message 12", "B71 message 13", "B71 message 15", "B71 message 16"]
            .map { app.staticTexts[$0].firstMatch }
        let start = Date()
        var firstSeen: TimeInterval?
        var positions: [CGFloat] = []
        var earlyShown: [String] = []
        while Date().timeIntervalSince(start) < seconds {
            if isVisible(latest) {
                if firstSeen == nil { firstSeen = Date().timeIntervalSince(start) }
                positions.append(latest.frame.midY)
            }
            for e in early where isVisible(e) && !earlyShown.contains(e.label) { earlyShown.append(e.label) }
            usleep(100_000)
        }
        note("chat open \(round): latest seen after \(firstSeen.map { String(format: "%.2f s", $0) } ?? "never"), "
             + "y \(positions.min() ?? -1)…\(positions.max() ?? -1), early shown: \(earlyShown)")
        XCTAssertNotNil(firstSeen, "round \(round): the latest message never showed", file: file, line: line)
        XCTAssertTrue(earlyShown.isEmpty, "round \(round): the chat showed its older messages first (\(earlyShown))",
                      file: file, line: line)
        XCTAssertLessThan((positions.max() ?? 0) - (positions.min() ?? 0), 2,
                          "round \(round): the latest message moved after it showed — the chat scrolled", file: file, line: line)
        shot("b71-chat-\(round)-opened")
    }

    /// Blank 71 (3): Opinions cards show the whole L.topic — long ones a size
    /// smaller, never cut off — with a smaller @username and a one-line
    /// "N opinions · Created …". Checked by eye on the screenshots (the
    /// accessibility label carries the whole name either way).
    func test_b71_opinionsCardsShowWholeTopicNames() async throws {
        try await launchSignedIn()
        bar("lower-nav-opinions").tap()
        XCTAssertTrue(app.buttons["My Opinions"].firstMatch.waitForExistence(timeout: 10), "Opinions didn't open")
        sleep(2)
        shot("b71-opinions-1-top")
        dump("b71-opinions-1-top")
        for slug in ["CricketvsFootballWhoOwnsTheWeekend", "IndiaVsPakistanWorldCupFinal2026Debate", "JantarMantarProtest2026", "CricketvsFootball"] {
            let card = app.otherElements["topic-card-\(slug)"].firstMatch
            for _ in 0..<8 where !isVisible(card) { app.swipeUp(); usleep(400_000) }
            XCTAssertTrue(card.exists, "no card for L.\(slug)")
            let label = card.buttons.firstMatch.label
            XCTAssertTrue(label.contains("L.\(slug)"), "the card's name isn't L.\(slug): \(label)")
            note("card L.\(slug): \(label)")
        }
        app.swipeDown(); app.swipeDown(); sleep(1)
        shot("b71-opinions-2-long-names")
        // The longest one's thread: its whole name in the header.
        let longest = app.otherElements["topic-card-IndiaVsPakistanWorldCupFinal2026Debate"].firstMatch
        for _ in 0..<8 where !isVisible(longest) { app.swipeUp(); usleep(400_000) }
        longest.buttons["View opinion thread"].firstMatch.tap()
        sleep(2)
        shot("b71-opinions-3-long-thread-header")
        goBack()
    }

    /// Blank 71 (5): a profile's L.Topics tab lists the topics that account
    /// started — yours on your profile, theirs on someone else's — and a card
    /// opens its thread.
    func test_b71_profileListsTheLTopicsItsAccountStarted() async throws {
        try await launchSignedIn()
        openFromSidebar("Profile")
        let handle = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "@\(identifier)")).firstMatch
        XCTAssertTrue(handle.waitForExistence(timeout: 10), "own profile didn't open")
        let tab = app.buttons["L.Topics"].firstMatch
        XCTAssertTrue(tab.waitForExistence(timeout: 5), "no L.Topics tab on the profile")
        tab.tap()
        let mine = app.otherElements["topic-card-Diwali2026"].firstMatch
        _ = mine.waitForExistence(timeout: 5)
        for _ in 0..<6 where !isVisible(mine) { app.swipeUp(); usleep(400_000) }
        if !mine.exists { shot("b71-profile-0-missing"); dump("b71-profile-0-missing") }
        XCTAssertTrue(mine.exists, "your L.Diwali2026 isn't on your profile")
        XCTAssertFalse(app.otherElements["topic-card-Delhiprotest2026"].firstMatch.exists, "someone else's topic on your profile")
        sleep(1)
        shot("b71-profile-1-own-ltopics")

        // Priya's profile (from your Following list): her three.
        let following = app.buttons.matching(NSPredicate(format: "label ENDSWITH 'Following' AND label != 'Following'")).firstMatch
        for _ in 0..<4 where !isVisible(following) { app.swipeDown(); usleep(300_000) }
        following.tap()
        let priya = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "@priyasharma")).firstMatch
        XCTAssertTrue(priya.waitForExistence(timeout: 10), "Priya isn't in your Following list")
        priya.tap()
        XCTAssertTrue(app.navigationBars["Priya Sharma"].waitForExistence(timeout: 10), "Priya's profile didn't open")
        app.buttons["L.Topics"].firstMatch.tap()
        for slug in ["JantarMantarProtest2026", "WorkFromHome", "Delhiprotest2026"] {
            let card = app.otherElements["topic-card-\(slug)"].firstMatch
            for _ in 0..<6 where !card.exists { app.swipeUp(); usleep(300_000) }
            XCTAssertTrue(card.exists, "Priya's L.\(slug) isn't on her profile")
        }
        XCTAssertFalse(app.otherElements["topic-card-Diwali2026"].firstMatch.exists, "your topic on Priya's profile")
        app.swipeDown(); app.swipeDown(); sleep(1)
        shot("b71-profile-2-priya-ltopics")

        // A card opens its thread in Opinions.
        let card = app.otherElements["topic-card-JantarMantarProtest2026"].firstMatch
        for _ in 0..<6 where !isVisible(card) { app.swipeUp(); usleep(300_000) }
        card.buttons["View opinion thread"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.JantarMantarProtest2026"].waitForExistence(timeout: 10),
                      "the card didn't open its thread")
        shot("b71-profile-3-thread")
    }

    /// Drawer → Account options → Add an existing account, as `handle`.
    private func addExistingAccount(_ handle: String, file: StaticString = #filePath, line: UInt = #line) {
        if !drawerOpen { bar("lower-nav-home").tap(); sleep(1) }
        let options = app.buttons["Account options"].firstMatch
        XCTAssertTrue(options.waitForExistence(timeout: 5), "no Account options", file: file, line: line)
        let add = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Add an existing account'")).firstMatch
        if !(add.exists && add.isHittable) { options.tap() }
        XCTAssertTrue(add.waitForExistence(timeout: 5), "no Add an existing account", file: file, line: line)
        add.tap()
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10), "the add-account form didn't open", file: file, line: line)
        field.tap(); field.typeText(handle)
        app.buttons["Next"].firstMatch.tap()
        let secure = app.secureTextFields.firstMatch
        XCTAssertTrue(secure.waitForExistence(timeout: 10), "no password step", file: file, line: line)
        secure.tap(); secure.typeText(password)
        app.buttons["Log in"].firstMatch.tap()
        XCTAssertTrue(bar("lower-nav-home").waitForExistence(timeout: 20), "didn't come back signed in as @\(handle)",
                      file: file, line: line)
        sleep(2)
        dismissSystemAlerts()
    }

    /// Whose drawer this is ("Log out @…"), by opening it; leaves it closed.
    private func signedInHandle() -> String? {
        if !drawerOpen { bar("lower-nav-home").tap(); sleep(1) }
        let logout = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Log out @'")).firstMatch
        let handle = logout.waitForExistence(timeout: 5) ? String(logout.label.dropFirst("Log out @".count)) : nil
        closeDrawer()
        return handle
    }

    /// Ends `handle`'s every session from "another device" (a password reset
    /// or "log out of all devices" there).
    private func endSessionsElsewhere(_ handle: String) async throws {
        let other = try await api("POST", "/auth/login", ["identifier": handle, "password": password])
        let token = try XCTUnwrap(other["token"] as? String, "couldn't log \(handle) in elsewhere")
        var revoke = URLRequest(url: URL(string: "\(apiOrigin)/api/v1/auth/logout-all")!)
        revoke.httpMethod = "POST"
        revoke.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        _ = try await URLSession.shared.data(for: revoke)
    }

    /// Blank 71 (6): with several accounts on the device, logging one out
    /// leaves the others signed in — the next one takes over, past any whose
    /// session ended meanwhile; and the account in use signed out from
    /// elsewhere (another device: a password reset, "log out of all devices")
    /// is the only one that goes. Both signed every account on the device out.
    /// Needs seed_b71_tour.sh (its chitra_nair_official is the fourth account).
    func test_b71_loggingOutOneAccountKeepsTheOthers() async throws {
        try await launchSignedIn()
        let origin = apiOrigin
        addTeardownBlock { await Self.resetProxy(at: origin) }
        addExistingAccount("chitra_nair_official")
        addExistingAccount("priyasharma")
        addExistingAccount("arjunmehta")
        XCTAssertEqual(signedInHandle(), "arjunmehta")

        // navtester — the first account on the device — signed out of
        // everywhere from another phone: its session here is dead.
        try await endSessionsElsewhere(identifier)

        // Log Arjun out, with requests of his still on their way (every one
        // held 8 s, as over a phone's network; they're turned down after the
        // logout). The next account takes over: Priya, the latest other one.
        try await proxyHold(user: "arjunmehta", ms: 8000)
        bar("lower-nav-messages").tap()
        XCTAssertTrue(app.navigationBars["Messages"].firstMatch.waitForExistence(timeout: 8))
        let avatar = app.buttons.matching(NSPredicate(format: "label == 'Open navigation'")).allElementsBoundByIndex
            .first(where: \.isHittable)
        XCTAssertNotNil(avatar, "no drawer avatar on the inbox")
        avatar?.tap()
        let logoutArjun = app.buttons["Log out @arjunmehta"].firstMatch
        XCTAssertTrue(logoutArjun.waitForExistence(timeout: 5))
        logoutArjun.tap()
        let signIn = app.buttons["Sign in"].firstMatch
        sleep(12) // the held requests land, after the logout
        await proxyReset()
        XCTAssertFalse(signIn.exists, "logging one account out signed every account out")
        let reached = signIn.exists ? nil : signedInHandle()
        XCTAssertEqual(reached, "priyasharma", "the next account didn't take over")
        if !signIn.exists {
            bar("lower-nav-home").tap(); sleep(1)
            app.buttons["Account options"].firstMatch.tap(); sleep(1)
            XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS '@chitra_nair_official'")).firstMatch.exists,
                          "the other accounts should still be on the device")
            XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label CONTAINS '@arjunmehta'")).firstMatch.exists,
                           "Arjun is still offered after logging out")
            shot("b71-accounts-1-after-logout")
            closeDrawer()
        } else {
            shot("b71-accounts-1-signed-out")
        }

        // Priya — the account in use — signed out of everywhere from another
        // phone: her session here is turned down on the app's next request,
        // and only she goes; the next account with a live session takes over.
        guard !signIn.exists else { return }
        try await endSessionsElsewhere("priyasharma")
        bar("lower-nav-messages").tap() // the inbox asks the server at once
        let toast = app.staticTexts["@priyasharma was signed out."].firstMatch
        var sawToast = false
        let start = Date()
        while Date().timeIntervalSince(start) < 15, !sawToast {
            if toast.exists { sawToast = true; shot("b71-accounts-2-signed-out-elsewhere") } else { usleep(100_000) }
        }
        XCTAssertTrue(sawToast, "no word that Priya was signed out")
        XCTAssertFalse(signIn.waitForExistence(timeout: 3), "a session ended elsewhere signed every account out")
        backToSocial()
        XCTAssertEqual(signedInHandle(), "chitra_nair_official", "the next account with a live session didn't take over")
        bar("lower-nav-home").tap(); sleep(1)
        app.buttons["Account options"].firstMatch.tap(); sleep(1)
        XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label CONTAINS '@priyasharma'")).firstMatch.exists,
                       "Priya's ended session is still offered")
        shot("b71-accounts-3-chitra")
        closeDrawer()
    }

    /// Share of a screen element's pixels that are near black.
    private func darkShare(of element: XCUIElement) -> Double {
        let screenshot = XCUIScreen.main.screenshot()
        let image = screenshot.image
        guard let cg = image.cgImage else { return 1 }
        let window = app.windows.firstMatch.frame
        let f = element.frame.intersection(window)
        guard !f.isEmpty else { return 1 }
        let scale = CGFloat(cg.width) / window.width
        let rect = CGRect(x: f.minX * scale, y: f.minY * scale, width: f.width * scale, height: f.height * scale).integral
        guard let crop = cg.cropping(to: rect) else { return 1 }
        let side = 48
        var pixels = [UInt8](repeating: 0, count: side * side * 4)
        let drawn: Bool = pixels.withUnsafeMutableBytes { buf in
            guard let ctx = CGContext(data: buf.baseAddress, width: side, height: side, bitsPerComponent: 8,
                                      bytesPerRow: side * 4, space: CGColorSpaceCreateDeviceRGB(),
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            ctx.draw(crop, in: CGRect(x: 0, y: 0, width: side, height: side))
            return true
        }
        guard drawn else { return 1 }
        var dark = 0
        for i in stride(from: 0, to: pixels.count, by: 4) where pixels[i] < 24 && pixels[i + 1] < 24 && pixels[i + 2] < 24 {
            dark += 1
        }
        return Double(dark) / Double(side * side)
    }

    /// Blank 71 (4): a video card in the feed never goes blank black when it's
    /// scrolled onto — its poster stays up until the clip's own frames show.
    /// Needs the clips (seed_clips.sh after seed_navbar_tour.sh) served SLOWLY,
    /// as a phone network would: `serve_clips.py <dir> 8765 3000 150`.
    func test_b71_feedVideoNeverGoesBlankBlack() async throws {
        try await launchSignedIn()
        let video = app.otherElements["post-video"].firstMatch
        for _ in 0..<10 where !isVisible(video) { app.swipeUp(); usleep(500_000) }
        XCTAssertTrue(video.exists, "no video post in the feed (seed_clips.sh)")
        // Let it play: poster and clip are both loaded by then.
        var playing = false
        let start = Date()
        while Date().timeIntervalSince(start) < 30, !playing {
            playing = isVisible(video) && !app.activityIndicators.matching(NSPredicate(format: "label == 'Loading video'")).firstMatch.exists && darkShare(of: video) < 0.6
            if !playing { usleep(500_000) }
        }
        note("first play: \(playing ? "frames after \(Int(Date().timeIntervalSince(start))) s" : "never")")
        shot("b71-video-1-playing")

        // Away (another video plays, or none) and back: the card must show its
        // poster, then its frames — never a black box.
        app.swipeUp(); app.swipeUp(); sleep(2)
        app.swipeDown(); app.swipeDown()
        var samples: [Double] = []
        var blackSamples = 0
        let back = Date()
        while Date().timeIntervalSince(back) < 6 {
            if isVisible(video) {
                let share = darkShare(of: video)
                samples.append(share)
                if share > 0.75 { blackSamples += 1; if blackSamples == 1 { shot("b71-video-2-black") } }
            }
            usleep(200_000)
        }
        note("back on the video: dark shares \(samples.map { String(format: "%.2f", $0) })")
        shot("b71-video-3-back")
        XCTAssertFalse(samples.isEmpty, "the video card wasn't back on screen")
        XCTAssertEqual(blackSamples, 0, "the video card went blank black while its clip loaded")
    }

    // MARK: - Search admin cards (Admin Dev Handoff, FrostGlass mock)
    // Seeds: seed_navbar_tour.sh + seed_search_cards.sh (the mock's content:
    // hashtag posts over 7 days, the six cards published through
    // /admin/hero-cards with a local ADMIN_TOKENS), then a backend restart so
    // the categorizer has run.

    private func text(ignoringCase label: String) -> XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label ==[c] %@", label)).firstMatch
    }

    /// Trending: the admin's hero, then "Rising in India" in the mock's order
    /// with categories; the hero opens its hashtags. News: both heroes, "More
    /// stories", then the #news posts; an article opens in the in-app browser.
    /// Screenshots in light (and TEST_RUNNER_NAVTOUR_THEME=dark) for the mock.
    func test_searchAdminCards() async throws {
        if let theme = ProcessInfo.processInfo.environment["NAVTOUR_THEME"] {
            app.launchArguments += ["-lokips_theme", theme]
        }
        let suffix = ProcessInfo.processInfo.environment["NAVTOUR_THEME"].map { "-\($0)" } ?? ""
        try await launchSignedIn()
        _ = openSearch()
        tab("Trending")?.tap()
        let hero = app.staticTexts["Paper leak protest turns violent outside CBSE HQ. Police lathi-charge, 19 detained."].firstMatch
        XCTAssertTrue(hero.waitForExistence(timeout: 15), "no Trending hero")
        // Kickers are drawn uppercase ("LIVE · DELHI", "1 · POLITICS").
        XCTAssertTrue(text(ignoringCase: "Live · Delhi").exists, "the hero's badge is missing")
        XCTAssertTrue(app.staticTexts["19.2K posts on Lokips"].firstMatch.exists, "the hero's count is missing")
        // The admin's chips, as many whole ones as fit beside the button
        // ("Politics" doesn't, on a 6.3" phone).
        for chip in ["#PaperLeak", "#Delhi"] {
            XCTAssertTrue(app.staticTexts[chip].firstMatch.exists, "the hero has no \(chip) chip")
        }
        XCTAssertTrue(app.staticTexts["Rising in India"].firstMatch.exists, "no Rising in India header")
        // The mock's lower nav bar, Home current: Search is part of Home.
        assertBarShown("Search")
        assertCurrent("lower-nav-home", on: "Search")
        // Rows show each tag as people write it ("#PaperLeak2026", not the stored "#paperleak2026").
        for (rank, category, tag) in [(1, "Politics", "#PaperLeak2026"), (2, "Sports", "#INDvsAUS"),
                                      (3, "Tech", "#GPT6"), (4, "Startups", "#ZeptoIPO")] {
            XCTAssertTrue(text(ignoringCase: "\(rank) · \(category)").waitForExistence(timeout: 5),
                          "row \(rank) isn't \(category)")
            XCTAssertTrue(app.staticTexts[tag].firstMatch.exists, "row \(rank) isn't \(tag)")
        }
        sleep(1)
        shot("search-cards-1-trending\(suffix)")
        app.swipeUp(); sleep(1)
        shot("search-cards-2-trending-list\(suffix)")
        app.swipeDown(); app.swipeDown(); sleep(1)

        hero.tap()
        let post = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Students outside CBSE HQ'")).firstMatch
        XCTAssertTrue(post.waitForExistence(timeout: 15), "the hero didn't open #PaperLeak2026 #Delhi")
        assertBarHidden("a card's hashtag results")
        sleep(1)
        shot("search-cards-3-hero-opened-hashtag\(suffix)")
        app.navigationBars.buttons.firstMatch.tap()
        sleep(1)

        XCTAssertNotNil(tab("News"), "no News tab")
        tab("News")?.tap()
        let newsHero = app.staticTexts["CBSE cancels Class 12 physics exam nationwide after paper leak claims."].firstMatch
        XCTAssertTrue(newsHero.waitForExistence(timeout: 15), "no News hero 1")
        XCTAssertTrue(app.staticTexts["Nifty ends 220 pts down; Infosys & TCS lead the selloff in IT basket."].firstMatch.exists,
                      "no News hero 2")
        XCTAssertTrue(text(ignoringCase: "Markets").exists, "News hero 2's badge is missing")
        for chip in ["Education", "Reuters", "Finance", "Mint"] {
            XCTAssertTrue(app.staticTexts[chip].firstMatch.exists, "a News hero has no \(chip) chip")
        }
        XCTAssertTrue(app.staticTexts["More stories"].firstMatch.exists, "no More stories header")
        XCTAssertTrue(text(ignoringCase: "The Hindu · 3h").exists, "the first story's source is missing")
        sleep(1)
        shot("search-cards-4-news\(suffix)")
        app.swipeUp(); sleep(1)
        shot("search-cards-5-news-posts\(suffix)")
        app.swipeDown(); app.swipeDown(); sleep(1)

        let article = app.staticTexts["India–Myanmar defence dialogue in Guwahati."].firstMatch
        XCTAssertTrue(article.waitForExistence(timeout: 5), "no The Hindu row")
        article.tap()
        // SFSafariViewController: "Done" before iOS 26, an X ("Close") since.
        let close = app.buttons.matching(NSPredicate(format: "label IN {'Done', 'Close'}")).firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 10), "the article didn't open in the in-app browser")
        sleep(3)
        shot("search-cards-6-article-open\(suffix)")
        // A plain .tap() on the browser's button doesn't always land (a remote
        // view); tap its centre.
        close.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        sleep(2)
        XCTAssertTrue(article.waitForExistence(timeout: 5), "closing the article didn't return to News")
    }
}
