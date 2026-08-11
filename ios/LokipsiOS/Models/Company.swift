import Foundation

/// Mirrors `decorateCompany(...)` from `backend/src/routes/companies.routes.ts`.
struct Company: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let ownerId: String
    var name: String
    var industry: String?
    var size: String?
    var country: String?
    var city: String?
    var address: String?
    var tagline: String?
    var description: String
    var website: String?
    var avatar: String?
    var banner: String?
    let createdAt: Int64
}

struct CompanyEnvelope: Decodable {
    let company: Company
}

struct CreateCompanyPayload: Encodable {
    let name: String
    var industry: String?
    var size: String?
    var country: String?
    var city: String?
    var address: String?
    var contactEmail: String?
    var tagline: String?
    var description: String = ""
    var website: String?
    var avatar: String?
    var banner: String?
}

struct UpdateCompanyPayload: Encodable {
    var name: String?
    var industry: String?
    var size: String?
    var country: String?
    var city: String?
    var address: String?
    var tagline: String?
    var description: String?
    var website: String?
    var avatar: String?
    var banner: String?
}
