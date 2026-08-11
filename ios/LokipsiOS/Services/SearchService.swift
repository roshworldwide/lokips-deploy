import Foundation

struct SearchService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// One round-trip — backend decides which result categories to populate
    /// based on the `type` query param.
    func search(_ query: String, scope: SearchScope = .all, limit: Int = 20) async throws -> SearchResults {
        let q = query.trimmingCharacters(in: .whitespaces)
        // Hashtag search: if the user typed `#foo` strip the # and request
        // `hashtags` scope (backend special-cases this by prepending # itself).
        let isHashtag = q.hasPrefix("#")
        let effectiveQuery = isHashtag ? String(q.dropFirst()) : q
        let effectiveScope: SearchScope = isHashtag ? .hashtags : scope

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

    /// GET /trending/topics — ranked trending hashtags over recent live posts.
    func trendingTopics() async throws -> [TrendingTopic] {
        let r = try await client.request(
            Endpoint(path: "/trending/topics", method: .GET, requiresAuth: false),
            as: TrendingTopicsResponse.self
        )
        return r.topics
    }
}
