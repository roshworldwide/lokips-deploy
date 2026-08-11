import Foundation

/// Mirrors `GET /premium/me`. Subscription is mock — no real payment.
struct PremiumStatus: Codable, Sendable {
    let tier: SubscriptionTier
    let startedAt: Int64?
    let renewsAt: Int64?
}

/// Body for `POST /premium/subscribe`. `free` isn't a valid value — to
/// cancel, hit `POST /premium/cancel`.
struct SubscribePayload: Encodable {
    let tier: SubscriptionTier
    /// "individual" | "group" — mirrors Android `SubscribePayload.plan`.
    let plan: String
    /// "monthly" | "yearly" — mirrors Android `SubscribePayload.period`.
    let period: String
}
