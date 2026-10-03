import XCTest
import SwiftUI
@testable import LokipsiOS

@MainActor
final class FeedStoreTests: XCTestCase {

    func test_prependAddsToTopAndPopulatesCache() async {
        let store = FeedStore()
        let post = Self.makePost(id: "p1", likes: 0)
        store.prepend(post)
        XCTAssertEqual(store.posts(.forYou).map(\.id), ["p1"])
        XCTAssertNotNil(store.post(for: "p1"))
    }

    func test_prependDeduplicates() async {
        let store = FeedStore()
        let post = Self.makePost(id: "p1", likes: 0)
        store.prepend(post)
        store.prepend(post)
        XCTAssertEqual(store.posts(.forYou).count, 1)
    }

    func test_removeDropsAcrossAllTabs() async {
        let store = FeedStore()
        let post = Self.makePost(id: "p1", likes: 0)
        store.prepend(post, into: .forYou)
        store.prepend(post, into: .following)
        store.prepend(post, into: .trending)
        XCTAssertEqual(store.posts(.forYou).count, 1)
        store.remove("p1")
        XCTAssertEqual(store.posts(.forYou).count, 0)
        XCTAssertEqual(store.posts(.following).count, 0)
        XCTAssertEqual(store.posts(.trending).count, 0)
        XCTAssertNil(store.post(for: "p1"))
    }

    func test_resetRestoresPristineState() async {
        let store = FeedStore()
        let p1 = Self.makePost(id: "p1", likes: 3)
        let p2 = Self.makePost(id: "p2", likes: 1)
        store.prepend(p1, into: .forYou)
        store.prepend(p2, into: .following)
        store.prepend(p1, into: .trending)
        store.cache([p2])
        store.following.error = .unauthorized
        store.trending.isRefreshing = true

        store.reset()

        XCTAssertNil(store.post(for: "p1"))
        XCTAssertNil(store.post(for: "p2"))
        for tab in [store.forYou, store.following, store.trending] {
            XCTAssertTrue(tab.postIds.isEmpty)
            XCTAssertFalse(tab.isRefreshing)
            XCTAssertNil(tab.error)
        }
        for kind in [PostService.FeedKind.forYou, .following, .trending] {
            XCTAssertTrue(store.posts(kind).isEmpty)
        }
    }

    func test_resetLeavesStoreUsableForTheNextAccount() async {
        let store = FeedStore()
        store.prepend(Self.makePost(id: "old-account-post", likes: 5))
        store.reset()
        store.prepend(Self.makePost(id: "new-account-post", likes: 0))
        XCTAssertEqual(store.posts(.forYou).map(\.id), ["new-account-post"])
        XCTAssertNil(store.post(for: "old-account-post"))
    }

    func test_postAdjustingLikesIsPure() {
        let post = Self.makePost(id: "p1", likes: 4)
        let bumped = post.adjustingLikes(by: 1)
        XCTAssertEqual(bumped.likes, 5)
        XCTAssertTrue(bumped.isLiked)
        XCTAssertEqual(post.likes, 4)
        XCTAssertFalse(post.isLiked)
    }

    func test_postAdjustingLikesClampsAtZero() {
        let post = Self.makePost(id: "p1", likes: 0)
        let unliked = post.adjustingLikes(by: -1)
        XCTAssertEqual(unliked.likes, 0)
        XCTAssertFalse(unliked.isLiked)
    }

    // MARK: One feed per refresh (Blank 64)

    func test_refreshShowsOneFeedAndNeverAsksForMore() async throws {
        let stub = FeedStub()
        stub.reply("/feed", json: try Self.page(["a", "b", "c"], nextCursor: "older-server-cursor"))
        let store = stub.makeStore()

        await store.refresh(.forYou)

        XCTAssertEqual(store.posts(.forYou).map(\.id), ["a", "b", "c"])
        let feedCalls = stub.requests(to: "/feed")
        XCTAssertEqual(feedCalls.count, 1)
        let query = URLComponents(url: try XCTUnwrap(feedCalls.first?.url), resolvingAgainstBaseURL: false)?.queryItems ?? []
        XCTAssertEqual(query.first(where: { $0.name == "limit" })?.value, "20")
        XCTAssertNil(query.first(where: { $0.name == "cursor" }),
                     "the social feed is one server-built feed; it never pages")
    }

