import Foundation

struct PostService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    enum FeedKind {
        case forYou
        case following
        case trending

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

    func feed(_ kind: FeedKind, cursor: String? = nil, limit: Int = 20, contentType: String? = nil, seed: String? = nil) async throws -> (posts: [Post], nextCursor: String?) {
        let env = try await feedEnvelope(kind, cursor: cursor, limit: limit, contentType: contentType, seed: seed)
        return (env.posts, env.nextCursor)
    }

    /// The Social feed with the server's clock when it was served (`servedAt`);
    /// `since` puts the posts that went live after it first — the "N new posts"
    /// pill's refresh.
    func socialFeed(seed: String?, since: Int64? = nil) async throws -> (posts: [Post], servedAt: Int64?) {
        let env = try await feedEnvelope(.forYou, cursor: nil, limit: 20, contentType: nil, seed: seed, since: since)
        return (env.posts, env.servedAt)
    }

    /// The "N new posts" pill: unseen posts that went live after `since`.
    func newPosts(since: Int64) async throws -> NewPostsSummary {
        try await client.request(
            Endpoint(path: "/feed/new", method: .GET, query: [.init(name: "since", value: String(since))]),
            as: NewPostsSummary.self
        )
    }

    private func feedEnvelope(
        _ kind: FeedKind, cursor: String?, limit: Int, contentType: String?, seed: String?, since: Int64? = nil
    ) async throws -> PostListEnvelope {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let since, kind == .forYou { query.append(.init(name: "since", value: String(since))) }
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        if let contentType, kind != .trending {
            query.append(.init(name: "contentType", value: contentType))
        }
        if let seed, kind == .forYou {
            query.append(.init(name: "seed", value: seed))
        }
        // The social feed and the Videos tab alike: the server leaves muted
        // words out; the feed's own MutedWords filter stays as a second pass.
        guard kind == .forYou, let muted = MutedWords.feedQueryValue else {
            return try await feedPage(kind.path, query)
        }
        do {
            return try await feedPage(kind.path, query + [.init(name: "muted", value: muted)])
        } catch {
            // A server without the parameter answers 400 (its query schema is
            // strict): the feed without it, filtered on the device as before.
            guard Self.isBadRequest(error) else { throw error }
            return try await feedPage(kind.path, query)
        }
    }

    private static func isBadRequest(_ error: Error) -> Bool {
        switch error as? APIError {
        case .validation?: return true
        case .server(let status, _, _)?: return status == 400
        default: return false
        }
    }

    private func feedPage(_ path: String, _ query: [URLQueryItem]) async throws -> PostListEnvelope {
        try await client.request(
            Endpoint(path: path, method: .GET, query: query),
            as: PostListEnvelope.self
        )
    }

    func newsPosts(cursor: String? = nil, limit: Int = 20) async throws -> (posts: [Post], nextCursor: String?) {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        let env = try await client.request(
            Endpoint(path: "/posts/news", method: .GET, query: query, requiresAuth: false),
            as: PostListEnvelope.self
        )
        return (env.posts, env.nextCursor)
    }

    func scheduledPosts(limit: Int = 50) async throws -> [Post] {
        let env = try await client.request(
            Endpoint(path: "/posts/scheduled", method: .GET,
                     query: [.init(name: "limit", value: String(limit))]),
            as: PostListEnvelope.self
        )
        return env.posts
    }

    func postsByUser(_ userId: String, cursor: String? = nil, limit: Int = 20) async throws -> (posts: [Post], nextCursor: String?) {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        let env = try await client.request(
            Endpoint(path: "/posts/by-user/\(userId)", method: .GET, query: query, requiresAuth: false),
            as: PostListEnvelope.self
        )
        return (env.posts, env.nextCursor)
    }

    /// Every post of `userId`, newest first, a page at a time: the route serves
    /// at most 100 a call (`Cursor` in the backend's lib/validate.ts) and
    /// refuses a bigger `limit` outright. Revenue, Payouts and Analytics asked
    /// for 200 at once, got a 400 every time and read it as "no posts", so
    /// views and earnings showed 0 and never moved. Nil only when not even the
    /// first page came back. 50 pages = 5,000 posts.
    func allPostsByUser(_ userId: String, maxPages: Int = 50) async -> [Post]? {
        var posts: [Post] = []
        var cursor: String?
        for _ in 0..<maxPages {
            guard let page = try? await postsByUser(userId, cursor: cursor, limit: 100) else {
                return posts.isEmpty ? nil : posts
            }
            posts += page.posts
            guard let next = page.nextCursor, !page.posts.isEmpty else { break }
            cursor = next
        }
        return posts
    }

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

    func fetch(_ id: String) async throws -> Post {
        let env = try await client.request(
            Endpoint(path: "/posts/\(id)", method: .GET, requiresAuth: false),
            as: PostEnvelope.self
        )
        return env.post
    }

    func thread(of postId: String) async throws -> [Post] {
        let env = try await client.request(
            Endpoint(path: "/posts/\(postId)/thread", method: .GET),
            as: PostListEnvelope.self
        )
        return env.posts
    }

    func create(_ payload: CreatePostPayload) async throws -> Post {
        // Media spec §2. Attached here rather than in each composer: the
        // dimensions are already keyed by the URL the upload returned, so this
        // is the one place that sees the final `media` array and can align them
        // index-for-index. Left alone if the caller already set it, and omitted
        // entirely when nothing was measured.
        var payload = payload
        if payload.mediaMeta == nil, let media = payload.media, !media.isEmpty {
            payload.mediaMeta = await MediaMetaCache.shared.meta(for: media)
        }
        let env = try await client.request(
            Endpoint(path: "/posts", method: .POST, body: payload),
            as: PostEnvelope.self
        )
        return env.post
    }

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

    func report(_ id: String, reason: String? = nil) async throws {
        struct Body: Encodable { var reason: String? }
        try await client.request(
            Endpoint(path: "/posts/\(id)/report", method: .POST, body: Body(reason: reason))
        )
        await Analytics.shared.track(.reportSubmitted, [
            "target_type": .string("post"),
            "reason": .string(reason ?? "unspecified"),
        ])
    }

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

    /// Sends the session token when there is one: the server marks the post
    /// viewed for that user (feeds leave viewed posts out). The route never
    /// rejects a token, so signed-out viewers still count as anonymous.
    /// Decoded so an HTTP error (e.g. 429) reports false, not just a network failure.
    @discardableResult
    func logImpression(_ id: String) async -> Bool {
        do {
            _ = try await client.request(
                Endpoint(path: "/posts/\(id)/impression", method: .POST),
                as: EmptyResponse.self
            )
            return true
        } catch {
            return false
        }
    }
}
