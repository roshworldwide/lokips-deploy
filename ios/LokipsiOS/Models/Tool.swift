import Foundation

struct Tool: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let ownerId: String
    var name: String
    var slug: String
    var tagline: String
    var description: String
    var category: String?
    var image: String?
    var websiteUrl: String?
    var priceInr: Int
    var isPublished: Bool
    let createdAt: Int64
    var tags: [String] = []

    var publisherName: String?
    var publisherHandle: String?
    var publisherAvatar: String?

    var likes: Int
    var saves: Int
    var comments: Int = 0
    var views: Int = 0
    var collaborators: Int = 0
    var isLiked: Bool = false
    var isSaved: Bool = false

    var myCollaborationStatus: String = "none"

    enum CodingKeys: String, CodingKey {
        case id, name, slug, tagline, description, category, websiteUrl, priceInr, isPublished, createdAt
        case tags, isLiked, isSaved, myCollaborationStatus
        case publisherName, publisherHandle, publisherAvatar
        case ownerId = "sellerId"
        case image = "imageUrl"
        case likes = "likesCount"
        case saves = "savesCount"
        case comments = "commentsCount"
        case views = "viewsCount"
        case collaborators = "collaboratorsCount"
    }
}

extension Tool {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        ownerId = try c.decode(String.self, forKey: .ownerId)
        name = try c.decode(String.self, forKey: .name)
        slug = try c.decode(String.self, forKey: .slug)
        tagline = try c.decodeIfPresent(String.self, forKey: .tagline) ?? ""
        description = try c.decodeIfPresent(String.self, forKey: .description) ?? ""
        category = try c.decodeIfPresent(String.self, forKey: .category)
        image = try c.decodeIfPresent(String.self, forKey: .image)
        websiteUrl = try c.decodeIfPresent(String.self, forKey: .websiteUrl)
        priceInr = try c.decodeIfPresent(Int.self, forKey: .priceInr) ?? 0
        isPublished = try c.decodeIfPresent(Bool.self, forKey: .isPublished) ?? false
        createdAt = try c.decodeIfPresent(Int64.self, forKey: .createdAt) ?? 0
        tags = try c.decodeIfPresent([String].self, forKey: .tags) ?? []
        publisherName = try c.decodeIfPresent(String.self, forKey: .publisherName)
        publisherHandle = try c.decodeIfPresent(String.self, forKey: .publisherHandle)
        publisherAvatar = try c.decodeIfPresent(String.self, forKey: .publisherAvatar)
        likes = try c.decodeIfPresent(Int.self, forKey: .likes) ?? 0
        saves = try c.decodeIfPresent(Int.self, forKey: .saves) ?? 0
        comments = try c.decodeIfPresent(Int.self, forKey: .comments) ?? 0
        views = try c.decodeIfPresent(Int.self, forKey: .views) ?? 0
        collaborators = try c.decodeIfPresent(Int.self, forKey: .collaborators) ?? 0
        isLiked = try c.decodeIfPresent(Bool.self, forKey: .isLiked) ?? false
        isSaved = try c.decodeIfPresent(Bool.self, forKey: .isSaved) ?? false
        myCollaborationStatus = try c.decodeIfPresent(String.self, forKey: .myCollaborationStatus) ?? "none"
    }
}

struct SearchAnswer: Codable, Hashable, Sendable {
    var title: String?
    let content: String
}

struct GuidanceStep: Codable, Hashable, Sendable {
    var title: String = ""
    var body: String = ""
    var phase: String? = nil
    var category: String? = nil

    enum CodingKeys: String, CodingKey { case title, body, phase, category }

    init(title: String = "", body: String = "", phase: String? = nil, category: String? = nil) {
        self.title = title
        self.body = body
        self.phase = phase
        self.category = category
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        body = try c.decodeIfPresent(String.self, forKey: .body) ?? ""
        phase = try c.decodeIfPresent(String.self, forKey: .phase)
        category = try c.decodeIfPresent(String.self, forKey: .category)
    }
}

