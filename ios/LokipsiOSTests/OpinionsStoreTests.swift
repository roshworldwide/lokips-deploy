import XCTest
import UIKit
@testable import LokipsiOS

/// OpinionsStore on the Opinions API (backend `routes/opinions.routes.ts`),
/// driven through a stubbed URLSession: what it asks the server for, what it
/// shows from the answers, and how it behaves when the server says no — the
/// rules web (`components/opinions/store.ts`) and Android
/// (`LTopicDetailViewModel`) follow too.
@MainActor
final class OpinionsStoreTests: XCTestCase {
    /// XCTest makes a new instance per test, so each test gets its own stub.
    private let stub = OpinionsStub()

    // MARK: - Fixtures

    private static let t0 = 1_791_000_000_000 // epoch ms, as the API sends them

    /// JSON null for nil.
    private func nullable(_ value: Any?) -> Any { value ?? NSNull() }

    private func topic(_ id: String, slug: String? = nil, at: Int = t0, opinions: Int = 0, views: Int = 0,
                       creator: String = "priyasharma", saved: Bool = false, mine: Bool? = false,
                       logo: String? = nil) -> [String: Any] {
        let slug = slug ?? id
        var json: [String: Any] = [
            "id": id, "slug": slug, "name": "L.\(slug)", "description": "About \(slug)",
            "logo": nullable(logo), "createdAt": at, "opinionCount": opinions, "views": views,
            "creatorHandle": creator, "isSaved": saved,
        ]
        if let mine { json["isMine"] = mine }
        return json
    }

    private func opinion(_ id: String, topic: String = "t1", author: String = "opinionAUTHR1", up: Int = 0,
                         down: Int = 0, views: Int = 0, at: Int = t0, vote: String? = nil, saved: Bool = false,
                         mine: Bool = false, ref: [String: Any]? = nil) -> [String: Any] {
        var json: [String: Any] = [
            "id": id, "topicId": topic, "authorOpinionId": author, "text": "text of \(id)", "avatarSeed": "seed-\(id)",
            "upvotes": up, "downvotes": down, "score": up - down, "views": views, "createdAt": at,
            "myVote": nullable(vote), "isSaved": saved, "isMine": mine,
        ]
        if let ref { json["topic"] = ref }
        return json
    }

    private func ref(_ id: String, slug: String? = nil) -> [String: Any] {
        let slug = slug ?? id
        return ["id": id, "slug": slug, "name": "L.\(slug)", "description": "About \(slug)"]
    }

    private func page(_ topics: [[String: Any]], next: String? = nil) -> OpinionsStub.Reply {
        .json(200, ["topics": topics, "nextCursor": nullable(next)])
    }

    private func thread(_ topic: [String: Any], _ opinions: [[String: Any]], next: String? = nil,
                        focus: [String: Any]? = nil) -> OpinionsStub.Reply {
        .json(200, ["topic": topic, "opinions": opinions, "nextCursor": nullable(next), "focus": nullable(focus)])
    }

    private func me(_ opinions: [[String: Any]] = [], next: String? = nil, id: String = "opinionQ7W2ZX") -> OpinionsStub.Reply {
        .json(200, ["opinionId": id, "handle": "navtester", "opinions": opinions, "nextCursor": nullable(next)])
    }

    private func error(_ status: Int, _ message: String) -> OpinionsStub.Reply {
        .json(status, ["statusCode": status, "error": "Error", "message": message])
    }

    private let ok = OpinionsStub.Reply.json(200, ["ok": true])

