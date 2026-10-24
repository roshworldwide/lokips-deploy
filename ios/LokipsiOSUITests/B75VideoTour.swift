import XCTest

/// Video playback with production's own files over a phone-like link: the
/// Clips player, the Social feed's inline videos, and a post whose file is
/// gone. Needs the local backend on :4000 seeded by `tools/seed_navbar_tour.sh`
/// then `tools/seed_b75_videos.sh`, with `tools/mobile_proxy.py` relaying the
/// production files (the API's 302 hop, real S3 bytes, one shared bandwidth
/// budget); skips when the backend isn't reachable, so it is CI-safe.
/// Timings and screenshots go to $SHOT_DIR (export `TEST_RUNNER_SHOT_DIR=`).
@MainActor
final class B75VideoTour: XCTestCase {
    private let identifier = "navtester"
    private let password = "NavTest#2026x"
    private var app = XCUIApplication()
    private var notes: [String] = []

    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private var apiOrigin: String { env["API_ORIGIN"] ?? "http://localhost:4000" }
    private var shotDir: String? { env["SHOT_DIR"] }
    /// How long a video may take to start before the test calls it stuck.
    private let patience: TimeInterval = 20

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

    private func note(_ line: String) {
        notes.append(line)
        print("B75TOUR: \(line)")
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
        let signIn = app.buttons["Sign in"].firstMatch
        let home = app.buttons["lower-nav-home"].firstMatch
        for _ in 0..<30 where !signIn.exists && !home.exists { sleep(1) }
        if home.exists, signIn.waitForExistence(timeout: 8) { note("stale session bounced to sign-in") }
        if home.exists, !signIn.exists {
            home.tap(); sleep(1)
            if !app.buttons["Log out @\(identifier)"].firstMatch.waitForExistence(timeout: 3) {
                let other = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Log out @'")).firstMatch
                if other.exists { other.tap() }
                XCTAssertTrue(signIn.waitForExistence(timeout: 15))
            }
        }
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

    private var screen: CGRect { app.windows.firstMatch.frame }

    private func onScreen(_ e: XCUIElement) -> Bool {
        guard let s = try? e.snapshot() else { return false }
        return screen.insetBy(dx: 0, dy: 40).contains(CGPoint(x: s.frame.midX, y: s.frame.midY))
    }

    // MARK: - Clips player

    /// The progress of the reel filling the screen, 0…100, or nil.
    private func currentReelProgress() -> Int? {
        for bar in app.otherElements.matching(identifier: "reel-progress").allElementsBoundByIndex {
            guard let s = try? bar.snapshot(), screen.contains(CGPoint(x: s.frame.midX, y: s.frame.midY)) else { continue }
            let value = (s.value as? String) ?? ""
            return Int(value.split(separator: " ").first ?? "")
        }
        return nil
    }

    private func currentReelCaption() -> String {
        app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Real clip '")).allElementsBoundByIndex
            .first { onScreen($0) }?.label ?? "?"
    }

    func test_b75_clipsPlay() async throws {
        try await launchSignedIn()
        app.buttons["lower-nav-videos"].firstMatch.tap()
        var stuck: [String] = []
        var times: [TimeInterval] = []
        for i in 1...8 {
            let start = Date()
            var started: TimeInterval?
            while Date().timeIntervalSince(start) < patience {
                if let p = currentReelProgress(), p > 0 { started = Date().timeIntervalSince(start); break }
                usleep(150_000)
            }
            let caption = currentReelCaption()
            shot(String(format: "b75-clips-%02d", i))
            if let started {
                times.append(started)
                note(String(format: "clip %d (%@): playing after %.1f s", i, caption, started))
            } else {
                stuck.append(caption)
                note("clip \(i) (\(caption)): NOT PLAYING after \(Int(patience)) s")
            }
            app.swipeUp()
            sleep(1)
        }
        let worst = times.max() ?? 0
        note(String(format: "clips: %d of 8 played; slowest start %.1f s; median %.1f s", times.count, worst,
                    times.sorted()[safe: times.count / 2] ?? 0))
        XCTAssertTrue(stuck.isEmpty, "clips stuck loading: \(stuck)")
        // The production set has a 13.7 Mbit/s clip: on an 8 Mbit/s link its
        // first seconds alone take that long to arrive.
        XCTAssertLessThan(worst, 12, "a clip took \(worst) s to start")
        XCTAssertLessThan(times.sorted()[safe: times.count / 2] ?? 99, 1, "the typical clip doesn't start at once")
    }

    // MARK: - Social feed

    /// Puts the post whose text is `caption` near the top, so its video below
    /// it is the feed's playing one.
    private func bringToTop(_ caption: XCUIElement) {
        for _ in 0..<12 {
            guard let s = try? caption.snapshot() else {
                app.swipeUp(velocity: .slow); sleep(1); continue
            }
            let delta = s.frame.minY - (screen.minY + 150)
            if abs(delta) < 40 { return }
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: delta > 0 ? 0.75 : 0.3))
            let step = max(min(delta, 380), -380)
            from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -step)),
                       withVelocity: .slow, thenHoldForDuration: 0.3)
            usleep(500_000)
        }
    }

    /// Whether a "Loading video" spinner shows between `top` and `bottom`.
    private func spinnerBetween(_ top: CGFloat, _ bottom: CGFloat) -> Bool {
        app.activityIndicators.matching(NSPredicate(format: "label == 'Loading video'")).allElementsBoundByIndex
            .contains { e in
                guard let s = try? e.snapshot() else { return false }
                return s.frame.midY > top && s.frame.midY < bottom
            }
    }

    func test_b75_feedVideosPlay() async throws {
        try await launchSignedIn()
        var stuck: [String] = []
        var times: [TimeInterval] = []
        for n in [17, 16, 15, 14, 13, 12] {
            let caption = app.staticTexts["Real clip \(n) from production"].firstMatch
            var tries = 0
            while !caption.exists && tries < 12 { app.swipeUp(velocity: .slow); sleep(1); tries += 1 }
            guard caption.exists else { note("clip \(n): not found in the feed"); continue }
            bringToTop(caption)
            let top = (try? caption.snapshot().frame.maxY) ?? screen.midY
            let start = Date()
            var started: TimeInterval?
            // A spinner shows while the clip loads; gone = its frames are up.
            usleep(300_000)
            while Date().timeIntervalSince(start) < patience {
                if !spinnerBetween(top, top + 700) { started = Date().timeIntervalSince(start); break }
                usleep(150_000)
            }
            shot("b75-feed-clip-\(n)")
            if let started {
                times.append(started)
                note(String(format: "feed clip %d: playing after %.1f s", n, started))
            } else {
                stuck.append("Real clip \(n)")
                note("feed clip \(n): STILL LOADING after \(Int(patience)) s")
            }
        }
        let worst = times.max() ?? 0
        note(String(format: "feed: %d of 6 played; slowest %.1f s", times.count, worst))
        XCTAssertTrue(stuck.isEmpty, "feed videos stuck loading: \(stuck)")
        XCTAssertLessThan(worst, 8, "a feed video took \(worst) s to start")
    }

    // MARK: - A post whose file is gone

    func test_b75_deadVideo() async throws {
        try await launchSignedIn()
        // Profile → the old post → its page: the video can never load.
        app.buttons["lower-nav-home"].firstMatch.tap()
        let profile = app.buttons.matching(NSPredicate(format: "label == 'Profile' AND NOT (identifier BEGINSWITH 'lower-nav-')")).firstMatch
        XCTAssertTrue(profile.waitForExistence(timeout: 5), "no Profile in the sidebar")
        profile.tap()
        let post = app.staticTexts["Old clip from before the storage move"].firstMatch
        for _ in 0..<8 where !post.exists { app.swipeUp(velocity: .slow); sleep(1) }
        XCTAssertTrue(post.waitForExistence(timeout: 5), "the old post isn't on the profile")
        sleep(3)
        shot("b75-dead-profile")
        let card = (try? post.snapshot().frame) ?? .zero
        note("on the profile: spinner on the dead clip = \(spinnerBetween(card.maxY, card.maxY + 700))")
        post.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 30, dy: 10)).tap()
        sleep(8)
        shot("b75-dead-post-page")
        let unavailable = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] 'unavailable'")).firstMatch
        let spinning = app.activityIndicators.matching(NSPredicate(format: "label == 'Loading video'")).firstMatch
        note("post page after 8 s: unavailable shown = \(unavailable.exists), still spinning = \(spinning.exists)")
        XCTAssertFalse(spinning.exists, "the post page spins forever on a video that can't load")
        XCTAssertTrue(unavailable.exists, "the post page doesn't say the video is unavailable")
    }
}

private extension Array {
    subscript(safe i: Int) -> Element? { indices.contains(i) ? self[i] : nil }
}
