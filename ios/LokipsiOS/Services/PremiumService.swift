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

    func redeemAppleTransaction(_ signedTransaction: String) async throws -> AppleRedemptionResponse {
        try await client.request(
            Endpoint(
                path: "/premium/apple",
                method: .POST,
                body: AppleTransactionPayload(signedTransaction: signedTransaction)
            ),
            as: AppleRedemptionResponse.self
        )
    }
}

struct AppleTransactionPayload: Encodable {
    let signedTransaction: String
}

struct AppleRedemptionResponse: Decodable, Sendable {
    let ok: Bool
    let tier: SubscriptionTier
    let period: String
    let renewsAt: Int64?
}
