import Foundation

struct SearchResults: Decodable, Sendable {
    var users: [User]?
    var posts: [Post]?
    var hashtag: String?
    var hashtagPosts: [Post]?
    var tools: [Tool]?
    var clubs: [SearchClub]?
}

struct SearchClub: Decodable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let slug: String?
    var description: String?
    var category: String?
    var avatarUrl: String?

    enum CodingKeys: String, CodingKey {
        case id, name, slug, description, category
        case avatarUrl = "avatar_url"
    }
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
    case clubs

    var label: String {
        switch self {
        case .all:      return "All"
        case .people:   return "People"
        case .posts:    return "Posts"
        case .hashtags: return "Tags"
        case .tools:    return "Tools"
        case .clubs:    return "Clubs"
        }
    }
}
