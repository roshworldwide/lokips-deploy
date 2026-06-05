import Foundation

struct SupportService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    @discardableResult
    func fileTicket(_ payload: CreateSupportTicketPayload) async throws -> String {
        struct R: Decodable { let id: String }
        let r = try await client.request(
            Endpoint(path: "/support/tickets", method: .POST, body: payload, requiresAuth: false),
            as: R.self
        )
        return r.id
    }

    /// GET /support/tickets/me — viewer's tickets, newest first.
    func myTickets() async throws -> [SupportTicket] {
        let env = try await client.request(
            Endpoint(path: "/support/tickets/me", method: .GET),
            as: SupportTicketListEnvelope.self
        )
        return env.tickets
    }

    func requestCallback(_ payload: RequestCallbackPayload) async throws {
        try await client.request(
            Endpoint(path: "/support/callback", method: .POST, body: payload, requiresAuth: false)
        )
    }
}
