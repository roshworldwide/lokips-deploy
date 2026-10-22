import XCTest

/// Drops in the app (2026-10-22): the lower nav bar's middle item, the Drops
/// page, the viewer (like, reply, "by @handle"), your own drop's Activity,
/// events (Drop in search, a new event) and posting a photo and a video, each
/// checked against the server. Needs the local backend on :4000 seeded by
/// `tools/seed_navbar_tour.sh` then `tools/seed_b76_drops.sh`, and photos and
/// a video in the simulator's library (`simctl addmedia`); skips when the
/// backend isn't reachable, so it is CI-safe. The tests run in name order and
/// the posting one is last. Screenshots go to $SHOT_DIR
/// (export `TEST_RUNNER_SHOT_DIR=`).
@MainActor
final class B76DropsTour: XCTestCase {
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

    private func note(_ line: String) { print("B76TOUR: \(line)") }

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

    /// The drops `who` has up now, as the server reports them to their owner.
    private func mine(_ who: String) async throws -> (token: String, drops: [[String: Any]]) {
        let t = try await token(who)
        let reply = try await api("/drops/mine", token: t)
        return (t, reply["drops"] as? [[String: Any]] ?? [])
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
        // Signed in already: navtester is the only account these tests use,
        // so the session from the test before is kept (no sidebar check —
        // a missed label there tapped Log out).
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

    /// The bar item you can see and tap now (the covered page's copy is hidden).
    private func barItem(_ id: String) -> XCUIElement {
        app.buttons.matching(identifier: id).allElementsBoundByIndex.first { $0.isHittable }
            ?? app.buttons[id].firstMatch
    }

    private func openDrops() {
        let drops = barItem("lower-nav-drops")
        XCTAssertTrue(drops.waitForExistence(timeout: 10), "no Drops in the lower nav bar")
        drops.tap()
        if !app.staticTexts["Drops"].firstMatch.waitForExistence(timeout: 10) {
            shot("b76-fail-open-drops-\(name)")
            print(app.debugDescription)
            XCTFail("the Drops page didn't open")
        }
        XCTAssertTrue(app.buttons["Priya Sharma"].firstMatch.waitForExistence(timeout: 15), "Priya's ring didn't load")
    }

    private func closeViewer() {
        let close = app.buttons["Close"].firstMatch
        if close.waitForExistence(timeout: 3), close.isHittable { close.tap() }
        XCTAssertTrue(app.buttons["+ Drop"].firstMatch.waitForExistence(timeout: 8), "the viewer didn't close")
    }

    /// Picks the first photo (or video) in the system photo picker.
    private func pickFromLibrary(_ kind: String) {
        // The picker's grid cells: "Photo, October 20, 3:31 PM", "Video, four seconds, …".
        let item = app.images.matching(NSPredicate(format: "identifier == 'PXGGridLayout-Info' AND label BEGINSWITH %@",
                                                   kind + ",")).firstMatch
        if !item.waitForExistence(timeout: 15) {
            print(app.debugDescription)
            XCTFail("the photo picker shows no \(kind)")
            return
        }
        item.tap()
        let add = app.buttons["Add"].firstMatch
        if add.waitForExistence(timeout: 2), add.isHittable { add.tap() }
    }

    // MARK: - Tests

    /// Drops sits in the middle of the bar with its own icon, and opens the
    /// Drops page: the tray, the people with drops, the events.
    func test_b76_1_barAndHome() async throws {
        try await launchSignedIn()
        let ids = ["lower-nav-home", "lower-nav-videos", "lower-nav-drops", "lower-nav-messages", "lower-nav-profile"]
        let xs = ids.map { barItem($0).frame.midX }
        XCTAssertEqual(xs, xs.sorted(), "the bar isn't Home · Videos · Drops · Messages · Profile")
        XCTAssertEqual(barItem("lower-nav-drops").frame.midX, window.midX, accuracy: 2, "Drops isn't in the middle")
        XCTAssertFalse(app.buttons["lower-nav-search"].exists, "Search is still in the bar")
        shot("b76-01-social-bar")

        openDrops()
        for label in ["+ Drop", "New event", "Drop in", "Arjun Mehta", "Your drop", "Diwali Party", "Startup Meetup"] {
            XCTAssertTrue(app.buttons[label].firstMatch.waitForExistence(timeout: 5), "no \(label) on the Drops page")
        }
        XCTAssertTrue(app.staticTexts["Event drops"].exists)
        // The Social page under Drops can't be tapped, and its posts are out
        // of the accessibility tree. (VoiceOver is kept on Drops by its
        // .isModal trait, which XCUITest can't see: it still lists the
        // covered bar and compose button, as with the sidebar.)
        let compose = app.buttons["Compose post"].firstMatch
        XCTAssertFalse(compose.exists && compose.isHittable, "the feed's compose button is tappable under Drops")
        let homes = app.buttons.matching(identifier: "lower-nav-home").allElementsBoundByIndex
        XCTAssertEqual(homes.filter(\.isHittable).count, 1, "more than one Home can be tapped with Drops up")
        XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'filler post'")).count, 0,
                       "feed posts are still in the accessibility tree under Drops")
        let current = barItem("lower-nav-drops")
        XCTAssertTrue(current.isSelected, "Drops isn't the current bar item on its own page")
        XCTAssertEqual(current.frame.midX, window.midX, accuracy: 2)
        sleep(2)
        shot("b76-02-drops-home")
    }

