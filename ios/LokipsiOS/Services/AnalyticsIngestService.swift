import Foundation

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
                requiresAuth: false
            )
        )
    }
}