struct InsightSection: Codable, Hashable, Sendable {
    let category: String
    var toolIds: [String] = []

    enum CodingKeys: String, CodingKey { case category, toolIds }

    init(category: String, toolIds: [String] = []) {
        self.category = category
        self.toolIds = toolIds
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        category = try c.decode(String.self, forKey: .category)
        toolIds = try c.decodeIfPresent([String].self, forKey: .toolIds) ?? []
    }
}

struct AiInsightMeta: Codable, Hashable, Sendable {
    let insight: String
    var guidance: [GuidanceStep] = []
    var recommendedTools: [String] = []
    var sections: [InsightSection] = []

    enum CodingKeys: String, CodingKey { case insight, guidance, recommendedTools, sections }

    init(insight: String, guidance: [GuidanceStep] = [], recommendedTools: [String] = [], sections: [InsightSection] = []) {
        self.insight = insight
        self.guidance = guidance
        self.recommendedTools = recommendedTools
        self.sections = sections
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        insight = try c.decode(String.self, forKey: .insight)
        guidance = try c.decodeIfPresent([GuidanceStep].self, forKey: .guidance) ?? []
        recommendedTools = try c.decodeIfPresent([String].self, forKey: .recommendedTools) ?? []
        sections = try c.decodeIfPresent([InsightSection].self, forKey: .sections) ?? []
    }
}

struct ToolSearchMeta: Codable, Hashable, Sendable {
    var correctedQuery: String?
    var answer: SearchAnswer?
    var aiInsight: AiInsightMeta?
}

struct ToolListEnvelope: Decodable {
    let tools: [Tool]
    var nextCursor: String?
    var searchMeta: ToolSearchMeta?

    enum CodingKeys: String, CodingKey { case tools, nextCursor, searchMeta }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        tools = try c.decode([Tool].self, forKey: .tools)
        nextCursor = try c.decodeIfPresent(String.self, forKey: .nextCursor)
        searchMeta = try c.decodeIfPresent(ToolSearchMeta.self, forKey: .searchMeta)
    }
}

struct ToolEnvelope: Decodable {
    let tool: Tool
}

struct CreateToolPayload: Encodable {
    let name: String
    var tagline: String = ""
    var description: String = ""
    var category: String?
    var image: String?
    var websiteUrl: String?
    var priceInr: Int = 0
    var isPublished: Bool = false
    var tags: [String] = []
}

struct UpdateToolPayload: Encodable {
    var name: String?
    var tagline: String?
    var description: String?
    var category: String?
    var image: String?
    var websiteUrl: String?
    var priceInr: Int?
    var isPublished: Bool?
    var tags: [String]?
}

struct ToolComment: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let content: String
    let createdAt: Int64
    let author: UserStub
}

struct ToolCommentListEnvelope: Decodable {
    let comments: [ToolComment]
}

struct CollabRequestResponse: Decodable {
    let requestId: String
    var alreadyRequested: Bool?
}

struct ToolCollaboratorPublic: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let username: String
    var avatar: String?
    var acceptedAt: Int64 = 0

    enum CodingKeys: String, CodingKey { case id, name, username, avatar, acceptedAt }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        username = try c.decode(String.self, forKey: .username)
        avatar = try c.decodeIfPresent(String.self, forKey: .avatar)
        acceptedAt = try c.decodeIfPresent(Int64.self, forKey: .acceptedAt) ?? 0
    }
}

struct ToolCollaboratorsEnvelope: Decodable {
    var collaborators: [ToolCollaboratorPublic] = []

    enum CodingKeys: String, CodingKey { case collaborators }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        collaborators = try c.decodeIfPresent([ToolCollaboratorPublic].self, forKey: .collaborators) ?? []
    }
}

struct ToolViewResponse: Decodable {
    var ok: Bool = true
    var viewsCount: Int = 0

    enum CodingKeys: String, CodingKey { case ok, viewsCount }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        viewsCount = try c.decodeIfPresent(Int.self, forKey: .viewsCount) ?? 0
    }
}
