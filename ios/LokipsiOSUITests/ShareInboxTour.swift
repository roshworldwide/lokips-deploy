import XCTest

/// Harness tour for sharing a post into Messages (share spec v2 + Blank 67):
/// the Send video / Send post screen, its search mode, partial failures, the
/// inbox labels, the chat's share cards on both sides, the Clips player's
/// Share, and the chat photo viewer.
///
/// Needs a local backend (`TEST_RUNNER_API_ORIGIN`, NODE_ENV=development, a
/// throwaway database) seeded by `tools/seed_navbar_tour.sh` and then
/// `tools/seed_share_tour.sh`, and the media server (`TEST_RUNNER_CLIP_BASE`,
/// `tools/serve_clips.py`) those seeds point at. Skips when the backend isn't
/// reachable. Each test posts fresh media posts first, so it never depends on
/// what an earlier run already saw in the feed.
///
/// Screenshots go to $SHOT_DIR (export `TEST_RUNNER_SHOT_DIR`), with `share-`
/// names; observations to $SHOT_DIR/share-notes.txt.
@MainActor
final class ShareInboxTour: XCTestCase {
    private let password = "NavTest#2026x"
    private var app = XCUIApplication()
    private var notes: [String] = []

    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private var apiOrigin: String { env["API_ORIGIN"] ?? "http://localhost:4000" }
    private var mediaBase: String { env["CLIP_BASE"] ?? "http://localhost:8765" }
    private var shotDir: String? { env["SHOT_DIR"] }

