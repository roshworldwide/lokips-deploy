import Foundation

/// Mirrors `decorateCampaign(...)` from `backend/src/routes/ads.routes.ts`.
struct AdCampaign: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let userId: String
    var type: AdCampaignType
    var subType: String?
    var contentId: String?
    var amount: Int        // Budget in paisa.
    var durationDays: Int
    var goal: AdGoal?
    var websiteUrl: String?
    var status: AdStatus
    var billing: Billing?
    let createdAt: Int64

    struct Billing: Codable, Hashable, Sendable {
        var name: String?
        var email: String?
        var gst: String?
    }

    // The ads decorate() serializer sends `ownerId`, not `userId`.
    enum CodingKeys: String, CodingKey {
        case id, type, subType, contentId, amount, durationDays, goal, websiteUrl, status, billing, createdAt
        case userId = "ownerId"
    }
}

struct AdCampaignListEnvelope: Decodable {
    let campaigns: [AdCampaign]
}

struct AdCampaignEnvelope: Decodable {
    let campaign: AdCampaign
}

struct CreateAdCampaignPayload: Encodable {
    let type: AdCampaignType
    var subType: String?
    var contentId: String?
    let amount: Int
    let durationDays: Int
    var goal: AdGoal?
    var websiteUrl: String?
    var billing: AdCampaign.Billing?
    var status: AdStatus = .active
}

struct UpdateAdCampaignPayload: Encodable {
    var amount: Int?
    var durationDays: Int?
    var websiteUrl: String?
    var status: AdStatus?
}

/// `GET /ads/campaigns/:id/summary` — analytics roll-up.
struct AdCampaignSummary: Decodable, Sendable {
    let impressions: Int
    let clicks: Int
    let ctr: Double   // 0...1
}
