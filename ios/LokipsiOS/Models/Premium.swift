import Foundation

struct PremiumStatus: Codable, Sendable {
    let tier: SubscriptionTier
    let startedAt: Int64?
    let renewsAt: Int64?
}

struct SubscribePayload: Encodable {
    let tier: SubscriptionTier
    let plan: String
    let period: String
}
