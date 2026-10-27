import XCTest
import AVFoundation
@testable import LokipsiOS

/// Blank 64: the Videos section never plays one account's videos back to
/// back, and its progress bar scrubs.
@MainActor
final class VideoSectionTests: XCTestCase {

    // MARK: Accounts kept apart

    func test_videoOpenedFromTheFeedDoesNotSitNextToTheSameAccount() {
        var reels = ["a1", "a2", "b1", "c1"].map(Self.reel)
        reels.separateSameAuthor(from: 1)
        XCTAssertEqual(reels.map(\.id), ["a1", "b1", "a2", "c1"])
    }

    func test_serverOrderIsKeptWhenAccountsAreAlreadyApart() {
        var reels = ["a1", "b1", "a2", "c1", "b2"].map(Self.reel)
        reels.separateSameAuthor(from: 1)
        XCTAssertEqual(reels.map(\.id), ["a1", "b1", "a2", "c1", "b2"])
    }

    func test_aNewPageStaysApartFromTheReelBeforeIt() {
        var reels = ["a1", "b1"].map(Self.reel)
        reels.append(contentsOf: ["b2", "b3", "c1"].map(Self.reel))
        reels.separateSameAuthor(from: 2)
        XCTAssertEqual(reels.map(\.id), ["a1", "b1", "c1", "b2", "b3"],
                       "b3 after b2 is unavoidable once no other account is left")
    }

    func test_reelsAlreadySeenNeverMove() {
        var reels = ["a1", "a2", "b1", "b2", "c1"].map(Self.reel)
        reels.separateSameAuthor(from: 3)
        XCTAssertEqual(reels.map(\.id), ["a1", "a2", "b1", "c1", "b2"])
    }

    // MARK: Rewatch laps

    func test_aVideoServedAgainInALaterLapIsKept() {
        // Nothing unviewed left: the server carries on with the same videos.
        var reels = [Self.reel("a1", serial: 1), Self.reel("b1", serial: 2)]
        reels.appendPage([Self.reel("a1", serial: 3), Self.reel("b1", serial: 4)])
        XCTAssertEqual(reels.map(\.postId), ["a1", "b1", "a1", "b1"], "scrolling carries on; it never dead-ends")
        XCTAssertEqual(Set(reels.map(\.id)).count, 4, "each reel has its own id, so the pager can hold repeats")
    }

    func test_onlyARepeatOfTheReelRightBeforeItIsDropped() {
        var reels = [Self.reel("a1", serial: 1), Self.reel("b1", serial: 2)]
        reels.appendPage([Self.reel("b1", serial: 3), Self.reel("c1", serial: 4), Self.reel("a1", serial: 5)])
        XCTAssertEqual(reels.map(\.id), ["a1#1", "b1#2", "c1#4", "a1#5"])
    }

    func test_aPrefetchedPageSkipsVideosStillQueuedAhead() {
        // A 4-video pool: the next page is fetched while b1 is current, so c1
        // and d1 were served but not yet viewed, and the server puts them first.
        var reels = [Self.reel("a1", serial: 1), Self.reel("b1", serial: 2),
                     Self.reel("c1", serial: 3), Self.reel("d1", serial: 4)]
        reels.appendPage(
            [Self.reel("c1", serial: 5), Self.reel("d1", serial: 6),
             Self.reel("a1", serial: 7), Self.reel("b1", serial: 8)],
            current: 1, shown: ["a1#1", "b1#2"]
        )
        XCTAssertEqual(reels.map(\.postId), ["a1", "b1", "c1", "d1", "a1", "b1"],
                       "c1 and d1 play once before the ones already watched come back")
    }

    func test_aReelTheViewerScrolledBackPastIsNotQueued() {
        // Back up on a1 after watching to c1: only d1 is still ahead unseen.
        var reels = [Self.reel("a1", serial: 1), Self.reel("b1", serial: 2),
                     Self.reel("c1", serial: 3), Self.reel("d1", serial: 4)]
        reels.appendPage(
            [Self.reel("b1", serial: 5), Self.reel("d1", serial: 6), Self.reel("c1", serial: 7)],
            current: 0, shown: ["a1#1", "b1#2", "c1#3"]
        )
        XCTAssertEqual(reels.map(\.id), ["a1#1", "b1#2", "c1#3", "d1#4", "b1#5", "c1#7"])
    }