    /// A store with topic t1 (two opinions: o1 by someone else, o2 yours) loaded.
    private func storeWithThread() async -> OpinionsStore {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics/t1", thread(
            topic("t1", opinions: 2, mine: true),
            [opinion("o1", up: 5, down: 1), opinion("o2", up: 1, mine: true)]
        ))
        await store.loadThread("t1")
        return store
    }

    // MARK: - Formatting (the package's rules, unchanged)

    func test_countUsesCommaGrouping() {
        XCTAssertEqual(OpinionsFormat.count(0), "0")
        XCTAssertEqual(OpinionsFormat.count(89), "89")
        XCTAssertEqual(OpinionsFormat.count(1203), "1,203")
        XCTAssertEqual(OpinionsFormat.count(90210), "90,210")
    }

    func test_agoSteps() {
        let now = Date(timeIntervalSince1970: 2_000_000_000)
        func ago(_ seconds: TimeInterval) -> String { OpinionsFormat.ago(now.addingTimeInterval(-seconds), now: now) }
        XCTAssertEqual(ago(0), "Just now")
        XCTAssertEqual(ago(59), "Just now")
        XCTAssertEqual(ago(-300), "Just now", "a future date reads Just now")
        XCTAssertEqual(ago(60), "1 minute ago")
        XCTAssertEqual(ago(120), "2 minutes ago")
        XCTAssertEqual(ago(3600), "1 hour ago")
        XCTAssertEqual(ago(86400), "1 day ago")
        XCTAssertEqual(ago(7 * 86400), "1 week ago")
        XCTAssertEqual(ago(35 * 86400), "1 month ago")
        XCTAssertEqual(ago(60 * 86400), "2 months ago")
    }

    func test_scoreIsUpMinusDown() {
        XCTAssertEqual(OpinionsFormat.score(up: 210, down: 8), 202)
        XCTAssertEqual(OpinionsFormat.score(up: 0, down: 3), -3)
    }

    // MARK: - Decoding

    func test_decodesTheAPIShapes_leniently() throws {
        let png = UIGraphicsImageRenderer(size: CGSize(width: 4, height: 4)).pngData { ctx in
            UIColor.red.setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: 4, height: 4))
        }
        let logo = "data:image/png;base64," + png.base64EncodedString()
        let topicJSON = try JSONSerialization.data(withJSONObject: topic("t1", slug: "Tea", at: 1_791_000_123_456,
                                                                         opinions: 3, views: 9, saved: true, mine: true, logo: logo))
        let decoded = try JSONDecoder().decode(Topic.self, from: topicJSON)
        XCTAssertEqual(decoded.name, "L.Tea")
        XCTAssertEqual(decoded.createdAt, Date(timeIntervalSince1970: 1_791_000_123.456), "epoch milliseconds")
        XCTAssertEqual(decoded.logoData, png, "the data: URL's bytes")
        XCTAssertEqual(decoded.opinionCount, 3)
        XCTAssertTrue(decoded.isSaved)
        XCTAssertTrue(decoded.isMine)

        // An older server: no isMine, no name, no logo.
        let bare = try JSONDecoder().decode(Topic.self, from: Data(#"{"id":"t2","slug":"Chai","createdAt":0}"#.utf8))
        XCTAssertEqual(bare.name, "L.Chai")
        XCTAssertFalse(bare.isMine, "a missing isMine is not yours")
        XCTAssertNil(bare.logoData)

        let opinionJSON = try JSONSerialization.data(withJSONObject: opinion("o1", author: "opinionX1Y2Z3", up: 4, down: 1,
                                                                             vote: "down", mine: true, ref: ref("t1", slug: "Tea")))
        let o = try JSONDecoder().decode(Opinion.self, from: opinionJSON)
        XCTAssertEqual(o.authorOpinionId, "opinionX1Y2Z3")
        XCTAssertEqual(o.myVote, .down)
        XCTAssertEqual(o.score, 3)
        XCTAssertTrue(o.isMine)
        XCTAssertEqual(o.topic?.slug, "Tea")
        let odd = try JSONDecoder().decode(Opinion.self, from: Data(#"{"id":"o2","topicId":"t1","myVote":"sideways"}"#.utf8))
        XCTAssertNil(odd.myVote, "an unknown vote reads as none")
        XCTAssertFalse(odd.isMine)
    }

    // MARK: - Home

    func test_home_listsEveryTopicNewestFirst_thenPages() async throws {
        let store = stub.makeStore()
        // Whatever the server sends, in its order (newest first) — there's no
        // "featured" flag to filter on any more.
        stub.on("GET", "/opinions/topics", page([topic("t3", at: Self.t0 + 3), topic("t2", at: Self.t0 + 2)], next: "c1"))
        await store.loadHome()
        XCTAssertEqual(store.homePhase, .loaded)
        XCTAssertEqual(store.homeTopics.map(\.id), ["t3", "t2"])
        XCTAssertEqual(store.homeCursor, "c1")

        stub.on("GET", "/opinions/topics", page([topic("t1", at: Self.t0 + 1)]))
        await store.loadMoreHome()
        XCTAssertEqual(store.homeTopics.map(\.id), ["t3", "t2", "t1"])
        XCTAssertNil(store.homeCursor, "the last page")
        let asked = stub.requests("GET", "/opinions/topics")
        XCTAssertEqual(asked.count, 2)
        XCTAssertNil(asked[0].query["cursor"])
        XCTAssertEqual(asked[1].query["cursor"], "c1")

        await store.loadMoreHome()
        XCTAssertEqual(stub.requests("GET", "/opinions/topics").count, 2, "nothing more to ask for")
    }

    func test_home_refreshMergesTheFirstPage_keepingWhatWasPagedIn() async {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics", page([topic("t3", at: Self.t0 + 3), topic("t2", at: Self.t0 + 2)], next: "c1"))
        await store.loadHome()
        stub.on("GET", "/opinions/topics", page([topic("t1", at: Self.t0 + 1)]))
        await store.loadMoreHome()

        // Someone started t4: page one is now t4, t3 (t2 moved to page two).
        stub.on("GET", "/opinions/topics", page([topic("t4", at: Self.t0 + 4), topic("t3", at: Self.t0 + 3, opinions: 7)], next: "c2"))
        await store.loadHome()
        XCTAssertEqual(store.homeTopics.map(\.id), ["t4", "t3", "t2", "t1"], "new on top, nothing paged in is lost")
        XCTAssertEqual(store.topic(id: "t3")?.opinionCount, 7, "fresh counts")
        XCTAssertNil(store.homeCursor, "everything was already paged in")

        // Everything fits one page again (t2 and t1 were deleted elsewhere).
        stub.on("GET", "/opinions/topics", page([topic("t4", at: Self.t0 + 4), topic("t3", at: Self.t0 + 3)]))
        await store.loadHome()
        XCTAssertEqual(store.homeTopics.map(\.id), ["t4", "t3"])
    }

    func test_home_errorStates() async {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics", error(500, "boom"), .offline, page([topic("t1")]))
        await store.loadHome()
        XCTAssertEqual(store.homePhase, .failed("Couldn't load opinions."), "a 5xx says the generic thing, not the server's text")
        await store.loadHome()
        XCTAssertEqual(store.homePhase, .failed(APIError.offlineMessage))
        await store.loadHome()
        XCTAssertEqual(store.homePhase, .loaded, "Try again loads it")
        XCTAssertEqual(store.homeTopics.map(\.id), ["t1"])

        // A failed refresh keeps the list on screen.
        stub.on("GET", "/opinions/topics", .offline)
        await store.loadHome()
        XCTAssertEqual(store.homePhase, .loaded)
        XCTAssertEqual(store.homeTopics.map(\.id), ["t1"])
    }

    // MARK: - Thread

    func test_thread_ranksLikeTheServer_andBringsTheFocusedOpinion() async {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics/t1", thread(
            topic("t1", opinions: 4),
            [opinion("low", up: 1, at: Self.t0 + 9), opinion("tie-old", up: 6, down: 1, at: Self.t0 + 1),
             opinion("tie-more", up: 8, down: 3, at: Self.t0), opinion("tie-new", up: 6, down: 1, at: Self.t0 + 5)],
            next: "30",
            focus: opinion("shared", down: 2)
        ))
        await store.loadThread("t1", focus: "shared")
        let asked = stub.requests("GET", "/opinions/topics/t1")
        XCTAssertEqual(asked.first?.query["focus"], "shared")
        // Score 5 three ways: more upvotes first, then newest.
        XCTAssertEqual(store.threadOpinions("t1").map(\.id), ["tie-more", "tie-new", "tie-old", "low", "shared"],
                       "best score, then more upvotes, then newest — and the shared one, though it's not on the page")
        XCTAssertEqual(store.thread("t1")?.phase, .loaded)
        XCTAssertEqual(store.thread("t1")?.cursor, "30")
        XCTAssertEqual(store.topic(id: "t1")?.opinionCount, 4)

        stub.on("GET", "/opinions/topics/t1", thread(topic("t1", opinions: 4), [opinion("low", up: 1), opinion("page2", up: 2)]))
        await store.loadMoreThread("t1")
        XCTAssertEqual(stub.requests("GET", "/opinions/topics/t1").last?.query["cursor"], "30", "an offset cursor")
        XCTAssertEqual(store.threadOpinions("t1").map(\.id), ["tie-more", "tie-new", "tie-old", "page2", "low", "shared"])
        XCTAssertNil(store.thread("t1")?.cursor)
    }

    /// A long thread pages all the way down — past the 60 opinions (two
    /// pages) a non-lazy list stopped at — one request per page, however many
    /// spinners ask for it at once.
    func test_thread_pagesPastSixty_oneRequestPerPage() async {
        let store = stub.makeStore()
        // 95 opinions, newest first, 30 a page: offsets 0, 30, 60, 90.
        let all = (1...95).reversed().map { opinion("n\($0)", at: Self.t0 + $0) }
        func page(_ offset: Int) -> OpinionsStub.Reply {
            let rows = Array(all[offset..<min(offset + 30, all.count)])
            return thread(topic("t1", opinions: 95), rows, next: offset + 30 < all.count ? String(offset + 30) : nil)
        }
        stub.on("GET", "/opinions/topics/t1", page(0), page(30), page(60), page(90))
        await store.loadThread("t1")
        XCTAssertEqual(store.threadOpinions("t1").count, 30)

        for expected in [60, 90, 95] {
            // Two spinners (or one shown twice) asking for the same page.
            async let first: Void = store.loadMoreThread("t1")
            async let second: Void = store.loadMoreThread("t1")
            _ = await (first, second)
            XCTAssertEqual(store.threadOpinions("t1").count, expected)
        }
        XCTAssertEqual(stub.requests("GET", "/opinions/topics/t1").map { $0.query["cursor"] }, [nil, "30", "60", "90"],
                       "each page asked for once, in order")
        XCTAssertEqual(store.threadOpinions("t1").map(\.id), all.map { $0["id"] as! String }, "newest first, all 95")
        XCTAssertNil(store.thread("t1")?.cursor, "the last page")

        await store.loadMoreThread("t1")
        XCTAssertEqual(stub.requests("GET", "/opinions/topics/t1").count, 4, "nothing more to ask for")
    }

    /// A next page that doesn't load leaves its cursor, and says why for the
    /// end of the list to show with Try again — which loads it.
    func test_morePage_failureIsShown_andTryAgainLoadsIt() async {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics/t1", thread(topic("t1"), [opinion("o1")], next: "30"), .offline,
                thread(topic("t1"), [opinion("o2", at: Self.t0 - 1)]))
        await store.loadThread("t1")
        await store.loadMoreThread("t1")
        XCTAssertEqual(store.thread("t1")?.moreError, APIError.offlineMessage)
        XCTAssertEqual(store.thread("t1")?.cursor, "30", "the page is still there to load")
        XCTAssertEqual(store.threadOpinions("t1").map(\.id), ["o1"])
        await store.loadMoreThread("t1")
        XCTAssertNil(store.thread("t1")?.moreError)
        XCTAssertEqual(store.threadOpinions("t1").map(\.id), ["o1", "o2"])
        XCTAssertNil(store.thread("t1")?.cursor)

        stub.on("GET", "/opinions/topics", page([topic("h2", at: Self.t0 + 2)], next: "hc"), error(500, "boom"),
                page([topic("h1", at: Self.t0 + 1)]))
        await store.loadHome()
        await store.loadMoreHome()
        XCTAssertEqual(store.homeMoreError, "Couldn't load more topics.", "a 5xx says the generic thing")
        XCTAssertEqual(store.homeCursor, "hc")
        await store.loadMoreHome()
        XCTAssertNil(store.homeMoreError)
        XCTAssertEqual(store.homeTopics.map(\.id), ["h2", "h1"])

        stub.on("GET", "/opinions/me", me([opinion("m2", mine: true)], next: "mc"), .offline, me([opinion("m1", mine: true)]))
        await store.loadMine()
        await store.loadMoreMine()
        XCTAssertEqual(store.mineMoreError, APIError.offlineMessage)
        await store.loadMoreMine()
        XCTAssertNil(store.mineMoreError)
        XCTAssertEqual(store.mine.map(\.id), ["m2", "m1"])
    }

    func test_thread_ofADeletedTopicIsGone() async {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics", page([topic("t1"), topic("t2")]))
        await store.loadHome()
        stub.on("GET", "/opinions/topics/t1", error(404, "topic"))
        await store.loadThread("t1")
        XCTAssertEqual(store.thread("t1")?.phase, .missing)
        XCTAssertNil(store.topic(id: "t1"))
        XCTAssertEqual(store.homeTopics.map(\.id), ["t2"], "it can't be opened, so it leaves the home list")
    }

    func test_thread_failureCanBeRetried() async {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics/t1", .offline, thread(topic("t1"), []))
        await store.loadThread("t1")
        XCTAssertEqual(store.thread("t1")?.phase, .failed(APIError.offlineMessage))
        await store.loadThread("t1")
        XCTAssertEqual(store.thread("t1")?.phase, .loaded)
        XCTAssertTrue(store.threadOpinions("t1").isEmpty)
    }

    // MARK: - Viewer and My Opinions

    func test_viewer_isTheAccountsOwnOpinionID() async {
        let store = stub.makeStore()
        XCTAssertNil(store.viewer, "no made-up identity before the server answers")
        stub.on("GET", "/opinions/me", me(id: "opinionQ7W2ZX"))
        await store.ensureViewer()
        XCTAssertEqual(store.viewer, Viewer(opinionId: "opinionQ7W2ZX", handle: "navtester"))
        await store.ensureViewer()
        XCTAssertEqual(stub.requests("GET", "/opinions/me").count, 1, "asked once")

        let failing = OpinionsStub()
        let other = failing.makeStore()
        failing.on("GET", "/opinions/me", error(500, "boom"))
        await other.ensureViewer()
        XCTAssertNil(other.viewer, "a failure leaves no ID — never the old sample @bapu / opnion7X9K2M")
    }

    func test_mine_newestFirst_withTheirTopics_thenPages() async {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/me", me([opinion("m2", topic: "t2", mine: true, ref: ref("t2")),
                                           opinion("m1", topic: "t1", mine: true, ref: ref("t1"))], next: "mc"))
        await store.loadMine()
        XCTAssertEqual(store.minePhase, .loaded)
        XCTAssertEqual(store.mine.map(\.id), ["m2", "m1"])
        XCTAssertEqual(store.mine.first?.topic?.name, "L.t2")
        XCTAssertEqual(store.viewer?.opinionId, "opinionQ7W2ZX", "My Opinions brings the ID too")

        stub.on("GET", "/opinions/me", me([opinion("m0", topic: "t1", mine: true, ref: ref("t1"))]))
        await store.loadMoreMine()
        XCTAssertEqual(stub.requests("GET", "/opinions/me").last?.query["cursor"], "mc")
        XCTAssertEqual(store.mine.map(\.id), ["m2", "m1", "m0"])

        // A vote answer has no topic: the row keeps the one it came with.
        stub.on("POST", "/opinions/m1/vote", .json(200, ["opinion": opinion("m1", topic: "t1", up: 1, vote: "up", mine: true)]))
        await store.vote("m1", .up).value
        XCTAssertEqual(store.mine[1].topic?.name, "L.t1")
    }

    // MARK: - Votes

    func test_vote_movesTheCountsAtOnce_thenTakesTheServers() async throws {
        let store = await storeWithThread()
        let task = store.vote("o2", .up)
        // Optimistic: +1 on the server's count (which didn't have your vote yet).
        XCTAssertEqual(store.threadOpinions("t1").first { $0.id == "o2" }?.upvotes, 2)
        XCTAssertEqual(store.threadOpinions("t1").first { $0.id == "o2" }?.myVote, .up)
        XCTAssertEqual(store.threadOpinions("t1").map(\.id), ["o1", "o2"], "no re-rank on the optimistic counts")

        stub.on("POST", "/opinions/o2/vote", .json(200, ["opinion": opinion("o2", up: 9, vote: "up", mine: true)]))
        await task.value
        let sent = try XCTUnwrap(stub.requests("POST", "/opinions/o2/vote").last?.json)
        XCTAssertEqual(sent["dir"] as? String, "up")
        XCTAssertEqual(store.threadOpinions("t1").first?.id, "o2", "re-ranked on the server's counts (9 > 4)")
        XCTAssertEqual(store.threadOpinions("t1").first?.upvotes, 9)
    }

    func test_vote_sameArrowTakesItBack_otherArrowSwitches() async throws {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics/t1", thread(topic("t1"), [opinion("o1", up: 4, down: 1, vote: "up")]))
        await store.loadThread("t1")

        stub.on("POST", "/opinions/o1/vote", .json(200, ["opinion": opinion("o1", up: 3, down: 1)]))
        let clear = store.vote("o1", .up)
        XCTAssertEqual(store.threadOpinions("t1")[0].upvotes, 3, "the server's 4 included your vote")
        XCTAssertNil(store.threadOpinions("t1")[0].myVote)
        await clear.value
        XCTAssertTrue(stub.requests("POST", "/opinions/o1/vote").last?.json?["dir"] is NSNull, "null clears it")

        stub.on("POST", "/opinions/o1/vote", .json(200, ["opinion": opinion("o1", up: 3, down: 2, vote: "down")]))
        await store.vote("o1", .down).value
        stub.on("POST", "/opinions/o1/vote", .json(200, ["opinion": opinion("o1", up: 4, down: 1, vote: "up")]))
        let flip = store.vote("o1", .up)
        XCTAssertEqual(store.threadOpinions("t1")[0].upvotes, 4)
        XCTAssertEqual(store.threadOpinions("t1")[0].downvotes, 1, "down → up moves one vote, not two")
        await flip.value
        XCTAssertEqual(store.threadOpinions("t1")[0].myVote, .up)
    }

    func test_vote_rollsBackWhenTheServerSaysNo() async {
        let store = await storeWithThread()
        stub.on("POST", "/opinions/o1/vote", error(500, "boom"))
        let task = store.vote("o1", .down)
        XCTAssertEqual(store.threadOpinions("t1")[0].downvotes, 2)
        await task.value
        XCTAssertEqual(store.threadOpinions("t1")[0].downvotes, 1, "back to what it was")
        XCTAssertEqual(store.threadOpinions("t1")[0].upvotes, 5)
        XCTAssertNil(store.threadOpinions("t1")[0].myVote)
        XCTAssertEqual(store.toast, "Couldn't save your vote.")
    }

    // MARK: - Saves

    func test_saveOpinion_toggles_andRollsBack() async throws {
        let store = await storeWithThread()
        stub.on("POST", "/opinions/o1/save", .json(200, ["saved": true]))
        let save = store.toggleSaveOpinion("o1")
        XCTAssertTrue(store.threadOpinions("t1")[0].isSaved, "at once")
        XCTAssertEqual(store.savedOpinions.map(\.id), ["o1"], "and in Saved → Opinions")
        await save.value
        XCTAssertEqual(stub.requests("POST", "/opinions/o1/save").last?.json?["saved"] as? Bool, true)

        stub.on("POST", "/opinions/o1/save", .offline)
        await store.toggleSaveOpinion("o1").value
        XCTAssertEqual(stub.requests("POST", "/opinions/o1/save").last?.json?["saved"] as? Bool, false)
        XCTAssertTrue(store.threadOpinions("t1")[0].isSaved, "the unsave didn't go through: still saved")
        XCTAssertEqual(store.toast, APIError.offlineMessage)
    }

    func test_saveTopic_toggles() async throws {
        let store = await storeWithThread()
        stub.on("POST", "/opinions/topics/t1/save", .json(200, ["saved": true]))
        await store.toggleSaveTopic("t1").value
        XCTAssertEqual(store.topic(id: "t1")?.isSaved, true)
        XCTAssertEqual(stub.requests("POST", "/opinions/topics/t1/save").last?.json?["saved"] as? Bool, true)
        XCTAssertEqual(store.savedTopics.map(\.id), ["t1"])

        stub.on("POST", "/opinions/topics/t1/save", .json(200, ["saved": false]))
        await store.toggleSaveTopic("t1").value
        XCTAssertEqual(store.topic(id: "t1")?.isSaved, false)
        XCTAssertTrue(store.savedTopics.isEmpty, "unsaved: off the Saved list")
    }

    func test_saved_listsTheAccountsSavedTopicsAndOpinions() async {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/saved", .json(200, [
            "topics": [topic("t2", saved: true), topic("t1", saved: true)],
            "opinions": [opinion("o9", topic: "t3", saved: true, ref: ref("t3", slug: "Chai"))],
        ]))
        await store.loadSaved()
        XCTAssertEqual(store.savedPhase, .loaded)
        XCTAssertEqual(store.savedTopics.map(\.id), ["t2", "t1"], "newest save first, as sent")
        XCTAssertEqual(store.savedOpinions.map(\.id), ["o9"])
        XCTAssertEqual(store.slug(for: store.savedOpinions[0]), "Chai", "its share link uses its own topic")

        stub.on("POST", "/opinions/o9/save", .json(200, ["saved": false]))
        await store.toggleSaveOpinion("o9").value
        XCTAssertTrue(store.savedOpinions.isEmpty)

        stub.on("GET", "/opinions/saved", error(500, "boom"))
        let fresh = stub.makeStore()
        await fresh.loadSaved()
        XCTAssertEqual(fresh.savedPhase, .failed("Couldn't load your saved opinions."))
    }

    // MARK: - Deletes

    func test_deleteOpinion_leavesEveryList_andTheCountDrops() async {
        let store = await storeWithThread()
        stub.on("GET", "/opinions/me", me([opinion("o2", mine: true, ref: ref("t1"))]))
        await store.loadMine()
        stub.on("GET", "/opinions/saved", .json(200, ["topics": [], "opinions": [opinion("o2", saved: true, mine: true, ref: ref("t1"))]]))
        await store.loadSaved()
        XCTAssertEqual(store.savedOpinions.map(\.id), ["o2"])

        stub.on("DELETE", "/opinions/o2", ok)
        let deleted = await store.deleteOpinion("o2")
        XCTAssertTrue(deleted)
        XCTAssertEqual(stub.requests("DELETE", "/opinions/o2").count, 1)
        XCTAssertEqual(store.threadOpinions("t1").map(\.id), ["o1"])
        XCTAssertTrue(store.mine.isEmpty)
        XCTAssertTrue(store.savedOpinions.isEmpty)
        XCTAssertEqual(store.topic(id: "t1")?.opinionCount, 1)
        XCTAssertEqual(store.toast, "Opinion deleted")
    }

    func test_deleteOpinion_refusedKeepsIt() async {
        let store = await storeWithThread()
        stub.on("DELETE", "/opinions/o1", error(403, "not your opinion"))
        let deleted = await store.deleteOpinion("o1")
        XCTAssertFalse(deleted)
        XCTAssertEqual(store.threadOpinions("t1").map(\.id), ["o1", "o2"])
        XCTAssertEqual(store.topic(id: "t1")?.opinionCount, 2)
        XCTAssertEqual(store.toast, "not your opinion")

        // Already deleted elsewhere: gone here too.
        stub.on("DELETE", "/opinions/o2", error(404, "opinion"))
        let gone = await store.deleteOpinion("o2")
        XCTAssertTrue(gone)
        XCTAssertEqual(store.threadOpinions("t1").map(\.id), ["o1"])
    }

    func test_deleteTopic_takesItsOpinionsWithIt_andGoesBackHome() async {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics", page([topic("t1", mine: true), topic("t2")]))
        await store.loadHome()
        stub.on("GET", "/opinions/topics/t1", thread(topic("t1", opinions: 2, mine: true),
                                                     [opinion("o1", up: 2), opinion("o2", mine: true)]))
        await store.loadThread("t1")
        stub.on("GET", "/opinions/me", me([opinion("o2", mine: true, ref: ref("t1")), opinion("o7", topic: "t2", mine: true, ref: ref("t2"))]))
        await store.loadMine()
        stub.on("GET", "/opinions/saved", .json(200, [
            "topics": [topic("t1", saved: true, mine: true)],
            "opinions": [opinion("o1", saved: true, ref: ref("t1"))],
        ]))
        await store.loadSaved()
        store.path = [.mine, .thread("t1")]
        store.openRequest = .init(topicId: "t1", opinionId: "o1")

        stub.on("DELETE", "/opinions/topics/t1", ok)
        let deleted = await store.deleteTopic("t1")
        XCTAssertTrue(deleted)
        XCTAssertEqual(stub.requests("DELETE", "/opinions/topics/t1").count, 1)
        XCTAssertNil(store.topic(id: "t1"))
        XCTAssertEqual(store.homeTopics.map(\.id), ["t2"])
        XCTAssertNil(store.thread("t1"))
        XCTAssertEqual(store.mine.map(\.id), ["o7"], "its opinions leave My Opinions")
        XCTAssertTrue(store.savedTopics.isEmpty)
        XCTAssertTrue(store.savedOpinions.isEmpty)
        XCTAssertTrue(store.path.isEmpty, "back on the Opinions home: no screen is left showing it")
        XCTAssertNil(store.openRequest, "nothing will reopen it")
        XCTAssertEqual(store.toast, "Topic deleted")
    }

    func test_deleteTopic_refusedStaysPut() async {
        let store = await storeWithThread()
        store.path = [.thread("t1")]
        stub.on("DELETE", "/opinions/topics/t1", error(403, "not your topic"))
        let deleted = await store.deleteTopic("t1")
        XCTAssertFalse(deleted)
        XCTAssertNotNil(store.topic(id: "t1"))
        XCTAssertEqual(store.path, [.thread("t1")])
        XCTAssertEqual(store.toast, "not your topic")
    }

    // MARK: - A profile's L.Topics (client 2026-10-08)

    @MainActor
    func test_aProfilesLTopicsAreThatAccountsOwn_thenPage() async throws {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics", page([topic("t3", at: Self.t0 + 3), topic("t2", at: Self.t0 + 2)], next: "c1"))
        await store.loadUserTopics("usr_9")
        XCTAssertEqual(store.userTopicLists["usr_9"]?.phase, .loaded)
        XCTAssertEqual(store.userTopics("usr_9").map(\.id), ["t3", "t2"])
        XCTAssertTrue(store.homeTopics.isEmpty, "a profile's list isn't the home's")

        stub.on("GET", "/opinions/topics", page([topic("t1", at: Self.t0 + 1)]))
        await store.loadMoreUserTopics("usr_9")
        XCTAssertEqual(store.userTopics("usr_9").map(\.id), ["t3", "t2", "t1"])
        XCTAssertNil(store.userTopicLists["usr_9"]?.cursor, "the last page")
        let asked = stub.requests("GET", "/opinions/topics")
        XCTAssertEqual(asked.map { $0.query["userId"] }, ["usr_9", "usr_9"], "the account's own, every page")
        XCTAssertEqual(asked.map { $0.query["cursor"] }, [nil, "c1"])
        XCTAssertTrue(store.userTopics("usr_other").isEmpty)
    }

    @MainActor
    func test_aDeletedTopicLeavesTheProfilesList() async throws {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics", page([topic("t2", mine: true), topic("t1", mine: true)]))
        await store.loadUserTopics("usr_me")
        stub.on("DELETE", "/opinions/topics/t1", ok)
        let deleted = await store.deleteTopic("t1")
        XCTAssertTrue(deleted)
        XCTAssertEqual(store.userTopics("usr_me").map(\.id), ["t2"])
    }

    @MainActor
    func test_aProfilesLTopicsThatDidntLoadSayWhy() async throws {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics", error(500, "boom"))
        await store.loadUserTopics("usr_9")
        guard case .failed = store.userTopicLists["usr_9"]?.phase else {
            return XCTFail("a failed load should say so, not spin: \(String(describing: store.userTopicLists["usr_9"]))")
        }
    }

    func test_aTopicCardsSecondLine() {
        let now = Date(timeIntervalSince1970: 1_791_000_000)
        let nbsp = "\u{00A0}"
        func line(_ s: String) -> String { s.replacingOccurrences(of: "~", with: nbsp) }
        XCTAssertEqual(OpinionsFormat.topicMeta(opinions: 1, createdAt: now, now: now),
                       line("1 opinion · Created~just~now"))
        XCTAssertEqual(OpinionsFormat.topicMeta(opinions: 0, createdAt: now.addingTimeInterval(-16 * 60), now: now),
                       line("0 opinions · Created~16~minutes~ago"))
        XCTAssertEqual(OpinionsFormat.topicMeta(opinions: 1234, createdAt: now.addingTimeInterval(-7200), now: now),
                       line("1,234 opinions · Created~2~hours~ago"))
    }

    // MARK: - isMine

    func test_whatsYoursComesFromTheServer() async {
        let store = await storeWithThread()
        XCTAssertEqual(store.topic(id: "t1")?.isMine, true, "you created t1: its ⋯ can delete it")
        XCTAssertEqual(store.threadOpinions("t1").map(\.isMine), [false, true], "o2 is yours: Delete; o1 isn't: Report")
        stub.on("POST", "/opinions/o1/report", ok)
        await store.report("o1").value
        XCTAssertEqual(stub.requests("POST", "/opinions/o1/report").last?.json?["reason"] as? String, "inappropriate")
        XCTAssertEqual(store.toast, "Reported. Thanks for letting us know.")
    }

    // MARK: - Views

    func test_views_goOutInOneBatch_eachIdOnceAnHour() async throws {
        let store = await storeWithThread()
        stub.on("POST", "/opinions/views", .json(200, ["topics": ["t1": 12], "opinions": ["o1": 40, "o2": 3]]))
        let now = Date()
        store.noteTopicSeen("t1", at: now)
        store.noteOpinionSeen("o1", at: now)
        store.noteOpinionSeen("o2", at: now)
        store.noteOpinionSeen("o1", at: now)
        store.noteTopicSeen("t1", at: now)
        await store.flushViews()
        let sent = stub.requests("POST", "/opinions/views")
        XCTAssertEqual(sent.count, 1, "one request for the lot")
        XCTAssertEqual(sent.first?.json?["topicIds"] as? [String], ["t1"])
        XCTAssertEqual(sent.first?.json?["opinionIds"] as? [String], ["o1", "o2"])
        XCTAssertEqual(store.topic(id: "t1")?.views, 12, "the fresh totals show")
        XCTAssertEqual(store.threadOpinions("t1").first { $0.id == "o1" }?.views, 40)

        store.noteOpinionSeen("o1", at: now.addingTimeInterval(59 * 60))
        await store.flushViews()
        XCTAssertEqual(stub.requests("POST", "/opinions/views").count, 1, "not again within the hour")
        store.noteOpinionSeen("o1", at: now.addingTimeInterval(61 * 60))
        await store.flushViews()
        XCTAssertEqual(stub.requests("POST", "/opinions/views").count, 2, "an hour on, it counts again")
    }

    func test_views_splitAtTheAPIsCaps() async {
        let store = stub.makeStore()
        stub.on("POST", "/opinions/views", .json(200, ["topics": [:], "opinions": [:]]))
        for i in 0..<120 { store.noteOpinionSeen("o\(i)") }
        for i in 0..<51 { store.noteTopicSeen("t\(i)") }
        await store.flushViews()
        let sent = stub.requests("POST", "/opinions/views")
        XCTAssertEqual(sent.count, 2)
        XCTAssertEqual((sent.first?.json?["opinionIds"] as? [String])?.count, 100)
        XCTAssertEqual((sent.first?.json?["topicIds"] as? [String])?.count, 50)
        XCTAssertEqual((sent.last?.json?["opinionIds"] as? [String])?.count, 20)
        XCTAssertEqual((sent.last?.json?["topicIds"] as? [String])?.count, 1)
    }

    func test_views_flushThemselvesAfterABeat() async throws {
        let store = stub.makeStore(viewDelay: .milliseconds(50))
        stub.on("POST", "/opinions/views", .json(200, ["topics": [:], "opinions": [:]]))
        store.noteTopicSeen("t1")
        store.noteTopicSeen("t2")
        XCTAssertTrue(stub.requests("POST", "/opinions/views").isEmpty, "batched, not one request per card")
        for _ in 0..<100 where stub.requests("POST", "/opinions/views").isEmpty {
            try await Task.sleep(for: .milliseconds(20))
        }
        XCTAssertEqual(stub.requests("POST", "/opinions/views").first?.json?["topicIds"] as? [String], ["t1", "t2"])
    }

    // MARK: - Create and post

    func test_createTopic_goesFirstOnHome() async throws {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/topics", page([topic("t1")]))
        await store.loadHome()
        stub.on("POST", "/opinions/topics", .json(201, ["topic": topic("t9", slug: "Monsoon2026", at: Self.t0 + 99, mine: true)]))
        let created = try await store.createTopic(slug: "  Monsoon2026 ", description: "  Rain and chai.  ", logo: "data:image/jpeg;base64,AAAA")
        XCTAssertEqual(created.id, "t9")
        let body = try XCTUnwrap(stub.requests("POST", "/opinions/topics").last?.json)
        XCTAssertEqual(body["slug"] as? String, "Monsoon2026")
        XCTAssertEqual(body["description"] as? String, "Rain and chai.")
        XCTAssertEqual(body["logo"] as? String, "data:image/jpeg;base64,AAAA")
        XCTAssertEqual(store.homeTopics.map(\.id), ["t9", "t1"])
        XCTAssertEqual(store.toast, "Topic created")
    }

    func test_createTopic_takenNameThrowsConflict() async {
        let store = stub.makeStore()
        stub.on("POST", "/opinions/topics", error(409, "This topic already exists. Try a different name."))
        do {
            _ = try await store.createTopic(slug: "Tea", description: "dup", logo: nil)
            XCTFail("expected a conflict")
        } catch APIError.conflict(let message) {
            XCTAssertEqual(message, "This topic already exists. Try a different name.")
        } catch {
            XCTFail("unexpected \(error)")
        }
        XCTAssertTrue(store.homeTopics.isEmpty)
        XCTAssertNil(store.toast)
    }

    /// Create a Topic's request can finish after the form has gone (Back
    /// mid-request): closing it then takes nothing else off the stack, and
    /// never traps on an empty one.
    func test_closeCreate_onlyTakesCreateTopicOffTheTop() async throws {
        let store = stub.makeStore()
        store.path = [.thread("t1"), .create]
        store.closeCreate()
        XCTAssertEqual(store.path, [.thread("t1")], "back to where it was opened from")

        store.closeCreate()
        XCTAssertEqual(store.path, [.thread("t1")], "Create a Topic had already gone: the thread stays")
        store.path = []
        store.closeCreate()
        XCTAssertEqual(store.path, [], "an empty stack (removeLast would trap)")
        store.path = [.create, .mine]
        store.closeCreate()
        XCTAssertEqual(store.path, [.create, .mine])

        // The topic made meanwhile is kept, on home, whatever the stack did.
        stub.on("POST", "/opinions/topics", .json(201, ["topic": topic("t9", slug: "Late", mine: true)]))
        store.path = []
        _ = try await store.createTopic(slug: "Late", description: "Left before it came back.", logo: nil)
        store.closeCreate()
        XCTAssertEqual(store.homeTopics.map(\.id), ["t9"])
        XCTAssertEqual(store.path, [])
    }

    func test_slugCheck() async {
        let store = stub.makeStore()
        stub.on("GET", "/opinions/slug-available", .json(200, ["available": false, "valid": true]), .offline)
        let taken = await store.slugAvailable("Tea")
        XCTAssertEqual(taken, false)
        XCTAssertEqual(stub.requests("GET", "/opinions/slug-available").last?.query["slug"], "Tea")
        let unknown = await store.slugAvailable("Tea")
        XCTAssertNil(unknown, "couldn't check: not called taken")
    }

    func test_postOpinion_goesOnTopOfItsThread_andCounts() async throws {
        let store = await storeWithThread()
        stub.on("GET", "/opinions/me", me())
        await store.loadMine()
        stub.on("POST", "/opinions/topics/t1/opinions", .json(201, ["opinion": opinion("o3", author: "opinionQ7W2ZX", mine: true)]))
        let posted = try await store.postOpinion(topicId: "t1", text: "  Clear take.  ", avatarSeed: "draft-ab12cd34")
        XCTAssertEqual(posted.id, "o3")
        let body = try XCTUnwrap(stub.requests("POST", "/opinions/topics/t1/opinions").last?.json)
        XCTAssertEqual(body["text"] as? String, "Clear take.")
        XCTAssertEqual(body["avatarSeed"] as? String, "draft-ab12cd34")
        XCTAssertEqual(store.threadOpinions("t1").map(\.id), ["o3", "o1", "o2"], "yours on top, where you can see it")
        XCTAssertEqual(store.topic(id: "t1")?.opinionCount, 3)
        XCTAssertEqual(store.mine.map(\.id), ["o3"])
        XCTAssertEqual(store.mine.first?.topic?.id, "t1")
        XCTAssertEqual(store.toast, "Opinion posted")
    }

    func test_postOpinion_failureThrows_andChangesNothing() async {
        let store = await storeWithThread()
        stub.on("POST", "/opinions/topics/t1/opinions", error(500, "boom"))
        do {
            _ = try await store.postOpinion(topicId: "t1", text: "Clear take.", avatarSeed: "draft-1")
            XCTFail("expected a failure")
        } catch {
            XCTAssertEqual(OpinionsStore.message(error, fallback: "Please try again."), "Please try again.")
        }
        XCTAssertEqual(store.threadOpinions("t1").map(\.id), ["o1", "o2"])
        XCTAssertEqual(store.topic(id: "t1")?.opinionCount, 2)
        XCTAssertNil(store.toast, "the compose sheet says it, inline")
    }

    // MARK: - Logos

    private func picture(width: Int, height: Int, noisy: Bool = false) -> Data {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: width, height: height), format: format).pngData { ctx in
            UIColor.systemTeal.setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
            guard noisy else { return }
            var seed: UInt64 = 42
            for x in stride(from: 0, to: width, by: 2) {
                for y in stride(from: 0, to: height, by: 2) {
                    seed = seed &* 6364136223846793005 &+ 1442695040888963407
                    UIColor(white: CGFloat(seed >> 56) / 255, alpha: 1).setFill()
                    ctx.fill(CGRect(x: x, y: y, width: 2, height: 2))
                }
            }
        }
    }

    func test_logo_isA160pxSquareJPEGDataURL() throws {
        let encoded = try XCTUnwrap(OpinionsLogo.encode(picture(width: 1800, height: 600)))
        XCTAssertTrue(encoded.dataURL.hasPrefix("data:image/jpeg;base64,"))
        XCTAssertLessThanOrEqual(encoded.dataURL.count, 200_000)
        let image = try XCTUnwrap(UIImage(data: encoded.jpeg))
        XCTAssertEqual(image.size, CGSize(width: 160, height: 160))
        XCTAssertEqual(OpinionsLogo.data(fromDataURL: encoded.dataURL), encoded.jpeg, "the URL carries those bytes")
        XCTAssertNil(OpinionsLogo.encode(Data("not an image".utf8)))
    }

    func test_logo_stepsQualityDownToFitTheLimit_orGivesUp() throws {
        let noisy = picture(width: 400, height: 400, noisy: true)
        let best = try XCTUnwrap(OpinionsLogo.encode(noisy))
        let squeezed = try XCTUnwrap(OpinionsLogo.encode(noisy, maxLength: best.dataURL.count - 1))
        XCTAssertLessThan(squeezed.dataURL.count, best.dataURL.count, "a lower quality, to fit")
        XCTAssertNil(OpinionsLogo.encode(noisy, maxLength: 200), "nothing that small: no logo rather than a broken one")
        XCTAssertNil(OpinionsLogo.data(fromDataURL: "https://example.com/logo.png"))
    }

    // MARK: - Links and messages

    func test_shareLinks() {
        let store = stub.makeStore()
        XCTAssertEqual(store.shareURL(slug: "Delhiprotest2026").absoluteString,
                       "https://www.lokips.com/opinions/Delhiprotest2026")
        XCTAssertEqual(store.shareURL(slug: "Delhiprotest2026", opinionId: "opn_x1").absoluteString,
                       "https://www.lokips.com/opinions/Delhiprotest2026/opn_x1")
    }

    /// The "bt" mark's colour is Android's `btColor` (`LTopicCard.kt`): 32-bit
    /// FNV-1a over the seed's UTF-16 units, modulo the five colours — the same
    /// on every launch (it was `String.hashValue`, seeded per process) and on
    /// both apps. Expected indices worked out from the Kotlin.
    func test_btMarkColour_isStable_andAndroids() {
        XCTAssertEqual(BtMark.palette.count, 5)
        let expected: [String: Int] = [
            "": 1, "a": 0, "seed-744b2994": 0, "seed-6f0d113e": 4, "seed-b9499d01": 2,
            "draft-ab12cd34": 4, "seed-o1": 1, "opn_x1": 3, "é": 0,
        ]
        for (seed, index) in expected {
            XCTAssertEqual(BtMark.paletteIndex(seed), index, "seed \(seed)")
        }
    }

    func test_errorMessages() {
        XCTAssertEqual(OpinionsStore.message(APIError.server(statusCode: 503, message: "upstream", requestId: nil), fallback: "F"), "F")
        XCTAssertEqual(OpinionsStore.message(APIError.forbidden(message: "not your topic", code: nil), fallback: "F"), "not your topic")
        XCTAssertEqual(OpinionsStore.message(APIError.network(URLError(.notConnectedToInternet)), fallback: "F"), APIError.offlineMessage)
        XCTAssertEqual(OpinionsStore.message(CocoaError(.fileNoSuchFile), fallback: "F"), "F")
    }
}

