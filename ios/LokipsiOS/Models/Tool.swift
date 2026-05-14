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
    var tags: [String]

    // Viewer-aware counts + state
    var likes: Int
    var saves: Int
    var isLiked: Bool
    var isSaved: Bool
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
