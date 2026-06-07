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
    var isLiked: Bool = false
    var isSaved: Bool = false

    // decorateTool's JSON keys differ from these property names
    // (sellerId/imageUrl/likesCount/savesCount/commentsCount). tags/isLiked/isSaved
    // ARE sent and decode by name; their defaults above are just a fallback if absent.
    enum CodingKeys: String, CodingKey {
        case id, name, slug, tagline, description, category, websiteUrl, priceInr, isPublished, createdAt
        case tags, isLiked, isSaved
        case publisherName, publisherHandle, publisherAvatar
        case ownerId = "sellerId"
        case image = "imageUrl"
        case likes = "likesCount"
        case saves = "savesCount"
        case comments = "commentsCount"
    }
}

struct ToolListEnvelope: Decodable {
    let tools: [Tool]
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

/// `POST /tools/:id/collaborate` returns `{ requestId }`.
struct CollabRequestResponse: Decodable {
    let requestId: String
}
