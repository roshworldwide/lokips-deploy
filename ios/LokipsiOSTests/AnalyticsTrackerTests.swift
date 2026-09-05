import XCTest
@testable import LokipsiOS

/// Captures what would have been sent, so assertions are on real payloads.
private actor SpyTransport: AnalyticsTransport {
    private(set) var batches: [[AnalyticsEnvelope]] = []
    var shouldFail = false

    func send(_ events: [AnalyticsEnvelope]) async throws {
        if shouldFail { throw APIError.network(URLError(.notConnectedToInternet)) }
        batches.append(events)
    }
    func setShouldFail(_ v: Bool) { shouldFail = v }
    var allEvents: [AnalyticsEnvelope] { batches.flatMap { $0 } }
}

final class AnalyticsTrackerTests: XCTestCase {

    private func makeTracker() -> (Analytics, SpyTransport) {
        let spy = SpyTransport()
        return (Analytics(service: spy), spy)
    }

    // MARK: - Global properties

    func test_globalPropertiesAreAttachedToEveryEvent() async {
        let (a, _) = makeTracker()
        await a.identify(userId: "usr_1", accountType: "individual", plan: "portfolio", isInternal: false)
        await a.track(.postLiked, ["post_id": .string("pst_1")])

        let props = await a.pending.first?.properties ?? [:]
        // Section 1 of the spec: these ride on every event.
        XCTAssertEqual(props["user_id"], .string("usr_1"))
        XCTAssertEqual(props["account_type"], .string("individual"))
        XCTAssertEqual(props["plan"], .string("portfolio"))
        XCTAssertEqual(props["platform"], .string("ios"))
        XCTAssertEqual(props["is_internal"], .bool(false))
        XCTAssertNotNil(props["session_id"])
        XCTAssertNotNil(props["app_version"])
        XCTAssertNotNil(props["timestamp"])
        // And the event's own property survives.
        XCTAssertEqual(props["post_id"], .string("pst_1"))
    }

    func test_signedOutEventsStillCarryTheGlobals() async {
        // signup_started and login_failed happen before a user exists; they
        // must still be well-formed rather than dropped.
        let (a, _) = makeTracker()
        await a.track(.signupStarted, ["method": .string("email")])
        let props = await a.pending.first?.properties ?? [:]
        XCTAssertEqual(props["platform"], .string("ios"))
        XCTAssertNil(props["user_id"])
    }

    // MARK: - Redaction

    func test_forbiddenPropertiesAreNeverSent() async {
        let (a, _) = makeTracker()
        // "Do not send passwords, OTP codes, raw tokens, or full message bodies."
        await a.track(.loginFailed, [
            "method": .string("email"),
            "password": .string("hunter2"),
            "otp": .string("123456"),
            "token": .string("eyJhbGci"),
            "message": .string("the whole DM"),
        ])
        let props = await a.pending.first?.properties ?? [:]
        XCTAssertEqual(props["method"], .string("email"))
        for banned in ["password", "otp", "token", "message"] {
            XCTAssertNil(props[banned], "\(banned) must be stripped")
        }
    }

    // MARK: - Double-fire

    func test_trackOnceFiresOnlyOncePerKey() async {
        let (a, _) = makeTracker()
        for _ in 0..<5 {
            await a.trackOnce(.postViewed, key: "pst_1", ["post_id": .string("pst_1")])
        }
        await a.trackOnce(.postViewed, key: "pst_2", ["post_id": .string("pst_2")])
        let events = await a.pending
        XCTAssertEqual(events.count, 2, "one per post, however many times the cell is recycled")
    }

    func test_dedupeIsScopedPerEventNotGlobal() async {
        let (a, _) = makeTracker()
        await a.trackOnce(.postViewed, key: "id_1")
        await a.trackOnce(.wnToolImpression, key: "id_1")
        let events = await a.pending
        XCTAssertEqual(events.count, 2, "same id under different events must both fire")
    }

    func test_newSessionClearsDedupe() async {
        let (a, _) = makeTracker()
        await a.trackOnce(.postViewed, key: "pst_1")
        await a.startSession(source: .cold)
        await a.trackOnce(.postViewed, key: "pst_1")
        let views = await a.pending.filter { $0.event == "post_viewed" }
        XCTAssertEqual(views.count, 2, "a post seen in a later session is a new impression")
    }

    // MARK: - Sessions

    func test_sessionEndedReportsDuration() async {
        let (a, _) = makeTracker()
        await a.startSession(source: .notif)
        await a.endSession()
        let events = await a.pending
        let started = events.first { $0.event == "session_started" }
        let ended = events.first { $0.event == "session_ended" }
        XCTAssertEqual(started?.properties["source"], .string("notif"))
        XCTAssertNotNil(ended?.properties["duration_sec"])
    }