    override func setUp() async throws {
        continueAfterFailure = true
        var req = URLRequest(url: URL(string: "\(apiOrigin)/health")!)
        req.timeoutInterval = 3
        guard let (_, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200 else {
            throw XCTSkip("needs the local backend on \(apiOrigin), seeded by seed_navbar_tour.sh + seed_share_tour.sh")
        }
    }

    // MARK: - Harness

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = "share-" + name
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: "\(dir)/share-\(name).png"))
    }

    private func dump(_ name: String) {
        guard let dir = shotDir else { return }
        try? app.debugDescription.write(toFile: "\(dir)/share-\(name).txt", atomically: true, encoding: .utf8)
    }

    private func note(_ line: String) {
        notes.append(line)
        print("SHARETOUR: \(line)")
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        let path = "\(dir)/share-notes.txt"
        let existing = (try? String(contentsOfFile: path, encoding: .utf8)) ?? ""
        try? (existing + "[\(name)] " + line + "\n").write(toFile: path, atomically: true, encoding: .utf8)
    }

    private func el(_ id: String) -> XCUIElement { app.descendants(matching: .any)[id].firstMatch }
    private func bar(_ id: String) -> XCUIElement { app.buttons[id].firstMatch }

    /// Polls in a tight loop: `waitForExistence` only looks about once a second.
    @discardableResult
    private func poll(_ timeout: TimeInterval, _ condition: () -> Bool) -> Bool {
        let start = Date()
        while Date().timeIntervalSince(start) < timeout {
            if condition() { return true }
            usleep(50_000)
        }
        return condition()
    }

    private var screen: CGRect { app.windows.firstMatch.frame }

    /// On screen by its frame — `isHittable` fails the test outright on an
    /// element that is off screen.
    private func onScreen(_ e: XCUIElement) -> Bool {
        guard e.exists else { return false }
        let f = e.frame
        return !f.isEmpty && screen.contains(CGPoint(x: f.midX, y: f.midY))
    }

    private func firstOnScreen(_ query: XCUIElementQuery) -> XCUIElement? {
        query.allElementsBoundByIndex.first { onScreen($0) }
    }

    private var drawerOpen: Bool {
        let settings = app.buttons["Settings & Privacy"].firstMatch
        return settings.exists && onScreen(settings)
    }

    private func closeDrawer() {
        for _ in 0..<2 where drawerOpen {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.96, dy: 0.5)).tap()
            sleep(1)
        }
    }

    private func dismissSystemAlerts() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for label in ["Allow", "Don’t Allow", "OK"] {
            let button = springboard.alerts.buttons[label]
            if button.waitForExistence(timeout: 2) { button.tap(); sleep(1); return }
        }
    }

    /// Signs in through the UI as `user`, logging out whoever is signed in.
    private func signIn(as user: String) {
        let signIn = app.buttons["Sign in"].firstMatch
        let home = bar("lower-nav-home")
        for _ in 0..<30 where !signIn.exists && !home.exists { sleep(1) }
        if home.exists, signIn.waitForExistence(timeout: 6) {
            note("stale session: a 401 bounced the app to the sign-in screen")
        }
        if home.exists, !signIn.exists {
            home.tap(); sleep(1)
            if app.buttons["Log out @\(user)"].firstMatch.waitForExistence(timeout: 3) {
                closeDrawer()
                return
            }
            let other = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Log out @'")).firstMatch
            if other.exists { note("logging out \(other.label)"); other.tap() }
            XCTAssertTrue(signIn.waitForExistence(timeout: 15), "log out didn't return to the sign-in screen")
        }
        guard signIn.exists else { return }
        signIn.tap()
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        field.tap(); field.typeText(user)
        app.buttons["Next"].firstMatch.tap()
        let secure = app.secureTextFields.firstMatch
        XCTAssertTrue(secure.waitForExistence(timeout: 10), "password step didn't appear")
        secure.tap(); secure.typeText(password)
        app.buttons["Log in"].firstMatch.tap()
        XCTAssertTrue(home.waitForExistence(timeout: 20), "didn't land on the Social page as \(user)")
    }

    private func launch(as user: String = "navtester") {
        app.launch()
        signIn(as: user)
        dismissSystemAlerts()
        closeDrawer()
    }

    // MARK: - The local API

    @discardableResult
    private func api(_ method: String, _ path: String, _ body: [String: Any]? = nil,
                     token: String? = nil) async throws -> [String: Any] {
        var req = URLRequest(url: URL(string: "\(apiOrigin)/api/v1\(path)")!)
        req.httpMethod = method
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        // Content-Type only with a body: Fastify answers 400 to a JSON
        // content type with an empty body (a DELETE).
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, _) = try await URLSession.shared.data(for: req)
        return (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
    }

    private func token(_ handle: String) async throws -> String {
        let login = try await api("POST", "/auth/login", ["identifier": handle, "password": password])
        return try XCTUnwrap(login["token"] as? String, "couldn't log in as \(handle)")
    }

    private struct Fresh {
        let photo: String
        let clip: String
    }

    /// A new photo post by Priya and a new clip by Arjun — navtester follows
    /// both, so they lead the next Social feed. Captions are unique per run.
    private func postFreshMedia() async throws -> Fresh {
        let stamp = String(Int(Date().timeIntervalSince1970) % 1_000_000)
        let photo = "Share \(stamp) portrait photo by Priya"
        let clip = "Share \(stamp) clip by Arjun"
        let created1 = try await api("POST", "/posts", [
            "content": photo,
            "media": ["\(mediaBase)/photo-portrait.jpg"],
            "mediaType": "image",
            "mediaMeta": [["width": 900, "height": 1200]],
        ], token: try await token("priyasharma"))
        XCTAssertNotNil(created1["post"], "photo post failed: \(created1)")
        let created2 = try await api("POST", "/posts", [
            "content": clip,
            "media": ["\(mediaBase)/clip\(Int.random(in: 6...40)).mp4"],
            "mediaType": "video",
            "mediaMeta": [["width": 270, "height": 480, "duration": 3]],
        ], token: try await token("arjunmehta"))
        XCTAssertNotNil(created2["post"], "clip post failed: \(created2)")
        note("posted '\(photo)' and '\(clip)'")
        return Fresh(photo: photo, clip: clip)
    }

    // MARK: - Screens

    /// The Share button of the feed card captioned `caption`, scrolled into
    /// view: `post-share` (the Send screen, a media post) or
    /// `post-share-sheet` (the system sheet, a text-only post).
    private func feedShareButton(_ caption: String, id: String = "post-share",
                                 file: StaticString = #filePath, line: UInt = #line) -> XCUIElement? {
        let text = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", caption)).firstMatch
        XCTAssertTrue(text.waitForExistence(timeout: 20), "'\(caption)' isn't in the feed", file: file, line: line)
        let barTop = bar("lower-nav-home").exists ? bar("lower-nav-home").frame.minY : screen.maxY
        for _ in 0..<8 {
            let button = app.buttons.matching(identifier: id).allElementsBoundByIndex
                .filter { $0.exists && $0.frame.minY > text.frame.maxY }
                .min { $0.frame.minY < $1.frame.minY }
            if let button, button.frame.maxY < barTop - 4, button.frame.minY > 100 { return button }
            // Up a third of the screen at a time, from the middle, slowly.
            let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
            start.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4)))
            sleep(1)
        }
        XCTFail("no Share button on screen under '\(caption)'", file: file, line: line)
        return nil
    }

    /// Opens Send from the feed card captioned `caption`.
    private func openSend(from caption: String, file: StaticString = #filePath, line: UInt = #line) {
        guard let share = feedShareButton(caption, file: file, line: line) else { return }
        share.tap()
        XCTAssertTrue(el("send-title").waitForExistence(timeout: 8), "the Send screen didn't open", file: file, line: line)
        sleep(1)
    }

    private func row(_ username: String) -> XCUIElement { app.buttons["send-row-\(username)"].firstMatch }

    /// Picks @username: straight from the list when the row is in view, else
    /// through Search people. A search it typed is cleared afterwards (× also
    /// leaves search mode) unless `keepSearch`, so the whole list is back.
    private func selectRow(_ username: String, keepSearch: Bool = false,
                           file: StaticString = #filePath, line: UInt = #line) {
        let r = row(username)
        XCTAssertTrue(r.waitForExistence(timeout: 10), "@\(username) isn't in Search people", file: file, line: line)
        var searched = false
        if !onScreen(r) || r.frame.maxY > (keyboardTop ?? footerTop) - 30 {
            el("send-search").tap()
            el("send-search").typeText(username)
            _ = poll(5) { onScreen(row(username)) }
            searched = true
        }
        r.tap()
        XCTAssertTrue(poll(3) { row(username).value as? String == "Selected" }, "@\(username) didn't get selected",
                      file: file, line: line)
        if searched && !keepSearch {
            el("send-search-clear").tap()
            _ = poll(3) { el("send-preview").exists }
        }
    }

    /// The top of the composer under the list (the note and send button), or
    /// the screen's bottom when it's hidden.
    private var footerTop: CGFloat {
        let noteField = el("send-note")
        return noteField.exists ? noteField.frame.minY - 10 : screen.maxY
    }

    private var keyboardTop: CGFloat? {
        let keyboard = app.keyboards.firstMatch
        return keyboard.exists ? keyboard.frame.minY : nil
    }

    private var sendOpen: Bool { el("send-title").exists }

    private func assertSendHeader(_ title: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertEqual(el("send-title").label, title, file: file, line: line)
        for id in ["send-back", "send-copy-link", "send-whatsapp"] {
            XCTAssertTrue(onScreen(el(id)), "\(id) isn't in the header", file: file, line: line)
        }
        let back = el("send-back").frame, copy = el("send-copy-link").frame, whatsApp = el("send-whatsapp").frame
        XCTAssertLessThan(back.midX, screen.midX, "back isn't on the left", file: file, line: line)
        XCTAssertGreaterThan(copy.midX, screen.midX, "Copy link isn't top-right", file: file, line: line)
        XCTAssertGreaterThan(whatsApp.midX, copy.midX, "WhatsApp isn't right of Copy link", file: file, line: line)
        XCTAssertEqual(whatsApp.midY, back.midY, accuracy: 6, "header buttons aren't on one row", file: file, line: line)
    }

    /// The preview's box has the media's shape, and the badge and pill sit
    /// inside it — ON the media.
    private func assertPreview(expected: CGSize, file: StaticString = #filePath, line: UInt = #line) {
        let preview = el("send-preview")
        XCTAssertTrue(preview.waitForExistence(timeout: 5), "no media preview", file: file, line: line)
        _ = poll(5) { abs(preview.frame.height - expected.height) < 2 }
        let f = preview.frame
        XCTAssertEqual(f.width, expected.width, accuracy: 2, "preview width \(f)", file: file, line: line)
        XCTAssertEqual(f.height, expected.height, accuracy: 2, "preview height \(f)", file: file, line: line)
        XCTAssertEqual(f.midX, screen.midX, accuracy: 2, "preview isn't centred", file: file, line: line)
        let badge = preview.descendants(matching: .any)["share-type-badge"].firstMatch
        let pill = preview.descendants(matching: .any)["share-handle-pill"].firstMatch
        XCTAssertTrue(badge.exists && pill.exists, "badge or pill missing", file: file, line: line)
        XCTAssertTrue(f.contains(badge.frame), "badge \(badge.frame) not on the media \(f)", file: file, line: line)
        XCTAssertTrue(f.contains(pill.frame), "pill \(pill.frame) not on the media \(f)", file: file, line: line)
        XCTAssertLessThan(badge.frame.midY, f.midY, "badge isn't upper", file: file, line: line)
        XCTAssertGreaterThan(badge.frame.midX, f.midX, "badge isn't right", file: file, line: line)
        XCTAssertGreaterThan(pill.frame.midY, f.midY, "pill isn't lower", file: file, line: line)
        XCTAssertGreaterThan(pill.frame.maxX, f.midX, "pill isn't right", file: file, line: line)
        note("preview \(f), badge \(badge.frame) '\(badge.label)', pill \(pill.frame) '\(pill.label)'")
    }

    private func closeSend() {
        if sendOpen {
            el("send-back").tap()
            if sendOpen { sleep(1); if sendOpen { el("send-back").tap() } }
            _ = poll(5) { !sendOpen }
        }
    }

    private func openMessages() {
        let messages = bar("lower-nav-messages")
        if messages.waitForExistence(timeout: 5), onScreen(messages) {
            messages.tap()
        } else {
            bar("lower-nav-home").tap()
            sleep(1)
            app.buttons["Messages"].firstMatch.tap()
        }
        XCTAssertTrue(app.navigationBars["Messages"].firstMatch.waitForExistence(timeout: 8), "inbox didn't open")
        sleep(2)
    }

    /// The inbox row of the chat with `name`, and its last-message line. The
    /// label CONTAINS the name: an avatar without a photo reads its initials
    /// first ("A, Arjun Mehta, now, …").
    private func inboxRow(with name: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "\(name), ")).firstMatch
    }

    private func inboxLine(with name: String) -> String? {
        let rowButton = inboxRow(with: name)
        guard rowButton.waitForExistence(timeout: 10) else { return nil }
        return rowButton.label
    }

    private func openChat(with name: String, file: StaticString = #filePath, line: UInt = #line) {
        let rowButton = inboxRow(with: name)
        XCTAssertTrue(rowButton.waitForExistence(timeout: 10), "no chat with \(name) in the inbox", file: file, line: line)
        rowButton.tap()
        sleep(2)
    }

    private func goBack() {
        let navBack = app.navigationBars.buttons
            .matching(NSPredicate(format: "label != 'Open navigation' AND identifier != 'feed-header-search'")).firstMatch
        if navBack.exists, onScreen(navBack), navBack.frame.minX < 100 {
            navBack.tap()
        } else {
            let arrows = app.buttons.matching(NSPredicate(
                format: "identifier == 'arrow.left' OR label IN {'Back', 'Left', 'Left Arrow', 'arrow.left', 'Go Back'}"
            )).allElementsBoundByIndex
            if let arrow = arrows.first(where: { onScreen($0) }) { arrow.tap() } else { app.swipeRight() }
        }
        sleep(1)
    }

    /// The caption of the reel filling the Clips player now.
    private func playingCaption(prefix: String = "Share ") -> String? {
        app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).allElementsBoundByIndex
            .first { onScreen($0) && $0.frame.minY > screen.height * 0.5 }?.label
    }

    private func reelProgress() -> Int? {
        let bars = app.descendants(matching: .any).matching(identifier: "reel-progress").allElementsBoundByIndex
        guard let current = bars.first(where: { onScreen($0) }),
              let value = current.value as? String else { return nil }
        return Int(value.components(separatedBy: " ").first ?? "")
    }

    /// The Clips player is up, on the reel whose caption starts `caption`, and
    /// actually playing.
    private func assertClipsPlaying(_ caption: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(poll(10) { playingCaption()?.hasPrefix(caption) == true },
                      "the Clips player isn't on '\(caption)' (showing '\(playingCaption() ?? "nothing")')",
                      file: file, line: line)
        let first = reelProgress()
        var moved = false
        for _ in 0..<12 where !moved {
            usleep(400_000)
            if let now = reelProgress(), let first, now != first { moved = true }
        }
        XCTAssertTrue(moved, "the clip isn't playing (progress stuck at \(first.map(String.init) ?? "?")%)",
                      file: file, line: line)
    }

    // MARK: - Chat cards

    private func shareCards() -> [XCUIElement] {
        app.descendants(matching: .any).matching(identifier: "share-card").allElementsBoundByIndex.filter(\.exists)
    }

    private func badge(of card: XCUIElement) -> String {
        card.descendants(matching: .any)["share-type-badge"].firstMatch.label
    }

    private func pill(of card: XCUIElement) -> String {
        card.descendants(matching: .any)["share-handle-pill"].firstMatch.label
    }

    /// Between the chat's top bar and its composer, so a tap lands on it.
    private func inChat(_ e: XCUIElement) -> Bool {
        guard e.exists else { return false }
        let f = e.frame
        return !f.isEmpty && f.midY > 140 && f.midY < screen.maxY - 140
    }

    /// Toward older messages, a little at a time, until `found`.
    private func scrollChatUp(steps: Int = 16, until found: () -> Bool) {
        for _ in 0..<steps where !found() {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.35))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.62)))
            usleep(300_000)
        }
    }

    // MARK: - Tours

    /// Send from a feed VIDEO card: header, the poster frame ON a 9:16 box with
    /// badge and pill, tap plays then pauses; search mode in and out (chevron,
    /// swipe-down); two people and a note, then the same clip to one of them
    /// without a note; the inbox, the chat (note ABOVE the card, card sized to
    /// the clip, long-press menu) and the card's tap into the Clips player.
    func test_1_sendClipFromFeed() async throws {
        let fresh = try await postFreshMedia()
        launch()
        openSend(from: fresh.clip)
        shot("01a-send-video-default")
        dump("01a-send-video-default")
        assertSendHeader("Send video")
        XCTAssertFalse(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Shared from'")).firstMatch.exists,
                       "S2: a 'Shared from' line")
        XCTAssertFalse(app.staticTexts[fresh.clip].firstMatch.exists && onScreen(app.staticTexts[fresh.clip].firstMatch),
                       "S2: the caption is on the Send screen")
        // 9:16, as wide as fits 320 tall.
        assertPreview(expected: CGSize(width: 180, height: 320))
        let preview = el("send-preview")
        XCTAssertEqual(preview.label, "Play video")
        sleep(2) // the poster frame loads
        shot("01b-send-video-poster")

        // B4: a tap plays (with sound), another pauses.
        preview.tap()
        XCTAssertTrue(poll(3) { el("send-preview").value as? String == "Playing" }, "the preview didn't start")
        sleep(2)
        shot("01c-send-video-playing")
        el("send-preview").tap()
        XCTAssertTrue(poll(3) { el("send-preview").value as? String == "Paused" }, "the preview didn't pause")
        shot("01d-send-video-paused")

        // S6: search mode.
        let search = el("send-search")
        search.tap()
        XCTAssertTrue(poll(3) { !el("send-preview").exists }, "S6: the preview is still there while searching")
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5), "S6: no keyboard")
        sleep(1)
        XCTAssertFalse(el("send-preview").exists, "S6: the preview came back by itself (focus lost)")
        let headerBottom = el("send-back").frame.maxY
        XCTAssertGreaterThanOrEqual(search.frame.minY, headerBottom - 1, "S6: the search field went under the header")
        XCTAssertLessThan(search.frame.minY - headerBottom, 30, "S6: the search field isn't right under the header")
        let keyboard = keyboardTop ?? screen.maxY
        let rows = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'send-row-'")).allElementsBoundByIndex
            .filter { $0.exists && $0.frame.minY < keyboard }
        XCTAssertGreaterThanOrEqual(rows.count, 3, "S6: the people list isn't above the keyboard")
        for r in rows {
            XCTAssertGreaterThanOrEqual(r.frame.minY, search.frame.maxY - 1, "S6: \(r.identifier) is under the search field")
        }
        for id in ["send-copy-link", "send-whatsapp", "send-back"] {
            XCTAssertTrue(onScreen(el(id)), "S8: \(id) left the header while searching")
        }
        note("search mode: field \(search.frame), header bottom \(headerBottom), keyboard top \(keyboard), rows above it \(rows.count)")
        shot("01e-search-mode")
        dump("01e-search-mode")

        // The list scrolls above the keyboard: like every iOS scroll view it
        // runs on under the system keyboard, with an inset that lets its last
        // row come up clear of it — and scrolling keeps search mode.
        for _ in 0..<3 {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.55))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2)))
        }
        sleep(1)
        let lastRow = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'send-row-'")).allElementsBoundByIndex
            .filter(\.exists).max { $0.frame.maxY < $1.frame.maxY }
        XCTAssertTrue(app.keyboards.firstMatch.exists, "S6: scrolling the list dropped the keyboard")
        XCTAssertFalse(el("send-preview").exists, "S6: scrolling the list left search mode")
        if let lastRow {
            let top = keyboardTop ?? screen.maxY
            XCTAssertLessThanOrEqual(lastRow.frame.maxY, top + 1,
                                     "S6: the last row \(lastRow.identifier) \(lastRow.frame) can't scroll above the keyboard (\(top))")
            XCTAssertGreaterThanOrEqual(search.frame.minY, headerBottom - 1, "S6: scrolling moved the field under the header")
            note("scrolled to the end: last row \(lastRow.identifier) \(lastRow.frame), keyboard top \(top)")
        } else {
            XCTFail("S6: no rows after scrolling")
        }
        shot("01e2-search-scrolled-to-end")
        search.typeText("a")
        sleep(2)
        XCTAssertFalse(el("send-preview").exists, "S6: typing brought the preview back")
        shot("01f-search-typed")

        // S7: the chevron leaves search mode first, and keeps the screen.
        el("send-back").tap()
        XCTAssertTrue(poll(3) { el("send-preview").exists }, "S7: back didn't bring the preview back")
        XCTAssertTrue(sendOpen, "S7: back closed the screen instead of leaving search mode")
        XCTAssertTrue(poll(3) { !app.keyboards.firstMatch.exists }, "S7: the keyboard stayed up")
        shot("01g-after-back")

        // P-i: × clears and leaves search mode.
        search.tap()
        XCTAssertTrue(poll(3) { !el("send-preview").exists })
        el("send-search-clear").tap()
        XCTAssertTrue(poll(3) { el("send-preview").exists }, "× didn't bring the preview back")
        // An empty field reads as its placeholder or as nothing, by iOS version.
        let cleared = (el("send-search").value as? String) ?? ""
        XCTAssertTrue(cleared.isEmpty || cleared == "Search people", "× didn't clear the search: '\(cleared)'")

        // P-i: a swipe down on the sheet while searching leaves search mode
        // instead of closing the screen.
        search.tap()
        XCTAssertTrue(poll(3) { !el("send-preview").exists })
        let title = el("send-title")
        title.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.85)))
        sleep(2)
        XCTAssertTrue(sendOpen, "swiping down while searching closed the Send screen")
        let leftSearch = el("send-preview").exists
        note("swipe down on the header while searching: screen open=\(sendOpen), left search mode=\(leftSearch)")
        if !leftSearch {
            // Down over the list, too.
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.9)))
            sleep(2)
            XCTAssertTrue(sendOpen, "swiping down over the list while searching closed the Send screen")
        }
        XCTAssertTrue(el("send-preview").exists, "P-i: the swipe down didn't leave search mode")
        shot("01h-after-swipe-down")

        // Two people and a note.
        selectRow("priyasharma")
        if !el("send-preview").exists { el("send-back").tap(); sleep(1) }
        selectRow("arjunmehta")
        if !el("send-preview").exists { el("send-back").tap(); sleep(1) }
        let noteField = el("send-note")
        XCTAssertTrue(noteField.exists, "no 'Add a message' field")
        noteField.tap()
        noteField.typeText("Watch this one")
        shot("01i-two-selected-with-note")
        el("send-submit").tap()
        XCTAssertTrue(poll(10) { !sendOpen }, "the Send screen didn't close after sending")
        // "Sent" is a 2 s toast on the screen underneath, once the sheet is gone.
        let sawSent = poll(3) { app.staticTexts["Sent"].firstMatch.exists }
        shot("01j-sent")
        XCTAssertTrue(sawSent, "no 'Sent' confirmation after the screen closed")

        // The same clip to Priya again, without a note: the inbox says what it is.
        openSend(from: fresh.clip)
        selectRow("priyasharma")
        if !el("send-preview").exists { el("send-back").tap(); sleep(1) }
        el("send-submit").tap()
        XCTAssertTrue(poll(10) { !sendOpen }, "the second send didn't close")

        openMessages()
        let priyaLine = inboxLine(with: "Priya Sharma") ?? ""
        let arjunLine = inboxLine(with: "Arjun Mehta") ?? ""
        note("inbox: '\(priyaLine)' / '\(arjunLine)'")
        XCTAssertTrue(priyaLine.contains("You: 📹 Shared a clip"), "Priya's row: \(priyaLine)")
        XCTAssertTrue(arjunLine.contains("You: Watch this one"), "Arjun's row (the note wins): \(arjunLine)")
        XCTAssertFalse(priyaLine.contains("Photo") || arjunLine.contains("Photo"), "B1: a clip labelled as a photo")
        shot("01k-inbox")

        // The chat: the note above its card, the card sized to the clip.
        openChat(with: "Priya Sharma")
        let cards = app.descendants(matching: .any).matching(identifier: "share-card")
        XCTAssertTrue(cards.firstMatch.waitForExistence(timeout: 10), "no share card in the chat")
        sleep(2)
        shot("01l-chat-sender")
        dump("01l-chat-sender")
        let all = cards.allElementsBoundByIndex.filter(\.exists).sorted { $0.frame.minY < $1.frame.minY }
        let noteBubble = app.staticTexts.matching(NSPredicate(format: "label == 'Watch this one'"))
            .allElementsBoundByIndex.last { $0.exists }
        XCTAssertNotNil(noteBubble, "the note isn't in the chat")
        if let noteBubble, let card = all.first(where: { $0.frame.minY > noteBubble.frame.minY }) {
            XCTAssertLessThanOrEqual(noteBubble.frame.maxY, card.frame.minY, "S10: the note isn't ABOVE its card")
            XCTAssertLessThan(card.frame.minY - noteBubble.frame.maxY, 40, "S10: the note isn't right above its card")
            XCTAssertEqual(card.frame.width, 240, accuracy: 1, "S9: the card isn't 240 wide")
            XCTAssertEqual(card.frame.height, 427, accuracy: 2, "S9: the card isn't the clip's 9:16 height")
            let badge = card.descendants(matching: .any)["share-type-badge"].firstMatch
            let pill = card.descendants(matching: .any)["share-handle-pill"].firstMatch
            XCTAssertTrue(card.frame.contains(badge.frame) && card.frame.contains(pill.frame), "S12: badge/pill off the card")
            XCTAssertEqual(badge.label, "Video", "S12: the badge isn't the video camera")
            XCTAssertEqual(pill.label, "@arjunmehta", "S12: the pill isn't the post author")
            note("chat card \(card.frame), note \(noteBubble.frame)")
        } else {
            XCTFail("no card under the note")
        }
        // For the record: the note and its card on screen together, then back.
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)))
        sleep(1)
        shot("01l2-note-above-card")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.15)))
        sleep(1)

        // Long-press still opens the message menu on a share card.
        let last = cards.allElementsBoundByIndex.filter(\.exists).max { $0.frame.minY < $1.frame.minY }!
        last.press(forDuration: 1.2)
        let copy = app.buttons["Copy"].firstMatch
        XCTAssertTrue(copy.waitForExistence(timeout: 4), "long-press on a share card shows no menu")
        shot("01m-card-long-press")
        let cancel = app.buttons["Cancel"].firstMatch
        if cancel.exists { cancel.tap() } else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.1)).tap() }
        sleep(1)

        // S13: the card plays THAT clip in the Clips player.
        last.tap()
        assertClipsPlaying(fresh.clip)
        shot("01n-clips-from-card")
        goBack()
        XCTAssertTrue(cards.firstMatch.waitForExistence(timeout: 8), "back from Clips didn't return to the chat")
    }

    /// Send from a feed PHOTO card: "Send post", Copy link feedback, the
    /// WhatsApp mark, the 3:4 box with badge and pill; one person, no note →
    /// "You: Shared a post"; the card opens the post page.
    func test_2_sendPhotoFromFeed() async throws {
        let fresh = try await postFreshMedia()
        launch()
        openSend(from: fresh.photo)
        assertSendHeader("Send post")
        // 3:4 → 320 tall, 240 wide.
        assertPreview(expected: CGSize(width: 240, height: 320))
        XCTAssertEqual(el("send-preview").descendants(matching: .any)["share-type-badge"].firstMatch.label, "Photo")
        sleep(2)
        shot("02a-send-photo")

        // P-h: Copy link — a check for ~1.5 s and a toast. Screenshot first:
        // on a loaded machine the queries below can outlast the feedback.
        let copy = el("send-copy-link")
        note("copy link tapped at \(Date().timeIntervalSince1970)")
        copy.tap()
        shot("02b-link-copied")
        let checked = poll(3) { el("send-copy-link").label == "Link copied" }
        // Past the symbol's replace animation, inside the ~1.5 s it stays.
        if checked { usleep(450_000); shot("02b2-link-copied-check") }
        let toasted = poll(3) { app.staticTexts["Link copied"].firstMatch.exists }
        note("copy feedback seen by XCUITest: check=\(checked) toast=\(toasted)")
        XCTAssertTrue(checked || toasted, "no feedback on Copy link")
        XCTAssertTrue(poll(6) { el("send-copy-link").label == "Copy link" }, "the check never went back")

        selectRow("meeraiyer")
        if !el("send-preview").exists { el("send-back").tap(); sleep(1) }
        el("send-submit").tap()
        XCTAssertTrue(poll(10) { !sendOpen }, "the Send screen didn't close")
        openMessages()
        let line = inboxLine(with: "Meera Iyer") ?? ""
        note("inbox Meera: '\(line)'")
        XCTAssertTrue(line.contains("You: Shared a post"), "Meera's row: \(line)")
        shot("02c-inbox-photo-share")

        openChat(with: "Meera Iyer")
        let card = app.descendants(matching: .any).matching(identifier: "share-card").allElementsBoundByIndex
            .filter(\.exists).max { $0.frame.minY < $1.frame.minY }
        XCTAssertNotNil(card, "no share card")
        sleep(2)
        shot("02d-chat-photo-card")
        if let card {
            XCTAssertEqual(card.frame.width, 240, accuracy: 1)
            XCTAssertEqual(card.frame.height, 320, accuracy: 2, "the card isn't the photo's 3:4 height")
            XCTAssertEqual(card.descendants(matching: .any)["share-type-badge"].firstMatch.label, "Photo")
            card.tap()
            XCTAssertTrue(app.navigationBars["Post"].firstMatch.waitForExistence(timeout: 10), "S13: the card didn't open the post")
            XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", fresh.photo)).firstMatch
                .waitForExistence(timeout: 8), "the post page isn't the shared post")
            shot("02e-post-from-card")

            // B6: Share on the post page opens Send too.
            // Clear of the reply composer pinned at the bottom.
            var pageShare: XCUIElement?
            for _ in 0..<4 {
                pageShare = app.buttons.matching(identifier: "post-share").allElementsBoundByIndex
                    .first { onScreen($0) && $0.frame.maxY < screen.maxY - 160 }
                if pageShare != nil { break }
                app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
                    .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)))
                sleep(1)
            }
            XCTAssertNotNil(pageShare, "no Share on the post page")
            pageShare?.tap()
            XCTAssertTrue(el("send-title").waitForExistence(timeout: 8), "B6: Share on the post page didn't open Send")
            XCTAssertEqual(el("send-title").label, "Send post")
            assertPreview(expected: CGSize(width: 240, height: 320))
            shot("02f-send-from-post-page")
            closeSend()
            XCTAssertTrue(app.navigationBars["Post"].firstMatch.exists, "closing Send left the post page")
        }
    }

    /// The receiver's side: Priya sees navtester's shares without "You:" and
    /// the card plays the clip there too. Run after test_1.
    func test_3_receiverSide() async throws {
        launch(as: "priyasharma")
        openMessages()
        let line = inboxLine(with: "Nav Tester") ?? ""
        note("Priya's inbox row for Nav Tester: '\(line)'")
        XCTAssertTrue(line.contains("📹 Shared a clip"), "the receiver's row: \(line)")
        XCTAssertFalse(line.contains("You:"), "the receiver's row says 'You:'")
        shot("03a-receiver-inbox")
        openChat(with: "Nav Tester")
        let cards = app.descendants(matching: .any).matching(identifier: "share-card")
        XCTAssertTrue(cards.firstMatch.waitForExistence(timeout: 10), "no share card on the receiver's side")
        sleep(2)
        shot("03b-receiver-chat")
        let last = cards.allElementsBoundByIndex.filter(\.exists).max { $0.frame.minY < $1.frame.minY }!
        last.tap()
        let caption = poll(10) { playingCaption() != nil } ? playingCaption() ?? "" : ""
        note("receiver opened the Clips player on '\(caption)'")
        XCTAssertTrue(caption.hasPrefix("Share ") && caption.contains("clip by Arjun"), "the receiver's tap didn't open the clip: '\(caption)'")
        if !caption.isEmpty { assertClipsPlaying(caption) }
        shot("03c-receiver-clips")
        goBack()
        launch(as: "navtester")
    }

    /// B8: a photo in a chat opens full screen and closes; long-press on it
    /// still shows the message menu.
    func test_4_chatPhotoViewer() async throws {
        launch()
        openMessages()
        openChat(with: "Priya Sharma")
        // The seeded photo is above the shares: scroll up to it.
        let photo = app.descendants(matching: .any).matching(identifier: "chat-photo").firstMatch
        for _ in 0..<8 where !onScreen(photo) { app.swipeDown(); usleep(500_000) }
        XCTAssertTrue(onScreen(photo), "no chat photo on screen")
        sleep(1)
        shot("04a-chat-photo")
        photo.tap()
        let viewerPhoto = el("image-viewer-photo")
        XCTAssertTrue(viewerPhoto.waitForExistence(timeout: 8), "the photo didn't open full screen")
        sleep(1)
        XCTAssertGreaterThan(viewerPhoto.frame.width, screen.width * 0.9, "the viewer isn't full width")
        shot("04b-image-viewer")
        // Double-tap zooms; close dismisses.
        viewerPhoto.doubleTap()
        sleep(1)
        shot("04c-image-viewer-zoomed")
        el("image-viewer-close").tap()
        XCTAssertTrue(poll(4) { !el("image-viewer-photo").exists }, "close didn't dismiss the viewer")
        // Swipe down dismisses too.
        photo.tap()
        XCTAssertTrue(el("image-viewer-photo").waitForExistence(timeout: 8))
        sleep(1)
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.95)))
        XCTAssertTrue(poll(4) { !el("image-viewer-photo").exists }, "swipe down didn't dismiss the viewer")
        // Long-press: the message menu.
        photo.press(forDuration: 1.2)
        XCTAssertTrue(app.buttons["Copy"].firstMatch.waitForExistence(timeout: 4), "long-press on a photo shows no menu")
        shot("04d-photo-long-press")
        let cancel = app.buttons["Cancel"].firstMatch
        if cancel.exists { cancel.tap() }
    }

    /// B6: the Clips player's Share opens the Send screen (the reel holds
    /// still meanwhile, and plays on after).
    func test_5_clipsShare() async throws {
        _ = try await postFreshMedia()
        launch()
        bar("lower-nav-videos").tap()
        let share = app.buttons.matching(identifier: "reel-share")
        XCTAssertTrue(share.firstMatch.waitForExistence(timeout: 10), "no Share on the Clips player")
        sleep(3)
        let caption = playingCaption(prefix: "") ?? ""
        shot("05a-clips")
        guard let button = firstOnScreen(share) else { return XCTFail("no Share on screen") }
        button.tap()
        XCTAssertTrue(el("send-title").waitForExistence(timeout: 8), "B6: Share on Clips didn't open Send")
        XCTAssertEqual(el("send-title").label, "Send video")
        sleep(2)
        let preview = el("send-preview")
        XCTAssertTrue(preview.exists, "no preview of the clip")
        shot("05b-clips-send")
        note("Clips Share opened Send on the reel '\(caption)', preview \(preview.frame)")
        // P-i: the keyboard's Search key leaves search mode too.
        el("send-search").tap()
        XCTAssertTrue(poll(3) { !el("send-preview").exists }, "focusing Search people didn't enter search mode")
        el("send-search").typeText("a\n")
        XCTAssertTrue(poll(4) { el("send-preview").exists }, "the keyboard's Search key didn't leave search mode")
        XCTAssertTrue(poll(3) { !app.keyboards.firstMatch.exists }, "the keyboard stayed up after Search")
        shot("05b2-after-keyboard-search")
        closeSend()
        XCTAssertTrue(poll(5) { !sendOpen }, "Send didn't close")
        sleep(1)
        let before = reelProgress()
        sleep(2)
        let after = reelProgress()
        note("reel progress after Send closed: \(before.map(String.init) ?? "?") → \(after.map(String.init) ?? "?")")
        XCTAssertNotEqual(before, after, "the reel didn't play on after Send closed")
        shot("05c-clips-after-send")
    }

    /// S17 / P-b: the list was loaded, then Kavya stopped taking messages from
    /// people she doesn't follow. Sending to Priya and Kavya: Priya gets it,
    /// Kavya is refused with the spec's sentence, named; the screen stays open
    /// with Kavya still picked and Priya no longer.
    func test_6_refusedRecipient() async throws {
        let fresh = try await postFreshMedia()
        let kavya = try await token("kavyarao")
        try await api("PATCH", "/users/me", ["whoCanMessage": "everyone"], token: kavya)
        launch()
        openSend(from: fresh.photo)
        selectRow("priyasharma")
        // Kavya is further down: picked through Search people. While searching
        // with someone picked, a compact send bar stands in for the composer.
        selectRow("kavyarao", keepSearch: true)
        XCTAssertFalse(el("send-note").exists, "P-i: the note field is up while searching")
        XCTAssertTrue(onScreen(el("send-submit")), "P-i: no compact send bar while searching with people picked")
        if let top = keyboardTop {
            XCTAssertLessThanOrEqual(el("send-submit").frame.maxY, top + 1, "the send bar is under the keyboard")
        }
        shot("06a-search-compact-send-bar")
        el("send-search-clear").tap()
        XCTAssertTrue(poll(3) { el("send-preview").exists }, "× didn't leave search mode")

        // Kavya stops taking messages from people she doesn't follow — after
        // the list loaded. Navtester has no thread with her, so this is a new one.
        try await api("PATCH", "/users/me", ["whoCanMessage": "followers"], token: kavya)
        el("send-submit").tap()
        let error = el("send-error")
        XCTAssertTrue(error.waitForExistence(timeout: 10), "no error after a refused send")
        sleep(1)
        shot("06b-refused")
        note("refusal text: '\(error.label)'")
        XCTAssertEqual(error.label, "Kavya Rao: This account is not accepting messages.")
        XCTAssertTrue(sendOpen, "the Send screen closed on a partial failure")

        // Priya, who got it, is no longer picked.
        XCTAssertEqual(row("priyasharma").value as? String, "Not selected", "Priya (delivered) is still selected")

        // Kavya is still picked, with the reason under her name. She's far
        // down the list — a lazy list builds rows as they scroll in — so
        // scroll to her.
        let kavyaRow = row("kavyarao")
        for _ in 0..<8 where !(onScreen(kavyaRow) && kavyaRow.frame.maxY < footerTop) {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.62))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.42)))
            usleep(400_000)
        }
        XCTAssertTrue(onScreen(kavyaRow), "Kavya's row isn't in the list any more")
        XCTAssertEqual(kavyaRow.value as? String, "Selected", "Kavya isn't still selected")
        XCTAssertTrue(kavyaRow.label.contains("This account is not accepting messages."),
                      "no reason under Kavya's name: \(kavyaRow.label)")
        shot("06c-refused-row")

        // And Search people no longer offers her (S15/S16: she now takes
        // messages from her followers only, and navtester isn't one).
        el("send-search").tap()
        el("send-search").typeText("kavyarao")
        XCTAssertTrue(app.staticTexts["No people found"].firstMatch.waitForExistence(timeout: 8),
                      "Search people still lists Kavya")
        shot("06d-refused-not-searchable")
        el("send-search-clear").tap()
        _ = poll(3) { el("send-preview").exists }
        try await api("PATCH", "/users/me", ["whoCanMessage": "everyone"], token: kavya)
        closeSend()
    }

    /// S17 / P-b in an EXISTING thread — the case test_6 can't reach: navtester
    /// and Rohan already talk, so find-or-create hands back their thread
    /// (grandfathered, a plain DM there still goes through) and only the
    /// server's re-check of the SHARE can refuse it (403 NotAcceptingMessages,
    /// Blank 67). Rohan stops taking messages from non-followers after the list
    /// loaded; the screen stays open naming him, Priya is delivered and
    /// unpicked, nothing lands in Rohan's thread, and a retry for him alone
    /// reads the bare sentence.
    func test_6b_refusedInAnExistingThread() async throws {
        let fresh = try await postFreshMedia()
        let rohan = try await token("rohandas")
        let me = try await token("navtester")
        try await api("PATCH", "/users/me", ["whoCanMessage": "everyone"], token: rohan)
        let rohanUser = try await api("GET", "/auth/me", token: rohan)["user"] as? [String: Any]
        let rohanId = try XCTUnwrap(rohanUser?["id"] as? String, "couldn't read Rohan's id")
        let thread = try await api("POST", "/conversations", ["targetUserId": rohanId], token: me)
        let conversationId = try XCTUnwrap(thread["conversationId"] as? String, "no thread with Rohan: \(thread)")
        try await api("POST", "/conversations/\(conversationId)/messages",
                      ["body": "Hi Rohan, this thread exists before the share"], token: me)
        note("navtester ↔ Rohan thread \(conversationId) exists before the share")

        launch()
        openSend(from: fresh.clip)
        selectRow("priyasharma")
        if !el("send-preview").exists { el("send-back").tap(); sleep(1) }
        selectRow("rohandas")
        if !el("send-preview").exists { el("send-back").tap(); sleep(1) }

        // After the list loaded: Rohan takes messages from his followers only.
        try await api("PATCH", "/users/me", ["whoCanMessage": "followers"], token: rohan)
        el("send-submit").tap()
        let error = el("send-error")
        XCTAssertTrue(error.waitForExistence(timeout: 10), "no error after a share refused in an existing thread")
        sleep(1)
        shot("06e-refused-existing-thread")
        note("existing-thread refusal text: '\(error.label)'")
        XCTAssertEqual(error.label, "Rohan Das: This account is not accepting messages.")
        XCTAssertTrue(sendOpen, "the Send screen closed on a partial failure")
        XCTAssertEqual(row("priyasharma").value as? String, "Not selected", "Priya (delivered) is still selected")

        let rohanRow = row("rohandas")
        for _ in 0..<8 where !(onScreen(rohanRow) && rohanRow.frame.maxY < footerTop) {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.62))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.42)))
            usleep(400_000)
        }
        XCTAssertEqual(rohanRow.value as? String, "Selected", "Rohan isn't still selected")
        XCTAssertTrue(rohanRow.label.contains("This account is not accepting messages."),
                      "no reason under Rohan's name: \(rohanRow.label)")
        shot("06f-refused-existing-thread-row")

        // The server refused the share itself: nothing landed in the thread.
        let thread2 = try await api("GET", "/conversations/\(conversationId)/messages", token: me)
        let shares = (thread2["messages"] as? [[String: Any]] ?? []).filter { $0["sharedPostId"] is String }
        XCTAssertTrue(shares.isEmpty, "a refused share landed in Rohan's thread: \(shares)")

        // Again, for Rohan alone: just the sentence, nobody to name.
        el("send-submit").tap()
        XCTAssertTrue(poll(10) { el("send-error").label == "This account is not accepting messages." },
                      "a retry for one person reads '\(el("send-error").label)'")
        XCTAssertTrue(sendOpen, "the Send screen closed on a refused retry")
        shot("06g-refused-retry-alone")
        try await api("PATCH", "/users/me", ["whoCanMessage": "everyone"], token: rohan)
        closeSend()
    }

    /// 404 PostUnavailable for real: the post is deleted while the Send screen
    /// is open. The server's sentence shows as sent (not "… not found."), the
    /// screen stays open, and the person stays picked.
    func test_6c_postDeletedWhileSending() async throws {
        let stamp = String(Int(Date().timeIntervalSince1970) % 1_000_000)
        let caption = "Share \(stamp) photo Priya deletes mid-send"
        let priya = try await token("priyasharma")
        let created = try await api("POST", "/posts", [
            "content": caption,
            "media": ["\(mediaBase)/photo-landscape.jpg"],
            "mediaType": "image",
        ], token: priya)
        let postId = try XCTUnwrap((created["post"] as? [String: Any])?["id"] as? String, "post failed: \(created)")
        launch()
        openSend(from: caption)
        selectRow("arjunmehta")
        if !el("send-preview").exists { el("send-back").tap(); sleep(1) }
        try await api("DELETE", "/posts/\(postId)", token: priya)
        el("send-submit").tap()
        XCTAssertTrue(poll(10) { el("send-error").exists }, "no error after sharing a deleted post")
        sleep(1)
        shot("06h-post-deleted-mid-send")
        note("deleted-post refusal text: '\(el("send-error").label)'")
        XCTAssertEqual(el("send-error").label, "This post is no longer available.")
        XCTAssertTrue(sendOpen, "the Send screen closed on a failed send")
        XCTAssertEqual(row("arjunmehta").value as? String, "Selected", "Arjun isn't still selected")
        closeSend()
    }

    /// The Send screen survives leaving the app — Home, or WhatsApp — and
    /// coming back (the feed rebuilds on return; the sheet used to go with it).
    func test_7_survivesBackground() async throws {
        let fresh = try await postFreshMedia()
        launch()
        openSend(from: fresh.clip)
        selectRow("arjunmehta")
        if !el("send-preview").exists { el("send-back").tap(); sleep(1) }
        el("send-note").tap()
        el("send-note").typeText("draft note")
        shot("07a-before-home")
        XCUIDevice.shared.press(.home)
        sleep(3)
        app.activate()
        sleep(3)
        XCTAssertTrue(sendOpen, "the Send screen closed after Home and back")
        XCTAssertEqual(row("arjunmehta").value as? String, "Selected", "the selection was lost")
        XCTAssertEqual(el("send-note").value as? String, "draft note", "the note was lost")
        shot("07b-after-home")

        // WhatsApp: the app leaves for wa.me (Safari on a simulator without
        // WhatsApp) and comes back.
        el("send-whatsapp").tap()
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        // A cold Safari on a loaded simulator can take well over 8 s to come
        // up (the screen goes black under a "◀ Lokips" breadcrumb meanwhile),
        // and a polled `state` lags: wait on the states themselves.
        let away = safari.wait(for: .runningForeground, timeout: 25)
            || app.wait(for: .runningBackground, timeout: 2)
        note("after WhatsApp: Safari state \(safari.state.rawValue), app state \(app.state.rawValue)")
        XCTAssertTrue(away, "WhatsApp didn't leave the app for wa.me")
        sleep(1)
        shot("07c-whatsapp-opened")
        app.activate()
        sleep(3)
        XCTAssertTrue(sendOpen, "the Send screen closed after WhatsApp and back")
        XCTAssertEqual(row("arjunmehta").value as? String, "Selected", "the selection was lost after WhatsApp")
        shot("07d-after-whatsapp")
        closeSend()
    }

    /// The cards the app can't make itself, which seed_share_tour.sh puts in
    /// Priya's chat (oldest first: a legacy type-less clip, a 16:9 clip, a
    /// 16:9 photo with a note, a text-only post, a deleted post): shapes
    /// measured on load, the legacy clip still a clip that plays, the compact
    /// text card opening its post, and the unavailable card explaining itself
    /// rather than opening anything (P-j).
    func test_8_chatCardKinds() async throws {
        launch()
        openMessages()
        openChat(with: "Priya Sharma")

        // The deleted post: says so, and a tap explains instead of opening.
        let gone = "This post is no longer available"
        let unavailable = el("share-card-unavailable")
        scrollChatUp { inChat(unavailable) }
        XCTAssertTrue(inChat(unavailable), "no 'no longer available' card")
        XCTAssertEqual(unavailable.frame.width, 240, accuracy: 1, "the unavailable card isn't card width")
        let toasts = { self.app.staticTexts.matching(NSPredicate(format: "label == %@", gone)).count }
        let before = toasts()
        unavailable.tap()
        XCTAssertTrue(poll(3) { toasts() > before }, "no '\(gone)' toast on tapping the card")
        shot("08a-unavailable-card")
        XCTAssertFalse(app.navigationBars["Post"].firstMatch.exists, "the unavailable card opened a post")
        XCTAssertFalse(app.buttons["reel-share"].firstMatch.exists, "the unavailable card opened Clips")
        sleep(2)

        // The text-only post: a compact card of its words, which opens it.
        let words = app.staticTexts["Share tour: a text-only post from Arjun #startups"].firstMatch
        scrollChatUp { inChat(words) }
        XCTAssertTrue(inChat(words), "no text card")
        if let textCard = shareCards().first(where: { $0.frame.contains(words.frame) }) {
            XCTAssertEqual(textCard.frame.width, 240, accuracy: 1, "the text card isn't card width")
            XCTAssertLessThan(textCard.frame.height, 200, "the text card isn't compact: \(textCard.frame)")
            XCTAssertEqual(pill(of: textCard), "@arjunmehta")
            XCTAssertFalse(textCard.descendants(matching: .any)["share-type-badge"].firstMatch.exists,
                           "a text card with a media badge")
        } else {
            XCTFail("the words aren't in a share card")
        }
        shot("08b-text-card")
        words.tap()
        XCTAssertTrue(app.navigationBars["Post"].firstMatch.waitForExistence(timeout: 10), "the text card didn't open the post")
        goBack()
        XCTAssertTrue(words.waitForExistence(timeout: 8), "back from the post didn't return to the chat")

        // The landscape photo with a note: the note above, the card 16:9
        // (240×135), measured as the photo loaded — the server sent no size.
        let noteText = app.staticTexts["This view though"].firstMatch
        scrollChatUp { inChat(noteText) }
        XCTAssertTrue(inChat(noteText), "no note 'This view though'")
        let photoCard = shareCards().filter { $0.frame.minY >= noteText.frame.maxY - 1 }.min { $0.frame.minY < $1.frame.minY }
        if let photoCard {
            XCTAssertTrue(poll(6) { abs(photoCard.frame.height - 135) < 2 }, "the landscape card \(photoCard.frame) isn't 16:9")
            XCTAssertLessThan(photoCard.frame.minY - noteText.frame.maxY, 40, "the note isn't right above its card")
            XCTAssertEqual(badge(of: photoCard), "Photo")
            note("landscape photo card \(photoCard.frame) under note \(noteText.frame)")
        } else {
            XCTFail("no card under the note")
        }

        // Above it, the 16:9 clip: measured from its poster frame.
        let wideCard = shareCards().filter { $0.frame.maxY <= noteText.frame.minY + 1 }.max { $0.frame.minY < $1.frame.minY }
        if let wideCard {
            XCTAssertTrue(poll(6) { abs(wideCard.frame.height - 135) < 2 }, "the wide clip card \(wideCard.frame) isn't 16:9")
            XCTAssertEqual(badge(of: wideCard), "Video")
            XCTAssertEqual(pill(of: wideCard), "@arjunmehta")
            note("wide clip card \(wideCard.frame)")
        } else {
            XCTFail("no wide clip card above the note")
        }
        shot("08c-measured-16x9-cards")

        // Oldest: a clip from before mediaType — still a clip (badge, 9:16 from
        // its frame) that plays in Clips.
        let legacy: () -> XCUIElement? = {
            self.shareCards().first { self.pill(of: $0) == "@priyasharma" && self.badge(of: $0) == "Video" }
        }
        scrollChatUp { legacy().map(inChat) ?? false }
        guard let legacyCard = legacy(), inChat(legacyCard) else { return XCTFail("no legacy clip card") }
        XCTAssertTrue(poll(6) { abs(legacyCard.frame.height - 427) < 2 }, "the legacy clip card \(legacyCard.frame) isn't 9:16")
        XCTAssertEqual(legacyCard.frame.width, 240, accuracy: 1)
        shot("08d-legacy-clip-card")
        legacyCard.tap()
        assertClipsPlaying("Share tour: legacy clip with no media type")
        shot("08e-legacy-clip-playing")
        goBack()
    }

    /// P-c: Share on a text-only post keeps the system share sheet — there's
    /// no media to preview — and never opens the Send screen.
    func test_9_textOnlyKeepsTheShareSheet() async throws {
        let stamp = String(Int(Date().timeIntervalSince1970) % 1_000_000)
        let words = "Share \(stamp) words only by Priya"
        let created = try await api("POST", "/posts", ["content": words], token: try await token("priyasharma"))
        XCTAssertNotNil(created["post"], "text post failed: \(created)")
        launch()
        guard let share = feedShareButton(words, id: "post-share-sheet") else { return }
        share.tap()
        let sheet = app.otherElements["ActivityListView"].firstMatch
        let sheetUp = poll(10) { sheet.exists || app.buttons["Copy"].firstMatch.exists }
        sleep(1)
        shot("09a-text-post-share-sheet")
        XCTAssertTrue(sheetUp, "no system share sheet for a text-only post")
        XCTAssertFalse(el("send-title").exists, "a text-only post opened the Send screen")
        // Close it: its close button, or a swipe down.
        let close = app.buttons["Close"].firstMatch
        if close.exists { close.tap() } else {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
        }
        XCTAssertTrue(poll(6) { !sheet.exists }, "the share sheet didn't close")
    }
}
