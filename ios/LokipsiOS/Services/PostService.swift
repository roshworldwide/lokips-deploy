import Foundation

/// Thin wrapper over `/feed*` and `/posts*` endpoints. Methods return raw
/// decoded data; `FeedStore` (or per-view models) handle caching/state.
struct PostService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    // MARK: - Feeds

    enum FeedKind {
        case forYou         // GET /feed
        case following      // GET /feed/following
        case trending       // GET /feed/trending

        var path: String {
            switch self {
            case .forYou:     return "/feed"
            case .following:  return "/feed/following"
            case .trending:   return "/feed/trending"
            }
        }
    }

    func feed(_ kind: FeedKind, cursor: String? = nil, limit: Int = 20) async throws -> (posts: [Post], nextCursor: String?) {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        let env = try await client.request(
            Endpoint(path: kind.path, method: .GET, query: query,
                     requiresAuth: kind == .following),
            as: PostListEnvelope.self
        )
        return (env.posts, env.nextCursor)
    }

    // MARK: - Per-user / per-hashtag

    func postsByUser(_ userId: String, cursor: String? = nil, limit: Int = 20) async throws -> (posts: [Post], nextCursor: String?) {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        let env = try await client.request(
            Endpoint(path: "/posts/by-user/\(userId)", method: .GET, query: query, requiresAuth: false),
            as: PostListEnvelope.self
        )
        return (env.posts, env.nextCursor)
    }

    /// Posts the user has reposted (web Profile "Reposts" tab).
    func repostsByUser(_ userId: String, limit: Int = 50) async throws -> [Post] {
        let env = try await client.request(
            Endpoint(path: "/posts/reposts-by-user/\(userId)", method: .GET,
                     query: [.init(name: "limit", value: String(limit))], requiresAuth: false),
            as: PostListEnvelope.self
        )
        return env.posts
    }

    func postsByHashtag(_ tag: String, limit: Int = 20) async throws -> [Post] {
        let env = try await client.request(
            Endpoint(
                path: "/posts/by-hashtag/\(tag)",
                method: .GET,
                query: [.init(name: "limit", value: String(limit))],
                requiresAuth: false
            ),
            as: PostListEnvelope.self
        )
        return env.posts
    }

    func savedPosts(cursor: String? = nil, limit: Int = 20) async throws -> (posts: [Post], nextCursor: String?) {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        let env = try await client.request(
            Endpoint(path: "/posts/saved", method: .GET, query: query),
            as: PostListEnvelope.self
        )
        return (env.posts, env.nextCursor)
    }

    // MARK: - Single post

    func fetch(_ id: String) async throws -> Post {
        let env = try await client.request(
            Endpoint(path: "/posts/\(id)", method: .GET, requiresAuth: false),
            as: PostEnvelope.self
        )
        return env.post
    }

    func create(_ payload: CreatePostPayload) async throws -> Post {
        let env = try await client.request(
            Endpoint(path: "/posts", method: .POST, body: payload),
            as: PostEnvelope.self
        )
        return env.post
    }

    func update(_ id: String, _ payload: UpdatePostPayload) async throws -> Post {
        let env = try await client.request(
            Endpoint(path: "/posts/\(id)", method: .PATCH, body: payload),
            as: PostEnvelope.self
        )
        return env.post
    }

    func delete(_ id: String) async throws {
        try await client.request(Endpoint(path: "/posts/\(id)", method: .DELETE))
    }

    // MARK: - Engagement

    func like(_ id: String) async throws {
        try await client.request(Endpoint(path: "/posts/\(id)/like", method: .POST))
    }

    func unlike(_ id: String) async throws {
        try await client.request(Endpoint(path: "/posts/\(id)/like", method: .DELETE))
    }

    func save(_ id: String) async throws {
        try await client.request(Endpoint(path: "/posts/\(id)/save", method: .POST))
    }

    func unsave(_ id: String) async throws {
        try await client.request(Endpoint(path: "/posts/\(id)/save", method: .DELETE))
    }

    func repost(_ id: String) async throws {
        try await client.request(Endpoint(path: "/posts/\(id)/repost", method: .POST))
    }

    func unrepost(_ id: String) async throws {
        try await client.request(Endpoint(path: "/posts/\(id)/repost", method: .DELETE))
    }

    func share(_ id: String, channel: String? = nil) async throws {
        struct Body: Encodable { var channel: String? }
        try await client.request(
            Endpoint(path: "/posts/\(id)/share", method: .POST,
                     body: Body(channel: channel), requiresAuth: false)
        )
    }

    /// Fire-and-forget impression tracking. Errors are ignored (server is
    /// resilient to dupes; UI shouldn't show errors for analytics).
    func logImpression(_ id: String) async {
        do {
            try await client.request(
                Endpoint(path: "/posts/\(id)/impression", method: .POST, requiresAuth: false)
            )
        } catch {
            // Intentionally swallowed.
        }
    }
}
