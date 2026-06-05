import Foundation

/// Mirrors `support_tickets` row + GET /support/tickets/me response.
struct SupportTicket: Codable, Identifiable, Hashable, Sendable {
    let id: String
    var type: SupportTicketType
    var subject: String
    var message: String
    var status: String   // open / in-progress / resolved / closed — server is free-form
    let createdAt: Int64
}

struct SupportTicketListEnvelope: Decodable {
    let tickets: [SupportTicket]
}

struct CreateSupportTicketPayload: Encodable {
    let type: SupportTicketType
    let subject: String
    let message: String
}

struct RequestCallbackPayload: Encodable {
    let name: String
    let phone: String
    var note: String = ""
}
