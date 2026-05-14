import Foundation

/// Mirrors `decorateIdea(...)` from `backend/src/routes/innovation.routes.ts`.
struct InnovationIdea: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let userId: String
    var authorName: String
    var authorHandle: String
    var authorAvatar: String?

    var title: String
    var body: String
    var tags: [String]
    let createdAt: Int64

    /// Viewer-aware: whether the signed-in user has saved this idea.
    var isSaved: Bool
}

struct InnovationIdeaListEnvelope: Decodable {
    let ideas: [InnovationIdea]
}

struct InnovationIdeaEnvelope: Decodable {
    let idea: InnovationIdea
}

struct CreateInnovationIdeaPayload: Encodable {
    let title: String
    var body: String = ""
    var tags: [String] = []
}

struct ToggleSavedResponse: Decodable {
    let isSaved: Bool
}
