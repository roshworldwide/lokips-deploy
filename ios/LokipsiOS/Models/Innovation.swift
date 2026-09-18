import Foundation

struct InnovationIdea: Decodable, Identifiable, Hashable, Sendable {
    let id: String
    let userId: String
    var authorName: String
    var authorHandle: String
    var authorAvatar: String?

    var title: String
    var body: String
    var tags: [String]
    let createdAt: Int64

    var isSaved: Bool

    private enum CodingKeys: String, CodingKey {
        case id, title, body, tags, createdAt, isSaved, author
    }
    private struct Author: Decodable {
        let id: String
        let name: String
        let username: String
        let avatar: String?
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        title = try c.decode(String.self, forKey: .title)
        body = try c.decode(String.self, forKey: .body)
        tags = try c.decode([String].self, forKey: .tags)
        createdAt = try c.decode(Int64.self, forKey: .createdAt)
        isSaved = try c.decodeIfPresent(Bool.self, forKey: .isSaved) ?? false
        let author = try c.decodeIfPresent(Author.self, forKey: .author)
        userId = author?.id ?? ""
        authorName = author?.name ?? "Unknown"
        authorHandle = author?.username ?? ""
        authorAvatar = author?.avatar
    }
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
