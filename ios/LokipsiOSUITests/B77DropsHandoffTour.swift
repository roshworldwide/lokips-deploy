import XCTest

/// Drops as delivered (Features/LokipsDrops, 2026-10-23), connected to the
/// Lokips API by LokipsDropsAPI.swift. Walks the handoff's own screens and
/// checks what reaches the server; what the screens themselves do is noted,
/// not judged (they are the design, see that folder's CLAUDE.md). Needs the
/// local backend on :4000 seeded by `tools/seed_navbar_tour.sh` then
/// `tools/seed_b76_drops.sh`, and photos and a video in the simulator's
/// library; skips when the backend isn't reachable. Screenshots and notes go
/// to $SHOT_DIR (export `TEST_RUNNER_SHOT_DIR=`).
@MainActor
final class B77DropsHandoffTour: XCTestCase {
    private let identifier = "navtester"
    private let password = "NavTest#2026x"
    private var app = XCUIApplication()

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

    private func note(_ line: String) { print("B77TOUR: \(line)") }

    // MARK: - API (to check what the app sent)

    private func api(_ path: String, token: String? = nil, body: [String: Any]? = nil) async throws -> [String: Any] {
        var req = URLRequest(url: URL(string: "\(apiOrigin)/api/v1\(path)")!)
        req.timeoutInterval = 10
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            req.httpMethod = "POST"
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, _) = try await URLSession.shared.data(for: req)
        return (try JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
    }

    private func token(_ who: String) async throws -> String {
        let reply = try await api("/auth/login", body: ["identifier": who, "password": password])
        return try XCTUnwrap(reply["token"] as? String, "couldn't log \(who) in")
    }

    private func mine(_ who: String) async throws -> (token: String, drops: [[String: Any]]) {
        let t = try await token(who)
        return (t, try await api("/drops/mine", token: t)["drops"] as? [[String: Any]] ?? [])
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
        let signIn = app.buttons["Sign in"].firstMatch
        let home = app.buttons["lower-nav-home"].firstMatch
        for _ in 0..<30 where !signIn.exists && !home.exists { sleep(1) }
        // Signed in already: navtester is the only account these tests use.
        if signIn.exists {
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
        }
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for label in ["Allow", "Don’t Allow", "OK"] {
            let button = springboard.alerts.buttons[label]
            if button.waitForExistence(timeout: 2) { button.tap(); sleep(1); break }
        }
        let scrim = app.buttons["Close menu"].firstMatch
        if scrim.exists, scrim.isHittable { scrim.tap(); sleep(1) }
    }

    private var window: CGRect { app.windows.firstMatch.frame }

    private func barItem(_ id: String) -> XCUIElement {
        app.buttons.matching(identifier: id).allElementsBoundByIndex.first { $0.isHittable }
            ?? app.buttons[id].firstMatch
    }

    private func openDrops() {
        let drops = barItem("lower-nav-drops")
        XCTAssertTrue(drops.waitForExistence(timeout: 10), "no Drops in the lower nav bar")
        drops.tap()
        XCTAssertTrue(app.staticTexts["drop your moments"].firstMatch.waitForExistence(timeout: 10), "Drops didn't open")
        XCTAssertTrue(app.buttons["Priya Sharma"].firstMatch.waitForExistence(timeout: 15), "Priya's ring didn't load")
    }

