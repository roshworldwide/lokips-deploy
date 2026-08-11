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

    // Discovery metadata from decorateClub.
    var activityLevel: String?
    var isVerified: Bool = false
    var adminIds: [String] = []

    // Viewer state — nil when unauthenticated.
    var isMember: Bool?
    var memberRole: ClubRole?
    var memberStatus: ClubMemberStatus?

    // decorateClub sends `isJoined` (not isMember). memberRole isn't sent
    // (decodeIfPresent → nil); the rest match by name.
    enum CodingKeys: String, CodingKey {
        case id, name, slug, description, category, isPrivate, requiresApproval
        case avatar, banner, ownerId, memberCount, createdAt, tags
        case activityLevel, isVerified, adminIds
        case isMember = "isJoined"
        case memberRole, memberStatus
    }
}

extension Club {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        slug = try c.decode(String.self, forKey: .slug)
        description = try c.decodeIfPresent(String.self, forKey: .description) ?? ""
        category = try c.decodeIfPresent(String.self, forKey: .category)
        isPrivate = try c.decodeIfPresent(Bool.self, forKey: .isPrivate) ?? false
        requiresApproval = try c.decodeIfPresent(Bool.self, forKey: .requiresApproval) ?? false
        avatar = try c.decodeIfPresent(String.self, forKey: .avatar)
        banner = try c.decodeIfPresent(String.self, forKey: .banner)
        ownerId = try c.decode(String.self, forKey: .ownerId)
        memberCount = try c.decodeIfPresent(Int.self, forKey: .memberCount) ?? 0
        createdAt = try c.decodeIfPresent(Int64.self, forKey: .createdAt) ?? 0
        tags = try c.decodeIfPresent([String].self, forKey: .tags) ?? []
        activityLevel = try c.decodeIfPresent(String.self, forKey: .activityLevel)
        isVerified = try c.decodeIfPresent(Bool.self, forKey: .isVerified) ?? false
        adminIds = try c.decodeIfPresent([String].self, forKey: .adminIds) ?? []
        isMember = try c.decodeIfPresent(Bool.self, forKey: .isMember)
        memberRole = try c.decodeIfPresent(ClubRole.self, forKey: .memberRole)
        memberStatus = try c.decodeIfPresent(ClubMemberStatus.self, forKey: .memberStatus)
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

/// `GET /clubs/:id/members` → `{ members, pending? }`. `members` contains
/// ONLY active members (server-filtered); `pending` is present only when the
/// viewer is the club owner/admin and holds the outstanding join requests.
struct ClubMemberListEnvelope: Decodable {
    let members: [ClubMember]
    var pending: [ClubMember]?

    enum CodingKeys: String, CodingKey { case members, pending }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        members = try c.decode([ClubMember].self, forKey: .members)
        pending = try c.decodeIfPresent([ClubMember].self, forKey: .pending)
    }
}

/// Response from POST /clubs/:id/join.
struct JoinClubResponse: Decodable {
    let status: ClubMemberStatus  // 'active' on open clubs, 'pending' on requires-approval
}