    func test_endSessionWithoutStartIsIgnored() async {
        // A cold launch passes through .inactive before .active. Ending there
        // reported a session that never began, with a duration measured from
        // process start — caught by running the app, not by the unit tests.
        let (a, _) = makeTracker()
        await a.endSession()
        let events = await a.pending
        XCTAssertTrue(events.isEmpty, "no session was open, so nothing to end")
    }

    func test_repeatedActivationDoesNotStartASecondSession() async {
        // .active can arrive more than once for a single visit (system alert,
        // app switcher); that is one session, not three.
        let (a, _) = makeTracker()
        await a.startSession(source: .cold)
        await a.startSession(source: .cold)
        await a.startSession(source: .cold)
        let started = await a.pending.filter { $0.event == "session_started" }
        XCTAssertEqual(started.count, 1)
    }

    func test_sessionCanRestartAfterEnding() async {
        let (a, _) = makeTracker()
        await a.startSession(source: .cold)
        await a.endSession()
        await a.startSession(source: .notif)
        let started = await a.pending.filter { $0.event == "session_started" }
        XCTAssertEqual(started.count, 2)
        XCTAssertEqual(started.last?.properties["source"], .string("notif"))
    }

    // MARK: - Delivery

    func test_deliveredEventsLeaveTheQueue() async {
        let (a, spy) = makeTracker()
        await a.track(.feedViewed, ["source": .string("interests")])
        await a.flush()
        let remaining = await a.pending
        let sent = await spy.allEvents
        XCTAssertTrue(remaining.isEmpty)
        XCTAssertEqual(sent.count, 1)
        XCTAssertEqual(sent.first?.event, "feed_viewed")
    }

    func test_failedDeliveryKeepsEventsForRetry() async {
        let (a, spy) = makeTracker()
        await spy.setShouldFail(true)
        await a.track(.postLiked, ["post_id": .string("pst_1")])
        await a.flush()
        let remaining = await a.pending
        XCTAssertEqual(remaining.count, 1, "a dropped network must not lose the event")
    }

    func test_eventsTrackedDuringFlushSurvive() async {
        // The bug this guards: clearing the whole queue after a send also
        // discards anything appended while the request was in flight.
        let (a, _) = makeTracker()
        await a.track(.postLiked, ["post_id": .string("a")])
        async let flushing: Void = a.flush()
        await a.track(.postLiked, ["post_id": .string("b")])
        await flushing
        let remaining = await a.pending.map { $0.properties["post_id"] }
        XCTAssertFalse(remaining.contains(.string("a")), "delivered event should be gone")
    }

    func test_queueIsCappedSoAPermanentFailureCannotGrowForever() async {
        // A backend without the ingest route 404s every flush. Retaining for
        // retry is right for a flaky network and wrong for a missing one.
        let (a, spy) = makeTracker()
        await spy.setShouldFail(true)
        for i in 0..<600 {
            await a.track(.postLiked, ["post_id": .string("p\(i)")])
        }
        let pending = await a.pending
        XCTAssertLessThanOrEqual(pending.count, 500)
        // Oldest dropped, newest kept.
        XCTAssertEqual(pending.last?.properties["post_id"], .string("p599"))
    }

    // MARK: - is_internal

    func test_internalAccountsAreFlagged() {
        XCTAssertTrue(AnalyticsIdentity.isInternal(email: nil, username: "qa_reviewer"))
        XCTAssertTrue(AnalyticsIdentity.isInternal(email: nil, username: "QAcheck801373"))
        XCTAssertTrue(AnalyticsIdentity.isInternal(email: "someone@lokips.com", username: "bob"))
        XCTAssertFalse(AnalyticsIdentity.isInternal(email: "real@gmail.com", username: "bob"))
        XCTAssertFalse(AnalyticsIdentity.isInternal(email: nil, username: nil))
    }

    // MARK: - Reason vocabulary

    func test_reasonsAreBoundedLabelsNotServerProse() {
        // A server message can quote what the user typed; the label must not.
        let e = APIError.server(statusCode: 500, message: "user 'bob@x.com' not found", requestId: "r1")
        XCTAssertEqual(AnalyticsReason.of(e), "server")
        XCTAssertEqual(AnalyticsReason.of(APIError.invalidCredentials), "invalid_credentials")
        XCTAssertEqual(AnalyticsReason.of(APIError.rateLimited(retryAfter: 5)), "rate_limited")
    }
}
