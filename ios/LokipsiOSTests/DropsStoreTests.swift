import XCTest
@testable import LokipsiOS

/// `DropsStore`: the upload banner's state, likes put back when the server
/// refuses, and "Your drop" turning silver once watched (per account).
@MainActor
final class DropsStoreTests: XCTestCase {
    private func segment(_ id: String, isMine: Bool = false, isLiked: Bool = false) -> DropSegment {
        DropSegment(id: id, kind: .photo, mediaURL: URL(string: "https://x.test/\(id).jpg")!, start: 0, end: 0,
                    postedAt: Date(), authorId: isMine ? "me" : "usr_p", authorName: "Priya Sharma",
                    authorHandle: "priyasharma", isMine: isMine, isLiked: isLiked)
    }

    private func defaults() -> UserDefaults {
        let name = "DropsStoreTests-\(UUID().uuidString)"
        let d = UserDefaults(suiteName: name)!
        d.removePersistentDomain(forName: name)
        return d
    }

    /// The app shell's top banner shows while a drop uploads (the composer
    /// has already closed), and gives way to the notice once it's up.
    func testUploadingLabelWhileTheDropIsOnItsWay() async throws {
        let repo = FakeDropsRepository()
        repo.posted = [segment("drp_new", isMine: true)]
        let gate = AsyncGate()
        repo.postGate = gate
        let store = DropsStore(meId: "me", repository: repo, defaults: defaults())

        let upload = Task { try await store.post(fileURL: URL(fileURLWithPath: "/tmp/x.jpg"), kind: .photo, eventId: nil) }
        for _ in 0..<100 where store.uploadingLabel == nil { await Task.yield() }
        XCTAssertEqual(store.uploadingLabel, "Uploading your drop")
        XCTAssertNil(store.notice)

        await gate.open()
        try await upload.value
        XCTAssertNil(store.uploadingLabel)
        XCTAssertEqual(store.notice, "Your drop is up.")
        XCTAssertEqual(store.mine.map(\.id), ["drp_new"])
        XCTAssertTrue(store.mineUnseen, "a new drop of yours should ring blue")
    }

    func testFailedUploadClearsTheBanner() async {
        let repo = FakeDropsRepository()
        repo.postError = URLError(.notConnectedToInternet)
        let store = DropsStore(meId: "me", repository: repo, defaults: defaults())
        do {
            try await store.post(fileURL: URL(fileURLWithPath: "/tmp/x.mp4"), kind: .video, eventId: "dre_1")
            XCTFail("the upload should have failed")
        } catch {}
        XCTAssertNil(store.uploadingLabel, "the banner stayed up after a failed upload")
        XCTAssertTrue(store.mine.isEmpty)
    }

    func testLikeShowsAtOnceAndIsPutBackWhenRefused() async {
        let repo = FakeDropsRepository()
        repo.people = [DropPerson(id: "usr_p", name: "Priya Sharma", handle: "priyasharma", avatarURL: nil,
                                  segments: [segment("drp_1")], unseen: true)]
        let store = DropsStore(meId: "me", repository: repo, defaults: defaults())
        await store.refresh()

        await store.setLiked(segmentId: "drp_1", liked: true)
        XCTAssertTrue(store.isLiked("drp_1"))
        XCTAssertEqual(repo.likes, [true])

        repo.likeError = URLError(.timedOut)
        await store.setLiked(segmentId: "drp_1", liked: false)
        XCTAssertTrue(store.isLiked("drp_1"), "a refused unlike should leave the heart filled")
    }

    func testWatchingYourDropIsRememberedPerAccount() async {
        let repo = FakeDropsRepository()
        repo.mine = [segment("drp_m", isMine: true)]
        let shared = defaults()
        let store = DropsStore(meId: "me", repository: repo, defaults: shared)
        await store.refresh()
        XCTAssertTrue(store.mineUnseen)
        await store.markSeen(ringId: "me")
        XCTAssertFalse(store.mineUnseen)

        let again = DropsStore(meId: "me", repository: repo, defaults: shared)
        await again.refresh()
        XCTAssertFalse(again.mineUnseen, "your watched drop rang blue again after a relaunch")
        let other = DropsStore(meId: "someone-else", repository: repo, defaults: shared)
        await other.refresh()
        XCTAssertTrue(other.mineUnseen, "another account on this phone shares your watched state")
    }

    func testFailedRefreshKeepsWhatIsOnScreen() async {
        let repo = FakeDropsRepository()
        repo.mine = [segment("drp_m", isMine: true)]
        let store = DropsStore(meId: "me", repository: repo, defaults: defaults())
        await store.refresh()
        repo.loadError = URLError(.notConnectedToInternet)
        await store.refresh()
        XCTAssertEqual(store.mine.map(\.id), ["drp_m"])
        XCTAssertTrue(store.loaded)
    }
}

/// Holds an async call until `open()`.
private actor AsyncGate {
    private var isOpen = false
    private var waiters: [CheckedContinuation<Void, Never>] = []

    func wait() async {
        if isOpen { return }
        await withCheckedContinuation { waiters.append($0) }
    }

    func open() {
        isOpen = true
        waiters.forEach { $0.resume() }
        waiters = []
    }
}

private final class FakeDropsRepository: DropsRepository, @unchecked Sendable {
    var people: [DropPerson] = []
    var mine: [DropSegment] = []
    var posted: [DropSegment] = []
    var postGate: AsyncGate?
    var postError: Error?
    var likeError: Error?
    var loadError: Error?
    var likes: [Bool] = []

    func loadPeople() async throws -> [DropPerson] {
        if let loadError { throw loadError }
        return people
    }

    func loadMine() async throws -> [DropSegment] {
        if let loadError { throw loadError }
        return mine
    }

    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent {
        DropEvent(id: "dre_new", name: name, coverURL: nil, location: location, hours: hours, createdAt: Date(),
                  ownerId: "me", segments: [], unseen: false)
    }

    func deleteEvent(id: String) async throws {}

    func postDrop(fileURL: URL, kind: DropMediaKind, eventId: String?) async throws -> [DropSegment] {
        await postGate?.wait()
        if let postError { throw postError }
        return posted
    }

    func deleteDrop(id: String, eventId: String?) async throws {}
    func sendReply(segmentId: String, text: String) async throws {}

    func setLiked(segmentId: String, liked: Bool) async throws {
        if let likeError { throw likeError }
        likes.append(liked)
    }

    func markSeen(ringId: String) async throws {}
}