    /// Someone else's drop: like it and reply, and the server has both.
    func test_b76_2_likeAndReply() async throws {
        try await launchSignedIn()
        openDrops()
        app.buttons["Priya Sharma"].firstMatch.tap()
        let like = app.buttons["Like"].firstMatch
        XCTAssertTrue(like.waitForExistence(timeout: 8), "no heart on Priya's drop")
        let field = app.textFields.matching(NSPredicate(format: "placeholderValue == 'Reply to Priya Sharma'")).firstMatch
        XCTAssertTrue(field.exists, "no reply field on Priya's drop")
        like.tap()
        XCTAssertTrue(app.buttons["Unlike"].firstMatch.waitForExistence(timeout: 3), "the heart didn't fill")
        let text = "Lovely one, from the B76 tour"
        field.tap()
        field.typeText(text)
        shot("b76-03-reply-typing")
        app.buttons["Send"].firstMatch.tap()
        sleep(2)
        shot("b76-04-replied")
        closeViewer()

        let priya = try await mine("priyasharma")
        let likes = priya.drops.reduce(0) { $0 + (($1["likeCount"] as? Int) ?? 0) }
        XCTAssertEqual(likes, 1, "the like didn't reach the server")
        var texts: [String] = []
        for drop in priya.drops {
            guard let id = drop["id"] as? String else { continue }
            let replies = try await api("/drops/\(id)/replies", token: priya.token)["replies"] as? [[String: Any]] ?? []
            texts += replies.compactMap { $0["text"] as? String }
        }
        note("Priya's likes \(likes), replies \(texts)")
        XCTAssertTrue(texts.contains(text), "the reply didn't reach Priya")
    }

    /// Your own drop: views and likes, and Activity lists Priya's reply and that she saw and liked it.
    func test_b76_3_ownActivity() async throws {
        try await launchSignedIn()
        openDrops()
        app.buttons["Your drop"].firstMatch.tap()
        let activity = app.buttons["drop-activity"].firstMatch
        XCTAssertTrue(activity.waitForExistence(timeout: 8), "no Activity on your own drop")
        note("own stats: \(activity.label)")
        XCTAssertEqual(activity.label, "1 views, 1 likes. Activity")
        XCTAssertFalse(app.textFields.matching(NSPredicate(format: "placeholderValue BEGINSWITH 'Reply to'")).firstMatch.exists,
                       "your own drop offers a reply field")
        activity.tap()
        XCTAssertTrue(app.staticTexts["Nice one, Nav!"].firstMatch.waitForExistence(timeout: 8), "Priya's reply isn't listed")
        XCTAssertTrue(app.staticTexts["@priyasharma"].firstMatch.exists, "Priya isn't under Seen by")
        XCTAssertTrue(app.images["Liked"].firstMatch.exists || app.otherElements["Liked"].firstMatch.exists,
                      "Priya's like isn't marked")
        shot("b76-05-activity")
    }

