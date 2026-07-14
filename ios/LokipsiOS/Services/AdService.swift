import Foundation

struct AdService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// GET /ads/campaigns — user's campaigns only (server filters by JWT).
    func myCampaigns() async throws -> [AdCampaign] {
        let env = try await client.request(
            Endpoint(path: "/ads/campaigns", method: .GET),
            as: AdCampaignListEnvelope.self
        )
        return env.campaigns
    }

    func create(_ payload: CreateAdCampaignPayload) async throws -> AdCampaign {
        let env = try await client.request(
            Endpoint(path: "/ads/campaigns", method: .POST, body: payload),
            as: AdCampaignEnvelope.self
        )
        return env.campaign
    }

    func update(_ id: String, _ payload: UpdateAdCampaignPayload) async throws -> AdCampaign {
        let env = try await client.request(
            Endpoint(path: "/ads/campaigns/\(id)", method: .PATCH, body: payload),
            as: AdCampaignEnvelope.self
        )
        return env.campaign
    }

    /// GET /ads/campaigns/:id/summary — impressions + clicks + CTR.
    func summary(for id: String) async throws -> AdCampaignSummary {
        try await client.request(
            Endpoint(path: "/ads/campaigns/\(id)/summary", method: .GET),
            as: AdCampaignSummary.self
        )
    }

    // POST /ads/events is server-to-server for analytics tracking — not used
    // directly by the iOS UI (in-app impressions go through /posts/:id/impression).
}
