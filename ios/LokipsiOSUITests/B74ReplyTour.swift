import XCTest

/// Blank 74 checks: the reply composer opened from a reply row (the sheet's
/// shape, the keyboard, closing and reopening), the composer opened from the
/// feed on a photo or video post (the replied-to media shows), and the Clips
/// grid on Search (ready when the section opens). Needs the real backend on
/// localhost:4000 seeded by `tools/seed_navbar_tour.sh` then
/// `tools/seed_b74_tour.sh` (and `tools/seed_clips.sh` for the clips check),
/// with the media served by `tools/serve_clips.py` on :8765; skips when the
/// backend isn't reachable, so it is CI-safe. Screenshots and notes go to
/// $SHOT_DIR (export `TEST_RUNNER_SHOT_DIR=`).
@MainActor
final class B74ReplyTour: XCTestCase {
    private let identifier = "navtester"
    private let password = "NavTest#2026x"
    private var app = XCUIApplication()
    private var notes: [String] = []

    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private var apiOrigin: String { env["API_ORIGIN"] ?? "http://localhost:4000" }
    private var shotDir: String? { env["SHOT_DIR"] }

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: "\(dir)/\(name).png"))
    }

    private func dump(_ name: String) {
        guard let dir = shotDir else { return }
        try? app.debugDescription.write(toFile: "\(dir)/\(name).txt", atomically: true, encoding: .utf8)
    }

    private func note(_ line: String) {
        notes.append(line)
        print("B74TOUR: \(line)")
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? notes.joined(separator: "\n").write(toFile: "\(dir)/notes-\(name).txt", atomically: true, encoding: .utf8)
    }

    // MARK: - Launch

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

    private func signInIfNeeded() {
        let signIn = app.buttons["Sign in"].firstMatch
        let home = app.buttons["lower-nav-home"].firstMatch
        for _ in 0..<30 where !signIn.exists && !home.exists { sleep(1) }
        if home.exists, signIn.waitForExistence(timeout: 8) {
            note("stale session bounced to the sign-in screen")
        }
        if home.exists, !signIn.exists {
            home.tap(); sleep(1)
            if app.buttons["Log out @\(identifier)"].firstMatch.waitForExistence(timeout: 3) {
                closeDrawer(); return
            }
            let other = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Log out @'")).firstMatch
            if other.exists { other.tap() }
            XCTAssertTrue(signIn.waitForExistence(timeout: 15), "log out didn't return to the sign-in screen")
        }
        guard signIn.exists else { return }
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

    private func closeDrawer() {
        let scrim = app.buttons["Close menu"].firstMatch
        if scrim.exists, scrim.isHittable { scrim.tap(); sleep(1) }
    }

    // MARK: - Finding things

    private func text(_ prefix: String) -> XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
    }

    /// Scrolls the feed until a post whose text starts with `prefix` is on screen.
    private func scrollFeed(to prefix: String, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        let target = text(prefix)
        for _ in 0..<15 {
            if target.exists, target.isHittable { return target }
            app.swipeUp(velocity: .slow)
            sleep(1)
        }
        XCTFail("no post starting \"\(prefix)\" in the feed", file: file, line: line)
        return target
    }

    /// A post's text ends in a #hashtag link: tap its first words instead.
    private func tapFirstLine(_ text: XCUIElement) {
        let lineHeight = min(text.frame.height, 20)
        text.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: 30, dy: lineHeight / 2)).tap()
    }

    /// The "Reply" action nearest below `anchor` (the post's or reply's own bar).
    /// Only the action bars' Reply icons, which sit on the left; the post
    /// page's own bottom "Reply" button is on the right.
    private func replyAction(below anchor: XCUIElement, within: CGFloat = 120) -> XCUIElement? {
        let top = anchor.frame.maxY
        let midX = app.windows.firstMatch.frame.midX
        return app.buttons.matching(NSPredicate(format: "label == 'Reply'")).allElementsBoundByIndex
            .filter { $0.exists && $0.isHittable && $0.frame.minY >= top - 2 && $0.frame.minY < top + within
                && $0.frame.maxX < midX }
            .min { $0.frame.minY < $1.frame.minY }
    }

    /// Scrolls the page up until `element`'s Reply icon is clear of the
    /// bottom reply bar.
    private func bringUp(_ element: XCUIElement, to fraction: CGFloat = 0.6) {
        let limit = app.windows.firstMatch.frame.height * fraction
        for _ in 0..<6 where element.exists && element.frame.minY > limit {
            app.swipeUp(velocity: .slow)
            sleep(1)
        }
    }

    /// A feed card's own Reply icon, in sight above the lower nav bar: a tall
    /// card (a 9:16 clip) is scrolled up a little at a time until it is.
    private func feedReplyAction(for post: XCUIElement) -> XCUIElement? {
        let window = app.windows.firstMatch.frame
        let home = app.buttons["lower-nav-home"].firstMatch
        let barTop = home.exists ? home.frame.minY : window.maxY - 90
        for _ in 0..<8 {
            let top = post.exists ? post.frame.maxY : window.minY
            let found = app.buttons.matching(NSPredicate(format: "label == 'Reply'")).allElementsBoundByIndex
                .filter { $0.exists && $0.isHittable && $0.frame.minY >= top - 2
                    && $0.frame.maxX < window.midX && $0.frame.maxY < barTop - 4 }
                .min { $0.frame.minY < $1.frame.minY }
            if let found { return found }
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.6))
            from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -220)))
            sleep(1)
        }
        return nil
    }

    private var keyboard: XCUIElement { app.keyboards.firstMatch }

    private func frameText(_ f: CGRect) -> String {
        String(format: "(x %.0f, y %.0f, w %.0f, h %.0f)", f.minX, f.minY, f.width, f.height)
    }

    /// What the composer sheet looks like now: its field, its "Replying to"
    /// line, its Reply button and the keyboard, as frames.
    private struct ComposerLayout {
        var field: CGRect?
        var replyingTo: CGRect?
        var replyButton: CGRect?
        var close: CGRect?
        var keyboard: CGRect?
        var media: CGRect?
    }

    private func composerLayout(handle: String) -> ComposerLayout {
        var out = ComposerLayout()
        let field = app.descendants(matching: .any).matching(identifier: "reply-composer-field").firstMatch
        if field.exists { out.field = field.frame }
        let replying = app.staticTexts.matching(identifier: "reply-composer-replying-to").firstMatch
        if replying.exists {
            XCTAssertEqual(replying.label, "Replying to @\(handle)")
            out.replyingTo = replying.frame
        }
        let send = app.buttons["reply-composer-send"].firstMatch
        if send.exists { out.replyButton = send.frame }
        let close = app.buttons["Close"].firstMatch
        if close.exists { out.close = close.frame }
        if keyboard.exists { out.keyboard = keyboard.frame }
        let media = app.descendants(matching: .any)["reply-composer-media"].firstMatch
        if media.exists { out.media = media.frame }
        return out
    }

    private func describe(_ l: ComposerLayout) -> String {
        func f(_ r: CGRect?) -> String { r.map(frameText) ?? "missing" }
        return "close \(f(l.close)) · field \(f(l.field)) · replyingTo \(f(l.replyingTo)) · send \(f(l.replyButton)) · media \(f(l.media)) · keyboard \(f(l.keyboard))"
    }

    // MARK: - 1. Replying to a reply

    func test_b74_replyToReplyComposer() async throws {
        try await launchSignedIn()
        tapFirstLine(scrollFeed(to: "Photo post from Priya"))
        let comment = text("Arjun replying: love the whiteboard")
        XCTAssertTrue(comment.waitForExistence(timeout: 10), "the post's replies didn't load")
        sleep(1)
        bringUp(comment)
        shot("b74-1-00-detail")
        let screen = app.windows.firstMatch.frame

        var layouts: [ComposerLayout] = []
        for round in 1...3 {
            guard let reply = replyAction(below: comment) else {
                XCTFail("no Reply action under Arjun's reply (round \(round))"); return
            }
            reply.tap()
            // Mid-presentation, then settled with the keyboard up.
            usleep(350_000)
            shot("b74-1-r\(round)-a-opening")
            note("round \(round) opening: \(describe(composerLayout(handle: "arjunmehta")))")
            _ = keyboard.waitForExistence(timeout: 5)
            sleep(2)
            shot("b74-1-r\(round)-b-keyboard")
            var l = composerLayout(handle: "arjunmehta")
            note("round \(round) keyboard: \(describe(l))")
            if round == 1 { dump("b74-1-r1-keyboard") }

            XCTAssertNotNil(l.keyboard, "round \(round): the keyboard didn't come up")
            XCTAssertNotNil(l.field, "round \(round): no reply field")
            XCTAssertNotNil(l.replyingTo, "round \(round): no \"Replying to @arjunmehta\"")
            XCTAssertNotNil(l.replyButton, "round \(round): no Reply button")
            if let kb = l.keyboard, let send = l.replyButton, let field = l.field, let close = l.close {
                XCTAssertLessThanOrEqual(send.maxY, kb.minY + 1, "round \(round): the Reply bar is under the keyboard")
                XCTAssertLessThanOrEqual(field.maxY, kb.minY + 1, "round \(round): the field is under the keyboard")
                XCTAssertGreaterThan(send.minY, field.maxY, "round \(round): the Reply bar isn't below the field")
                XCTAssertGreaterThanOrEqual(close.minY, screen.minY + 20, "round \(round): the sheet's top is off screen")
                // Pinned: right on the keyboard, not floating mid-screen. (The
                // keyboard element's frame starts under its ~44 pt suggestion bar.)
                XCTAssertLessThan(kb.minY - send.maxY, 70, "round \(round): the Reply bar floats \(Int(kb.minY - send.maxY)) pt above the keyboard")
            }
            if let replying = l.replyingTo, let field = l.field {
                XCTAssertEqual(replying.minX, field.minX, accuracy: 2, "round \(round): \"Replying to\" and the field don't line up")
                XCTAssertLessThan(replying.maxY, field.minY + 1, "round \(round): \"Replying to\" isn't above the field")
            }

            app.typeText("Round \(round) reply")
            sleep(1)
            shot("b74-1-r\(round)-c-typed")
            l = composerLayout(handle: "arjunmehta")
            note("round \(round) typed: \(describe(l))")
            layouts.append(l)

            app.buttons["Close"].firstMatch.tap()
            sleep(2)
            XCTAssertFalse(app.buttons["reply-composer-send"].firstMatch.exists, "round \(round): the sheet didn't close")
            shot("b74-1-r\(round)-d-closed")
            XCTAssertTrue(comment.exists, "round \(round): the post page changed under the sheet")
        }
        // Reopening shows the same composer every time.
        if let first = layouts.first {
            for (i, l) in layouts.enumerated().dropFirst() {
                if let a = first.replyButton, let b = l.replyButton {
                    XCTAssertEqual(a.minY, b.minY, accuracy: 2, "round \(i + 1): the Reply bar moved (\(a.minY) vs \(b.minY))")
                }
                if let a = first.field, let b = l.field {
                    XCTAssertEqual(a.minY, b.minY, accuracy: 2, "round \(i + 1): the field moved (\(a.minY) vs \(b.minY))")
                }
            }
        }

        // And it posts: the reply lands under Arjun's — his count goes up,
        // and his reply's page (loaded from the server) lists it.
        guard let reply = replyAction(below: comment) else { XCTFail("no Reply action"); return }
        let before = Int(reply.value as? String ?? "") ?? -1
        reply.tap()
        _ = keyboard.waitForExistence(timeout: 5)
        app.typeText("Posted from the sheet")
        app.buttons["reply-composer-send"].firstMatch.tap()
        sleep(2)
        XCTAssertFalse(app.buttons["reply-composer-send"].firstMatch.exists, "the sheet didn't close after posting")
        shot("b74-1-e-posted")
        let after = Int(replyAction(below: comment)?.value as? String ?? "") ?? -1
        note("Arjun's reply count: \(before) -> \(after)")
        XCTAssertEqual(after, before + 1, "Arjun's reply count didn't go up after replying to him")
        tapFirstLine(comment)
        XCTAssertTrue(text("Posted from the sheet").waitForExistence(timeout: 10),
                      "the reply isn't on Arjun's reply page (it didn't reach the server under his reply)")
        shot("b74-1-f-on-the-reply-page")
    }

    /// The composer's opening, frame by frame: a burst of screenshots from
    /// the tap on, nothing else asked of the app meanwhile, so the sheet
    /// and the keyboard can be seen arriving (checked off the device).
    func test_b74_composerOpeningFrames() async throws {
        try await launchSignedIn()
        tapFirstLine(scrollFeed(to: "Photo post from Priya"))
        let comment = text("Arjun replying: love the whiteboard")
        XCTAssertTrue(comment.waitForExistence(timeout: 10), "the post's replies didn't load")
        sleep(1)
        bringUp(comment)
        guard let reply = replyAction(below: comment) else { XCTFail("no Reply action"); return }
        reply.tap()
        let start = Date()
        var frames: [(TimeInterval, Data)] = []
        while Date().timeIntervalSince(start) < 1.6 {
            frames.append((Date().timeIntervalSince(start), XCUIScreen.main.screenshot().pngRepresentation))
        }
        for (i, frame) in frames.enumerated() {
            guard let dir = shotDir else { break }
            let name = String(format: "b74-5-f%02d-%04dms", i, Int(frame.0 * 1000))
            try? frame.1.write(to: URL(fileURLWithPath: "\(dir)/\(name).png"))
        }
        note("\(frames.count) frames in 1.6 s")
    }

    /// The opening with nothing asked of the app at all, for a screen
    /// recording (`simctl io recordVideo`): screenshots and queries stall it.
    func test_b74_composerOpeningQuiet() async throws {
        try await launchSignedIn()
        tapFirstLine(scrollFeed(to: "Photo post from Priya"))
        let comment = text("Arjun replying: love the whiteboard")
        XCTAssertTrue(comment.waitForExistence(timeout: 10), "the post's replies didn't load")
        sleep(1)
        bringUp(comment)
        guard let reply = replyAction(below: comment) else { XCTFail("no Reply action"); return }
        sleep(2)
        reply.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        sleep(4)
    }

    /// The reply page (a comment tapped): its Reply action opens the composer too.
    func test_b74_replyFromReplyPage() async throws {
        try await launchSignedIn()
        tapFirstLine(scrollFeed(to: "Photo post from Priya"))
        let comment = text("Arjun replying: love the whiteboard")
        XCTAssertTrue(comment.waitForExistence(timeout: 10), "the post's replies didn't load")
        sleep(1)
        tapFirstLine(comment)
        let nested = text("Priya answering Arjun")
        XCTAssertTrue(nested.waitForExistence(timeout: 10), "the reply's page didn't open")
        sleep(1)
        shot("b74-2-00-reply-page")
        dump("b74-2-00-reply-page")
        // The hero's own Reply action (the first one under the hero's text).
        let hero = text("Arjun replying: love the whiteboard")
        bringUp(hero)
        guard let action = replyAction(below: hero) else { XCTFail("no Reply action on the reply page"); return }
        action.tap()
        sleep(2)
        shot("b74-2-01-hero-reply")
        let l = composerLayout(handle: "arjunmehta")
        note("reply page hero Reply: \(describe(l))")
        XCTAssertNotNil(l.replyButton, "the reply page's Reply action didn't open the composer")
        if l.replyButton != nil { app.buttons["Close"].firstMatch.tap(); sleep(1) }

        // The page's own bottom field, with the keyboard up, stays on the keyboard.
        let bottom = app.textViews.matching(NSPredicate(format: "placeholderValue BEGINSWITH 'Reply to @'")).firstMatch
        let bottomAlt = app.textFields.matching(NSPredicate(format: "placeholderValue BEGINSWITH 'Reply to @'")).firstMatch
        let field = bottom.exists ? bottom : bottomAlt
        XCTAssertTrue(field.exists, "no bottom reply field")
        field.tap()
        _ = keyboard.waitForExistence(timeout: 5)
        sleep(2)
        shot("b74-2-02-bottom-keyboard")
        if keyboard.exists {
            note("bottom field \(frameText(field.frame)) keyboard \(frameText(keyboard.frame))")
            XCTAssertLessThanOrEqual(field.frame.maxY, keyboard.frame.minY + 1, "the bottom field is under the keyboard")
        }
    }

    // MARK: - 2. Clips on Search: ready when the section opens

    private func browseTab(_ title: String) -> XCUIElement? {
        app.buttons.matching(NSPredicate(format: "label == %@ OR label ENDSWITH %@", title, ", \(title)"))
            .allElementsBoundByIndex.first { $0.exists && $0.isHittable }
    }

    /// Opens the Clips section and records how long until its tiles show,
    /// with screenshots right after the tap (the tiles' pictures are checked
    /// from those, off the device).
    private func openClips(_ label: String) {
        guard let clips = browseTab("Clips") else { XCTFail("no Clips section"); return }
        let tile = app.buttons["clip-tile"].firstMatch
        let tapped = Date()
        clips.tap()
        shot("b74-4-\(label)-a-at-tap")
        var firstTile: TimeInterval?
        while Date().timeIntervalSince(tapped) < 15 {
            if tile.exists { firstTile = Date().timeIntervalSince(tapped); break }
            usleep(50_000)
        }
        shot("b74-4-\(label)-b-first-tiles")
        note("\(label): first tile \(firstTile.map { String(format: "%.2f s", $0) } ?? "never") after the tap")
        XCTAssertNotNil(firstTile, "\(label): no clip tiles")
        sleep(3)
        shot("b74-4-\(label)-c-after-3s")
    }

    func test_b74_searchClipsReadyOnOpen() async throws {
        try await launchSignedIn()
        app.buttons["feed-header-search"].firstMatch.tap()
        let field = app.textFields["Search for people, topics, or AI tools..."].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 8), "Search didn't open")
        // Someone glances at Trending first, then opens Clips.
        sleep(3)
        openClips("first-open")
        // Away to Trending and back: a new set, as before — and as quickly.
        browseTab("Trending")?.tap()
        sleep(3)
        openClips("reopen")
    }

    // MARK: - 4. Revenue: the account's views

    /// The Revenue page counts the account's views (`tools/seed_b74_tour.sh`
    /// gives navtester's photo and video posts 18 between them). It showed 0
    /// for everyone: it asked the server for 200 posts at once, which the
    /// server refuses.
    func test_b74_revenueShowsViews() async throws {
        try await launchSignedIn()
        app.buttons["lower-nav-home"].firstMatch.tap()
        let more = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'More'")).firstMatch
        XCTAssertTrue(more.waitForExistence(timeout: 5), "no More in the sidebar")
        more.tap()
        let revenue = app.buttons.matching(NSPredicate(format: "label == 'Revenue'")).firstMatch
        XCTAssertTrue(revenue.waitForExistence(timeout: 5), "no Revenue under More")
        revenue.tap()
        let impressions = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH ' / 10,00,000'")).firstMatch
        XCTAssertTrue(impressions.waitForExistence(timeout: 15), "no Total Impressions figure on the Revenue page")
        sleep(2)
        shot("b74-6-revenue")
        let current = Int(impressions.label.components(separatedBy: " / ").first?
            .replacingOccurrences(of: ",", with: "") ?? "") ?? -1
        note("revenue: Total Impressions \(impressions.label)")
        XCTAssertGreaterThanOrEqual(current, 18, "the Revenue page doesn't count the account's views (shows \(impressions.label))")
    }

    // MARK: - 3. The replied-to media in the composer, from the feed

    func test_b74_feedReplyShowsMedia() async throws {
        try await launchSignedIn()
        for (prefix, handle, name) in [
            ("Photo post from Priya", "priyasharma", "photo"),
            ("Video post from Arjun", "arjunmehta", "video"),
            ("Two photos from Priya", "priyasharma", "two-photos"),
            ("Long video post from Arjun", "arjunmehta", "long-video"),
        ] {
            let post = scrollFeed(to: prefix)
            bringUp(post, to: 0.3)
            guard let reply = feedReplyAction(for: post) else { XCTFail("no Reply on \(name)"); continue }
            reply.tap()
            _ = keyboard.waitForExistence(timeout: 5)
            sleep(3)
            shot("b74-3-\(name)-a")
            let l = composerLayout(handle: handle)
            note("\(name): \(describe(l))")
            XCTAssertNotNil(l.media, "\(name): the composer shows no media for the post")
            if let field = l.field, let send = l.replyButton {
                // The line typed on (the field's first) is above the Reply
                // bar, whose top is ~34 pt above its button.
                XCTAssertLessThan(field.minY + 22, send.minY - 30, "\(name): the reply field is hidden under the Reply bar / keyboard")
            }
            if let media = l.media {
                XCTAssertGreaterThan(media.height, 100, "\(name): the media preview is a sliver")
            }
            if name == "video" {
                // A tap plays it right there.
                let media = app.descendants(matching: .any)["reply-composer-media"].firstMatch
                // Keyboard down first, so the preview is all on screen.
                app.swipeDown(velocity: .slow)
                sleep(1)
                if media.exists, media.isHittable { media.tap() }
                sleep(3)
                shot("b74-3-video-b-playing")
                let playing = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Pause video'")).firstMatch
                XCTAssertTrue(playing.exists, "the video preview didn't start playing on a tap")
            }
            let close = app.buttons["Close"].firstMatch
            if close.exists { close.tap() }
            sleep(2)
            XCTAssertFalse(app.buttons["reply-composer-send"].firstMatch.exists, "\(name): the composer didn't close")
            app.swipeDown(velocity: .fast); app.swipeDown(velocity: .fast)
            sleep(1)
        }

        // And a reply from the feed posts: the card's count goes up, and the
        // post's page (loaded from the server) lists it.
        let video = scrollFeed(to: "Video post from Arjun")
        bringUp(video, to: 0.3)
        guard let reply = feedReplyAction(for: video) else { XCTFail("no Reply on the video post"); return }
        let before = Int(reply.value as? String ?? "") ?? -1
        reply.tap()
        _ = keyboard.waitForExistence(timeout: 5)
        sleep(1)
        app.typeText("Feed reply to the video")
        app.buttons["reply-composer-send"].firstMatch.tap()
        sleep(2)
        XCTAssertFalse(app.buttons["reply-composer-send"].firstMatch.exists, "the composer didn't close after posting")
        let after = Int(feedReplyAction(for: video)?.value as? String ?? "") ?? -1
        note("video post reply count: \(before) -> \(after)")
        XCTAssertEqual(after, before + 1, "the video post's reply count didn't go up")
        // The tall card has the post's text above the screen: back down to it.
        let header = app.windows.firstMatch.frame.minY + 200
        for _ in 0..<6 where !(video.exists && video.isHittable && video.frame.minY > header) {
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.4))
            from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: 200)))
            sleep(1)
        }
        tapFirstLine(video)
        XCTAssertTrue(text("Feed reply to the video").waitForExistence(timeout: 10),
                      "the reply isn't on the video post's page")
        shot("b74-3-z-feed-reply-posted")
    }
}
