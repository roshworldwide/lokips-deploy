import XCTest

/// Blank 64 harness. The Social feed is one server-built feed of at most 20
/// posts that ends in a Refresh: no load-more, no automatic refresh at post
/// 20. (The "N new posts" pill, back since 2026-10-03, only shows when posts
/// went live after the feed was served: NavBarVerifyTour checks it.) The
/// Videos progress bar scrubs like Instagram's.
/// (Replaces FeedCheckpointTests, which asserted the auto-refresh at post 20
/// that this spec removes.)
/// Needs the local backend on localhost:4000 (NODE_ENV=development, a
/// throwaway local database) seeded by `tools/seed_feed_tour.sh`; skips
/// without it, so it is CI-safe. Screenshots go to $SHOT_DIR when set (export
/// `TEST_RUNNER_SHOT_DIR=` in xcodebuild's environment).
@MainActor
final class FeedOneFeedTests: XCTestCase {
    private let app = XCUIApplication()
    private let identifier = "feedtester"
    private let password = "FeedTest#2026x"

    func test_socialFeedIsOneFeedEndingInRefresh() async throws {
        try await launchSignedIn()
        let seeded = NSPredicate(format: "label BEGINSWITH 'B64 post'")
        XCTAssertTrue(app.staticTexts.matching(seeded).firstMatch.waitForExistence(timeout: 20), "seeded feed didn't load")

        let refresh = app.buttons["Refresh Feed"].firstMatch
        let banner = app.descendants(matching: .any)["feed-refresh-banner"].firstMatch
        var seen = Set<String>()
        for _ in 0..<40 where !(refresh.exists && refresh.isHittable) {
            seen.formUnion(app.staticTexts.matching(seeded).allElementsBoundByIndex.map(\.label))
            app.swipeUp()
            XCTAssertFalse(banner.exists, "the feed refreshed by itself while scrolling")
        }
        seen.formUnion(app.staticTexts.matching(seeded).allElementsBoundByIndex.map(\.label))
        XCTAssertTrue(refresh.exists && refresh.isHittable, "the feed never reached its end")
        XCTAssertLessThanOrEqual(seen.count, 20, "one feed is at most 20 posts, saw \(seen.count)")
        print("B64: one feed showed \(seen.count) seeded posts before the end card")
        shot("feed-end")
        XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label CONTAINS 'new post'")).firstMatch.exists,
                       "nothing went live since the feed was served, yet there's a 'new posts' pill")
        XCTAssertFalse(app.staticTexts["Loading more posts…"].exists, "the social feed doesn't load more")