    func test_aPageOfOnlyQueuedVideosAddsNothingUntilTheyAreWatched() {
        var reels = [Self.reel("a1", serial: 1), Self.reel("b1", serial: 2), Self.reel("c1", serial: 3)]
        reels.appendPage([Self.reel("b1", serial: 4), Self.reel("c1", serial: 5)],
                         current: 0, shown: ["a1#1"])
        XCTAssertEqual(reels.map(\.id), ["a1#1", "b1#2", "c1#3"])
        // On c1 nothing is queued ahead: the same videos are a new lap.
        reels.appendPage([Self.reel("b1", serial: 6), Self.reel("a1", serial: 7)],
                         current: 2, shown: ["a1#1", "b1#2", "c1#3"])
        XCTAssertEqual(reels.map(\.id), ["a1#1", "b1#2", "c1#3", "b1#6", "a1#7"], "never a dead end")
    }

    // MARK: Scrubbing

    func test_seekLandsOnTheLatestTarget() async throws {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "scrub-clip", withExtension: "mp4"))
        let view = ReelPlayer.PlayerUIView()
        view.configure(urlString: url.absoluteString)
        defer { view.teardown() }
        let player = try XCTUnwrap(view.player)
        guard await waitUntil({ player.currentItem?.status == .readyToPlay }) else {
            throw XCTSkip("AVPlayer could not load the fixture clip here")
        }
        let duration = try XCTUnwrap(player.currentItem?.duration.seconds)

        // A drag: the second target arrives while the first seek is in flight.
        view.seek(toFraction: 0.2)
        view.seek(toFraction: 0.75)
        let reachedLatest = await waitUntil { abs(player.currentTime().seconds - 0.75 * duration) < 0.15 }
        XCTAssertTrue(reachedLatest, "ended at \(player.currentTime().seconds)s, not the drag's last point")

        // Back again, as when the finger drags left.
        view.seek(toFraction: 0.25)
        let reachedBack = await waitUntil { abs(player.currentTime().seconds - 0.25 * duration) < 0.15 }
        XCTAssertTrue(reachedBack, "ended at \(player.currentTime().seconds)s")
        XCTAssertEqual(player.rate, 0, "seeking never starts playback by itself")
    }

    private func waitUntil(timeout: TimeInterval = 10, _ condition: () -> Bool) async -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while !condition() {
            guard Date() < deadline else { return false }
            try? await Task.sleep(nanoseconds: 50_000_000)
        }
        return true
    }

    private static func reel(_ id: String) -> VideoReel {
        reel(id, serial: nil)
    }

    /// A reel of post `postId` (by the account named by its first letter);
    /// with `serial`, its session id as VideosView makes it.
    private static func reel(_ postId: String, serial: Int?) -> VideoReel {
        let author = String(postId.prefix(1))
        return VideoReel(id: serial.map { "\(postId)#\($0)" } ?? postId, authorId: author, authorName: author,
                         authorHandle: author, authorAvatar: nil,
                         video: "https://example.com/\(postId).mp4", likes: 0, reposts: 0, comments: 0,
                         liked: false, reposted: false, postId: postId)
    }
}

/// "Viewed" is what the server leaves out of later feeds, so it must mean
/// actually on screen — not merely built ahead by the lazy stack.
final class PostOnScreenTests: XCTestCase {
    private let viewport = CGSize(width: 390, height: 700)

    func test_postFullyInViewCounts() {
        XCTAssertTrue(postIsOnScreen(frame: CGRect(x: 0, y: 100, width: 390, height: 300), viewport: viewport))
    }

    func test_postBuiltBelowTheFoldDoesNotCount() {
        XCTAssertFalse(postIsOnScreen(frame: CGRect(x: 0, y: 720, width: 390, height: 300), viewport: viewport))
    }

    func test_sliverAtTheBottomDoesNotCount() {
        XCTAssertFalse(postIsOnScreen(frame: CGRect(x: 0, y: 600, width: 390, height: 300), viewport: viewport))
    }

    func test_halfVisibleCounts() {
        XCTAssertTrue(postIsOnScreen(frame: CGRect(x: 0, y: 550, width: 390, height: 300), viewport: viewport))
        XCTAssertTrue(postIsOnScreen(frame: CGRect(x: 0, y: -150, width: 390, height: 300), viewport: viewport))
    }

    func test_postTallerThanTheScreenCountsWhenItFillsHalfOfIt() {
        let tall = CGRect(x: 0, y: 300, width: 390, height: 1600)
        XCTAssertTrue(postIsOnScreen(frame: tall, viewport: viewport))
        XCTAssertFalse(postIsOnScreen(frame: tall.offsetBy(dx: 0, dy: 100), viewport: viewport))
    }
}
