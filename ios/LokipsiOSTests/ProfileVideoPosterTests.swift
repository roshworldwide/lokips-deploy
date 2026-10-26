import UIKit
import XCTest
@testable import LokipsiOS

/// The regression behind "Video unavailable" and black cards on a profile
/// (2026-10-25). Every video card asks `PosterFrameCache` for the clip's
/// first frame, and since the card started taking its shape from the clip
/// there are **two** askers per card — the still and the ratio. The cache
/// checked on the way in and wrote on the way out with nothing in between,
/// so both opened the clip over the network. On a profile, where nearly
/// every post is video and anything posted before the measuring upload has
/// no stored size, that starved the one clip trying to play.
final class ProfileVideoPosterTests: XCTestCase {

    private let url = URL(string: "https://example.invalid/clip.mp4")!

    /// Rule 1: one job per URL, however many callers ask at once.
    func test_twoCallersForTheSameClipShareOneFetch() async {
        let counter = Counter()
        let cache = PosterFrameCache.forTesting { _ in
            await counter.bump()
            try? await Task.sleep(for: .milliseconds(40))
            return UIImage()
        }

        // The two askers a single card now has.
        async let still = cache.poster(for: url)
        async let ratio = cache.poster(for: url)
        let (a, b) = await (still, ratio)

        XCTAssertNotNil(a)
        XCTAssertNotNil(b)
        let runs = await counter.value
        XCTAssertEqual(runs, 1, "the card opened the clip \(runs) times; it must open it once")
    }

    /// And the answer is cached, so coming back costs nothing.
    func test_aSecondVisitDoesNotFetchAgain() async {
        let counter = Counter()
        let cache = PosterFrameCache.forTesting { _ in
            await counter.bump()
            return UIImage()
        }
        _ = await cache.poster(for: url)
        _ = await cache.poster(for: url)
        let runs = await counter.value
        XCTAssertEqual(runs, 1)
    }

    /// Rule 2: a profile full of video cards cannot open a reader per card.
    func test_noMoreThanTwoClipsAreOpenedAtOnce() async {
        let counter = Counter()
        let cache = PosterFrameCache.forTesting(maxConcurrent: 2) { _ in
            await counter.enter()
            try? await Task.sleep(for: .milliseconds(30))
            await counter.leave()
            return UIImage()
        }

        await withTaskGroup(of: Void.self) { group in
            for i in 0..<12 {
                let each = URL(string: "https://example.invalid/clip\(i).mp4")!
                group.addTask { _ = await cache.poster(for: each) }
            }
        }

        let peak = await counter.peak
        XCTAssertLessThanOrEqual(peak, 2, "\(peak) clips were open at once; the cap is 2")
        let runs = await counter.value
        XCTAssertEqual(runs, 12, "every distinct clip should still get its poster")
    }

    /// A clip whose poster can't be made must not wedge the queue.
    func test_aFailedPosterReleasesItsSlot() async {
        let counter = Counter()
        let cache = PosterFrameCache.forTesting(maxConcurrent: 1) { _ in
            await counter.bump()
            return nil
        }
        let first = await cache.poster(for: url)
        let second = await cache.poster(for: URL(string: "https://example.invalid/other.mp4")!)
        XCTAssertNil(first)
        XCTAssertNil(second)
        let runs = await counter.value
        XCTAssertEqual(runs, 2, "the second clip never ran, so the first kept the slot")
    }
}

private actor Counter {
    private(set) var value = 0
    private(set) var open = 0
    private(set) var peak = 0

    func bump() { value += 1 }

    func enter() {
        value += 1
        open += 1
        peak = max(peak, open)
    }

    func leave() { open -= 1 }
}