        // Refresh from the end: a new feed, read from the top.
        refresh.tap()
        // Text or video: once everything has been seen, the fallback feed can
        // open with the followed accounts' videos.
        let topPost = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'B64 '")).firstMatch
        let atTop = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "exists == true AND hittable == true"), object: topPost)
        XCTAssertEqual(XCTWaiter().wait(for: [atTop], timeout: 20), .completed)
        sleep(2)
        XCTAssertFalse(refresh.isHittable, "after Refresh the new feed should start at the top")
        XCTAssertLessThan(topPost.frame.minY, app.windows.firstMatch.frame.height / 2,
                          "after Refresh the new feed should start at the top")
    }

    /// Only time out of the app counts. Reading a post for over 2 minutes and
    /// coming back keeps the feed where it was; going out of the app, however
    /// briefly, brings a new feed (client spec 2026-10-03; it used to take more
    /// than 2 minutes away). Takes about two and a half minutes.
    func test_feedIsKeptAfterAPostAndNewAfterLeavingTheApp() async throws {
        try await launchSignedIn()
        let seeded = NSPredicate(format: "label BEGINSWITH 'B64 '")
        XCTAssertTrue(app.staticTexts.matching(seeded).firstMatch.waitForExistence(timeout: 20), "seeded feed didn't load")
        app.swipeUp()
        sleep(2)
        // On a fresh seed the feed opens with the followed accounts' videos
        // (the newest posts): scroll on until a text post is on screen.
        let textPosts = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'B64 post'"))
        for _ in 0..<10 where !textPosts.allElementsBoundByIndex.contains(where: { isOnScreen($0) }) {
            app.swipeUp()
            sleep(2)
        }
        let before = try onScreenPosts()
        XCTAssertFalse(before.isEmpty, "no seeded post on screen")

        let textPost = try XCTUnwrap(textPosts.allElementsBoundByIndex.first { isOnScreen($0) }, "no text post on screen")
        textPost.tap()
        let detail = app.navigationBars["Post"].firstMatch
        XCTAssertTrue(detail.waitForExistence(timeout: 10), "the post didn't open")
        print("B64-away: reading the post from \(Date().timeIntervalSince1970)")
        sleep(130)
        detail.buttons.firstMatch.tap()
        sleep(3)
        XCTAssertEqual(try onScreenPosts(), before, "coming back from the post replaced or moved the feed")
        print("B64-away: back on the feed at \(Date().timeIntervalSince1970), same posts \(before)")

        XCUIDevice.shared.press(.home)
        print("B64-away: out of the app from \(Date().timeIntervalSince1970)")
        sleep(5)
        app.activate()
        print("B64-away: back in the app at \(Date().timeIntervalSince1970)")
        let deadline = Date().addingTimeInterval(20)
        var after = try onScreenPosts()
        while after == before, Date() < deadline {
            usleep(500_000)
            after = try onScreenPosts()
        }
        XCTAssertNotEqual(after, before, "going out of the app and back should bring a new feed")
        print("B64-away: new feed shows \(after)")
    }

    func test_videoProgressBarScrubs() async throws {
        try await launchSignedIn()
        let videos = app.buttons["lower-nav-videos"].firstMatch
        XCTAssertTrue(videos.waitForExistence(timeout: 20))
        videos.tap()

        let bar = try currentProgressBar()
        XCTAssertTrue(waitFor(bar, timeout: 20) { percent($0) > 0 }, "the video never started playing")
        let caption = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'B64 video'"))
            .allElementsBoundByIndex.first { $0.isHittable }?.label
        XCTAssertNotNil(caption, "the on-screen reel's caption")
        shot("video-before-scrub")

        // Drag along the bar: the video follows the finger and the reels don't page.
        bar.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.5))
            .press(forDuration: 0.3, thenDragTo: bar.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5)))
        let afterDrag = percent(bar)
        XCTAssertTrue((70...90).contains(afterDrag), "dragging to 80% left the bar at \(afterDrag)%")
        if let caption {
            XCTAssertTrue(app.staticTexts[caption].isHittable, "dragging the bar paged to another reel")
        }
        // It plays on from the new spot rather than snapping back.
        sleep(2)
        let later = percent(bar)
        XCTAssertGreaterThan(later, afterDrag, "playback didn't carry on from \(afterDrag)% (now \(later)%)")
        XCTAssertLessThan(later, 100)

        // Tap a point to jump there.
        bar.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.5)).tap()
        let afterTap = percent(bar)
        XCTAssertTrue((18...35).contains(afterTap), "tapping at 25% left the bar at \(afterTap)%")
        print("B64: scrub \(caption ?? "?") drag->\(afterDrag)% +2s->\(later)% tap->\(afterTap)%")
        shot("video-after-tap")

        // Paging still works after scrubbing.
        app.swipeUp()
        sleep(2)
        if let caption {
            XCTAssertFalse(app.staticTexts[caption].isHittable, "swiping up should move to the next reel")
        }

        // Scrubbing leaves the sidebar's own edge swipe working.
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.08, dy: 0.55))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.75, dy: 0.55)))
        XCTAssertTrue(app.buttons["Settings & Privacy"].firstMatch.waitForExistence(timeout: 5),
                      "the edge swipe should still open the sidebar")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.96, dy: 0.5)).tap()
    }

    /// Once nothing unseen is left the server carries on with seen videos,
    /// lap after lap. The app keeps those repeats instead of stopping on the
    /// last reel (four seeded videos, so the later swipes land on repeats).
    func test_videosCarryOnPastTheLastUnseenVideo() async throws {
        try await launchSignedIn()
        let videos = app.buttons["lower-nav-videos"].firstMatch
        XCTAssertTrue(videos.waitForExistence(timeout: 20))
        videos.tap()

        let start = try XCTUnwrap(currentCaption(timeout: 20), "no reel on screen")
        var shown = [start]
        for _ in 0..<6 {
            app.swipeUp()
            guard let next = currentCaption(timeout: 10, other: shown.last) else {
                XCTFail("the pager stopped after \(shown.count) reels: \(shown)")
                break
            }
            shown.append(next)
        }
        print("B64: reels shown \(shown)")
        XCTAssertEqual(shown.count, 7)
        XCTAssertEqual(Set(shown).count, 4, "all four videos, then repeats: \(shown)")
    }

    /// Coming back from View Post keeps the session: the same reel, and the
    /// reels before it.
    func test_videosKeepTheirPlaceAfterViewPost() async throws {
        try await launchSignedIn()
        let videos = app.buttons["lower-nav-videos"].firstMatch
        XCTAssertTrue(videos.waitForExistence(timeout: 20))
        videos.tap()

        let first = try XCTUnwrap(currentCaption(timeout: 20), "no reel on screen")
        app.swipeUp()
        let second = try XCTUnwrap(currentCaption(timeout: 10, other: first), "didn't page to the next reel")

        let window = app.windows.firstMatch.frame
        let viewPost = try XCTUnwrap(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'View Post'"))
            .allElementsBoundByIndex.first { window.contains(CGPoint(x: $0.frame.midX, y: $0.frame.midY)) })
        viewPost.tap()
        let detail = app.navigationBars["Post"].firstMatch
        XCTAssertTrue(detail.waitForExistence(timeout: 10), "View Post didn't open the post")
        sleep(2)
        detail.buttons.firstMatch.tap()

        XCTAssertEqual(currentCaption(timeout: 10), second, "back from View Post should land on the same reel")
        sleep(2)
        XCTAssertEqual(currentCaption(timeout: 2), second, "the reel moved after coming back")
        app.swipeDown()
        XCTAssertEqual(currentCaption(timeout: 10, other: second), first, "the reels before it should still be there")
        print("B64: kept place \(first) -> \(second) across View Post")
    }

    // MARK: Harness

    /// The seeded posts on screen, top to bottom, read from one snapshot: an
    /// element query bound by index fails if the feed is replaced under it.
    private func onScreenPosts() throws -> [String] {
        let window = app.windows.firstMatch.frame
        var found: [(y: CGFloat, label: String)] = []
        func collect(_ node: XCUIElementSnapshot) {
            if node.elementType == .staticText, node.label.hasPrefix("B64 "),
               window.contains(CGPoint(x: node.frame.midX, y: node.frame.midY)) {
                found.append((node.frame.minY, node.label))
            }
            node.children.forEach(collect)
        }
        collect(try app.snapshot())
        return found.sorted { $0.y < $1.y }.map(\.label)
    }

    private func isOnScreen(_ element: XCUIElement) -> Bool {
        let window = app.windows.firstMatch.frame
        return window.contains(CGPoint(x: element.frame.midX, y: element.frame.midY)) && element.isHittable
    }

    /// The caption of the reel on screen (the lazy pager also builds its
    /// neighbours), once it differs from `other`.
    private func currentCaption(timeout: TimeInterval, other: String? = nil) -> String? {
        let captions = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'B64 video'"))
        let deadline = Date().addingTimeInterval(timeout)
        repeat {
            let window = app.windows.firstMatch.frame
            let onScreen = captions.allElementsBoundByIndex
                .first { window.contains(CGPoint(x: $0.frame.midX, y: $0.frame.midY)) && $0.isHittable }?.label
            if let onScreen, onScreen != other { return onScreen }
            usleep(250_000)
        } while Date() < deadline
        return nil
    }

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = name
        add(attachment)
        guard let dir = ProcessInfo.processInfo.environment["SHOT_DIR"] else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: "\(dir)/\(name).png"))
    }

    private func launchSignedIn() async throws {
        var req = URLRequest(url: URL(string: "\(ProcessInfo.processInfo.environment["API_ORIGIN"] ?? "http://localhost:4000")/health")!)
        req.timeoutInterval = 3
        guard let (_, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200 else {
            throw XCTSkip("needs the local backend on localhost:4000 seeded by tools/seed_feed_tour.sh")
        }
        app.launch()
        let signIn = app.buttons["Sign in"].firstMatch
        let home = app.buttons["lower-nav-home"].firstMatch
        for _ in 0..<30 where !signIn.exists && !home.exists { sleep(1) }
        if home.exists {
            // A token from an earlier database 401s and bounces to sign-in.
            _ = signIn.waitForExistence(timeout: 6)
        }
        if home.exists, !signIn.exists {
            home.tap(); sleep(1)
            if app.buttons["Log out @\(identifier)"].firstMatch.waitForExistence(timeout: 3) {
                app.coordinate(withNormalizedOffset: CGVector(dx: 0.96, dy: 0.5)).tap(); sleep(1)
                return
            }
            let other = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Log out @'")).firstMatch
            if other.exists { other.tap() }
            XCTAssertTrue(signIn.waitForExistence(timeout: 15))
        }
        guard signIn.exists else { return }
        signIn.tap()
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        field.tap(); field.typeText(identifier)
        app.buttons["Next"].firstMatch.tap()
        let secure = app.secureTextFields.firstMatch
        XCTAssertTrue(secure.waitForExistence(timeout: 10))
        secure.tap(); secure.typeText(password)
        app.buttons["Log in"].firstMatch.tap()
        XCTAssertTrue(home.waitForExistence(timeout: 20), "didn't land on the Social page after logging in")
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for label in ["Allow", "Don’t Allow", "OK"] where springboard.alerts.buttons[label].waitForExistence(timeout: 2) {
            springboard.alerts.buttons[label].tap()
            break
        }
    }

    /// The on-screen reel's bar (the lazy pager also builds its neighbours).
    private func currentProgressBar() throws -> XCUIElement {
        let bars = app.descendants(matching: .any).matching(identifier: "reel-progress")
        XCTAssertTrue(bars.firstMatch.waitForExistence(timeout: 20), "no video progress bar")
        let window = app.windows.firstMatch.frame
        return try XCTUnwrap(bars.allElementsBoundByIndex.first { window.contains(CGPoint(x: $0.frame.midX, y: $0.frame.midY)) })
    }

    private func percent(_ bar: XCUIElement) -> Int {
        Int(((bar.value as? String) ?? "").components(separatedBy: " ").first ?? "") ?? -1
    }

    private func waitFor(_ bar: XCUIElement, timeout: TimeInterval, _ ok: (XCUIElement) -> Bool) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while !ok(bar) {
            guard Date() < deadline else { return false }
            usleep(250_000)
        }
        return true
    }
}
