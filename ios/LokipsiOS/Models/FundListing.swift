import Foundation

/// A funding listing in the Finance Office marketplace (web `FinanceOffice.tsx`).
/// Backend `decorateFund` returns camelCase, so plain key matching.
struct FundListing: Identifiable, Codable, Hashable, Sendable {
    let id: String
    var companyName: String
    var tagline: String?
    var description: String
    var fundingType: String
    var fundingStage: String?
    var fundingAmount: String
    var businessStage: String
    var industry: String?
    var revenue: String?
    var ebitda: String?
    var valuation: String?
    var numberOfDirectors: String?
    var teamSize: String?
    var foundedYear: String?
    var website: String?
    var pitchDeck: String?
    var address: String?
    var contactEmail: String?
    var contactPhone: String?
    var tags: [String]
    var views: Int
    var status: String
    var createdAt: Int64
    var publisherId: String
    var publisherName: String?
    var publisherHandle: String?
    var publisherAvatar: String?
    var interestedCount: Int
    var isInterested: Bool
}

struct FundListingEnvelope: Decodable { let listing: FundListing }
struct FundListingsEnvelope: Decodable { let listings: [FundListing] }

/// Create-listing request body (POST /funding).
struct CreateFundingPayload: Encodable {
    var companyName: String
    var tagline: String?
    var description: String
    var fundingType: String
    var fundingStage: String?
    var fundingAmount: String
    var businessStage: String
    var industry: String?
    var revenue: String?
    var ebitda: String?
    var valuation: String?
    var numberOfDirectors: String?
    var teamSize: String?
    var foundedYear: String?
    var website: String?
    var pitchDeck: String?
    var address: String?
    var contactEmail: String?
    var contactPhone: String?
    var tags: [String]
}