// MARK: - Stub server

/// Canned Opinions API replies through a stubbed URLSession, recording every
/// request — method, path, query and JSON body. Each stub answers on its own
/// host, so tests never see each other's traffic.
private final class OpinionsStub: Sendable {
    private let host = "\(UUID().uuidString.lowercased()).opinions.test"

    enum Reply {
        case json(Int, Any)
        /// No connection at all.
        case offline
    }

    @MainActor func makeStore(viewDelay: Duration = .seconds(60)) -> OpinionsStore {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [OpinionsURLProtocol.self]
        let client = HTTPClient(baseURL: URL(string: "https://\(host)/api/v1")!, session: URLSession(configuration: config))
        return OpinionsStore(service: OpinionsService(client: client), viewDelay: viewDelay)
    }

    /// Answers `method path` with these, in order; the last one repeats.
    func on(_ method: String, _ path: String, _ replies: Reply...) {
        let stored: [StoredReply] = replies.map {
            switch $0 {
            case .offline: return .offline
            case .json(let status, let object):
                return .http(status, (try? JSONSerialization.data(withJSONObject: object)) ?? Data())
            }
        }
        OpinionsURLProtocol.set(stored, for: "\(host) \(method) \(path)")
    }

    func requests(_ method: String, _ path: String) -> [SeenRequest] {
        OpinionsURLProtocol.requests(on: host).filter { $0.method == method && $0.path == path }
    }
}

