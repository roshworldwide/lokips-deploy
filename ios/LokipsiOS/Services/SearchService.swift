import Foundation

struct SearchService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func search(_ query: String, scope: SearchScope = .all, limit: Int = 20) async throws -> SearchResults {
        let q = query.trimmingCharacters(in: .whitespaces)
        let isHashtag = q.hasPrefix("#")
        let effectiveQuery = isHashtag ? String(q.dropFirst()) : q
        // Clips match a #tag or the bare word alike, so they keep their scope.
        let effectiveScope: SearchScope = isHashtag && scope != .clips ? .hashtags : scope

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
}