    func test_refreshReplacesTheWholeFeed() async throws {
        let stub = FeedStub()
        stub.reply("/feed", json: try Self.page(["a", "b"]), try Self.page(["c", "d"]))
        let store = stub.makeStore()

        await store.refresh(.forYou)
        await store.refresh(.forYou)

        XCTAssertEqual(store.posts(.forYou).map(\.id), ["c", "d"],
                       "a new feed replaces the old one; nothing is appended to it")
    }

    func test_overlappingRefreshesBuildOneFeed() async throws {
        let stub = FeedStub()
        stub.reply("/feed", json: try Self.page(["a"]))
        let store = stub.makeStore()

        async let first: Void = store.refresh(.forYou)
        async let second: Void = store.refresh(.forYou)
        _ = await (first, second)

        XCTAssertEqual(stub.requests(to: "/feed").count, 1)
        XCTAssertFalse(store.forYou.isRefreshing)
    }

    func test_aSignOutWhileTheRefreshStartsAsksForNothing() async throws {
        let stub = FeedStub()
        stub.reply("/feed", json: try Self.page(["a"]))
        let store = stub.makeStore()

        // The refresh waits on its analytics event; meanwhile the session ends
        // (AuthStore resets the feed with the sign-out).
        let refresh = Task { await store.refresh(.forYou) }
        await Task.yield()
        store.reset()
        await refresh.value

        XCTAssertTrue(stub.requests(to: "/feed").isEmpty,
                      "after a 401 it would go out without a token and bring back an anonymous feed")
        XCTAssertTrue(store.posts(.forYou).isEmpty)
        XCTAssertFalse(store.forYou.isRefreshing)
    }

