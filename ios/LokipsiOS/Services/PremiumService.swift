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

    /// Apple In-App Purchase redemption: forwards a StoreKit 2 signed
    /// transaction (the `VerificationResult.jwsRepresentation`, already
    /// cryptographically verified on device) so the tier exists server-side —
    /// surviving reinstalls and applying on web/Android too.
    ///
    /// The backend answers 409 when the Apple subscription is already linked
    /// to a DIFFERENT Lokips account (`APIError.conflict` carries the server
    /// message); restoring on the same account is idempotent.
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

/// Body for `POST /premium/apple`.
struct AppleTransactionPayload: Encodable {
    let signedTransaction: String
}

/// Response of `POST /premium/apple`.
struct AppleRedemptionResponse: Decodable, Sendable {
    let ok: Bool
    let tier: SubscriptionTier
    /// "monthly" | "yearly".
    let period: String
    /// Unix ms — Apple's `expiresDate` for the current period.
    let renewsAt: Int64?
}