private enum StoredReply: Sendable {
    case http(Int, Data)
    case offline
}

private struct SeenRequest: Sendable {
    let method: String
    /// After `/api/v1`.
    let path: String
    let query: [String: String]
    let body: Data?

    var json: [String: Any]? {
        body.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
    }
}

private final class OpinionsURLProtocol: URLProtocol {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var replies: [String: [StoredReply]] = [:]
    nonisolated(unsafe) private static var seen: [String: [SeenRequest]] = [:]

    static func set(_ list: [StoredReply], for key: String) {
        lock.withLock { replies[key] = list }
    }

    static func requests(on host: String) -> [SeenRequest] {
        lock.withLock { seen[host] ?? [] }
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let url = request.url else { return }
        let host = url.host ?? ""
        let method = request.httpMethod ?? "GET"
        let path = String(url.path.dropFirst("/api/v1".count))
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let query = Dictionary(items.map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { $1 })
        let entry = SeenRequest(method: method, path: path, query: query, body: Self.body(of: request))
        let reply: StoredReply = Self.lock.withLock {
            Self.seen[host, default: []].append(entry)
            let key = "\(host) \(method) \(path)"
            guard var queue = Self.replies[key], let next = queue.first else {
                return .http(404, Data(#"{"statusCode":404,"error":"Not Found","message":"no stub"}"#.utf8))
            }
            if queue.count > 1 { queue.removeFirst(); Self.replies[key] = queue }
            return next
        }
        switch reply {
        case .offline:
            client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
        case .http(let status, let body):
            let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1",
                                           headerFields: ["Content-Type": "application/json"])!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: body)
            client?.urlProtocolDidFinishLoading(self)
        }
    }

    override func stopLoading() {}

    /// URLSession hands a protocol the body as a stream, not `httpBody`.
    private static func body(of request: URLRequest) -> Data? {
        if let body = request.httpBody { return body }
        guard let stream = request.httpBodyStream else { return nil }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 4096)
        while stream.hasBytesAvailable {
            let read = stream.read(&buffer, maxLength: buffer.count)
            guard read > 0 else { break }
            data.append(buffer, count: read)
        }
        return data
    }
}
