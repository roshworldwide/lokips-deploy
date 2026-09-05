import Foundation

/// Ships batched product events to `POST /analytics/events`.
///
/// Separate from `AnalyticsService`, which serves the creator revenue
/// dashboard — same word, unrelated feature. Named "ingest" to keep the two
/// apart at every call site.
/// Seam for tests: the tracker depends on this, not on `HTTPClient`, so a
/// test can assert on exactly what would have gone over the wire.
protocol AnalyticsTransport: Sendable {
    func send(_ events: [AnalyticsEnvelope]) async throws
}

struct AnalyticsIngestService: AnalyticsTransport {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func send(_ events: [AnalyticsEnvelope]) async throws {
        struct Body: Encodable { let events: [AnalyticsEnvelope] }
        try await client.request(
            Endpoint(
                path: "/analytics/events",
                method: .POST,
                body: Body(events: events),
                // Signed-out events still matter — signup_started and
                // login_failed both happen before a token exists.
                requiresAuth: false
            )
        )
    }
}
