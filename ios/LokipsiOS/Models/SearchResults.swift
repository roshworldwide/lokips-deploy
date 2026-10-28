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

/// A card published from the Lokips Admin panel (`curated_hero_cards`): the
/// Trending hero, the two News heroes and the three News "More stories" rows.
/// `/trending` and `/news` are **snake_case** on the wire — they mirror the
/// admin panel's contract, unlike the rest of /api/v1.
struct HeroCard: Decodable, Identifiable, Hashable, Sendable {
    let id: Int
    /// `topic_broadcast` (tap opens `hashtag`) or `external_article` (tap opens `articleURL`).
    let kind: String
    let badgeLabel: String
    /// `blue` / `dark` / `red`; anything else draws blue.
    let badgeColor: String
    let headline: String
    /// With its `#`.
    let hashtag: String?
    let articleURL: String?
    let chips: [String]
    let postCount: Int
    let ctaLabel: String

    enum CodingKeys: String, CodingKey {
        case id, kind, headline, hashtag, chips
        case badgeLabel = "badge_label"
        case badgeColor = "badge_color"
        case articleURL = "article_url"
        case postCount = "post_count"
        case ctaLabel = "cta_label"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        kind = try c.decodeIfPresent(String.self, forKey: .kind) ?? "topic_broadcast"
        badgeLabel = try c.decodeIfPresent(String.self, forKey: .badgeLabel) ?? ""
        badgeColor = try c.decodeIfPresent(String.self, forKey: .badgeColor) ?? "blue"
        headline = try c.decode(String.self, forKey: .headline)
        hashtag = try c.decodeIfPresent(String.self, forKey: .hashtag)
        articleURL = try c.decodeIfPresent(String.self, forKey: .articleURL)
        chips = try c.decodeIfPresent([String].self, forKey: .chips) ?? []
        postCount = try c.decodeIfPresent(Int.self, forKey: .postCount) ?? 0
        ctaLabel = try c.decodeIfPresent(String.self, forKey: .ctaLabel) ?? ""
    }

    var isArticle: Bool { kind == "external_article" }

    /// The article to open, only if it's http(s). The server already refuses
    /// anything else; this is the second check before a tap opens it.
    var safeArticleURL: URL? {
        guard let articleURL, let url = URL(string: articleURL),
              let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http",
              url.host?.isEmpty == false else { return nil }
        return url
    }

    /// The topic to open, without its `#`.
    var topicTag: String? {
        guard let hashtag else { return nil }
        let clean = hashtag.hasPrefix("#") ? String(hashtag.dropFirst()) : hashtag
        return clean.isEmpty ? nil : clean
    }
}

/// One "Rising in India" row. `category` is nil when it came from the older
/// `/trending/topics` fallback, which has no categories.
struct TrendingRow: Decodable, Hashable, Sendable {
    let rank: Int
    /// With its `#`.
    let hashtag: String
    let postCount: Int
    let category: String?
    /// Posts per day over the last seven days, oldest first — the row's
    /// sparkline. Empty from `/trending/topics` and from a server that
    /// doesn't send it, and an empty series draws no graph.
    var spark: [Int] = []

    enum CodingKeys: String, CodingKey {
        case rank, hashtag, category, spark
        case postCount = "post_count"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        rank = try c.decode(Int.self, forKey: .rank)
        hashtag = try c.decode(String.self, forKey: .hashtag)
        postCount = try c.decode(Int.self, forKey: .postCount)
        category = try c.decodeIfPresent(String.self, forKey: .category)
        spark = (try? c.decodeIfPresent([Int].self, forKey: .spark)).flatMap { $0 } ?? []
    }

    init(rank: Int, hashtag: String, postCount: Int, category: String?, spark: [Int] = []) {
        self.rank = rank
        self.hashtag = hashtag
        self.postCount = postCount
        self.category = category
        self.spark = spark
    }
}

/// `GET /trending` — the admin's Trending hero (or none) and the ranked hashtags.
struct SearchTrending: Decodable, Sendable {
    var hero: HeroCard?
    var list: [TrendingRow] = []

    init(hero: HeroCard?, list: [TrendingRow]) {
        self.hero = hero
        self.list = list
    }

    enum CodingKeys: String, CodingKey { case hero, list }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        hero = try c.decodeIfPresent(HeroCard.self, forKey: .hero)
        list = try c.decodeIfPresent([TrendingRow].self, forKey: .list) ?? []
    }
}

/// `GET /news` — the admin's News heroes (0–2) and feature rows (0–3), in slot order.
struct SearchNewsCards: Decodable, Sendable {
    var heroes: [HeroCard] = []
    var features: [HeroCard] = []

    enum CodingKeys: String, CodingKey { case heroes, features }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        heroes = try c.decodeIfPresent([HeroCard].self, forKey: .heroes) ?? []
        features = try c.decodeIfPresent([HeroCard].self, forKey: .features) ?? []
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
