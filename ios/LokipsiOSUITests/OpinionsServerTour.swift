import XCTest
import UIKit

/// Opinions on the real Opinions API (Blank 67 O2): home, a thread, votes,
/// saves, Saved → Opinions across a relaunch (readable in the dark theme too),
/// writing an opinion as the account's real opinion ID, the ⋯ menus (delete
/// your own opinion, report someone else's, delete a topic you created) — each
/// checked on screen and against the server. And a long thread (95 opinions)
/// that pages as it's scrolled, counting views only for rows that were shown.
///
/// Needs a local backend (NODE_ENV=development, a throwaway database) at
/// `TEST_RUNNER_API_ORIGIN` (default http://localhost:4000; build the app with
/// the matching `API_BASE_URL=<origin>/api/v1`) seeded by
/// `tools/seed_navbar_tour.sh` and then `tools/seed_opinions_tour.sh` — run the
/// latter before every tour, as the tour votes, saves and deletes. Skips when
/// the backend or the seed isn't there, so it is CI-safe. Screenshots, notes
/// and a few accessibility dumps go to $SHOT_DIR when set (export
/// `TEST_RUNNER_SHOT_DIR=` in xcodebuild's environment).
@MainActor
final class OpinionsServerTour: XCTestCase {
    private let identifier = "navtester"
    private let password = "NavTest#2026x"
    private var app = XCUIApplication()
    private var notes: [String] = []
    private var token = ""

    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private var apiOrigin: String { env["API_ORIGIN"] ?? "http://localhost:4000" }
    private var shotDir: String? { env["SHOT_DIR"] }

