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
                // Attach the token WHEN THERE IS ONE. `requiresAuth` reads as
                // "refuse without it", but HTTPClient only means "send it if
                // `tokenStore` has one", and the route is `optionalUser`, so a
                // signed-out send still goes through — signup_started and
                // login_failed keep working.
                //
                // It was false, so the server could never attribute an event
                // to anyone: 18 `session_started` rows arrived from real
                // handsets with user_id NULL. Daily, weekly and monthly active
                // users are COUNT(DISTINCT user_id), so iOS read zero even
                // once the events were landing.
                requiresAuth: true
            )
        )
    }
}