    func test_impressionIsSentOnceWithTheSessionToken() async throws {
        let previous = await TokenStore.shared.read()
        await TokenStore.shared.write("impression-test-token")
        let stub = FeedStub()
        stub.reply("/posts/p1/impression", json: Data(#"{"ok":true}"#.utf8))
        let store = stub.makeStore()

        await store.recordImpression("p1")
        await store.recordImpression("p1")
        if let previous { await TokenStore.shared.write(previous) } else { await TokenStore.shared.delete() }

        let calls = stub.requests(to: "/posts/p1/impression")
        XCTAssertEqual(calls.count, 1, "once per post per feed")
        XCTAssertEqual(calls.first?.httpMethod, "POST")
        XCTAssertEqual(calls.first?.value(forHTTPHeaderField: "Authorization"), "Bearer impression-test-token",
                       "without the token the server can't tell who viewed the post")
    }

    func test_failedImpressionIsRetriedTheNextTimeThePostShows() async throws {
        let stub = FeedStub()
        stub.reply("/posts/p1/impression", status: 500, json: Data(#"{"error":"Boom"}"#.utf8))
        let store = stub.makeStore()
        await store.recordImpression("p1")

        stub.reply("/posts/p1/impression", json: Data(#"{"ok":true}"#.utf8))
        await store.recordImpression("p1")
        await store.recordImpression("p1")

        XCTAssertEqual(stub.requests(to: "/posts/p1/impression").count, 2)
    }

    func test_aNewFeedReportsItsPostsAgain() async throws {
        let stub = FeedStub()
        stub.reply("/feed", json: try Self.page(["p1", "p2"]), try Self.page(["p1"]))
        stub.reply("/posts/p1/impression", json: Data(#"{"ok":true}"#.utf8))
        let store = stub.makeStore()

        await store.refresh(.forYou)
        let firstRound = store.feedRound
        await store.recordImpression("p1")
        await store.recordImpression("p1")
        XCTAssertEqual(stub.requests(to: "/posts/p1/impression").count, 1, "once within one feed")

        // Nothing unseen left: the server falls back to p1, least recently shown.
        await store.refresh(.forYou)
        XCTAssertEqual(store.feedRound, firstRound + 1, "the feed's rows are rebuilt for a new feed")
        await store.recordImpression("p1")
        XCTAssertEqual(stub.requests(to: "/posts/p1/impression").count, 2,
                       "shown again in a new feed, so its last-seen time must move")
    }

    func test_failedRefreshKeepsTheFeedAndItsReports() async throws {
        let stub = FeedStub()
        stub.reply("/feed", json: try Self.page(["p1"]))
        stub.reply("/posts/p1/impression", json: Data(#"{"ok":true}"#.utf8))
        let store = stub.makeStore()
        await store.refresh(.forYou)
        await store.recordImpression("p1")
        let round = store.feedRound

        stub.reply("/feed", status: 500, json: Data(#"{"error":"Boom"}"#.utf8))
        await store.refresh(.forYou)
        await store.recordImpression("p1")

        XCTAssertEqual(store.feedRound, round)
        XCTAssertEqual(store.posts(.forYou).map(\.id), ["p1"])
        XCTAssertEqual(stub.requests(to: "/posts/p1/impression").count, 1)
    }

    // MARK: A new feed on every return to the app (away = out of the app)

    func test_coldStartLoadsTheFeed() {
        let store = FeedStore()
        XCTAssertTrue(store.takeNewFeedDue(.forYou), "nothing loaded yet")
    }

    func test_reopeningTheAppGetsANewFeed() {
        let store = Self.loadedStore()
        let left = Date()
        // Leaving and coming back go through .inactive both ways.
        store.scenePhaseChanged(to: .inactive, at: left)
        store.scenePhaseChanged(to: .background, at: left)
        store.scenePhaseChanged(to: .inactive, at: left.addingTimeInterval(150))
        XCTAssertFalse(store.newFeedDue, "not back yet")
        store.scenePhaseChanged(to: .active, at: left.addingTimeInterval(150))

        XCTAssertTrue(store.newFeedDue)
        XCTAssertTrue(store.takeNewFeedDue(.forYou))
        XCTAssertFalse(store.takeNewFeedDue(.forYou), "one new feed per trip away")
    }

    func test_evenAQuickTripOutOfTheAppGetsANewFeed() {
        // "An app reopen means the feed auto-refreshes" — however short.
        let store = Self.loadedStore()
        let left = Date()
        store.scenePhaseChanged(to: .background, at: left)
        store.scenePhaseChanged(to: .active, at: left.addingTimeInterval(5))
        XCTAssertTrue(store.takeNewFeedDue(.forYou))
    }

    func test_controlCenterIsNotAway() {
        // .inactive → .active never reached the background.
        let store = Self.loadedStore()
        let pulled = Date()
        store.scenePhaseChanged(to: .inactive, at: pulled)
        store.scenePhaseChanged(to: .active, at: pulled.addingTimeInterval(300))
        XCTAssertFalse(store.takeNewFeedDue(.forYou))
    }

    func test_readingAPostKeepsTheFeed() {
        // Feed → post → back: time inside the app never counts. Leaving the
        // app while on the post does: the feed is new when it's next shown.
        let store = Self.loadedStore()
        XCTAssertFalse(store.takeNewFeedDue(.forYou), "straight back from the post")

        let openedPost = Date()
        store.scenePhaseChanged(to: .background, at: openedPost.addingTimeInterval(180))
        store.scenePhaseChanged(to: .active, at: openedPost.addingTimeInterval(190))
        XCTAssertTrue(store.takeNewFeedDue(.forYou), "out of the app while on the post")
    }

    // MARK: The "N new posts" pill

    func test_newPostsPillCountsSinceTheFeedWasServedAndItsTapPutsThemFirst() async throws {
        let stub = FeedStub()
        stub.reply("/feed", json: try Self.page(["a", "b"], servedAt: 1_000), try Self.page(["n1", "a"], servedAt: 2_000))
        stub.reply("/feed/new", json: Data(#"{"count":3,"authors":[{"id":"u9","name":"Priya","username":"priya","avatar":null}]}"#.utf8))
        let store = stub.makeStore()

        await store.refresh(.forYou)
        XCTAssertEqual(store.servedAt, 1_000)
        XCTAssertEqual(store.newPosts.count, 0)

        await store.checkNewPosts()
        let asked = try XCTUnwrap(stub.requests(to: "/feed/new").first?.url)
        XCTAssertEqual(URLComponents(url: asked, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "since" }?.value, "1000")
        XCTAssertEqual(store.newPosts.count, 3)
        XCTAssertEqual(store.newPosts.authors.map(\.username), ["priya"])

        // The pill's tap: a new feed with those posts first; the pill goes.
        await store.refresh(.forYou, since: store.servedAt)
        let refreshed = try XCTUnwrap(stub.requests(to: "/feed").last?.url)
        XCTAssertEqual(URLComponents(url: refreshed, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "since" }?.value, "1000")
        XCTAssertEqual(store.posts(.forYou).map(\.id), ["n1", "a"])
        XCTAssertEqual(store.newPosts.count, 0)
        XCTAssertEqual(store.servedAt, 2_000)
    }

    func test_aServerWithoutServedAtNeverAsksForNewPosts() async throws {
        let stub = FeedStub()
        stub.reply("/feed", json: try Self.page(["a"]))
        let store = stub.makeStore()
        await store.refresh(.forYou)
        await store.checkNewPosts()
        XCTAssertNil(store.servedAt)
        XCTAssertTrue(stub.requests(to: "/feed/new").isEmpty)
    }

    func test_resetForgetsATripAway() {
        let store = Self.loadedStore()
        let left = Date()
        store.scenePhaseChanged(to: .background, at: left)
        store.scenePhaseChanged(to: .active, at: left.addingTimeInterval(600))
        store.reset()
        XCTAssertFalse(store.newFeedDue)
    }

    private static func loadedStore() -> FeedStore {
        let store = FeedStore()
        store.prepend(makePost(id: "p1", likes: 0))
        return store
    }

    // MARK: Muted words go to the server

    func test_socialFeedSendsMutedWords() async throws {
        let saved = MutedWords.all
        defer { MutedWords.all = saved }
        MutedWords.all = ["  c++ ", "crypto"]
        let stub = FeedStub()
        stub.reply("/feed", json: try Self.page(["a"]))
        let store = stub.makeStore()

        await store.refresh(.forYou)

        let url = try XCTUnwrap(stub.requests(to: "/feed").first?.url)
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        XCTAssertEqual(query.first(where: { $0.name == "muted" })?.value, "c++\ncrypto")
        XCTAssertTrue(url.absoluteString.contains("muted=c%2B%2B%0Acrypto"),
                      "\"+\" must be escaped, or the server reads \"c++\" as \"c\": \(url.absoluteString)")
    }

    func test_videoPagesSendMutedWordsToo() async throws {
        let saved = MutedWords.all
        defer { MutedWords.all = saved }
        MutedWords.all = ["spoiler"]
        let stub = FeedStub()
        stub.reply("/feed", json: try Self.page(["v1"], nextCursor: "next"))

        _ = try await stub.makeService().feed(.forYou, cursor: "abc", limit: 20, contentType: "video")

        let url = try XCTUnwrap(stub.requests(to: "/feed").first?.url)
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        XCTAssertEqual(query.first(where: { $0.name == "contentType" })?.value, "video")
        XCTAssertEqual(query.first(where: { $0.name == "cursor" })?.value, "abc")
        XCTAssertEqual(query.first(where: { $0.name == "muted" })?.value, "spoiler")
    }

    func test_aServerWithoutTheMutedParameterStillServesTheFeed() async throws {
        let saved = MutedWords.all
        defer { MutedWords.all = saved }
        MutedWords.all = ["crypto"]
        let stub = FeedStub()
        // What a server without the parameter answers (its query schema is strict).
        let rejected = Data(#"{"statusCode":400,"code":"BadRequest","error":"Bad Request","message":"validation failed"}"#.utf8)
        stub.reply("/feed", [(400, rejected), (200, try Self.page(["a", "b"]))])
        let store = stub.makeStore()

        await store.refresh(.forYou)

        XCTAssertNil(store.forYou.error)
        XCTAssertEqual(store.posts(.forYou).map(\.id), ["a", "b"])
        let calls = stub.requests(to: "/feed").compactMap { $0.url }
            .map { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems ?? [] }
        XCTAssertEqual(calls.count, 2)
        XCTAssertNotNil(calls.first?.first(where: { $0.name == "muted" }))
        XCTAssertNil(calls.last?.first(where: { $0.name == "muted" }), "asked again without it")
    }

    func test_noMutedParameterWhenNothingIsMuted() async throws {
        let saved = MutedWords.all
        defer { MutedWords.all = saved }
        MutedWords.all = []
        let stub = FeedStub()
        stub.reply("/feed", json: try Self.page(["a"]))
        let store = stub.makeStore()

        await store.refresh(.forYou)

        let url = try XCTUnwrap(stub.requests(to: "/feed").first?.url)
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        XCTAssertNil(query.first(where: { $0.name == "muted" }))
    }

    func test_mutedParameterIsCapped() {
        XCTAssertNil(MutedWords.feedQueryValue(for: []))
        XCTAssertNil(MutedWords.feedQueryValue(for: ["  ", "\n"]))

        let many = (1...55).map { "w\($0)" }
        let fifty = MutedWords.feedQueryValue(for: many)?.components(separatedBy: "\n")
        XCTAssertEqual(fifty, Array(many.prefix(50)), "at most 50 entries, the first ones")

        let long = String(repeating: "a", count: 70)
        XCTAssertEqual(MutedWords.feedQueryValue(for: ["  \(long)  "]), String(repeating: "a", count: 60),
                       "trimmed, then at most 60 characters")

        // 60 UTF-16 units, the server's count, never splitting a character.
        let emoji = String(repeating: "👍🏽", count: 20) // 4 UTF-16 units each
        let clipped = MutedWords.feedQueryValue(for: [emoji])
        XCTAssertEqual(clipped?.utf16.count, 60)
        XCTAssertEqual(clipped, String(repeating: "👍🏽", count: 15))

        XCTAssertEqual(MutedWords.feedQueryValue(for: ["two\nlines", " b "]), "two lines\nb",
                       "a newline inside an entry would split it in two")
    }

    private static func page(_ ids: [String], nextCursor: String? = nil, servedAt: Int64? = nil) throws -> Data {
        struct Page: Encodable { let posts: [Post]; let nextCursor: String?; let servedAt: Int64? }
        return try JSONEncoder().encode(Page(posts: ids.map { makePost(id: $0, likes: 0) }, nextCursor: nextCursor, servedAt: servedAt))
    }

    private static func makePost(id: String, likes: Int) -> Post {
        Post(
            id: id,
            userId: "u1",
            authorName: "Author",
            authorHandle: "author",
            authorAvatar: nil,
            content: "",
            media: [],
            mediaType: nil,
            hashtags: [],
            threadId: nil,
            parentId: nil,
            isThreadHead: true,
            replySettings: .init(permission: .everyone, canChange: true),
            timestamp: "",
            createdAt: 0,
            likes: likes,
            reposts: 0,
            comments: 0,
            shares: 0,
            impressions: 0,
            isLiked: false,
            isReposted: false,
            isSaved: false
        )
    }
}

/// Serves canned API replies to a FeedStore through a stubbed URLSession and
/// records what the store asked for. Each stub answers on its own host.
private final class FeedStub: Sendable {
    private let host = "\(UUID().uuidString.lowercased()).stub.test"

    @MainActor func makeStore() -> FeedStore {
        FeedStore(service: makeService())
    }

    func makeService() -> PostService {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [StubURLProtocol.self]
        let client = HTTPClient(baseURL: URL(string: "https://\(host)/api/v1")!,
                                session: URLSession(configuration: config))
        return PostService(client: client)
    }

    /// Replies in order; the last one repeats.
    func reply(_ path: String, status: Int = 200, json: Data...) {
        reply(path, json.map { (status, $0) })
    }

    func reply(_ path: String, _ replies: [(Int, Data)]) {
        StubURLProtocol.set(replies, for: host + path)
    }

    func requests(to path: String) -> [URLRequest] {
        StubURLProtocol.requests(on: host).filter { $0.url?.path == "/api/v1\(path)" }
    }
}

private final class StubURLProtocol: URLProtocol {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var replies: [String: [(Int, Data)]] = [:]
    nonisolated(unsafe) private static var seen: [String: [URLRequest]] = [:]

    static func set(_ list: [(Int, Data)], for key: String) {
        lock.withLock { replies[key] = list }
    }

    static func requests(on host: String) -> [URLRequest] {
        lock.withLock { seen[host] ?? [] }
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let host = request.url?.host ?? ""
        let key = host + (request.url?.path ?? "").dropFirst("/api/v1".count)
        let (status, body): (Int, Data) = Self.lock.withLock {
            Self.seen[host, default: []].append(request)
            guard var queue = Self.replies[key], let next = queue.first else {
                return (404, Data(#"{"error":"NotFound"}"#.utf8))
            }
            if queue.count > 1 { queue.removeFirst(); Self.replies[key] = queue }
            return next
        }
        let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1",
                                       headerFields: ["Content-Type": "application/json"])!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: body)
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}
