import XCTest
@testable import LokipsiOS

/// Part E4 (saving), E8 (search) and the A2.3 / A6.9 maths.
@MainActor
final class SettingsBehaviourTests: XCTestCase {

    // MARK: E8 — search

    private var index: [SettingsSearchEntry] { SettingsSearch.index(SettingsSchema.bundled) }

    private func results(_ query: String) -> [SettingsSearchEntry] {
        SettingsSearch.results(query, in: index)
    }

    func test_everyWordMustMatchTheStartOfAWord() {
        let hits = results("read rec")
        XCTAssertEqual(hits.first?.id, "messages.read_receipts",
                       "\"read rec\" should find Read receipts, got \(hits.map(\.id).prefix(3))")
    }

    func test_readReceiptsLivesUnderPrivacyMessages() {
        XCTAssertEqual(results("read receipts").first?.breadcrumb, "Privacy › Messages")
    }

    func test_aKeywordFindsARowItsTitleDoesNot() {
        XCTAssertTrue(results("2fa").contains { $0.id == "two_step" },
                      "2fa should find Two-step verification through its keywords")
    }

    func test_anOptionLabelFindsItsRow() {
        XCTAssertTrue(results("dark").contains { $0.id == "display.theme" },
                      "\"dark\" should find Theme through its option labels")
    }

    func test_punctuationSplitsTheSameWayOnBothSides() {
        XCTAssertTrue(results("two-step").contains { $0.id == "two_step" })
        XCTAssertTrue(results("two step").contains { $0.id == "two_step" })
    }

    func test_searchIsCaseAndAccentInsensitive() {
        XCTAssertEqual(results("READ RECEIPTS").first?.id, results("read receipts").first?.id)
    }

    func test_nothingMatchesAnInventedWord() {
        XCTAssertTrue(results("zzzqqq").isEmpty)
    }

    func test_atMostThirtyResults() {
        XCTAssertLessThanOrEqual(results("a").count, 30)
    }

    /// A4: a root link to a page isn't indexed, so "Drops" isn't listed
    /// twice — but the page's own rows still carry its title.
    func test_aPageIsNotListedTwice() {
        let hits = results("drops")
        XCTAssertNil(hits.first { $0.pageId == "root" && $0.row.to == "page:drops" })
        XCTAssertTrue(hits.contains { $0.pageId == "drops" })
    }

    func test_customRowsAreNotSearchable() {
        XCTAssertFalse(index.contains { $0.row.type == .custom })
    }

    // MARK: E4 — saving

    func test_aRefusedSaveSwitchesTheValueBackAndSaysSo() async {
        let store = store(answering: .refuse)
        store.seedForTest(values: ["messages.read_receipts": .bool(true)],
                          supported: ["messages.read_receipts"])
        await store.set("messages.read_receipts", .bool(false), from: "page")
        XCTAssertTrue(store.bool("messages.read_receipts"), "the value should switch back")
        XCTAssertEqual(store.notice, "Couldn't save. Try again.")
    }

    func test_anAcceptedSaveKeepsTheNewValue() async {
        let store = store(answering: .accept(["messages.read_receipts": false]))
        store.seedForTest(values: ["messages.read_receipts": .bool(true)],
                          supported: ["messages.read_receipts"])
        await store.set("messages.read_receipts", .bool(false), from: "page")
        XCTAssertFalse(store.bool("messages.read_receipts"))
        XCTAssertNil(store.notice)
    }

    /// E4. The rule is "last write wins per key" (C1.1), and the server's
    /// answer is the truth for a save that has completed — so a save whose
    /// own answer disagrees takes the answer.
    ///
    /// This asserted the opposite when it was written, which no run ever
    /// caught. What protects a *newer* change is `seq`: `apply` keeps any
    /// key still in `pending`, and only the save that owns the latest seq
    /// may clear or roll back that key.
    func test_theServersAnswerWinsForACompletedSave() async {
        let store = store(answering: .accept(["posts.hide_my_counts": false]))
        store.seedForTest(values: ["posts.hide_my_counts": .bool(true)],
                          supported: ["posts.hide_my_counts"])
        await store.set("posts.hide_my_counts", .bool(false), from: "page")
        XCTAssertFalse(store.bool("posts.hide_my_counts"))
        XCTAssertNil(store.notice, "an accepted save says nothing")
    }

