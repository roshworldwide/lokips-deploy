import XCTest
@testable import LokipsiOS

/// The rules the LokipsOpinions package (Features/Opinions) encodes, from its
/// README and OpinionsModel.swift: ranking, one vote direction at a time, the
/// one-view-per-hour count, topic and opinion validation, share links, and the
/// sample data the screens show until an API replaces it.
@MainActor
final class OpinionsStoreTests: XCTestCase {
    private let cooldownKey = "lokips.opinion.viewCooldown"

    override func setUp() {
        super.setUp()
        UserDefaults.standard.removeObject(forKey: cooldownKey)
    }

    // Also leaves the app with no recorded views, which OpinionsTour relies on.
    override func tearDown() {
        UserDefaults.standard.removeObject(forKey: cooldownKey)
        super.tearDown()
    }

    private func topic(_ id: String, slug: String? = nil, featured: Bool = true, at: Date = .now) -> Topic {
        Topic(id: id, slug: slug ?? id, name: "L.\(slug ?? id)", description: "About \(id)", opinionCount: 0,
              views: 0, featured: featured, createdAt: at, logoData: nil, creatorHandle: "someone")
    }

    private func opinion(_ id: String, topic: String, up: Int, down: Int, at: Date, author: String = "opnionOTHER1") -> Opinion {
        Opinion(id: id, topicId: topic, authorId: author, text: "text \(id)", upvotes: up, downvotes: down,
                views: 0, createdAt: at, avatarSeed: id)
    }

    /// Back-dates a recorded view, as if it happened `minutes` ago.
    private func backdate(_ key: String, minutes: Double) {
        var map = UserDefaults.standard.dictionary(forKey: cooldownKey) as? [String: Double] ?? [:]
        map[key] = Date().timeIntervalSince1970 - minutes * 60
        UserDefaults.standard.set(map, forKey: cooldownKey)
    }

