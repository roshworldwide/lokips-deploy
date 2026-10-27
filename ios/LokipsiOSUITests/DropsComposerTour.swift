import XCTest

/// The Drops composer's tools, on the DEBUG-only `-dropsComposerTour` launch:
/// the composer opens on a plain colour image drawn at runtime, with no
/// sign-in and a Drops service that never touches the network. Every tool
/// must answer a tap, on an empty canvas and again with a text and a sticker
/// on it. Screenshots go to $SHOT_DIR (export `TEST_RUNNER_SHOT_DIR=`).
@MainActor
final class DropsComposerTour: XCTestCase {
    private var app = XCUIApplication()

    private var shotDir: String? { ProcessInfo.processInfo.environment["SHOT_DIR"] }

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: "\(dir)/drops-composer-\(name).png"))
    }

    private func any(_ id: String) -> XCUIElement { app.descendants(matching: .any)[id] }
    private func tool(_ id: String) -> XCUIElement { any("drops.tool.\(id)") }

    override func setUp() async throws {
        continueAfterFailure = false
        app.launchArguments = ["-dropsComposerTour"]
        app.launch()
        XCTAssertTrue(tool("text").waitForExistence(timeout: 15), "the composer didn't open")
    }

    func testEveryToolAnswers() {
        shot("01-open")
        for id in ["drops.tool.text", "drops.tool.music", "drops.tool.stickers",
                   "drops.tool.mention", "drops.tool.more", "drops.close"] {
            let element = any(id)
            XCTAssertTrue(element.exists, "\(id) is missing")
            XCTAssertGreaterThanOrEqual(element.frame.width, 44, "\(id) is too narrow: \(element.frame)")
        }
        for id in ["text", "music", "stickers", "mention", "more"] {
            let frame = tool(id).frame
            XCTAssertGreaterThanOrEqual(frame.width, 58, "\(id) tap area is \(frame.size)")
            XCTAssertGreaterThanOrEqual(frame.height, 56, "\(id) tap area is \(frame.size)")
        }
        XCTAssertEqual(tool("music").label, "Music, dimmed")

        checkTools(round: "empty")
        checkDurations()

        // One text and one sticker on the canvas, then every tool again.
        tool("text").tap()
        let field = any("drops.text.field")
        XCTAssertTrue(field.waitForExistence(timeout: 5), "Text didn't open text editing")
        field.typeText("Hello")
        any("drops.text.done").tap()
        XCTAssertTrue(any("drops.sticker.text").waitForExistence(timeout: 5), "the text didn't land on the canvas")

        tool("stickers").tap()
        XCTAssertTrue(any("drops.stickers.gif").waitForExistence(timeout: 5), "Stickers didn't open the tray")
        any("drops.stickers.gif").tap()
        let gif = any("drops.gif.lol")
        XCTAssertTrue(gif.waitForExistence(timeout: 5), "the GIF panel didn't open")
        gif.tap()
        XCTAssertTrue(any("drops.sticker.gif").waitForExistence(timeout: 5), "the GIF didn't land on the canvas")
        XCTAssertTrue(any("drops.sticker.text").exists, "placing a GIF lost the text")
        shot("05-text-and-gif")

        checkTools(round: "with-stickers")
        checkDurations()
        XCTAssertTrue(any("drops.sticker.text").exists && any("drops.sticker.gif").exists,
                      "the tools lost the canvas items")

        any("drops.close").tap()
        XCTAssertTrue(any("tour.closed").waitForExistence(timeout: 5), "Close didn't close the composer")
        XCTAssertFalse(tool("text").exists)
        shot("09-closed")
    }

    /// Text, Stickers, More, Music and Mention each answer one tap.
    private func checkTools(round: String) {
        // Text → text editing; a blank Done puts nothing on the canvas.
        tool("text").tap()
        let field = any("drops.text.field")
        XCTAssertTrue(field.waitForExistence(timeout: 5), "[\(round)] Text didn't open text editing")
        XCTAssertFalse(any("drops.close").isHittable, "[\(round)] the composer's controls show through text editing")
        shot("\(round)-02-text")
        let texts = app.descendants(matching: .any).matching(identifier: "drops.sticker.text").count
        any("drops.text.done").tap()
        XCTAssertTrue(field.waitForNonExistence(timeout: 5), "[\(round)] Done didn't close text editing")
        XCTAssertEqual(app.descendants(matching: .any).matching(identifier: "drops.sticker.text").count, texts,
                       "[\(round)] a blank text was placed")

        // Stickers → the tray, with GIFs in it.
        tool("stickers").tap()
        XCTAssertTrue(any("drops.stickers.gif").waitForExistence(timeout: 5), "[\(round)] Stickers didn't open the tray")
        shot("\(round)-03-stickers")
        any("drops.stickers.close").tap()
        XCTAssertTrue(any("drops.stickers.gif").waitForNonExistence(timeout: 5), "[\(round)] the tray didn't close")

        // More → its menu (the Disable reply pill), and again to close it.
        tool("more").tap()
        XCTAssertTrue(any("drops.more.reply").waitForExistence(timeout: 5), "[\(round)] More didn't open its menu")
        shot("\(round)-04-more")
        tool("more").tap()
        XCTAssertTrue(any("drops.more.reply").waitForNonExistence(timeout: 5), "[\(round)] More didn't close its menu")

        // Music and Mention (off by default) answer with a note.
        tool("music").tap()
        let note = any("drops.note")
        XCTAssertTrue(note.waitForExistence(timeout: 3), "[\(round)] Music showed nothing")
        XCTAssertEqual(note.label, "Music is coming soon.")
        shot("\(round)-05-music")
        XCTAssertTrue(note.waitForNonExistence(timeout: 5), "[\(round)] the note didn't fade")

        tool("mention").tap()
        XCTAssertTrue(note.waitForExistence(timeout: 3), "[\(round)] Mention showed nothing")
        XCTAssertEqual(note.label, "Mentions are coming soon.")
        XCTAssertTrue(note.waitForNonExistence(timeout: 5), "[\(round)] the note didn't fade")
    }

    /// Each seconds choice becomes the selected one; 15 s is left selected.
    private func checkDurations() {
        let all = [15, 30, 45, 60]
        for value in [30, 45, 60, 15] {
            let choice = any("drops.duration.\(value)")
            XCTAssertTrue(choice.exists, "\(value)s is missing")
            choice.tap()
            let selected = NSPredicate(format: "isSelected == true")
            wait(for: [XCTNSPredicateExpectation(predicate: selected, object: choice)], timeout: 3)
            XCTAssertEqual(choice.label, "\(value) seconds")
            for other in all where other != value {
                XCTAssertFalse(any("drops.duration.\(other)").isSelected, "\(other)s stayed selected with \(value)s")
            }
        }
    }
}