    /// Drop in: search the events, open one, and the empty event invites a first drop.
    func test_b76_4_dropInSearchAndEvents() async throws {
        try await launchSignedIn()
        openDrops()
        app.buttons["Drop in"].firstMatch.tap()
        let search = app.textFields["search for events name or location"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 5))
        search.tap()
        search.typeText("Diwali\n")
        XCTAssertTrue(app.staticTexts["1 result for “Diwali”"].firstMatch.waitForExistence(timeout: 5))
        shot("b76-06-drop-in-search")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Diwali Party'")).firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Diwali Party"].firstMatch.waitForExistence(timeout: 8), "the event didn't open")
        XCTAssertTrue(app.buttons["Drop in"].firstMatch.exists, "no Drop in on the event's drop")
        shot("b76-07-event-viewer")
        closeViewer()

        app.buttons["Startup Meetup"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["No drops for Startup Meetup."].firstMatch.waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["Drop in Startup Meetup"].firstMatch.exists)
        shot("b76-08-empty-event")
        closeViewer()
    }

    /// "by @handle" on a drop opens that person's profile in the app.
    func test_b76_5_profileFromDrop() async throws {
        try await launchSignedIn()
        openDrops()
        app.buttons["Arjun Mehta"].firstMatch.tap()
        let by = app.buttons["by @arjunmehta"].firstMatch
        XCTAssertTrue(by.waitForExistence(timeout: 5), "the header never showed by @arjunmehta")
        by.tap()
        XCTAssertTrue(app.staticTexts["@arjunmehta"].firstMatch.waitForExistence(timeout: 10), "Arjun's profile didn't open")
        XCTAssertFalse(app.buttons["+ Drop"].firstMatch.exists, "Drops is still over the profile")
        shot("b76-09-profile-from-drop")
    }

    /// From Drops, the bar's other items lead away, and Drops comes back.
    func test_b76_6_barFromDrops() async throws {
        try await launchSignedIn()
        openDrops()
        barItem("lower-nav-messages").tap()
        XCTAssertTrue(app.navigationBars["Messages"].firstMatch.waitForExistence(timeout: 8), "Messages didn't open from Drops")
        XCTAssertFalse(app.buttons["+ Drop"].firstMatch.exists)
        barItem("lower-nav-drops").tap()
        XCTAssertTrue(app.buttons["+ Drop"].firstMatch.waitForExistence(timeout: 8), "Drops didn't open from Messages")
        barItem("lower-nav-home").tap()
        XCTAssertTrue(app.buttons["lower-nav-home"].firstMatch.waitForExistence(timeout: 8))
        sleep(1)
        XCTAssertFalse(app.buttons["+ Drop"].firstMatch.exists, "Home didn't leave Drops")
        XCTAssertTrue(barItem("lower-nav-home").isSelected, "Home isn't current after leaving Drops")
        barItem("lower-nav-drops").tap()
        XCTAssertTrue(app.buttons["+ Drop"].firstMatch.waitForExistence(timeout: 8))
        barItem("lower-nav-videos").tap()
        XCTAssertFalse(app.buttons["+ Drop"].firstMatch.waitForExistence(timeout: 2), "Videos didn't leave Drops")
        shot("b76-10-videos-from-drops")
    }

    /// Post a photo drop, start an event with a cover, and drop a video into it.
    func test_b76_9_postPhotoEventAndVideo() async throws {
        let before = try await mine(identifier).drops.count
        try await launchSignedIn()
        openDrops()

        app.buttons["+ Drop"].firstMatch.tap()
        let choose = app.buttons["Choose a photo or video"].firstMatch
        XCTAssertTrue(choose.waitForExistence(timeout: 5))
        choose.tap()
        pickFromLibrary("Photo")
        let dropIt = app.buttons["Drop it"].firstMatch
        XCTAssertTrue(dropIt.waitForExistence(timeout: 10))
        let enabled = NSPredicate(format: "isEnabled == true")
        wait(for: [XCTNSPredicateExpectation(predicate: enabled, object: dropIt)], timeout: 15)
        shot("b76-11-composer-photo")
        dropIt.tap()
        // A local upload takes a moment: watch for the banner and the
        // notice (2.5 s) together, so neither is missed waiting on the other.
        let up = app.staticTexts["Your drop is up."].firstMatch
        let banner = app.descendants(matching: .any)["drops-upload-banner"].firstMatch
        var sawBanner = false, sawUp = false
        let start = Date()
        while !sawUp, Date().timeIntervalSince(start) < 30 {
            if !sawBanner, banner.exists { sawBanner = true; shot("b76-12-upload-banner") }
            sawUp = up.exists
        }
        note("upload banner seen: \(sawBanner)")
        if sawUp { shot("b76-12b-drop-is-up") }
        XCTAssertTrue(sawUp, "the photo drop didn't go up")
        let afterPhoto = try await mine(identifier).drops
        XCTAssertEqual(afterPhoto.count, before + 1, "the server doesn't have the photo drop")
        XCTAssertEqual(afterPhoto.last?["kind"] as? String, "photo")

        app.buttons["New event"].firstMatch.tap()
        let name = app.textFields["Event name"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 5))
        name.tap(); name.typeText("Tour Night")
        let location = app.textFields["Location"].firstMatch
        location.tap(); location.typeText("Mumbai")
        app.buttons["Choose from your photos"].firstMatch.tap()
        pickFromLibrary("Photo")
        XCTAssertTrue(app.buttons["Change cover"].firstMatch.waitForExistence(timeout: 15), "the cover didn't load")
        shot("b76-13-new-event")
        app.buttons["Create"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Tour Night is live."].firstMatch.waitForExistence(timeout: 20), "the event wasn't created")
        XCTAssertTrue(app.buttons["Tour Night"].firstMatch.waitForExistence(timeout: 10), "your event isn't in the tray")

        app.buttons["Tour Night"].firstMatch.tap()
        let first = app.buttons["Drop in Tour Night"].firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 8))
        first.tap()
        let chooseVideo = app.buttons["Choose a photo or video"].firstMatch
        XCTAssertTrue(chooseVideo.waitForExistence(timeout: 5))
        chooseVideo.tap()
        pickFromLibrary("Video")
        let dropIn = app.buttons["Drop in event"].firstMatch
        XCTAssertTrue(dropIn.waitForExistence(timeout: 10))
        wait(for: [XCTNSPredicateExpectation(predicate: enabled, object: dropIn)], timeout: 20)
        shot("b76-14-composer-video")
        dropIn.tap()
        XCTAssertTrue(app.staticTexts["Dropped in the event."].firstMatch.waitForExistence(timeout: 60), "the video didn't go up")
        sleep(1)
        shot("b76-15-event-with-video")

        let t = try await token(identifier)
        let events = try await api("/drops/events", token: t)["events"] as? [[String: Any]] ?? []
        let tour = try XCTUnwrap(events.first { $0["name"] as? String == "Tour Night" }, "the server has no Tour Night")
        let segments = tour["segments"] as? [[String: Any]] ?? []
        note("Tour Night: \(tour["location"] ?? "?"), \(segments.count) drop(s): \(segments.map { "\($0["kind"] ?? "?") \($0["startSec"] ?? "?")–\($0["endSec"] ?? "?")" })")
        XCTAssertEqual(tour["location"] as? String, "Mumbai")
        XCTAssertEqual(segments.first?["kind"] as? String, "video")
        let end = (segments.first?["endSec"] as? Double) ?? 0
        XCTAssertGreaterThan(end, 0)
        XCTAssertLessThanOrEqual(end, 59, "the video's window isn't from its own length")
    }
}
