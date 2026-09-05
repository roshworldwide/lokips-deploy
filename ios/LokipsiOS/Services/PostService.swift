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

        /// The spec's `source` vocabulary: following / interests / trending /
        /// random. "For You" is the interest-ranked feed, so it reports
        /// `interests`; iOS has no separate random tab.
        var analyticsSource: String {
            switch self {
            case .forYou:    return "interests"
            case .following: return "following"
            case .trending:  return "trending"
            }
        }

        var path: String {
            switch self {
            case .forYou:     return "/feed"
            case .following:  return "/feed/following"
            case .trending:   return "/feed/trending"
            }
        }
    }

    /// `contentType` ("social" | "video" | nil = everything) filters the
    /// personalized feed server-side while keeping its priority ranking
    /// (followed → interest-matched → recent). The Videos screen passes "video".
    /// (Ignored by `/feed/trending`.)
    /// `seed`: a fresh random string per REFRESH makes /feed return a seeded
    /// random sample instead of the same newest-first page ("show different
    /// posts, like random shuffling" — client 2026-08-17). Only the main /feed
    /// endpoint accepts it; the seed rides inside the returned cursor so
    /// load-more continues the same shuffle.
    func feed(_ kind: FeedKind, cursor: String? = nil, limit: Int = 20, contentType: String? = nil, seed: String? = nil) async throws -> (posts: [Post], nextCursor: String?) {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        if let contentType, kind != .trending {
            query.append(.init(name: "contentType", value: contentType))
        }
        if let seed, kind == .forYou {
            query.append(.init(name: "seed", value: seed))
        }
        let env = try await client.request(
            // All feed kinds send the token when one exists: /feed is
            // `optionalUser` server-side, and the viewer identity drives the
            // personalization tiers AND the block/mute filtering. Fetching it
            // anonymously silently degraded For You to the guest feed (and
            // showed blocked users' posts). Guests still browse fine — the
            // header is only attached when a token is present.
            Endpoint(path: kind.path, method: .GET, query: query),
            as: PostListEnvelope.self
        )
        return (env.posts, env.nextCursor)
    }

    /// Editorial/news posts feed — same Post shape + cursor as the social feed.
    func newsPosts(cursor: String? = nil, limit: Int = 20) async throws -> (posts: [Post], nextCursor: String?) {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        let env = try await client.request(
            Endpoint(path: "/posts/news", method: .GET, query: query, requiresAuth: false),
            as: PostListEnvelope.self
        )
        return (env.posts, env.nextCursor)
    }

    /// GET /posts/scheduled — the author's pending scheduled posts, soonest
    /// first. `nextCursor` is always nil (no pagination on the queue).
    func scheduledPosts(limit: Int = 50) async throws -> [Post] {
        let env = try await client.request(
            Endpoint(path: "/posts/scheduled", method: .GET,
                     query: [.init(name: "limit", value: String(limit))]),
            as: PostListEnvelope.self
        )
        return env.posts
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

    /// GET /posts/:id/thread — the FULL ordered thread the post belongs to,
    /// head first ({posts: []} for a non-thread post; works from any member's
    /// id). Auth is optional server-side, but the bearer token rides along
    /// when present so authors also get their still-scheduled continuations.
    func thread(of postId: String) async throws -> [Post] {
        let env = try await client.request(
            Endpoint(path: "/posts/\(postId)/thread", method: .GET),
            as: PostListEnvelope.self
        )
        return env.posts
    }

    func create(_ payload: CreatePostPayload) async throws -> Post {
        let env = try await client.request(
            Endpoint(path: "/posts", method: .POST, body: payload),
            as: PostEnvelope.self
        )
        return env.post
    }

    /// POST /posts/:id/poll/vote — cast or change this account's vote.
    /// Returns the fresh tally, so the caller renders results without refetching.
    func votePoll(_ id: String, optionIndex: Int) async throws -> PostPoll {
        struct Body: Encodable { let optionIndex: Int }
        struct Envelope: Decodable { let poll: PostPoll }
        let env = try await client.request(
            Endpoint(path: "/posts/\(id)/poll/vote", method: .POST, body: Body(optionIndex: optionIndex)),
            as: Envelope.self
        )
        return env.poll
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

    // MARK: - Pin / report

    /// One pinned post per profile; only the author may pin (users.pinned_post_id).
    @discardableResult
    func pin(_ id: String) async throws -> PinResponse {
        try await client.request(
            Endpoint(path: "/posts/\(id)/pin", method: .POST),
            as: PinResponse.self
        )
    }

    @discardableResult
    func unpin(_ id: String) async throws -> PinResponse {
        try await client.request(
            Endpoint(path: "/posts/\(id)/pin", method: .DELETE),
            as: PinResponse.self
        )
    }

    /// Recorded in post_reports for the Lokips moderation team.
    func report(_ id: String, reason: String? = nil) async throws {
        struct Body: Encodable { var reason: String? }
        try await client.request(
            Endpoint(path: "/posts/\(id)/report", method: .POST, body: Body(reason: reason))
        )
        // reason is a picked category, not free text.
        await Analytics.shared.track(.reportSubmitted, [
            "target_type": .string("post"),
            "reason": .string(reason ?? "unspecified"),
        ])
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