    /// Its label also carries the drawing's "New event!" and the plus.
    private var newEventButton: XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'New event'")).firstMatch
    }

    private func pickFromLibrary(_ kind: String) {
        let item = app.images.matching(NSPredicate(format: "identifier == 'PXGGridLayout-Info' AND label BEGINSWITH %@",
                                                   kind + ",")).firstMatch
        guard item.waitForExistence(timeout: 15) else { XCTFail("the photo picker shows no \(kind)"); return }
        item.tap()
    }

    // MARK: - Tests

    func test_b77_1_home() async throws {
        try await launchSignedIn()
        XCTAssertEqual(barItem("lower-nav-drops").frame.midX, window.midX, accuracy: 2, "Drops isn't in the middle of the bar")
        openDrops()
        for label in ["Your drop", "+ Drop", "Drop in event", "Arjun Mehta", "Diwali Party", "Startup Meetup"] {
            XCTAssertTrue(app.buttons[label].firstMatch.waitForExistence(timeout: 5), "no \(label) on the Drops page")
        }
        XCTAssertTrue(newEventButton.exists, "no New event on the Drops page")
        XCTAssertTrue(app.staticTexts["Drops"].firstMatch.exists)
        XCTAssertTrue(app.staticTexts["EVENT DROPS"].firstMatch.exists)
        XCTAssertTrue(barItem("lower-nav-drops").isSelected, "Drops isn't current in the bar")
        sleep(2)
        shot("b77-01-home")
    }

    /// The drop fits the screen and a photo stays up; the heart, the reply
    /// field and the X take their taps, and the like and reply reach Priya.
    func test_b77_2_viewer() async throws {
        try await launchSignedIn()
        openDrops()
        app.buttons["Priya Sharma"].firstMatch.tap()
        let field = app.textFields["Reply to Priya Sharma"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 8), "Priya's drop didn't open")
        shot("b77-02-viewer")
        let name = app.staticTexts["Priya Sharma"].firstMatch
        XCTAssertGreaterThanOrEqual(name.frame.minX, 0, "the name runs off the left edge")
        XCTAssertLessThanOrEqual(field.frame.maxX, window.maxX, "the reply field runs off the right edge")
        sleep(3)
        XCTAssertTrue(field.exists, "Priya's photo didn't stay up")

        let heart = app.buttons["Love"].firstMatch
        XCTAssertTrue(heart.exists, "no heart on Priya's drop")
        heart.tap()
        sleep(1)
        field.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 3), "the reply field didn't take the tap")
        let text = "Hello from the handoff tour"
        field.typeText(text)
        shot("b77-03-replying")
        let send = app.buttons["Send"].firstMatch.exists ? app.buttons["Send"].firstMatch : app.buttons["paperplane.fill"].firstMatch
        send.tap()
        sleep(2)

        let priya = try await mine("priyasharma")
        let likes = priya.drops.reduce(0) { $0 + (($1["likeCount"] as? Int) ?? 0) }
        var replies: [String] = []
        for drop in priya.drops {
            guard let id = drop["id"] as? String else { continue }
            replies += (try await api("/drops/\(id)/replies", token: priya.token)["replies"] as? [[String: Any]] ?? [])
                .compactMap { $0["text"] as? String }
        }
        note("server: Priya's likes=\(likes) replies=\(replies)")
        XCTAssertEqual(likes, 1, "the like didn't reach Priya")
        XCTAssertTrue(replies.contains(text), "the reply didn't reach Priya")

        let close = app.buttons["Close"].firstMatch.exists ? app.buttons["Close"].firstMatch : app.buttons["xmark"].firstMatch
        close.tap()
        XCTAssertTrue(app.buttons["+ Drop"].firstMatch.waitForExistence(timeout: 4), "the X didn't close the drop")
    }

    /// Priya's third drop is a 4-second video (tapping the right of a drop
    /// moves on): it plays, then the viewer moves past it.
    func test_b77_5_video() async throws {
        try await launchSignedIn()
        openDrops()
        app.buttons["Priya Sharma"].firstMatch.tap()
        XCTAssertTrue(app.textFields["Reply to Priya Sharma"].firstMatch.waitForExistence(timeout: 8))
        let right = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.45))
        right.tap(); sleep(1); right.tap(); sleep(1)
        // The picture only (the header swaps its time and @handle every 2 s).
        func picture() -> Data? {
            guard let cg = XCUIScreen.main.screenshot().image.cgImage else { return nil }
            let r = CGRect(x: 0, y: CGFloat(cg.height) * 0.25, width: CGFloat(cg.width), height: CGFloat(cg.height) * 0.4)
            return cg.cropping(to: r).flatMap { UIImage(cgImage: $0).pngData() }
        }
        let a = picture()
        shot("b77-12-video-a")
        sleep(1)
        let b = picture()
        shot("b77-13-video-b")
        XCTAssertNotEqual(a, b, "the video isn't playing")
        XCTAssertTrue(app.buttons["+ Drop"].firstMatch.waitForExistence(timeout: 8), "the viewer didn't move past the video when it ended")
    }

    /// "by @handle" on a drop opens that person's Lokips profile.
    func test_b77_3_profile() async throws {
        try await launchSignedIn()
        openDrops()
        app.buttons["Arjun Mehta"].firstMatch.tap()
        let by = app.buttons["by @arjunmehta"].firstMatch
        XCTAssertTrue(by.waitForExistence(timeout: 6), "the header never showed by @arjunmehta")
        by.tap()
        XCTAssertTrue(app.staticTexts["@arjunmehta"].firstMatch.waitForExistence(timeout: 8), "by @arjunmehta didn't open the profile")
        XCTAssertFalse(app.staticTexts["drop your moments"].firstMatch.exists, "Drops is still over the profile")
        shot("b77-04-profile")
    }

    /// Drop in event: search, open the event.
    func test_b77_4_dropIn() async throws {
        try await launchSignedIn()
        openDrops()
        app.buttons["Drop in event"].firstMatch.tap()
        let search = app.textFields["search for events name or location"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 5))
        search.tap()
        search.typeText("Diwali")
        // Return doesn't search here; the suggestion (or the arrow) does.
        app.buttons["Diwali Party"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["1 results for “Diwali Party”"].firstMatch.waitForExistence(timeout: 5))
        shot("b77-05-drop-in-search")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Diwali Party'")).firstMatch.tap()
        XCTAssertTrue(app.buttons["Drop in"].firstMatch.waitForExistence(timeout: 8), "the event didn't open")
        shot("b77-06-event")
    }

    /// Post a photo (30 s) and a video, then start an event with a cover; all reach the server.
    func test_b77_9_postAndEvent() async throws {
        let before = try await mine(identifier).drops.count
        try await launchSignedIn()
        openDrops()
        app.buttons["+ Drop"].firstMatch.tap()
        let allow = app.buttons["Allow full access"].firstMatch
        XCTAssertTrue(allow.waitForExistence(timeout: 5), "no access card on the composer")
        shot("b77-07-access-card")
        allow.tap()
        app.buttons["Manage"].firstMatch.tap()
        pickFromLibrary("Photo")
        let thirty = app.buttons["30s"].firstMatch
        XCTAssertTrue(thirty.waitForExistence(timeout: 15), "no photo length after picking a photo")
        thirty.tap()
        XCTAssertLessThanOrEqual(app.buttons["Manage"].firstMatch.frame.maxX, window.maxX, "the composer runs off the right edge")
        shot("b77-08-composer")
        app.buttons["Drop it"].firstMatch.tap()
        let up = app.staticTexts["Your drop is up."].firstMatch
        XCTAssertTrue(up.waitForExistence(timeout: 30), "the photo drop didn't go up")
        shot("b77-09-drop-is-up")
        let after = try await mine(identifier).drops
        XCTAssertEqual(after.count, before + 1, "the server doesn't have the photo drop")
        note("posted: \(after.last?["kind"] ?? "?") \(after.last?["startSec"] ?? "?")–\(after.last?["endSec"] ?? "?")")
        XCTAssertEqual(after.last?["endSec"] as? Double, 30, "the photo's 30 s didn't reach the server")

        // A video through the same composer.
        app.buttons["+ Drop"].firstMatch.tap()
        if app.buttons["Allow full access"].firstMatch.waitForExistence(timeout: 5) { app.buttons["Allow full access"].firstMatch.tap() }
        app.buttons["Manage"].firstMatch.tap()
        pickFromLibrary("Video")
        sleep(3)
        shot("b77-08b-composer-video")
        let dropIt = app.buttons["Drop it"].firstMatch
        XCTAssertTrue(dropIt.isEnabled, "a picked video can't be dropped")
        dropIt.tap()
        XCTAssertTrue(app.staticTexts["Your drop is up."].firstMatch.waitForExistence(timeout: 60), "the video drop didn't go up")
        let latest = try await mine(identifier).drops.last
        note("video on the server: \(latest?["kind"] ?? "?") \(latest?["startSec"] ?? "?")–\(latest?["endSec"] ?? "?")")
        XCTAssertEqual(latest?["kind"] as? String, "video")
        let videoEnd = latest?["endSec"] as? Double ?? 0
        XCTAssertTrue(videoEnd > 0 && videoEnd < 59, "the video's own length didn't reach the server")

        newEventButton.tap()
        let name = app.textFields["MumbaiVSRcb"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 5))
        name.tap(); name.typeText("Tour Night")
        app.buttons["Add"].firstMatch.exists ? app.buttons["Add"].firstMatch.tap() : app.buttons["plus"].firstMatch.tap()
        pickFromLibrary("Photo")
        XCTAssertTrue(app.staticTexts["Selected cover"].firstMatch.waitForExistence(timeout: 5))
        let location = app.textFields["Wankhede, Mumbai"].firstMatch
        location.tap(); location.typeText("Mumbai\n")
        sleep(1)
        shot("b77-10-new-event")
        app.buttons["Create event"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["New event!"].firstMatch.waitForExistence(timeout: 20), "the event wasn't created")
        shot("b77-11-event-live")
        let t = try await token(identifier)
        let events = try await api("/drops/events", token: t)["events"] as? [[String: Any]] ?? []
        let tour = events.first { $0["name"] as? String == "Tour Night" }
        XCTAssertNotNil(tour, "the server has no Tour Night")
        note("Tour Night on the server: \(tour?["location"] ?? "-"), \(tour?["hours"] ?? "-") h")
    }

    /// From Drops, the bar's items lead away and back.
    func test_b77_6_bar() async throws {
        try await launchSignedIn()
        openDrops()
        barItem("lower-nav-messages").tap()
        XCTAssertTrue(app.navigationBars["Messages"].firstMatch.waitForExistence(timeout: 8), "Messages didn't open from Drops")
        barItem("lower-nav-drops").tap()
        XCTAssertTrue(app.staticTexts["drop your moments"].firstMatch.waitForExistence(timeout: 8))
        barItem("lower-nav-home").tap()
        sleep(1)
        XCTAssertFalse(app.staticTexts["drop your moments"].firstMatch.exists, "Home didn't leave Drops")
        XCTAssertTrue(barItem("lower-nav-home").isSelected)
        barItem("lower-nav-drops").tap()
        XCTAssertTrue(app.staticTexts["drop your moments"].firstMatch.waitForExistence(timeout: 8))
        barItem("lower-nav-search").tap()
        XCTAssertTrue(app.textFields["Search for people, topics, or AI tools..."].firstMatch.waitForExistence(timeout: 8),
                      "Search didn't open from Drops")
        XCTAssertFalse(app.staticTexts["drop your moments"].firstMatch.exists, "Search didn't leave Drops")
    }
}
