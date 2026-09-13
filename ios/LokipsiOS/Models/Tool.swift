import Foundation

/// Mirrors `decorateTool(row, …)` from `backend/src/routes/tools.routes.ts`.
/// Tools are the "Services" surface in the web app — name historical, the
/// data model is shared.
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
    var tags: [String] = []          // decorateTool doesn't send tags → default

    // Publisher (seller) info — shown in the Web Network card header.
    var publisherName: String?
    var publisherHandle: String?
    var publisherAvatar: String?

    // Viewer-aware counts + state. decorateTool sends likesCount/savesCount but
    // not the viewer's like/save state, so those default to false.
    var likes: Int
    var saves: Int
    var comments: Int = 0
    /// Real, server-counted views (migration 024) — was always 0 before.
    var views: Int = 0
    /// Accepted collaborators count (backend `collaboratorsCount`).
    var collaborators: Int = 0
    var isLiked: Bool = false
    var isSaved: Bool = false

    /// The viewer's own collaboration-request state on this tool:
    /// "none" | "pending" | "accepted" | "rejected".
    var myCollaborationStatus: String = "none"

    // decorateTool's JSON keys differ from these property names
    // (sellerId/imageUrl/likesCount/savesCount/commentsCount/viewsCount/
    // collaboratorsCount). tags/isLiked/isSaved ARE sent and decode by name;
    // their defaults above are just a fallback if absent.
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
    /// Tolerant decode — every field decorateTool may omit (or added later)
    /// falls back to its default.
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

// MARK: - AI search meta

/// LLM-written search answer from the backend; nil when the LLM layer is off.
struct SearchAnswer: Codable, Hashable, Sendable {
    var title: String?
    let content: String
}

/// One step of the AI Guidance block.
///
/// `phase` and `category` are only set by a media analysis (spec: "Start
/// here / Next steps / Go deeper", and steps that name a tool category);
/// a text search's steps leave them nil and render as before.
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

/// A category group inside AI-planned search results.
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

/// Category-aware structured insight: the query was classified (single tool
/// category vs a multi-category workflow), real tools were fetched per
/// category, and the model wrote an AI Insight + step-by-step Guidance.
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
    /// Set when the backend spell-corrected the query ("showing results for…").
    var correctedQuery: String?
    /// LLM-generated answer for the query (supersedes the local template).
    var answer: SearchAnswer?
    /// Structured category-aware insight (supersedes `answer` when present).
    var aiInsight: AiInsightMeta?
}

struct ToolListEnvelope: Decodable {
    let tools: [Tool]
    /// Opaque keyset cursor for the next page; nil when there are no more
    /// (search-path responses always send null).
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

// MARK: - Comments

struct ToolComment: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let content: String
    let createdAt: Int64
    let author: UserStub
}

struct ToolCommentListEnvelope: Decodable {
    let comments: [ToolComment]
}

// MARK: - Collaboration requests

/// `POST /tools/:id/collaborate` returns `{ requestId }` — idempotent: a
/// repeat request returns 200 `{ requestId, alreadyRequested: true }`.
struct CollabRequestResponse: Decodable {
    let requestId: String
    var alreadyRequested: Bool?
}

/// A publicly-listed accepted collaborator (`GET /tools/:id/collaborators`).
/// Distinct from `ToolCollaborator`, which is the owner's request-centric view.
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

/// `POST /tools/:id/view` → the tool's fresh view count.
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
