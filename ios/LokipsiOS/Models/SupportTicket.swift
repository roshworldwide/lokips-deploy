import Foundation

struct SupportTicket: Codable, Identifiable, Hashable, Sendable {
    let id: String
    var type: SupportTicketType
    var subject: String
    var message: String
    var status: String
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