    // MARK: - Output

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
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? app.debugDescription.write(toFile: "\(dir)/\(name).txt", atomically: true, encoding: .utf8)
    }

    private func note(_ line: String) {
        notes.append(line)
        print("OPINIONS-SERVER: \(line)")
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? notes.joined(separator: "\n").write(toFile: "\(dir)/notes.txt", atomically: true, encoding: .utf8)
    }

    // MARK: - The API, as navtester

    private struct APIReply {
        let status: Int
        let json: Any?
        var object: [String: Any] { json as? [String: Any] ?? [:] }
    }

    @discardableResult
    private func api(_ method: String, _ path: String, _ body: [String: Any]? = nil, auth: Bool = true) async throws -> APIReply {
        var req = URLRequest(url: URL(string: "\(apiOrigin)/api/v1\(path)")!)
        req.httpMethod = method
        req.timeoutInterval = 10
        if auth { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, response) = try await URLSession.shared.data(for: req)
        return APIReply(status: (response as? HTTPURLResponse)?.statusCode ?? 0,
                        json: try? JSONSerialization.jsonObject(with: data))
    }

    private func topics() async throws -> [[String: Any]] {
        try await api("GET", "/opinions/topics?limit=50").object["topics"] as? [[String: Any]] ?? []
    }

    private func threadOpinions(_ topicId: String) async throws -> [[String: Any]] {
        try await api("GET", "/opinions/topics/\(topicId)").object["opinions"] as? [[String: Any]] ?? []
    }

    private func opinionNamed(_ text: String, in topicId: String) async throws -> [String: Any]? {
        try await threadOpinions(topicId).first { ($0["text"] as? String)?.hasPrefix(text) == true }
    }

    // MARK: - Queries

    private func button(_ label: String) -> XCUIElement { app.buttons[label].firstMatch }
    private func element(_ id: String) -> XCUIElement { app.descendants(matching: .any)[id].firstMatch }
    private func topicCard(_ slug: String) -> XCUIElement { app.otherElements["topic-card-\(slug)"].firstMatch }
    private func opinionCard(_ id: String) -> XCUIElement { app.otherElements["opinion-\(id)"].firstMatch }
    /// Polls (every 100 ms — a toast only lasts 2.2 s, and `waitForExistence`
    /// looks about once a second) for the Opinions toast reading `text`; one
    /// query per look, so a slow accessibility snapshot costs one round trip.
    private func sawToast(_ text: String, timeout: TimeInterval = 8) -> Bool {
        let toast = app.staticTexts
            .matching(NSPredicate(format: "identifier == 'opinions-toast' AND label == %@", text)).firstMatch
        let end = Date().addingTimeInterval(timeout)
        repeat {
            if toast.exists { return true }
            usleep(100_000)
        } while Date() < end
        return false
    }

    private func waitGone(_ element: XCUIElement, _ timeout: TimeInterval = 8) -> Bool {
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: element)
        return XCTWaiter().wait(for: [gone], timeout: timeout) == .completed
    }

    private func waitValue(_ element: XCUIElement, _ value: String, _ timeout: TimeInterval = 6) -> Bool {
        let match = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", value), object: element)
        return XCTWaiter().wait(for: [match], timeout: timeout) == .completed
    }

    /// How light an element looks on screen, 0 (black) … 1 (white): the mean
    /// relative luminance of its screenshot, scaled down to 24 × 24.
    private func luminance(_ element: XCUIElement) -> Double {
        guard let image = element.screenshot().image.cgImage else { return -1 }
        let side = 24
        var pixels = [UInt8](repeating: 0, count: side * side * 4)
        pixels.withUnsafeMutableBytes { buffer in
            guard let context = CGContext(data: buffer.baseAddress, width: side, height: side, bitsPerComponent: 8,
                                          bytesPerRow: side * 4, space: CGColorSpaceCreateDeviceRGB(),
                                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }
            context.interpolationQuality = .medium
            context.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
        }
        var sum = 0.0
        for i in stride(from: 0, to: pixels.count, by: 4) {
            sum += 0.2126 * Double(pixels[i]) + 0.7152 * Double(pixels[i + 1]) + 0.0722 * Double(pixels[i + 2])
        }
        return sum / Double(side * side) / 255
    }

    /// Scrolls (small drags) until the element is on screen and tappable.
    private func reveal(_ element: XCUIElement, up: Bool = true) {
        for _ in 0..<10 where !(element.exists && element.isHittable) {
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: up ? 0.75 : 0.35))
            let to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: up ? 0.45 : 0.65))
            from.press(forDuration: 0.05, thenDragTo: to)
            usleep(600_000)
        }
    }

    private func back() {
        let back = app.navigationBars.buttons["BackButton"].firstMatch
        if back.exists { back.tap() } else { app.navigationBars.buttons.firstMatch.tap() }
        sleep(1)
    }

    /// The Opinions home is up: its bar's "My Opinions" can be tapped.
    private var onOpinionsHome: Bool {
        let mine = button("My Opinions")
        return mine.exists && mine.isHittable
    }

    // MARK: - Session

    private func signInIfNeeded() {
        let signIn = app.buttons["Sign in"].firstMatch
        let home = app.buttons["lower-nav-home"].firstMatch
        for _ in 0..<30 where !signIn.exists && !home.exists { sleep(1) }
        if home.exists, signIn.waitForExistence(timeout: 8) {
            // A Keychain token from a since-dropped database 401s and bounces here.
            note("stale session: bounced to the sign-in screen")
        }
        if home.exists, !signIn.exists {
            home.tap(); sleep(1)
            if app.buttons["Log out @\(identifier)"].firstMatch.waitForExistence(timeout: 3) {
                closeDrawer(); return
            }
            let other = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Log out @'")).firstMatch
            if other.exists { note("signed in as \(other.label) — logging out"); other.tap() }
            XCTAssertTrue(signIn.waitForExistence(timeout: 15), "log out didn't return to the sign-in screen")
        }
        guard signIn.exists else { return }
        note("signing in as \(identifier)")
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

    /// `dark`: the app's own dark theme (Settings' "lokips_theme", passed as a
    /// launch argument so nothing is left behind).
    private func launch(dark: Bool = false) {
        app.launchArguments = dark ? ["-lokips_theme", "dark"] : []
        app.launch()
        signInIfNeeded()
        dismissSystemAlerts()
        closeDrawer()
    }

    private func openOpinions(file: StaticString = #filePath, line: UInt = #line) {
        let tab = app.buttons["lower-nav-opinions"].firstMatch
        XCTAssertTrue(tab.waitForExistence(timeout: 15), "no lower nav bar", file: file, line: line)
        tab.tap()
        XCTAssertTrue(button("My Opinions").waitForExistence(timeout: 10), "Opinions didn't open", file: file, line: line)
    }

    /// From the Opinions home (its drawer avatar) or the Social page (the bar's
    /// Home): the drawer's Saved, then its Opinions tab.
    private func openSavedOpinions(file: StaticString = #filePath, line: UInt = #line) {
        if !drawerOpen {
            let avatar = app.buttons.matching(NSPredicate(format: "label == 'Open navigation'"))
                .allElementsBoundByIndex.first(where: \.isHittable)
            if let avatar { avatar.tap() } else { app.buttons["lower-nav-home"].firstMatch.tap() }
            sleep(1)
        }
        let saved = button("Saved")
        XCTAssertTrue(saved.waitForExistence(timeout: 5), "no Saved row in the drawer", file: file, line: line)
        if !saved.isHittable { app.swipeUp(); sleep(1) }
        saved.tap()
        let tab = app.buttons.matching(NSPredicate(format: "label == 'Opinions' AND identifier != 'lower-nav-opinions'"))
        XCTAssertTrue(tab.firstMatch.waitForExistence(timeout: 8), "Saved has no Opinions tab", file: file, line: line)
        tab.allElementsBoundByIndex.first(where: \.isHittable)?.tap()
        sleep(2)
    }

    /// The backend is up and navtester signs in to it (`token`); skips otherwise.
    private func connect() async throws {
        var health = URLRequest(url: URL(string: "\(apiOrigin)/health")!)
        health.timeoutInterval = 3
        guard let (_, resp) = try? await URLSession.shared.data(for: health), (resp as? HTTPURLResponse)?.statusCode == 200 else {
            throw XCTSkip("needs the local backend at \(apiOrigin), seeded by tools/seed_navbar_tour.sh + seed_opinions_tour.sh")
        }
        let login = try await api("POST", "/auth/login", ["identifier": identifier, "password": password], auth: false)
        token = login.object["token"] as? String ?? ""
        guard !token.isEmpty else { throw XCTSkip("no \(identifier) account: run tools/seed_navbar_tour.sh") }
    }

    /// Every opinion in a thread, in the server's order (all its pages).
    private func wholeThread(_ topicId: String) async throws -> [[String: Any]] {
        var all: [[String: Any]] = []
        var cursor: String? = ""
        while let at = cursor {
            let page = try await api("GET", "/opinions/topics/\(topicId)" + (at.isEmpty ? "" : "?cursor=\(at)")).object
            all += page["opinions"] as? [[String: Any]] ?? []
            cursor = page["nextCursor"] as? String
        }
        return all
    }

    // MARK: - Paging

    /// The numbers of the L.Longthread cards on screen ("Long thread #N: …"),
    /// from one snapshot of the screen — a card whose frame meets it.
    private func longThreadRowsOnScreen() throws -> Set<Int> {
        let screen = app.frame
        var found = Set<Int>()
        func walk(_ node: XCUIElementSnapshot, inCard: Bool) {
            let card = node.elementType == .other && node.identifier.hasPrefix("opinion-") && node.frame.intersects(screen)
            if inCard || card, node.elementType == .staticText, node.label.hasPrefix("Long thread #"),
               let n = Int(node.label.dropFirst("Long thread #".count).prefix { $0.isNumber }) {
                found.insert(n)
            }
            for child in node.children { walk(child, inCard: inCard || card) }
        }
        walk(try app.snapshot(), inCard: false)
        return found
    }

    /// L.Longthread's 95 opinions (four pages of 30): the thread loads a page
    /// only when its end is scrolled to, and counts a view only for a row that
    /// was shown. Before the thread was a lazy list, opening it counted the
    /// first 60 at once and paging stopped there.
    func test_longThreadPagesAsYouScroll() async throws {
        continueAfterFailure = true
        try await connect()
        let fresh = XCTSkip("L.Longthread isn't freshly seeded: run tools/seed_opinions_tour.sh before the tour")
        guard let long = try await topics().first(where: { $0["slug"] as? String == "Longthread" })?["id"] as? String else {
            throw fresh
        }
        let seeded = try await wholeThread(long)
        guard seeded.count == 95, seeded.allSatisfy({ ($0["views"] as? Int) == 0 }) else { throw fresh }
        /// The number in "Long thread #N: …", 95 (newest) at the top.
        func number(_ row: [String: Any]) -> Int {
            Int(((row["text"] as? String ?? "").split(separator: ":").first ?? "").split(separator: "#").last ?? "") ?? -1
        }
        XCTAssertEqual(seeded.map(number), Array((1...95).reversed()), "seeded newest first")

        launch()
        openOpinions()
        let card = topicCard("Longthread")
        XCTAssertTrue(card.waitForExistence(timeout: 10), "L.Longthread isn't on home")
        reveal(card.buttons["View opinion thread"])
        card.buttons["View opinion thread"].tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.Longthread"].waitForExistence(timeout: 8), "thread didn't open")
        let firstRow = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Long thread #95:'")).firstMatch
        XCTAssertTrue(firstRow.waitForExistence(timeout: 10), "the first page didn't load")
        // Views go out in a batch 1.5 s after the rows show.
        sleep(4)
        shot("p01-long-thread-top")
        let opened = try await wholeThread(long)
        let seenOnOpen = opened.filter { ($0["views"] as? Int ?? 0) > 0 }.map(number)
        // The rows on screen now (the list hasn't moved since it opened): a
        // card whose frame meets the screen. The lazy list also builds a row
        // or two past the bottom edge — those aren't on screen.
        let onScreen = try longThreadRowsOnScreen()
        note("opened L.Longthread: on screen #\(onScreen.sorted(by: >).map(String.init).joined(separator: ", #")); "
             + "views counted for #\(seenOnOpen.map(String.init).joined(separator: ", #"))")
        XCTAssertTrue(seenOnOpen.contains(95), "the row on screen wasn't counted")
        XCTAssertFalse(onScreen.isEmpty)
        XCTAssertTrue(Set(seenOnOpen).isSubset(of: onScreen),
                      "views were counted for rows that weren't on screen: counted \(seenOnOpen), on screen \(onScreen.sorted(by: >))")
        XCTAssertTrue(seenOnOpen.allSatisfy { $0 > 80 }, "views were counted for rows far down the thread: \(seenOnOpen)")

        // Scroll to the end: pages two, three and four load on the way. Until
        // #1 is on screen — it exists a little sooner, built below the edge.
        var swipes = 0
        while try !longThreadRowsOnScreen().contains(1) && swipes < 80 {
            app.swipeUp()
            swipes += 1
            if swipes == 10 || swipes == 20 { shot("p02-long-thread-scrolling-\(swipes)") }
        }
        // To the very end (the swipe that showed #1 may still be moving).
        app.swipeUp()
        sleep(1)
        let atEnd = try longThreadRowsOnScreen()
        XCTAssertTrue(atEnd.contains(1), "never reached #1, the 95th opinion (paging stopped)")
        note("reached #1 (the 95th) after \(swipes) swipes; on screen at the end #\(atEnd.sorted(by: >).map(String.init).joined(separator: ", #"))")
        XCTAssertFalse(button("Try again").exists, "a page failed to load")
        shot("p03-long-thread-end")
        sleep(4)
        let scrolled = try await wholeThread(long)
        let seen = scrolled.filter { ($0["views"] as? Int ?? 0) > 0 }.map(number)
        note("after scrolling to the end: \(seen.count) of 95 counted, the lowest #\(seen.min() ?? -1)")
        XCTAssertTrue(seen.contains(1), "the last row, shown at the end, wasn't counted")
        XCTAssertGreaterThan(seen.count, 60, "rows past the first 60 that were scrolled through weren't counted")
        XCTAssertTrue(scrolled.allSatisfy { ($0["views"] as? Int ?? 0) <= 1 }, "a row was counted twice")
    }

    // MARK: - The tour

    func test_opinionsServerTour() async throws {
        continueAfterFailure = true
        try await connect()
        let seeded = try await topics()
        guard let delhi = seeded.first(where: { $0["slug"] as? String == "Delhiprotest2026" })?["id"] as? String,
              let ranked = try? await threadOpinions(delhi), ranked.count == 4,
              (ranked.first?["upvotes"] as? Int) == 4, (ranked.first?["myVote"] is NSNull) else {
            throw XCTSkip("Opinions aren't freshly seeded: run tools/seed_opinions_tour.sh before the tour")
        }
        let myID = try await api("GET", "/opinions/me").object["opinionId"] as? String ?? "?"
        note("navtester's opinion ID per the API: \(myID)")
        let ids = ranked.compactMap { $0["id"] as? String }
        let authors = ranked.compactMap { $0["authorOpinionId"] as? String }

        launch()

        // 01 — home: the seeded topics, newest first, with their creators.
        openOpinions()
        let order = ["CricketvsFootball", "WorkFromHome", "Diwali2026", "GenZvoice", "Delhiprotest2026"]
        XCTAssertTrue(topicCard(order[0]).waitForExistence(timeout: 10), "the seeded topics didn't load")
        sleep(1)
        let first = topicCard(order[0])
        XCTAssertTrue(first.buttons.firstMatch.label.contains("L.CricketvsFootball"), "card label: \(first.buttons.firstMatch.label)")
        XCTAssertTrue(first.buttons.firstMatch.label.contains("by (@arjunmehta)"))
        let visible = order.filter { topicCard($0).exists }
        let ys = visible.map { topicCard($0).frame.minY }
        XCTAssertEqual(ys, ys.sorted(), "home isn't newest first: \(visible)")
        XCTAssertFalse(app.staticTexts["No L.Topics yet."].exists)
        note("home shows \(visible) top to bottom")
        shot("o01-home")
        dump("o01-home")

        // 02 — open L.Delhiprotest2026: ranked as the server ranks it.
        let delhiCard = topicCard("Delhiprotest2026")
        reveal(delhiCard.buttons["View opinion thread"])
        let delhiLabel = delhiCard.buttons.firstMatch.label
        XCTAssertTrue(delhiLabel.contains("4 opinions") && delhiLabel.contains("by (@priyasharma)"), "Delhi card: \(delhiLabel)")
        shot("o02-home-delhi-card")
        delhiCard.buttons["View opinion thread"].tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.Delhiprotest2026"].waitForExistence(timeout: 8), "thread didn't open")
        XCTAssertTrue(opinionCard(ids[0]).waitForExistence(timeout: 10), "opinions didn't load")
        sleep(1)
        let cardYs = ids.prefix(3).map { opinionCard($0).frame.minY }
        XCTAssertEqual(cardYs, cardYs.sorted(), "thread order differs from the server's")
        for (id, author) in zip(ids.prefix(3), authors.prefix(3)) {
            XCTAssertTrue(opinionCard(id).staticTexts[author].exists, "\(id) should show its author ID \(author)")
        }
        XCTAssertFalse(element("topic-menu").exists, "a ⋯ to delete someone else's topic")
        shot("o03-thread")
        dump("o03-thread")

        // 03 — vote up, then down, on the top opinion: counts on screen and on the server.
        let top = opinionCard(ids[0])
        let up = top.buttons["vote-up"]
        let down = top.buttons["vote-down"]
        XCTAssertEqual(up.value as? String, "4")
        XCTAssertEqual(down.value as? String, "0")
        up.tap()
        XCTAssertTrue(waitValue(up, "5"), "upvote count after voting up: \(up.value ?? "?")")
        XCTAssertTrue(up.isSelected, "your upvote isn't marked")
        sleep(2)
        var server = try await threadOpinions(delhi).first { $0["id"] as? String == ids[0] }
        XCTAssertEqual(server?["upvotes"] as? Int, 5)
        XCTAssertEqual(server?["myVote"] as? String, "up")
        shot("o04-voted-up")
        down.tap()
        XCTAssertTrue(waitValue(down, "1"), "downvote count after switching: \(down.value ?? "?")")
        XCTAssertTrue(waitValue(up, "4"), "the upvote should go back to 4: \(up.value ?? "?")")
        XCTAssertTrue(down.isSelected)
        XCTAssertFalse(up.isSelected)
        sleep(2)
        server = try await threadOpinions(delhi).first { $0["id"] as? String == ids[0] }
        XCTAssertEqual(server?["upvotes"] as? Int, 4)
        XCTAssertEqual(server?["downvotes"] as? Int, 1)
        XCTAssertEqual(server?["myVote"] as? String, "down")
        note("vote: up → 5▲ 0▼, down → 4▲ 1▼ (server agrees)")
        shot("o05-voted-down")

        // 04 — save that opinion and the topic.
        let saveOpinion = top.buttons["opinion-save"]
        saveOpinion.tap()
        XCTAssertTrue(waitValue(saveOpinion, "Saved"), "the opinion's bookmark didn't fill")
        let saveTopic = element("thread-topic-save")
        saveTopic.tap()
        XCTAssertTrue(waitValue(saveTopic, "Saved"), "the topic's bookmark didn't fill")
        sleep(2)
        let saved = try await api("GET", "/opinions/saved").object
        XCTAssertEqual((saved["topics"] as? [[String: Any]])?.compactMap { $0["id"] as? String }, [delhi])
        XCTAssertEqual((saved["opinions"] as? [[String: Any]])?.compactMap { $0["id"] as? String }, [ids[0]])
        shot("o06-saved-opinion-and-topic")

        // 05 — write an opinion: the sheet names the account's real opinion ID.
        let text = "Server tour \(Int(Date().timeIntervalSince1970) % 100_000): the price question needs a public answer."
        button("Write opinion").tap()
        XCTAssertTrue(app.navigationBars["Write your opinion"].waitForExistence(timeout: 5), "compose didn't open")
        let identity = element("compose-identity")
        XCTAssertTrue(identity.waitForExistence(timeout: 5))
        let identityReady = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "label CONTAINS %@", "You'll appear as \(myID)"), object: identity
        )
        XCTAssertEqual(XCTWaiter().wait(for: [identityReady], timeout: 8), .completed, "identity line: \(identity.label)")
        XCTAssertFalse(identity.label.contains("opnion7X9K2M"), "the old sample ID")
        let editor = app.textViews.firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 5))
        sleep(1)
        editor.tap()
        editor.typeText(text)
        shot("o07-compose")
        app.navigationBars["Write your opinion"].buttons["Post opinion"].tap()
        XCTAssertTrue(waitGone(app.navigationBars["Write your opinion"].firstMatch), "compose didn't close after posting")
        let mineText = app.staticTexts[text].firstMatch
        XCTAssertTrue(mineText.waitForExistence(timeout: 8), "the new opinion isn't in the thread")
        let posted = try await opinionNamed(text, in: delhi)
        let postedId = posted?["id"] as? String ?? "?"
        XCTAssertEqual(posted?["authorOpinionId"] as? String, myID)
        XCTAssertEqual(posted?["isMine"] as? Bool, true)
        XCTAssertTrue(opinionCard(postedId).staticTexts[myID].exists, "the new opinion should show \(myID)")
        note("posted \(postedId) as \(myID)")
        sleep(1)
        shot("o08-posted")

        // 06 — ⋯ on your own opinion: Delete only → confirm → gone.
        let mineMenu = opinionCard(postedId).buttons["opinion-menu"]
        reveal(mineMenu)
        mineMenu.tap()
        XCTAssertTrue(button("Delete opinion").waitForExistence(timeout: 5), "no Delete opinion in your ⋯")
        XCTAssertFalse(button("Report opinion").exists, "your own opinion offers Report")
        shot("o09-own-menu")
        button("Delete opinion").tap()
        let confirm = app.alerts["Delete opinion?"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 5), "no confirm")
        XCTAssertTrue(confirm.staticTexts["It's removed from the topic for everyone. This can't be undone."].exists)
        shot("o10-delete-confirm")
        confirm.buttons["Delete"].tap()
        XCTAssertTrue(sawToast("Opinion deleted"), "no 'Opinion deleted' toast")
        XCTAssertTrue(waitGone(mineText), "the deleted opinion is still on screen")
        sleep(1)
        let afterDelete = try await opinionNamed(text, in: delhi)
        XCTAssertNil(afterDelete, "the server still has the deleted opinion")
        shot("o11-deleted")

        // 07 — ⋯ on someone else's: Report only → toast.
        let theirs = opinionCard(ids[1])
        reveal(theirs.buttons["opinion-menu"])
        theirs.buttons["opinion-menu"].tap()
        XCTAssertTrue(button("Report opinion").waitForExistence(timeout: 5), "no Report opinion in someone else's ⋯")
        XCTAssertFalse(button("Delete opinion").exists, "someone else's opinion offers Delete")
        shot("o12-their-menu")
        button("Report opinion").tap()
        XCTAssertTrue(sawToast("Reported. Thanks for letting us know."), "no report toast")
        shot("o13-reported")

        // 08 — My Opinions: the real ID, navtester's opinions.
        back()
        XCTAssertTrue(onOpinionsHome || button("My Opinions").waitForExistence(timeout: 5))
        button("My Opinions").tap()
        XCTAssertTrue(app.navigationBars["My Opinions"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["My ID: \(myID)"].waitForExistence(timeout: 8), "My Opinions should show My ID: \(myID)")
        let mineCount = app.otherElements.matching(NSPredicate(format: "identifier BEGINSWITH 'opinion-'")).count
        XCTAssertEqual(mineCount, 3, "navtester has three seeded opinions")
        shot("o14-my-opinions")
        back()

        // 09 — Saved → Opinions lists both saves …
        openSavedOpinions()
        let savedTopicRow = element("saved-topic-\(delhi)")
        let savedOpinionRow = element("saved-opinion-\(ids[0])")
        XCTAssertTrue(savedTopicRow.waitForExistence(timeout: 8), "the saved topic isn't in Saved → Opinions")
        XCTAssertTrue(savedOpinionRow.exists, "the saved opinion isn't in Saved → Opinions")
        shot("o15-saved")

        // … and still after the app is terminated and relaunched — in the dark
        // theme this time: Opinions is light-only, and so is this list (its
        // rows are Opinions' own light-coloured ones), on the dark Saved page.
        app.terminate()
        launch(dark: true)
        openSavedOpinions()
        XCTAssertTrue(element("saved-topic-\(delhi)").waitForExistence(timeout: 10), "saved topic gone after a relaunch")
        XCTAssertTrue(element("saved-opinion-\(ids[0])").exists, "saved opinion gone after a relaunch")
        sleep(1)
        let postsTab = app.buttons.matching(NSPredicate(format: "label == 'Posts'")).allElementsBoundByIndex
            .first(where: \.isHittable) ?? app.buttons["Posts"].firstMatch
        let page = luminance(postsTab)
        let topicRow = luminance(element("saved-topic-\(delhi)"))
        let opinionRow = luminance(element("saved-opinion-\(ids[0])"))
        note(String(format: "dark theme: Saved's Posts tab %.2f, saved topic row %.2f, saved opinion row %.2f", page, topicRow, opinionRow))
        XCTAssertLessThan(page, 0.35, "the Saved page isn't in the dark theme (the check below would prove nothing)")
        XCTAssertGreaterThan(topicRow, 0.75, "the saved topic row isn't on a light background in the dark theme")
        XCTAssertGreaterThan(opinionRow, 0.75, "the saved opinion row isn't on a light background in the dark theme")
        shot("o16-saved-after-relaunch-dark")
        // Its "View in thread" opens the thread at that opinion; the deleted one stays gone.
        element("saved-opinion-\(ids[0])").buttons["View in thread"].tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.Delhiprotest2026"].waitForExistence(timeout: 8), "View in thread didn't open it")
        XCTAssertTrue(opinionCard(ids[0]).waitForExistence(timeout: 8))
        sleep(1)
        XCTAssertFalse(app.staticTexts[text].exists, "the deleted opinion came back after a relaunch")
        XCTAssertEqual(opinionCard(ids[0]).buttons["vote-down"].value as? String, "1", "your vote after a relaunch")
        XCTAssertTrue(opinionCard(ids[0]).buttons["vote-down"].isSelected)
        // The top opinion is on screen as the thread opens, so nothing scrolls:
        // the topic sits right under the bar. (Centring it while the window
        // turned light from the dark theme left a ~100 pt blank band there.)
        let delhiAbout = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Farmer protests'")).firstMatch
        XCTAssertTrue(delhiAbout.exists, "the thread's topic isn't showing")
        let band = delhiAbout.frame.minY - app.navigationBars.firstMatch.frame.maxY
        note(String(format: "thread from Saved (dark theme): %.0f pt between the bar and the topic", band))
        XCTAssertLessThan(band, 40, "a blank band over the thread opened from Saved")
        shot("o17-thread-after-relaunch")
        back()

        // 10 — your own seeded topic (L.Diwali2026) offers the topic ⋯; leave it be.
        XCTAssertTrue(button("My Opinions").waitForExistence(timeout: 5), "not on the Opinions home")
        let diwali = topicCard("Diwali2026")
        reveal(diwali.buttons["View opinion thread"])
        diwali.buttons["View opinion thread"].tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.Diwali2026"].waitForExistence(timeout: 8))
        XCTAssertTrue(element("topic-menu").waitForExistence(timeout: 5), "your own topic has no ⋯")
        shot("o18-own-topic-thread")
        back()

        // 11 — create a topic with a logo, open it, delete it from its ⋯.
        let slug = "Tour\(Int(Date().timeIntervalSince1970) % 1_000_000)"
        app.swipeDown()
        let create = app.buttons["opinions-create-topic"].firstMatch
        XCTAssertTrue(create.waitForExistence(timeout: 5), "no create-topic button")
        create.tap()
        XCTAssertTrue(app.navigationBars["Create a Topic"].waitForExistence(timeout: 5), "Create a Topic didn't open")
        let picker = element("topic-logo-picker")
        XCTAssertTrue(picker.waitForExistence(timeout: 5))
        picker.tap()
        // The picker's own photo cells ("Photo, <date>"): the app's images
        // under the sheet (the home's icons) are no sign it has loaded.
        let photo = app.images.matching(NSPredicate(format: "label BEGINSWITH 'Photo, '")).firstMatch
        let pickerShown = photo.waitForExistence(timeout: 20)
        sleep(1)
        shot("o19-photo-picker")
        dump("o19-photo-picker")
        XCTAssertTrue(pickerShown, "the photo picker showed no photo")
        if pickerShown { photo.tap() }
        XCTAssertTrue(app.navigationBars["Create a Topic"].waitForExistence(timeout: 10), "didn't come back from the picker")
        sleep(2)
        let name = app.textFields["diwali2026"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 5))
        name.tap()
        name.typeText(slug)
        let about = app.textFields["What is this topic about?"].firstMatch.exists
            ? app.textFields["What is this topic about?"].firstMatch : app.textViews.firstMatch
        about.tap()
        about.typeText("Made by the server tour, deleted by it a moment later.")
        shot("o20-create-form")
        button("Create Topic").tap()
        XCTAssertTrue(sawToast("Topic created"), "no 'Topic created' toast")
        XCTAssertTrue(topicCard(slug).waitForExistence(timeout: 8), "the new topic isn't on home")
        sleep(1)
        let cardsTop = order.filter { topicCard($0).exists }.map { topicCard($0).frame.minY }.min() ?? .infinity
        XCTAssertLessThan(topicCard(slug).frame.minY, cardsTop, "the new topic should be first on home")
        shot("o21-created")
        let createdTopic = try await topics().first { $0["slug"] as? String == slug }
        let createdId = createdTopic?["id"] as? String ?? "?"
        let logo = createdTopic?["logo"] as? String ?? ""
        XCTAssertTrue(logo.hasPrefix("data:image/jpeg;base64,"), "the topic has no JPEG logo on the server: \(logo.prefix(40))")
        XCTAssertLessThanOrEqual(logo.count, 200_000)
        XCTAssertEqual(createdTopic?["isMine"] as? Bool, true)
        note("created L.\(slug) (\(createdId)) with a \(logo.count)-character logo")

        topicCard(slug).buttons["View opinion thread"].tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.\(slug)"].waitForExistence(timeout: 8), "the new topic didn't open")
        let topicMenu = element("topic-menu")
        XCTAssertTrue(topicMenu.waitForExistence(timeout: 5), "no ⋯ on your topic")
        topicMenu.tap()
        XCTAssertTrue(button("Delete topic").waitForExistence(timeout: 5), "no Delete topic")
        shot("o22-topic-menu")
        button("Delete topic").tap()
        let confirmTopic = app.alerts["Delete L.\(slug)?"]
        XCTAssertTrue(confirmTopic.waitForExistence(timeout: 5), "no topic confirm")
        XCTAssertTrue(confirmTopic.staticTexts["The topic and every opinion in it are removed for everyone. This can't be undone."].exists)
        shot("o23-topic-confirm")
        confirmTopic.buttons["Delete"].tap()
        XCTAssertTrue(sawToast("Topic deleted"), "no 'Topic deleted' toast")
        XCTAssertTrue(button("My Opinions").waitForExistence(timeout: 8), "not back on the Opinions home")
        XCTAssertTrue(onOpinionsHome, "the Opinions home isn't showing")
        XCTAssertTrue(waitGone(topicCard(slug)), "the deleted topic is still on home")
        XCTAssertTrue(topicCard(order[0]).exists, "home lost the other topics")
        sleep(1)
        shot("o24-topic-deleted")
        let gone = try await api("GET", "/opinions/topics/\(createdId)")
        XCTAssertEqual(gone.status, 404, "the server still has the deleted topic")
        note("deleted L.\(slug): home without it, the API says \(gone.status)")
    }

    /// Create Topic "not working" (2026-10): with the keyboard up after the
    /// description the button sat under the keyboard, and only its words took
    /// a tap. Fill the form as a person does — no logo, keyboard up — and tap
    /// the capsule where a thumb lands, away from its centred label. Also: the
    /// faded button says why it's faded.
    func test_createTopicWithTheKeyboardUp() async throws {
        try await connect()
        launch()
        openOpinions()
        let create = app.buttons["opinions-create-topic"].firstMatch
        XCTAssertTrue(create.waitForExistence(timeout: 5))
        create.tap()
        XCTAssertTrue(app.navigationBars["Create a Topic"].waitForExistence(timeout: 5), "Create a Topic didn't open")
        let submit = button("Create Topic")
        XCTAssertTrue(submit.waitForExistence(timeout: 5))
        XCTAssertFalse(submit.isEnabled, "Create Topic is enabled on an empty form")
        XCTAssertTrue(element("create-topic-missing").label.contains("name"), "the empty form doesn't say a name is needed")

        let slug = "Thumb\(Int(Date().timeIntervalSince1970) % 1_000_000)"
        let name = app.textFields["diwali2026"].firstMatch
        name.tap(); name.typeText(slug)
        sleep(1)
        XCTAssertFalse(submit.isEnabled, "Create Topic is enabled without a description")
        XCTAssertTrue(element("create-topic-missing").label.contains("description"), "no word that a description is needed")
        shot("c1-name-only")
        // Return on the name goes on to the description.
        name.typeText("\n")
        let about = app.textFields["What is this topic about?"].firstMatch.exists
            ? app.textFields["What is this topic about?"].firstMatch : app.textViews.firstMatch
        about.typeText("Made by the keyboard-up check, deleted by it a moment later.")
        sleep(1)
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.exists, "the keyboard should still be up")
        shot("c2-keyboard-up")
        dump("c2-keyboard-up")
        // On screen above the keyboard, the full width, and enabled.
        XCTAssertTrue(submit.isEnabled, "Create Topic isn't enabled with a name and a description")
        XCTAssertTrue(submit.isHittable, "Create Topic is under the keyboard")
        XCTAssertLessThanOrEqual(submit.frame.maxY, keyboard.frame.minY + 1, "Create Topic overlaps the keyboard")
        XCTAssertGreaterThan(submit.frame.width, app.windows.firstMatch.frame.width * 0.8, "only the label takes a tap")
        XCTAssertFalse(element("create-topic-missing").exists, "a 'missing' hint on a complete form")
        // A thumb on the capsule's left end, well away from the words.
        submit.coordinate(withNormalizedOffset: CGVector(dx: 0.06, dy: 0.5)).tap()
        XCTAssertTrue(sawToast("Topic created"), "tapping the button's end didn't create the topic")
        XCTAssertTrue(topicCard(slug).waitForExistence(timeout: 8), "the new topic isn't on home")
        shot("c3-created")
        let created = try await topics().first { $0["slug"] as? String == slug }
        XCTAssertNotNil(created, "the server has no L.\(slug)")
        XCTAssertNil(created?["logo"] as? String, "a logo nobody picked")
        if let id = created?["id"] as? String {
            let gone = try await api("DELETE", "/opinions/topics/\(id)")
            XCTAssertEqual(gone.status, 200, "couldn't clean up L.\(slug)")
        }
        note("created L.\(slug) by tapping the end of the button with the keyboard up")
    }
}
