import Foundation

struct SearchResults: Decodable, Sendable {
    var users: [User]?
    var posts: [Post]?
    var hashtag: String?
    var hashtagPosts: [Post]?
    var tools: [Tool]?
    /// Video posts whose caption has the query as a keyword or #hashtag.
    var clips: [Post]?
}

struct TrendingTopic: Decodable, Identifiable, Hashable, Sendable {
    let tag: String
    let count: Int

    var id: String { tag }
}

struct TrendingTopicsResponse: Decodable {
    var topics: [TrendingTopic] = []

    enum CodingKeys: String, CodingKey { case topics }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        topics = try c.decodeIfPresent([TrendingTopic].self, forKey: .topics) ?? []
    }
}

enum SearchScope: String, CaseIterable, Sendable {
    case all
    case people = "users"
    case posts
    case hashtags
    case tools
    case clips

    var label: String {
        switch self {
        case .all:      return "All"
        case .people:   return "People"
        case .posts:    return "Posts"
        case .hashtags: return "Tags"
        case .tools:    return "Tools"
        case .clips:    return "Clips"
        }
    }
}
