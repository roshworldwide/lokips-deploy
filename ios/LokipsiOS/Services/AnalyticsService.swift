import Foundation

struct AnalyticsService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func dashboard() async throws -> AnalyticsDashboard {
        try await client.request(
            Endpoint(path: "/analytics/dashboard", method: .GET),
            as: AnalyticsDashboard.self
        )
    }

    func revenue() async throws -> RevenueSummary {
        try await client.request(
            Endpoint(path: "/analytics/revenue", method: .GET),
            as: RevenueSummary.self
        )
    }
}
