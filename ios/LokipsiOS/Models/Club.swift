import Foundation

/// Mirrors `decorateClub(row, …)` output from `backend/src/routes/clubs.routes.ts`.
/// The membership-aware fields (`isMember`, `memberRole`, `memberStatus`)
/// are populated by the backend when the requester is authenticated.
struct Club: Codable, Identifiable, Hashable, Sendable {
    let id: String
    var name: String
    var slug: String
    var description: String
    var category: String?
    var isPrivate: Bool
    var requiresApproval: Bool
    var avatar: String?
    var banner: String?
    var ownerId: String
    var memberCount: Int
    var createdAt: Int64
    var tags: [String]

    // Viewer state — nil when unauthenticated.
    var isMember: Bool?
    var memberRole: ClubRole?
    var memberStatus: ClubMemberStatus?

    // decorateClub sends `isJoined` (not isMember). memberRole isn't sent
    // (decodeIfPresent → nil); the rest match by name.
    enum CodingKeys: String, CodingKey {
        case id, name, slug, description, category, isPrivate, requiresApproval
        case avatar, banner, ownerId, memberCount, createdAt, tags
        case isMember = "isJoined"
        case memberRole, memberStatus
    }
}

struct ClubListEnvelope: Decodable {
    let clubs: [Club]
}

struct ClubEnvelope: Decodable {
    let club: Club
}

struct CreateClubPayload: Encodable {
    let name: String
    var description: String = ""
    var category: String?
    var isPrivate: Bool = false
    var requiresApproval: Bool = false
    var avatar: String?
    var banner: String?
    var tags: [String] = []
}

struct UpdateClubPayload: Encodable {
    var name: String?
    var description: String?
    var category: String?
    var isPrivate: Bool?
    var requiresApproval: Bool?
    var avatar: String?
    var banner: String?
    var tags: [String]?
}

/// Wraps a member row returned by `/clubs/:id/members`.
struct ClubMember: Codable, Identifiable, Hashable, Sendable {
    let user: UserStub
    let role: ClubRole
    let status: ClubMemberStatus
    let joinedAt: Int64

    /// Conform to Identifiable via the nested user.
    var id: String { user.id }
}

struct ClubMemberListEnvelope: Decodable {
    let members: [ClubMember]
}

/// Response from POST /clubs/:id/join.
struct JoinClubResponse: Decodable {
    let status: ClubMemberStatus  // 'active' on open clubs, 'pending' on requires-approval
}
