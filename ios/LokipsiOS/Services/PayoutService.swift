import Foundation

struct PayoutService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func list() async throws -> [Payout] {
        let env = try await client.request(
            Endpoint(path: "/payouts/me", method: .GET),
            as: PayoutListEnvelope.self
        )
        return env.payouts
    }

    /// `POST /payouts/request`. Returns the newly-created payout row.
    /// Throws `APIError.server(400)` if the user hasn't saved banking yet.
    func request(amount: Int) async throws -> Payout {
        let env = try await client.request(
            Endpoint(
                path: "/payouts/request",
                method: .POST,
                body: RequestPayoutPayload(amount: amount)
            ),
            as: PayoutEnvelope.self
        )
        return env.payout
    }

    func banking() async throws -> BankingDetails? {
        let env = try await client.request(
            Endpoint(path: "/payouts/banking", method: .GET),
            as: BankingEnvelope.self
        )
        return env.banking
    }

    func saveBanking(_ payload: SaveBankingPayload) async throws {
        try await client.request(
            Endpoint(path: "/payouts/banking", method: .POST, body: payload)
        )
    }
}
