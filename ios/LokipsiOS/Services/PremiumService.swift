import Foundation

struct PremiumService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func status() async throws -> PremiumStatus {
        try await client.request(
            Endpoint(path: "/premium/me", method: .GET),
            as: PremiumStatus.self
        )
    }

    /// Creates the subscription order. In dev it comes back already `paid`;
    /// in prod the caller drives the returned order through `PaymentsService`.
    func subscribe(to tier: SubscriptionTier,
                   plan: String = "individual",
                   period: String = "monthly") async throws -> OrderResponse {
        try await client.request(
            Endpoint(
                path: "/premium/subscribe",
                method: .POST,
                body: SubscribePayload(tier: tier, plan: plan, period: period)
            ),
            as: OrderResponse.self
        )
    }

    func cancel() async throws {
        try await client.request(Endpoint(path: "/premium/cancel", method: .POST))
    }
}
