import Foundation

/// Finance Office funding listings (backend `funding.routes.ts`, base `/funding`).
struct FundingService {
    let client: HTTPClient
    init(client: HTTPClient = .shared) { self.client = client }

    func listings(publisherId: String? = nil, fundingType: String? = nil) async throws -> [FundListing] {
        var items: [URLQueryItem] = []
        if let publisherId { items.append(.init(name: "publisherId", value: publisherId)) }
        if let fundingType { items.append(.init(name: "fundingType", value: fundingType)) }
        let env = try await client.request(
            Endpoint(path: "/funding", method: .GET, query: items),
            as: FundListingsEnvelope.self
        )
        return env.listings
    }

    func listing(_ id: String) async throws -> FundListing {
        try await client.request(Endpoint(path: "/funding/\(id)", method: .GET), as: FundListingEnvelope.self).listing
    }

    func create(_ payload: CreateFundingPayload) async throws -> FundListing {
        try await client.request(
            Endpoint(path: "/funding", method: .POST, body: payload),
            as: FundListingEnvelope.self
        ).listing
    }

    func delete(_ id: String) async throws {
        try await client.request(Endpoint(path: "/funding/\(id)", method: .DELETE))
    }

    /// Mark interest → backend records the viewer + (web) surfaces the founder's contact.
    func markInterest(_ id: String) async throws {
        try await client.request(Endpoint(path: "/funding/\(id)/interest", method: .POST))
    }
}
