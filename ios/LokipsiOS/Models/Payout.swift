import Foundation

struct Payout: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let amount: Int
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
    let amount: Int
}

struct BankingDetails: Codable, Sendable {
    var holderName: String
    var accountNumber: String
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