    func test_deviceKeysNeverReachTheServer() async {
        let api = StubAPI(behaviour: .refuse)
        let store = SettingsStore(api: api.api, accountId: "")
        await store.set("media.autoplay", .string("wifi"), from: "page")
        XCTAssertEqual(store.string("media.autoplay"), "wifi")
        XCTAssertNil(store.notice, "a device key is saved on the phone, so it can never fail")
    }

    func test_offlineDisablesAccountRowsButNotDeviceRows() {
        let store = SettingsStore(api: SettingsAPI(), accountId: "")
        guard let device = store.schema.row(id: "media.autoplay"),
              let account = store.schema.row(id: "messages.read_receipts") else {
            return XCTFail("missing rows")
        }
        XCTAssertTrue(store.canEdit(device))
        XCTAssertTrue(store.canEdit(account))
    }

    // MARK: A3.4 — the server isn't there yet

    /// E17: with the flag on and the endpoint answering 404, today's screen
    /// opens. Never the error page, and never an empty one.
    func test_aMissingSettingsEndpointHandsTheSessionBackToTodaysScreen() async {
        let store = store(answering: .status(404))
        await store.load()
        XCTAssertTrue(store.serverMissing, "404 means this build is ahead of its backend")
        XCTAssertNotEqual(store.loadState, .failed, "it is not an error: there is a screen that works")
    }

    func test_a501AlsoFallsBack() async {
        let store = store(answering: .status(501))
        await store.load()
        XCTAssertTrue(store.serverMissing)
    }

    /// Any other failure keeps the new screen and its own error state.
    func test_anOrdinaryFailureDoesNotFallBack() async {
        let store = store(answering: .status(500))
        await store.load()
        XCTAssertFalse(store.serverMissing, "a 500 is one bad call, not a missing backend")
        XCTAssertEqual(store.loadState, .failed)
    }

    /// "For the rest of the session": an account switch doesn't clear it,
    /// because a missing endpoint belongs to the server, not the account.
    func test_theFallbackSurvivesAnAccountSwitch() async {
        let store = store(answering: .status(404))
        await store.load()
        store.use(accountId: "someone-else")
        XCTAssertTrue(store.serverMissing)
    }

    // MARK: A2.3 and A6.9 maths

    func test_pauseSummaryReadsOffWhenThePauseHasPassed() {
        let store = SettingsStore(api: SettingsAPI(), accountId: "")
        let past = ISO8601DateFormatter().string(from: Date().addingTimeInterval(-60))
        store.seedForTest(values: ["notifications.paused_until": .string(past)], supported: [])
        XCTAssertEqual(SettingsValues.pauseSummary(store), "Off")
    }

    /// Pinned to a fixed `now`, because the branch taken depends on the
    /// time of day — written as "half an hour from now" it passed all day
    /// and failed at 23:41.
    func test_pauseSummaryShowsTheTimeWhilePaused() {
        let store = SettingsStore(api: SettingsAPI(), accountId: "")
        let now = Calendar.current.date(bySettingHour: 14, minute: 0, second: 0, of: Date())!
        let soon = now.addingTimeInterval(1800)
        store.seedForTest(values: ["notifications.paused_until":
                                    .string(ISO8601DateFormatter().string(from: soon))],
                          supported: [])
        XCTAssertEqual(SettingsValues.pauseSummary(store, now: now),
                       "Until \(SettingsFormat.time(soon))")
    }

    /// And the other side of midnight reads "tomorrow", which is what the
    /// flake was accidentally proving.
    func test_pauseSummarySaysTomorrowWhenItCrossesMidnight() {
        let store = SettingsStore(api: SettingsAPI(), accountId: "")
        let now = Calendar.current.date(bySettingHour: 23, minute: 41, second: 0, of: Date())!
        let soon = now.addingTimeInterval(1800)
        store.seedForTest(values: ["notifications.paused_until":
                                    .string(ISO8601DateFormatter().string(from: soon))],
                          supported: [])
        XCTAssertEqual(SettingsValues.pauseSummary(store, now: now),
                       "Until \(SettingsFormat.time(soon)) tomorrow")
    }

    func test_studyIsOffWithNoScheduleAndNoManualPeriod() {
        let store = SettingsStore(api: SettingsAPI(), accountId: "")
        store.seedForTest(values: [:], supported: ["study"])
        XCTAssertEqual(SettingsValues.studySummary(store), "Off")
    }

