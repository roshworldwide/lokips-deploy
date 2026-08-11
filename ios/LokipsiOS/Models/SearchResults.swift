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
    /// FULL decorated tool cards (backend upgraded 2026-07-27, runs rows
    /// through `decorateTool`) — the results page renders the card itself,
    /// not just a name.
    var tools: [Tool]?
    var clubs: [SearchClub]?
    var jobs: [SearchJob]?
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

/// One trending hashtag row — `GET /trending/topics` → `{ topics: [{ tag, count }] }`.
struct TrendingTopic: Decodable, Identifiable, Hashable, Sendable {
    /// The hashtag WITHOUT the leading `#` (e.g. "ai").
    let tag: String
    /// Number of posts carrying the tag.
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
