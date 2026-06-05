import Foundation

/// One payout request. Mirrors `GET /payouts/me` row.
struct Payout: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let amount: Int                 // rupees
    var status: PayoutStatus
    let requestedAt: Int64
    var completedAt: Int64?
    var bankName: String?
    var accountLast4: String?

    enum PayoutStatus: String, Codable, Sendable {
        case processing
        case completed
        case rejected
    }
}

struct PayoutListEnvelope: Decodable {
    let payouts: [Payout]
}

struct PayoutEnvelope: Decodable {
    let payout: Payout
}

struct RequestPayoutPayload: Encodable {
    let amount: Int   // rupees, validated as 100–10_000_000 server-side
}

/// `GET /payouts/banking`. Backend stores the full account number but only
/// returns the last-4 — never serialize the full number to the client.
struct BankingDetails: Codable, Sendable {
    var holderName: String
    var accountNumber: String   // Empty for read; populated for write
    var accountLast4: String?
    var ifsc: String
    var bankName: String
    var pan: String?
    var upiId: String?
    var verified: Bool
}

struct BankingEnvelope: Decodable {
    let banking: BankingDetails?
}

struct SaveBankingPayload: Encodable {
    let holderName: String
    let accountNumber: String
    let ifsc: String
    let bankName: String
    var pan: String?
    var upiId: String?
}
