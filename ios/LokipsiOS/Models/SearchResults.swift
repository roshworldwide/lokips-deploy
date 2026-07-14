import Foundation

/// Mirrors `GET /search` response. Every field is optional because the
/// response shape varies with the `type` query param.
struct SearchResults: Decodable, Sendable {
    var users: [User]?
    var posts: [Post]?
    /// Echoes the queried hashtag (server prepends `#` and lowercases) when
    /// the query starts with `#`. Used to render the "Trending: #xyz" header.
    var hashtag: String?
    var hashtagPosts: [Post]?
    var tools: [SearchTool]?
    var clubs: [SearchClub]?
    var jobs: [SearchJob]?
}

/// Tool result shape returned by /search — slimmer than the full Tool model.
/// Real `Tool` shipped in P6.
struct SearchTool: Decodable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let slug: String?
    var tagline: String?
    var category: String?
    var imageUrl: String?
    var priceInr: Int?

    // /search returns raw tool rows (snake_case), not decorateTool output.
    enum CodingKeys: String, CodingKey {
        case id, name, slug, tagline, category
        case imageUrl = "image_url"
        case priceInr = "price_inr"
    }
}

struct SearchClub: Decodable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let slug: String?
    var description: String?
    var category: String?
    var avatarUrl: String?

    // /search returns raw club rows (snake_case).
    enum CodingKeys: String, CodingKey {
        case id, name, slug, description, category
        case avatarUrl = "avatar_url"
    }
}

struct SearchJob: Decodable, Identifiable, Hashable, Sendable {
    let id: String
    let title: String
    var company: String?
    var location: String?
    var mode: String?
    var type: String?
}

/// What kind of search the user is performing. Mirrors backend `type` enum.
enum SearchScope: String, CaseIterable, Sendable {
    case all
    case people = "users"   // backend uses "users"; UI labels it "People"
    case posts
    case hashtags
    case tools
    case clubs
    case jobs

    var label: String {
        switch self {
        case .all:      return "All"
        case .people:   return "People"
        case .posts:    return "Posts"
        case .hashtags: return "Tags"
        case .tools:    return "Tools"
        case .clubs:    return "Clubs"
        case .jobs:     return "Jobs"
        }
    }
}
