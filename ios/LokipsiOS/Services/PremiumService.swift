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

    func subscribe(to tier: SubscriptionTier) async throws {
        try await client.request(
            Endpoint(
                path: "/premium/subscribe",
                method: .POST,
                body: SubscribePayload(tier: tier)
            )
        )
    }

    func cancel() async throws {
        try await client.request(Endpoint(path: "/premium/cancel", method: .POST))
    }
}
