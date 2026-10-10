import Foundation

struct SearchService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func search(_ query: String, scope: SearchScope = .all, limit: Int = 20) async throws -> SearchResults {
        let q = query.trimmingCharacters(in: .whitespaces)
        let isHashtag = q.hasPrefix("#")
        // Clips match a #tag or the bare word alike, so they keep their scope.
        let effectiveScope: SearchScope = isHashtag && scope != .clips ? .hashtags : scope
        // A #tag query goes with its #s: the server reads every #tag in it
        // ("#Delhi #JantarMantar", a curated card's topic). Dropping the first
        // # left that tag out (every server reads a leading # too).
        let effectiveQuery = q

        return try await client.request(
            Endpoint(
                path: "/search",
                method: .GET,
                query: [
                    .init(name: "q", value: effectiveQuery),
                    .init(name: "type", value: effectiveScope.rawValue),
                    .init(name: "limit", value: String(limit)),
                ],
                requiresAuth: false
            ),
            as: SearchResults.self
        )
    }

    func trendingTopics() async throws -> [TrendingTopic] {
        let r = try await client.request(
            Endpoint(path: "/trending/topics", method: .GET, requiresAuth: false),
            as: TrendingTopicsResponse.self
        )
        return r.topics
    }

    /// `GET /trending` — the Trending hero plus the ranked hashtags with their
    /// categories. Falls back to `/trending/topics` (no hero, no categories) so
    /// a server without the route still shows the list.
    func trending() async throws -> SearchTrending {
        do {
            return try await client.request(
                Endpoint(path: "/trending", method: .GET, requiresAuth: false),
                as: SearchTrending.self
            )
        } catch {
            let topics = try await trendingTopics()
            return SearchTrending(hero: nil, list: topics.enumerated().map { i, t in
                TrendingRow(rank: i + 1, hashtag: t.tag.hasPrefix("#") ? t.tag : "#\(t.tag)", postCount: t.count, category: nil)
            })
        }
    }

    /// `GET /news` — the admin's News heroes and feature rows.
    func newsCards() async throws -> SearchNewsCards {
        try await client.request(
            Endpoint(path: "/news", method: .GET, requiresAuth: false),
            as: SearchNewsCards.self
        )
    }
}