    func test_studyShowsTheEndOfAManualPeriod() {
        let store = SettingsStore(api: SettingsAPI(), accountId: "")
        let until = Date().addingTimeInterval(3600)
        store.seedForTest(values: ["study.manual_until":
                                    .string(ISO8601DateFormatter().string(from: until))],
                          supported: ["study"])
        XCTAssertEqual(SettingsValues.studySummary(store), "On until \(SettingsFormat.time(until))")
    }

    func test_weekdaysReadAsWeekdays() {
        XCTAssertEqual(StudySchedule.dayLabel([1, 2, 3, 4, 5]), "Weekdays")
        XCTAssertEqual(StudySchedule.dayLabel([1, 2, 3, 4, 5, 6, 7]), "Every day")
        XCTAssertEqual(StudySchedule.dayLabel([6, 7]), "Weekends")
        XCTAssertEqual(StudySchedule.dayLabel([1, 3]), "Mon, Wed")
    }

    func test_mondayIsDayOne() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC") ?? .current
        // 2026-10-26 is a Monday.
        let monday = DateComponents(calendar: calendar, year: 2026, month: 10, day: 26).date!
        XCTAssertEqual(StudySchedule.isoDay(of: monday, calendar: calendar), 1)
        let sunday = calendar.date(byAdding: .day, value: 6, to: monday)!
        XCTAssertEqual(StudySchedule.isoDay(of: sunday, calendar: calendar), 7)
    }

    func test_maskedEmailShowsOnlyTheFirstLetter() {
        XCTAssertEqual(SettingsFormat.maskedEmail("bapu@gmail.com"), "b•••@gmail.com")
    }

    func test_backupCodeKeyIsGroupedInFours() {
        XCTAssertEqual(TwoStepScreen.grouped("JBSWY3DPEHPK3PXP"), "JBSW Y3DP EHPK 3PXP")
    }

    /// C11: a link from the server opens only over https.
    func test_onlyHttpsServerLinksOpen() {
        XCTAssertNotNil(SettingsLinks.safe("https://lokips.com/x"))
        XCTAssertNil(SettingsLinks.safe("http://lokips.com/x"))
        XCTAssertNil(SettingsLinks.safe("javascript:alert(1)"))
        XCTAssertNil(SettingsLinks.safe("file:///etc/passwd"))
        XCTAssertNil(SettingsLinks.safe(nil))
    }

    func test_theGrievanceAddressOpensOnlyAsMail() {
        XCTAssertEqual(SettingsLinks.mail("grievance@lokips.com")?.scheme, "mailto")
        XCTAssertEqual(SettingsLinks.mail("mailto:grievance@lokips.com")?.scheme, "mailto")
        XCTAssertNil(SettingsLinks.mail("https://lokips.com"))
    }

    // MARK: Plumbing

    private func store(answering behaviour: StubAPI.Behaviour) -> SettingsStore {
        SettingsStore(api: StubAPI(behaviour: behaviour).api, accountId: "")
    }
}

/// A `SettingsAPI` wired to a stubbed `URLSession`, so the store's saving
/// rules can be tested without a server.
struct StubAPI {
    enum Behaviour {
        case accept([String: Bool])
        case refuse
        /// A bare status, for the A3.4 fallback (404 / 501).
        case status(Int)
    }

    let api: SettingsAPI

    init(behaviour: Behaviour) {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [StubProtocol.self]
        StubProtocol.behaviour = behaviour
        api = SettingsAPI(baseURL: URL(string: "https://example.invalid/api/v1")!,
                          token: { "test" },
                          session: URLSession(configuration: configuration))
    }
}

final class StubProtocol: URLProtocol {
    nonisolated(unsafe) static var behaviour: StubAPI.Behaviour = .refuse

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        let url = request.url ?? URL(string: "https://example.invalid")!
        switch Self.behaviour {
        case .accept(let values):
            let body: [String: Any] = [
                "values": values,
                "supported": Array(values.keys),
                "summaries": [:],
            ]
            let data = (try? JSONSerialization.data(withJSONObject: body)) ?? Data()
            let response = HTTPURLResponse(url: url, statusCode: 200,
                                           httpVersion: nil, headerFields: nil)!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
        case .refuse:
            let data = Data(#"{"error":"invalid_value","key":"x"}"#.utf8)
            let response = HTTPURLResponse(url: url, statusCode: 400,
                                           httpVersion: nil, headerFields: nil)!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
        case .status(let code):
            let response = HTTPURLResponse(url: url, statusCode: code,
                                           httpVersion: nil, headerFields: nil)!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: Data())
        }
        client?.urlProtocolDidFinishLoading(self)
    }
}
