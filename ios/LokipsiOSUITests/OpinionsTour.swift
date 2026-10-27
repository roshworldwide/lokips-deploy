import UIKit
import XCTest

/// Tour of the Opinions tab (Features/Opinions, the LokipsOpinions package):
/// every screen and interaction the package has, checked against what its code
/// says. It needs no backend — the package runs on its own sample data — only a
/// signed-in session to reach the Social page's lower nav bar. The same file
/// also drives a bare host app that shows the package's OpinionsRootView, so
/// the two runs' screenshots can be compared: when there is no lower nav bar,
/// the app under test is taken to open straight on the Opinions home.
///
/// View counts only match between runs when both start with no view recorded
/// in the last hour (OpinionsStoreTests clears that for this app; the host app
/// is reinstalled). Screenshots and notes go to $SHOT_DIR when set — export
/// `TEST_RUNNER_SHOT_DIR=` in xcodebuild's environment. `TEST_RUNNER_THEME`
/// becomes `-lokips_theme` for test_themeScreens.
@MainActor
final class OpinionsTour: XCTestCase {
    private var app = XCUIApplication()
    private var notes: [String] = []

    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private var shotDir: String? { env["SHOT_DIR"] }
    private var prefix = ""
    /// The Lokips app, not the package's bare host app: its copy of the
    /// screens carries the client's 2026-10-03 changes.
    private var inLokips = false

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
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? app.debugDescription.write(toFile: "\(dir)/\(prefix)\(name).txt", atomically: true, encoding: .utf8)
    }

    /// Observations, rewritten to $SHOT_DIR/[prefix]notes.txt as they come.
    private func note(_ line: String) {
        notes.append(line)
        print("OPINIONS: \(line)")
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? notes.joined(separator: "\n").write(toFile: "\(dir)/\(prefix)notes.txt", atomically: true, encoding: .utf8)
    }

    // MARK: - Queries

    private func text(_ label: String) -> XCUIElement { app.staticTexts[label].firstMatch }
    private func button(_ label: String) -> XCUIElement { app.buttons[label].firstMatch }
    private func texts(containing s: String) -> XCUIElementQuery {
        app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", s))
    }

    /// The home's create-topic button. By label too: in the Lokips app the
    /// feed's compose button, also a "plus", is still under the Opinions screens.
    private var createFAB: XCUIElement {
        app.buttons.matching(NSPredicate(format: "identifier == 'plus' AND label == 'Add'")).firstMatch
    }

    /// A topic card's main button; its label reads "D, L.Name, 247 opinions · …".
    private func card(_ name: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", ", \(name), ")).firstMatch
    }

    /// The elements of `query` in the action row just under a topic card.
    private func row(_ card: XCUIElement, _ query: XCUIElementQuery) -> [XCUIElement] {
        let top = card.frame.maxY
        return query.allElementsBoundByIndex
            .filter { $0.frame.minY >= top - 1 && $0.frame.minY < top + 60 }
            .sorted { $0.frame.minX < $1.frame.minX }
    }

    private func pill(_ title: String, on card: XCUIElement) -> XCUIElement? {
        row(card, app.buttons.matching(NSPredicate(format: "label == %@", title))).first
    }

    /// The view count next to the eye in a topic card's row.
    private func cardViews(_ card: XCUIElement) -> String {
        let digits = NSPredicate(format: "label MATCHES %@", "^[0-9,]+$")
        return row(card, app.staticTexts.matching(digits)).last?.label ?? "?"
    }

    private func byY(_ query: XCUIElementQuery) -> [XCUIElement] {
        query.allElementsBoundByIndex.sorted { $0.frame.minY < $1.frame.minY }
    }

    private var upVotes: [XCUIElement] { byY(app.buttons.containing(.image, identifier: "arrowtriangle.up")) }
    private var downVotes: [XCUIElement] { byY(app.buttons.containing(.image, identifier: "arrowtriangle.down")) }

    /// Opinion rows' author IDs in a thread, top to bottom.
    private var threadAuthors: [String] {
        byY(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'opnion'"))).map(\.label)
    }

    /// Scrolls until the element is on screen (a small drag each time), then taps it.
    private func tapVisible(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        for _ in 0..<6 where !(element.exists && element.isHittable) {
            let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.75))
            start.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)))
            sleep(1)
        }
        XCTAssertTrue(element.isHittable, "\(element) never came on screen", file: file, line: line)
        element.tap()
    }

    private func back() {
        let back = app.navigationBars.buttons["BackButton"].firstMatch
        if back.exists { back.tap() } else { app.navigationBars.buttons.firstMatch.tap() }
        sleep(1)
    }

    private func waitGone(_ element: XCUIElement, _ timeout: TimeInterval = 5) -> Bool {
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: element)
        return XCTWaiter().wait(for: [gone], timeout: timeout) == .completed
    }

    private func waitLabel(_ element: XCUIElement, _ label: String, _ timeout: TimeInterval = 3) -> Bool {
        let match = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == %@", label), object: element)
        return XCTWaiter().wait(for: [match], timeout: timeout) == .completed
    }

    private func clear(_ field: XCUIElement) {
        let value = field.value as? String ?? ""
        let placeholder = field.placeholderValue ?? ""
        guard !value.isEmpty, value != placeholder else { return }
        field.tap()
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: value.count + 2))
    }

    /// Pastes the pasteboard into the compose sheet's text view through the edit
    /// menu (a user paste, so no "Allow Paste" prompt). Returns false if the
    /// menu never offered Paste.
    private func pasteIntoCompose() -> Bool {
        let editor = app.textViews.firstMatch
        guard editor.waitForExistence(timeout: 5) else { return false }
        editor.tap()
        sleep(1)
        for attempt in 0..<3 {
            if attempt == 0 { editor.press(forDuration: 1.2) } else { editor.doubleTap() }
            let paste = app.menuItems["Paste"].firstMatch
            let pasteButton = app.buttons["Paste"].firstMatch
            if paste.waitForExistence(timeout: 2) { paste.tap(); return true }
            if pasteButton.exists { pasteButton.tap(); return true }
        }
        return false
    }

    /// The Lokips app opens on the Social page: its lower nav bar's Opinions
    /// item opens the Opinions screens. The bare host app is already there.
    private func openOpinions() throws {
        let tab = app.buttons["lower-nav-opinions"].firstMatch
        let home = button("My Opinions")
        let signIn = app.buttons["Sign in"].firstMatch
        for _ in 0..<25 where !tab.exists && !home.exists && !signIn.exists { sleep(1) }
        if signIn.exists, !tab.exists, !home.exists {
            throw XCTSkip("the Lokips app is signed out: sign in once (any account) so the tour can reach the lower nav bar")
        }
        if tab.exists {
            inLokips = true
            note("host: Lokips app — opening Opinions from the lower nav bar")
            XCTAssertTrue(tab.isHittable, "lower nav bar Opinions item isn't tappable")
            tab.tap()
        } else {
            note("host: bare OpinionsRootView")
        }
        XCTAssertTrue(home.waitForExistence(timeout: 10), "Opinions home didn't open")
        sleep(1)
    }

    private func launch(_ extraArgs: [String] = []) throws {
        // Stable BtMark colours: they come from String.hashValue.
        app.launchEnvironment["SWIFT_DETERMINISTIC_HASHING"] = "1"
        app.launchArguments += extraArgs
        app.launch()
        try openOpinions()
    }

    // MARK: - The tour

    func test_opinionsTour() throws {
        continueAfterFailure = true
        try launch()
        homeAndSaving()
        threadVotesAndSaves()
        composeFromThread()
        myOpinions()
        createTopic()
        newTopicThreadAndCompose()
        composeFromHomeCard()
        composeLimit()
        shareLinks()
        logoPicker()
    }

    // 01–03: the featured topics, newest first; Cricket isn't featured.
    private func homeAndSaving() {
        XCTAssertTrue(text("Opinions").exists, "home title")
        XCTAssertTrue(text("Opinions are anonymous, under your opinion ID.").exists, "home subtitle")
        XCTAssertTrue(createFAB.exists, "create-topic FAB")
        let expected: [(String, String, String)] = [
            ("L.Delhiprotest2026", "247 opinions", "by (@meera)"),
            ("L.Diwali2026", "89 opinions", "by (@diya)"),
            ("L.WorkFromHome", "512 opinions", "by (@kabir)"),
            ("L.GenZvoice", "1,203 opinions", "by (@arjun)"),
        ]
        let cards = expected.map { card($0.0) }
        for (index, (name, count, creator)) in expected.enumerated() {
            let c = cards[index]
            XCTAssertTrue(c.waitForExistence(timeout: 5), "\(name) card missing")
            XCTAssertTrue(c.label.contains("\(count) · Created "), "\(name) meta line: \(c.label)")
            XCTAssertTrue(c.label.contains(creator), "\(name) creator: \(c.label)")
            note("home card \(index + 1): \(c.label)")
        }
        XCTAssertEqual(cards.map(\.frame.minY), cards.map(\.frame.minY).sorted(), "featured topics must be newest first")
        XCTAssertFalse(card("L.CricketvsFootball").exists, "a non-featured topic is on the home list")
        note("home views: " + cards.map { cardViews($0) }.joined(separator: " "))
        shot("o01-home")
        dump("o01-home")

        app.swipeUp()
        sleep(1)
        shot("o02-home-bottom")
        app.swipeDown()
        sleep(1)

        // Save the Delhi topic: the bookmark fills.
        let delhi = card("L.Delhiprotest2026")
        let bookmark = row(delhi, app.buttons.matching(identifier: "bookmark")).first
        XCTAssertNotNil(bookmark, "Delhi card has no bookmark")
        bookmark?.tap()
        sleep(1)
        XCTAssertEqual(row(delhi, app.buttons.matching(identifier: "bookmark.fill")).count, 1, "saved topic's bookmark didn't fill")
        shot("o03-home-topic-saved")
    }

    // 04–06: ranked by score; one vote direction at a time; saving an opinion.
    private func threadVotesAndSaves() {
        let delhi = card("L.Delhiprotest2026")
        let homeViews = cardViews(delhi)
        guard let open = pill("View opinion thread", on: delhi) else { return XCTFail("no View opinion thread pill") }
        open.tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.Delhiprotest2026"].waitForExistence(timeout: 5), "thread didn't open")
        sleep(1)
        XCTAssertTrue(app.navigationBars.staticTexts["by (@meera)"].exists, "thread creator")
        XCTAssertTrue(text("247 opinions").exists, "thread count")
        XCTAssertTrue(text(homeViews).exists, "thread views \(homeViews) differ from the card's")
        XCTAssertEqual(threadAuthors, ["opnion4K2X9P", "opnionM3Q8L1", "opnion7X9K2M"], "ranking by score")
        XCTAssertTrue(app.buttons.matching(identifier: "bookmark.fill").firstMatch.exists, "saved topic isn't saved in its thread")
        note("thread views: topic \(homeViews); opinions " + byY(app.staticTexts.matching(NSPredicate(format: "label MATCHES %@", "^[0-9]{1,2},[0-9]{3}$|^[0-9]{3}$")))
            .map(\.label).joined(separator: " "))
        shot("o04-thread")
        dump("o04-thread")

        // Up, up again (off), down, up (switches), then down on the second.
        XCTAssertEqual(upVotes.first?.label, "210")
        upVotes.first?.tap()
        XCTAssertTrue(waitLabel(upVotes[0], "211"), "upvote didn't count")
        upVotes.first?.tap()
        XCTAssertTrue(waitLabel(upVotes[0], "210"), "second upvote didn't undo")
        downVotes.first?.tap()
        XCTAssertTrue(waitLabel(downVotes[0], "9"), "downvote didn't count")
        upVotes.first?.tap()
        XCTAssertTrue(waitLabel(upVotes[0], "211"), "upvote after a downvote didn't count")
        XCTAssertTrue(waitLabel(downVotes[0], "8"), "upvote didn't remove the downvote")
        downVotes[1].tap()
        XCTAssertTrue(waitLabel(downVotes[1], "7"), "second opinion's downvote didn't count")
        XCTAssertEqual(threadAuthors, ["opnion4K2X9P", "opnionM3Q8L1", "opnion7X9K2M"], "ranking after votes")
        shot("o05-thread-voted")
        votesAndViewsSpacing()

        // Save the first opinion (the rows under "Write opinion").
        let writeBottom = button("Write opinion").frame.maxY
        let saves = byY(app.buttons.matching(identifier: "bookmark")).filter { $0.frame.minY > writeBottom }
        XCTAssertEqual(saves.count, 3, "each opinion has a bookmark")
        saves.first?.tap()
        sleep(1)
        XCTAssertEqual(byY(app.buttons.matching(identifier: "bookmark.fill")).filter { $0.frame.minY > writeBottom }.count, 1,
                       "saved opinion's bookmark didn't fill")
        shot("o06-thread-opinion-saved")
    }

    /// Lokips (client 2026-10-03): the two votes close together, then a clear
    /// gap before the views — on the thread page and every opinion card.
    private func votesAndViewsSpacing() {
        guard inLokips, let up = upVotes.first, let down = downVotes.first else { return }
        let views = app.staticTexts.allElementsBoundByIndex
            .filter { abs($0.frame.midY - down.frame.midY) < 8 && $0.frame.minX > down.frame.maxX + 1 }
            .min { $0.frame.minX < $1.frame.minX }
        XCTAssertNotNil(views, "no view count beside the votes")
        let voteGap = down.frame.minX - up.frame.maxX
        let viewsGap = (views?.frame.minX ?? 0) - down.frame.maxX
        note("thread spacing: up→down \(Int(voteGap)) pt, down→views \(Int(viewsGap)) pt (views \(views?.label ?? "?"))")
        XCTAssertGreaterThanOrEqual(voteGap, 10, "the votes are crammed together")
        XCTAssertGreaterThanOrEqual(viewsGap, 20, "the views sit right against the votes")
    }

    // 07–10: compose from the thread; the new opinion is highlighted in place.
    private func composeFromThread() {
        button("Write opinion").tap()
        XCTAssertTrue(app.navigationBars["Write your opinion"].waitForExistence(timeout: 5), "compose sheet didn't open")
        sleep(1)
        XCTAssertTrue(text("Writing in L.Delhiprotest2026").exists)
        XCTAssertTrue(text("0/5000").exists, "counter")
        // Lokips (client 2026-10-03): who you'll appear as, above the editor;
        // the package has it as a line under it.
        let identity = app.descendants(matching: .any)["compose-identity"].firstMatch
        if inLokips {
            XCTAssertTrue(identity.exists, "the compose sheet doesn't say who you'll appear as")
            XCTAssertTrue(identity.label.contains("You'll appear as opnion7X9K2M"), "identity: \(identity.label)")
            XCTAssertTrue(identity.label.contains("Anonymous to others, always."), "identity: \(identity.label)")
            XCTAssertLessThanOrEqual(identity.frame.maxY, app.textViews.firstMatch.frame.minY + 1, "the identity isn't above the editor")
        } else {
            XCTAssertTrue(text("You'll appear as opnion7X9K2M. Anonymous to others, always.").exists)
        }
        XCTAssertFalse(button("Post opinion").isEnabled, "Post must be disabled when empty")
        shot("o07-compose-empty")
        dump("o07-compose-empty")

        let body = "Tour: the thread view works."
        app.textViews.firstMatch.tap()
        app.textViews.firstMatch.typeText(body)
        XCTAssertTrue(text("\(body.count)/5000").waitForExistence(timeout: 3), "counter didn't follow the text")
        XCTAssertTrue(button("Post opinion").isEnabled, "Post must be enabled with text")
        // Still in view while typing: not under the keyboard.
        if inLokips {
            XCTAssertTrue(identity.isHittable, "who you'll appear as is hidden while typing")
            let keyboard = app.keyboards.firstMatch
            if keyboard.exists {
                XCTAssertLessThanOrEqual(identity.frame.maxY, keyboard.frame.minY, "the keyboard covers who you'll appear as")
            }
        }
        shot("o08-compose-typed")

        // The toast's 2.2 s start when Post is tapped, under the closing sheet:
        // catch it as soon as the sheet is gone.
        button("Post opinion").tap()
        let toast = text("Opinion posted")
        let sheet = app.navigationBars["Write your opinion"].firstMatch
        var sawToast = false
        for _ in 0..<40 {
            if toast.exists { sawToast = true; if !sheet.exists { shot("o09-thread-posted-toast"); break } }
            usleep(100_000)
        }
        XCTAssertTrue(sawToast, "no Opinion posted toast")
        XCTAssertTrue(waitGone(sheet), "compose sheet didn't close")
        XCTAssertTrue(text("248 opinions").exists, "topic count didn't go up")
        XCTAssertTrue(text(body).exists, "new opinion isn't in the thread")
        XCTAssertEqual(threadAuthors.last, "opnion7X9K2M", "a new opinion (score 0) ranks last")
        XCTAssertTrue(waitGone(toast, 4), "toast didn't go away")
        app.swipeUp()
        sleep(1)
        shot("o10-thread-new-opinion")
        back()
        XCTAssertTrue(card("L.Delhiprotest2026").label.contains("248 opinions"), "home card count didn't go up")
    }

    // 11–14: every opinion of yours, newest first; opening one focuses it.
    private func myOpinions() {
        let delhi = card("L.Delhiprotest2026")
        let viewsBefore = cardViews(delhi)
        button("My Opinions").tap()
        XCTAssertTrue(app.navigationBars["My Opinions"].waitForExistence(timeout: 5), "My Opinions didn't open")
        sleep(1)
        XCTAssertTrue(text("My ID: opnion7X9K2M").exists)
        XCTAssertTrue(text("All your opinions across every topic.").exists)
        let topics = byY(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'L.'"))).map(\.label)
        XCTAssertEqual(topics, ["L.Delhiprotest2026", "L.WorkFromHome", "L.CricketvsFootball",
                                "L.Diwali2026", "L.GenZvoice", "L.Delhiprotest2026"], "My Opinions order")
        XCTAssertTrue(text("Just now").exists, "the new opinion should read Just now")
        shot("o11-mine")
        dump("o11-mine")
        app.swipeUp()
        app.swipeUp()
        sleep(1)
        shot("o12-mine-bottom")

        // A topic name opens its thread on that opinion.
        tapVisible(button("L.GenZvoice"))
        XCTAssertTrue(app.navigationBars.staticTexts["L.GenZvoice"].waitForExistence(timeout: 5), "GenZ thread didn't open")
        sleep(2)
        XCTAssertTrue(text("We are not lazy. We are refusing to call unpaid overtime a personality.").isHittable,
                      "focused opinion isn't on screen")
        shot("o13-mine-open-focused")
        back()

        // "View all opinions" opens the thread without a focus — here the
        // non-featured Cricket topic, only reachable from My Opinions.
        app.swipeDown()
        app.swipeDown()
        sleep(1)
        let viewAll = byY(app.buttons.matching(NSPredicate(format: "label == 'View all opinions'")))
        XCTAssertEqual(viewAll.count, 6)
        if viewAll.count > 2 {
            tapVisible(viewAll[2])
            XCTAssertTrue(app.navigationBars.staticTexts["L.CricketvsFootball"].waitForExistence(timeout: 5), "Cricket thread didn't open")
            sleep(1)
            XCTAssertEqual(threadAuthors, ["opnion7X9K2M", "opnionB8V3Q7"], "Cricket ranking")
            shot("o14-mine-view-all-cricket")
            back()
        }
        back()
        XCTAssertTrue(button("My Opinions").waitForExistence(timeout: 5), "didn't get back to the home")
        XCTAssertEqual(cardViews(card("L.Delhiprotest2026")), viewsBefore, "a view counted twice within the hour")
    }

    // 15–19: name rules, a case-insensitive duplicate, then a new topic.
    private func createTopic() {
        createFAB.tap()
        XCTAssertTrue(app.navigationBars["Create a Topic"].waitForExistence(timeout: 5), "Create a Topic didn't open")
        sleep(1)
        XCTAssertTrue(text("Topics start with L. and are permanent. Choose wisely.").exists)
        XCTAssertTrue(text("Letters and numbers only. No spaces or special characters.").exists)
        XCTAssertFalse(button("Create Topic").isEnabled, "Create must start disabled")
        shot("o15-create-empty")
        dump("o15-create-empty")

        let name = app.textFields.element(boundBy: 0)
        let about = app.textFields.element(boundBy: 1)
        name.tap()
        name.typeText("bad name!")
        sleep(1)
        XCTAssertTrue(text("Letters and numbers only. No spaces or special characters.").exists)
        XCTAssertFalse(button("Create Topic").isEnabled)
        shot("o16-create-invalid")

        clear(name)
        name.typeText("DelhiProtest2026")
        XCTAssertTrue(text("This topic already exists. Try a different name.").waitForExistence(timeout: 3),
                      "a duplicate in another case wasn't caught")
        shot("o17-create-duplicate")

        about.tap()
        about.typeText("Rain, floods and chai. How is your city holding up?")
        clear(name)
        name.typeText("Monsoon2026\n")
        sleep(1)
        XCTAssertTrue(button("Create Topic").isEnabled, "Create must be enabled for a valid topic")
        XCTAssertTrue(text("L").exists || text("M").exists, "logo placeholder")
        shot("o18-create-valid")

        button("Create Topic").tap()
        // The toast lasts 2.2 s from the tap: poll for it rather than wait on
        // an idle app, which can take most of that.
        let toast = text("Topic created")
        var sawToast = false
        for _ in 0..<30 where !sawToast { sawToast = toast.exists; if !sawToast { usleep(100_000) } }
        XCTAssertTrue(sawToast, "no Topic created toast")
        XCTAssertTrue(button("My Opinions").exists, "Create didn't return to the home")
        let monsoon = card("L.Monsoon2026")
        XCTAssertTrue(monsoon.exists, "new topic missing")
        XCTAssertTrue(monsoon.label.hasPrefix("M, L.Monsoon2026, 0 opinions · Created Just now, by (@bapu), Rain, floods"),
                      "new topic card: \(monsoon.label)")
        XCTAssertLessThan(monsoon.frame.minY, card("L.Delhiprotest2026").frame.minY, "new topic must be first")
        note("new topic card: \(monsoon.label); views \(cardViews(monsoon))")
        shot("o19-home-topic-created")
        _ = waitGone(toast, 4)
    }

    // 20–22: an empty thread, its first opinion, and the thread's + button.
    private func newTopicThreadAndCompose() {
        let monsoon = card("L.Monsoon2026")
        guard let open = pill("View opinion thread", on: monsoon) else { return XCTFail("no pill on the new topic") }
        open.tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.Monsoon2026"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.navigationBars.staticTexts["by (@bapu)"].exists)
        XCTAssertTrue(text("No opinions yet. Be the first.").exists, "empty thread text")
        XCTAssertTrue(text("0 opinions").exists)
        sleep(1)
        shot("o20-new-topic-empty-thread")

        button("Write opinion").tap()
        XCTAssertTrue(app.navigationBars["Write your opinion"].waitForExistence(timeout: 5))
        XCTAssertTrue(text("Writing in L.Monsoon2026").exists)
        app.textViews.firstMatch.tap()
        app.textViews.firstMatch.typeText("First! Mumbai is flooded again.")
        button("Post opinion").tap()
        XCTAssertTrue(waitGone(app.navigationBars["Write your opinion"].firstMatch))
        XCTAssertTrue(app.navigationBars.staticTexts["L.Monsoon2026"].exists, "posting from a thread must stay on it")
        XCTAssertTrue(text("First! Mumbai is flooded again.").exists)
        XCTAssertFalse(text("No opinions yet. Be the first.").exists)
        note("count line after the first opinion: \(texts(containing: " opinions").firstMatch.label)")
        sleep(1)
        shot("o21-new-topic-first-opinion")

        app.navigationBars.buttons.matching(identifier: "plus").firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Create a Topic"].waitForExistence(timeout: 5), "thread + didn't open Create a Topic")
        shot("o22-create-from-thread")
        back()
        back()
        XCTAssertTrue(card("L.Monsoon2026").label.contains(", 1 opinions · "), "new topic's home count")
    }

    // 23: compose from a home card pushes that thread, focused on the new opinion.
    private func composeFromHomeCard() {
        let diwali = card("L.Diwali2026")
        guard let write = pill("Write opinion", on: diwali) else { return XCTFail("no Write opinion pill on Diwali") }
        write.tap()
        XCTAssertTrue(app.navigationBars["Write your opinion"].waitForExistence(timeout: 5))
        XCTAssertTrue(text("Writing in L.Diwali2026").exists)
        let body = "Kaju katli or nothing."
        app.textViews.firstMatch.tap()
        app.textViews.firstMatch.typeText(body)
        button("Post opinion").tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.Diwali2026"].waitForExistence(timeout: 5), "posting from home didn't open the thread")
        sleep(2)
        XCTAssertTrue(text(body).isHittable, "the new opinion isn't scrolled into view")
        XCTAssertTrue(text("90 opinions").exists)
        shot("o23-home-compose-opens-thread")
        back()
    }

    // 24: the 5000-character limit.
    private func composeLimit() {
        guard let write = pill("Write opinion", on: card("L.WorkFromHome")) else { return XCTFail("no Write opinion pill") }
        write.tap()
        XCTAssertTrue(app.navigationBars["Write your opinion"].waitForExistence(timeout: 5))
        UIPasteboard.general.string = String(repeating: "a", count: 5001)
        if pasteIntoCompose() {
            // The count is a number in a localized Text, so it reads "5,000".
            let counter = app.staticTexts.matching(NSPredicate(format: "label MATCHES %@", "^5,?000/5000$")).firstMatch
            XCTAssertTrue(counter.waitForExistence(timeout: 5), "5001 characters weren't cut to 5000")
            let warningNow = text("Max 5000 characters.").exists
            sleep(1)
            let warningLater = text("Max 5000 characters.").exists
            note("5001 pasted: counter '\(counter.exists ? counter.label : "?")'; 'Max 5000 characters.' shown right after: \(warningNow), a second later: \(warningLater)")
            shot("o24-compose-limit")
        } else {
            note("5000 limit: the edit menu never offered Paste — not checked")
        }
        button("Cancel").tap()
        XCTAssertTrue(waitGone(app.navigationBars["Write your opinion"].firstMatch))
    }

    // 25: share links for a topic and an opinion (copied, then pasted back).
    private func shareLinks() {
        func copyFromShareSheet(_ share: XCUIElement) -> Bool {
            share.tap()
            let copy = app.buttons["Copy"].firstMatch
            let copyCell = app.cells["Copy"].firstMatch
            if copy.waitForExistence(timeout: 5) { copy.tap(); sleep(1); return true }
            if copyCell.exists { copyCell.tap(); sleep(1); return true }
            shot("o25x-share-sheet-no-copy")
            dump("o25x-share-sheet-no-copy")
            return false
        }
        func pastedLink(into card: XCUIElement) -> String? {
            guard let write = pill("Write opinion", on: card) else { return nil }
            write.tap()
            guard app.navigationBars["Write your opinion"].waitForExistence(timeout: 5), pasteIntoCompose() else { return nil }
            sleep(1)
            let value = app.textViews.firstMatch.value as? String
            button("Cancel").tap()
            _ = waitGone(app.navigationBars["Write your opinion"].firstMatch)
            return value
        }

        let delhi = card("L.Delhiprotest2026")
        if let share = row(delhi, app.buttons.matching(identifier: "square.and.arrow.up")).first, copyFromShareSheet(share) {
            let link = pastedLink(into: card("L.Delhiprotest2026"))
            XCTAssertEqual(link, "https://www.lokips.com/opinions/delhiprotest2026", "topic share link")
            note("topic share link: \(link ?? "nil")")
        } else {
            note("topic share: no Copy action found")
        }

        // An opinion's link: the thread's first opinion.
        pill("View opinion thread", on: card("L.Monsoon2026"))?.tap()
        if app.navigationBars.staticTexts["L.Monsoon2026"].waitForExistence(timeout: 5) {
            let writeBottom = button("Write opinion").frame.maxY
            let share = byY(app.buttons.matching(identifier: "square.and.arrow.up")).first { $0.frame.minY > writeBottom }
            let copied = share.map(copyFromShareSheet) ?? false
            back()
            if copied {
                let link = pastedLink(into: card("L.Monsoon2026")) ?? "nil"
                XCTAssertTrue(link.hasPrefix("https://www.lokips.com/opinions/Monsoon2026/op-"), "opinion share link: \(link)")
                note("opinion share link: \(link)")
            }
        }
    }

    // 26: a topic logo from the photo library replaces the letter mark.
    private func logoPicker() {
        createFAB.tap()
        guard app.navigationBars["Create a Topic"].waitForExistence(timeout: 5) else { return XCTFail("Create a Topic didn't open") }
        let picker = button("L, PNG or JPG only.")
        XCTAssertTrue(picker.exists, "logo picker")
        picker.tap()
        // The system picker can take a while to load the library.
        let photo = app.images.matching(NSPredicate(format: "label CONTAINS[c] 'photo' OR identifier CONTAINS[c] 'photo'")).firstMatch
        let cell = app.cells.firstMatch
        for _ in 0..<30 where !photo.exists && !cell.exists { sleep(1) }
        sleep(1)
        shot("o26a-photo-picker")
        dump("o26a-photo-picker")
        if photo.exists { photo.tap() } else if cell.exists { cell.tap() } else {
            note("photo picker: no photo to pick")
        }
        sleep(3)
        let replaced = !button("L, PNG or JPG only.").exists && button("PNG or JPG only.").exists
        note("logo picked: \(replaced)")
        shot("o26b-logo-picked")
        if app.navigationBars["Create a Topic"].exists { back() }
    }

    // MARK: - Saved → Opinions

    /// Lokips app only (client 2026-10-03): the L.Topics and opinions saved in
    /// Opinions show under Saved → Opinions, and open back in their thread.
    func test_savedOpinions() throws {
        continueAfterFailure = true
        try launch()
        guard inLokips else { throw XCTSkip("Saved is the Lokips app's page") }

        // Save the Delhi topic and its top opinion.
        let delhi = card("L.Delhiprotest2026")
        XCTAssertTrue(delhi.waitForExistence(timeout: 5), "Delhi card missing")
        row(delhi, app.buttons.matching(identifier: "bookmark")).first?.tap()
        pill("View opinion thread", on: delhi)?.tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.Delhiprotest2026"].waitForExistence(timeout: 5), "thread didn't open")
        sleep(1)
        let writeBottom = button("Write opinion").frame.maxY
        byY(app.buttons.matching(identifier: "bookmark")).first { $0.frame.minY > writeBottom }?.tap()
        sleep(1)
        back()

        openSavedOpinions()
        XCTAssertTrue(text("L.Topics").exists, "no L.Topics section")
        let topicRow = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'saved-topic-'")).firstMatch
        XCTAssertTrue(topicRow.exists, "the saved topic isn't in Saved")
        XCTAssertTrue(topicRow.label.contains("L.Delhiprotest2026"), "saved topic row: \(topicRow.label)")
        let opinionRow = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'saved-opinion-'")).firstMatch
        XCTAssertTrue(opinionRow.exists, "the saved opinion isn't in Saved")
        XCTAssertTrue(texts(containing: "opnion4K2X9P").firstMatch.exists, "the saved opinion's author ID isn't shown")
        // A row's identifier is on each of its parts too: count the rows.
        let rows = Set(app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'saved-'"))
            .allElementsBoundByIndex.map(\.identifier))
        XCTAssertEqual(rows.count, 2, "Saved → Opinions should list exactly the two saved items: \(rows)")
        shot("s01-saved-opinions")
        dump("s01-saved-opinions")

        // The topic opens its thread in Opinions.
        topicRow.tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.Delhiprotest2026"].waitForExistence(timeout: 8),
                      "the saved topic didn't open its thread")
        sleep(1)
        shot("s02-topic-opened")
        back()
        XCTAssertTrue(button("My Opinions").waitForExistence(timeout: 5), "back from the thread isn't the Opinions home")

        // "View in thread" opens the thread at that opinion.
        openSavedOpinions()
        let viewInThread = button("View in thread")
        XCTAssertTrue(viewInThread.waitForExistence(timeout: 5), "no View in thread")
        viewInThread.tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.Delhiprotest2026"].waitForExistence(timeout: 8),
                      "View in thread didn't open the thread")
        sleep(1)
        shot("s03-opinion-opened")

        // Unsaved there, gone from Saved.
        for _ in 0..<3 {
            guard let saved = byY(app.buttons.matching(identifier: "bookmark.fill")).first(where: \.isHittable) else { break }
            saved.tap()
            sleep(1)
        }
        back()
        openSavedOpinions()
        XCTAssertTrue(text("No saved opinions yet").waitForExistence(timeout: 5), "Saved → Opinions isn't empty after unsaving")
        shot("s04-saved-opinions-empty")
    }

    /// From the Opinions home: the drawer's Saved, then its Opinions tab.
    private func openSavedOpinions(file: StaticString = #filePath, line: UInt = #line) {
        let avatar = app.buttons.matching(NSPredicate(format: "label == 'Open navigation'"))
            .allElementsBoundByIndex.first(where: \.isHittable)
        XCTAssertNotNil(avatar, "no drawer avatar on the Opinions home", file: file, line: line)
        avatar?.tap()
        sleep(1)
        let saved = button("Saved")
        XCTAssertTrue(saved.waitForExistence(timeout: 5), "no Saved row in the drawer", file: file, line: line)
        saved.tap()
        let tab = app.buttons.matching(NSPredicate(format: "label == 'Opinions' AND identifier != 'lower-nav-opinions'"))
        XCTAssertTrue(tab.firstMatch.waitForExistence(timeout: 8), "Saved has no Opinions tab", file: file, line: line)
        tab.allElementsBoundByIndex.first(where: \.isHittable)?.tap()
        sleep(1)
    }

    // MARK: - Themes

    /// Every Opinions screen once, under `TEST_RUNNER_THEME` (the Lokips app's
    /// `-lokips_theme`: light / dark / system).
    func test_themeScreens() throws {
        continueAfterFailure = true
        let theme = env["THEME"] ?? "light"
        prefix = "\(theme)-"
        try launch(["-lokips_theme", theme])
        shot("t01-home")
        pill("View opinion thread", on: card("L.Delhiprotest2026"))?.tap()
        XCTAssertTrue(app.navigationBars.staticTexts["L.Delhiprotest2026"].waitForExistence(timeout: 5))
        sleep(1)
        shot("t02-thread")
        button("Write opinion").tap()
        XCTAssertTrue(app.navigationBars["Write your opinion"].waitForExistence(timeout: 5))
        sleep(1)
        shot("t03-compose")
        button("Cancel").tap()
        _ = waitGone(app.navigationBars["Write your opinion"].firstMatch)
        back()
        button("My Opinions").tap()
        XCTAssertTrue(app.navigationBars["My Opinions"].waitForExistence(timeout: 5))
        sleep(1)
        shot("t04-mine")
        back()
        createFAB.tap()
        XCTAssertTrue(app.navigationBars["Create a Topic"].waitForExistence(timeout: 5))
        let name = app.textFields.element(boundBy: 0)
        name.tap()
        name.typeText("Typed\n")
        sleep(1)
        shot("t05-create")

        // Lokips app only: leaving Opinions hands the window back to the theme.
        back()
        // The feed's avatar is under the Opinions screens too: take the one on top.
        guard let drawer = app.buttons.matching(NSPredicate(format: "label == 'Open navigation'"))
            .allElementsBoundByIndex.first(where: \.isHittable) else { return }
        drawer.tap()
        sleep(1)
        shot("t06-drawer-over-opinions")
        let social = app.buttons["Social"].firstMatch
        XCTAssertTrue(social.waitForExistence(timeout: 5), "drawer Social row")
        social.tap()
        XCTAssertTrue(app.buttons["lower-nav-opinions"].firstMatch.waitForExistence(timeout: 8), "didn't get back to Social")
        sleep(2)
        shot("t07-social-after-opinions")
    }
}