    // MARK: - Formatting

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
        XCTAssertEqual(ago(59 * 60), "59 minutes ago")
        XCTAssertEqual(ago(3600), "1 hour ago")
        XCTAssertEqual(ago(23 * 3600 + 3599), "23 hours ago")
        XCTAssertEqual(ago(86400), "1 day ago")
        XCTAssertEqual(ago(6 * 86400), "6 days ago")
        XCTAssertEqual(ago(7 * 86400), "1 week ago")
        XCTAssertEqual(ago(34 * 86400), "4 weeks ago")
        XCTAssertEqual(ago(35 * 86400), "1 month ago")
        XCTAssertEqual(ago(60 * 86400), "2 months ago")
        XCTAssertEqual(ago(369 * 86400), "12 months ago")
    }

    func test_scoreIsUpMinusDown() {
        XCTAssertEqual(OpinionsFormat.score(up: 210, down: 8), 202)
        XCTAssertEqual(OpinionsFormat.score(up: 0, down: 3), -3)
    }

    // MARK: - Lists

    func test_homeShowsFeaturedTopicsNewestFirst() {
        let store = OpinionsStore()
        XCTAssertEqual(store.featuredTopics.map(\.id), ["delhi", "diwali", "wfh", "genz"])
        XCTAssertFalse(store.featuredTopics.contains { $0.id == "cricket" }, "Cricket isn't featured")
    }

    func test_threadRanksByScoreThenNewest() {
        let store = OpinionsStore()
        XCTAssertEqual(store.rankedOpinions(topicId: "delhi").map(\.id), ["d-media", "d-middle", "d-mine"])
        XCTAssertEqual(store.rankedOpinions(topicId: "cricket").map(\.id), ["c-mine", "c-sunday"])

        let t0 = Date(timeIntervalSince1970: 1_000_000)
        let tied = OpinionsStore(
            topics: [topic("t")],
            opinions: [opinion("old", topic: "t", up: 5, down: 1, at: t0),
                       opinion("new", topic: "t", up: 6, down: 2, at: t0.addingTimeInterval(60)),
                       opinion("low", topic: "t", up: 1, down: 0, at: t0.addingTimeInterval(120))]
        )
        XCTAssertEqual(tied.rankedOpinions(topicId: "t").map(\.id), ["new", "old", "low"], "equal scores: newest first")
        tied.toggleVote("old", .up)
        XCTAssertEqual(tied.rankedOpinions(topicId: "t").map(\.id), ["old", "new", "low"], "your vote counts in the rank")
        tied.toggleVote("old", .down)
        XCTAssertEqual(tied.rankedOpinions(topicId: "t").map(\.id), ["new", "old", "low"])
    }

    func test_mineIsYourOpinionsNewestFirst() {
        let store = OpinionsStore()
        XCTAssertEqual(store.mine.map(\.id), ["f-pass", "c-mine", "w-mine", "g-mine", "d-mine"])
        XCTAssertEqual(store.viewer.opinionId, "opnion7X9K2M")
        XCTAssertEqual(store.viewer.handle, "bapu")
    }

    // MARK: - Votes and saves

    func test_voteIsOneDirectionAtATime() {
        let store = OpinionsStore()
        store.toggleVote("d-media", .up)
        XCTAssertEqual(store.votes["d-media"], .up)
        store.toggleVote("d-media", .up)
        XCTAssertNil(store.votes["d-media"], "the same direction again takes the vote back")
        store.toggleVote("d-media", .down)
        XCTAssertEqual(store.votes["d-media"], .down)
        store.toggleVote("d-media", .up)
        XCTAssertEqual(store.votes["d-media"], .up, "the other direction replaces it")
        XCTAssertEqual(store.opinions.first { $0.id == "d-media" }?.upvotes, 210, "votes don't touch the stored counts")
    }

    func test_saveFlagsToggle() {
        let store = OpinionsStore()
        store.toggleSaveTopic("delhi")
        store.toggleSaveOpinion("d-media")
        XCTAssertEqual(store.savedTopics, ["delhi"])
        XCTAssertEqual(store.savedOpinions, ["d-media"])
        store.toggleSaveTopic("delhi")
        store.toggleSaveOpinion("d-media")
        XCTAssertTrue(store.savedTopics.isEmpty)
        XCTAssertTrue(store.savedOpinions.isEmpty)
    }

    // MARK: - Views

    func test_topicViewCountsOnceAnHour() {
        let store = OpinionsStore()
        store.recordTopicView("delhi")
        store.recordTopicView("delhi")
        XCTAssertEqual(store.topic(id: "delhi")?.views, 18421, "a second view within the hour doesn't count")
        XCTAssertEqual(store.topic(id: "genz")?.views, 90210, "other topics untouched")

        backdate("t:delhi", minutes: 59)
        store.recordTopicView("delhi")
        XCTAssertEqual(store.topic(id: "delhi")?.views, 18421)
        backdate("t:delhi", minutes: 61)
        store.recordTopicView("delhi")
        XCTAssertEqual(store.topic(id: "delhi")?.views, 18422, "counts again after 60 minutes")
    }

    func test_opinionViewCountsOnceAnHour() {
        let store = OpinionsStore()
        store.recordOpinionView("d-media")
        store.recordOpinionView("d-media")
        XCTAssertEqual(store.opinions.first { $0.id == "d-media" }?.views, 4821)
        backdate("o:d-media", minutes: 61)
        store.recordOpinionView("d-media")
        XCTAssertEqual(store.opinions.first { $0.id == "d-media" }?.views, 4822)
    }

    func test_viewWaitSurvivesANewStore() {
        OpinionsStore().recordTopicView("delhi")
        let relaunched = OpinionsStore()
        relaunched.recordTopicView("delhi")
        XCTAssertEqual(relaunched.topic(id: "delhi")?.views, 18420, "the hour is kept in UserDefaults across launches")
    }

    // MARK: - Create topic

    func test_createTopicKeepsTypedCaseAndGoesFirst() {
        let store = OpinionsStore()
        let logo = Data([0x89, 0x50, 0x4E, 0x47])
        let id = store.createTopic(slug: "  Monsoon2026 \n", description: "  Rain and chai.  ", logo: logo)
        XCTAssertEqual(id, "topic-monsoon2026")
        let created = store.topics.first
        XCTAssertEqual(created?.id, "topic-monsoon2026")
        XCTAssertEqual(created?.slug, "Monsoon2026")
        XCTAssertEqual(created?.name, "L.Monsoon2026")
        XCTAssertEqual(created?.description, "Rain and chai.")
        XCTAssertEqual(created?.creatorHandle, "bapu")
        XCTAssertEqual(created?.opinionCount, 0)
        XCTAssertEqual(created?.views, 0)
        XCTAssertEqual(created?.featured, true)
        XCTAssertEqual(created?.logoData, logo)
        XCTAssertEqual(store.featuredTopics.first?.id, "topic-monsoon2026")
        XCTAssertEqual(store.toast, "Topic created")
    }

    func test_createTopicNameRules() {
        let store = OpinionsStore()
        for bad in ["", "   ", "bad name", "bad!", "L.Tea", "chai_time", "Diwali२०२६", String(repeating: "a", count: 51)] {
            XCTAssertNil(store.createTopic(slug: bad, description: "ok", logo: nil), "accepted \"\(bad)\"")
        }
        XCTAssertNotNil(store.createTopic(slug: String(repeating: "a", count: 50), description: "ok", logo: nil))
        XCTAssertNotNil(store.createTopic(slug: "2027", description: "ok", logo: nil), "numbers only is fine")
    }

    func test_createTopicRejectsTheSameLettersInAnotherCase() {
        let store = OpinionsStore()
        XCTAssertNil(store.createTopic(slug: "DELHIPROTEST2026", description: "dup", logo: nil))
        XCTAssertNil(store.createTopic(slug: "delhiprotest2026", description: "dup", logo: nil))
        XCTAssertNotNil(store.createTopic(slug: "Tea", description: "ok", logo: nil))
        XCTAssertNil(store.createTopic(slug: "tEA", description: "dup", logo: nil))
        XCTAssertEqual(store.topics.count, 6, "only Tea was added")
    }

    func test_createTopicDescriptionRules() {
        let store = OpinionsStore()
        XCTAssertNil(store.createTopic(slug: "Empty", description: "   ", logo: nil))
        XCTAssertNil(store.createTopic(slug: "TooLong", description: String(repeating: "d", count: 201), logo: nil))
        XCTAssertNotNil(store.createTopic(slug: "JustRight", description: String(repeating: "d", count: 200), logo: nil))
        XCTAssertEqual(store.topics.count, 6)
    }

    // MARK: - Post opinion

    func test_postOpinionIsYoursFirstAndCounted() {
        let store = OpinionsStore()
        let id = store.postOpinion(topicId: "delhi", text: "  Clear take.  ")
        XCTAssertNotNil(id)
        XCTAssertEqual(id?.hasPrefix("op-"), true)
        let posted = store.opinions.first
        XCTAssertEqual(posted?.id, id)
        XCTAssertEqual(posted?.text, "Clear take.")
        XCTAssertEqual(posted?.authorId, "opnion7X9K2M")
        XCTAssertEqual(posted?.avatarSeed, id)
        XCTAssertEqual(posted?.upvotes, 0)
        XCTAssertEqual(store.topic(id: "delhi")?.opinionCount, 248)
        XCTAssertEqual(store.mine.first?.id, id)
        XCTAssertEqual(store.rankedOpinions(topicId: "delhi").last?.id, id, "score 0 ranks last")
        XCTAssertEqual(store.toast, "Opinion posted")
    }

    func test_postOpinionRules() {
        let store = OpinionsStore()
        XCTAssertNil(store.postOpinion(topicId: "delhi", text: " \n "))
        XCTAssertNil(store.postOpinion(topicId: "delhi", text: String(repeating: "x", count: 5001)))
        XCTAssertNil(store.postOpinion(topicId: "nope", text: "no such topic"))
        XCTAssertEqual(store.topic(id: "delhi")?.opinionCount, 247)
        XCTAssertNotNil(store.postOpinion(topicId: "delhi", text: String(repeating: "x", count: 5000)))
    }

    // MARK: - Share links

    func test_shareLinks() throws {
        let store = OpinionsStore()
        let delhi = try XCTUnwrap(store.topic(id: "delhi"))
        XCTAssertEqual(store.shareURL(topic: delhi).absoluteString, "https://www.lokips.com/opinions/delhiprotest2026")
        XCTAssertEqual(store.shareURL(topic: delhi, opinionId: "d-media").absoluteString,
                       "https://www.lokips.com/opinions/delhiprotest2026/d-media")
        _ = store.createTopic(slug: "Monsoon2026", description: "Rain", logo: nil)
        let created = try XCTUnwrap(store.topic(id: "topic-monsoon2026"))
        XCTAssertEqual(store.shareURL(topic: created).absoluteString, "https://www.lokips.com/opinions/Monsoon2026")
    }

    // MARK: - Sample data (as shipped in the package)

    func test_sampleData() {
        let store = OpinionsStore()
        XCTAssertEqual(store.topics.map(\.name),
                       ["L.Delhiprotest2026", "L.GenZvoice", "L.Diwali2026", "L.WorkFromHome", "L.CricketvsFootball"])
        XCTAssertEqual(store.topics.map(\.opinionCount), [247, 1203, 89, 512, 156])
        XCTAssertEqual(store.topics.map(\.views), [18420, 90210, 6400, 22150, 11880])
        XCTAssertEqual(store.topics.map(\.creatorHandle), ["meera", "arjun", "diya", "kabir", "rohan"])
        XCTAssertEqual(store.opinions.count, 10)
        XCTAssertTrue(store.opinions.allSatisfy { store.topic(id: $0.topicId) != nil }, "every opinion has its topic")
        // The package dates its samples from 30 Sep 2025 10:27 UTC, so on a
        // phone they all read about a year old ("12 months ago" in Oct 2026).
        let delhi = store.topic(id: "delhi")?.createdAt
        XCTAssertEqual(delhi, Date(timeIntervalSince1970: 1_759_228_020 - 3 * 86400))
    }
}
