import Foundation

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

    var activityLevel: String?
    var isVerified: Bool = false
    var adminIds: [String] = []

    var isMember: Bool?
    var memberRole: ClubRole?
    var memberStatus: ClubMemberStatus?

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

struct ClubMember: Codable, Identifiable, Hashable, Sendable {
    let user: UserStub
    let role: ClubRole
    let status: ClubMemberStatus
    let joinedAt: Int64

    var id: String { user.id }
}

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

struct JoinClubResponse: Decodable {
    let status: ClubMemberStatus
}
