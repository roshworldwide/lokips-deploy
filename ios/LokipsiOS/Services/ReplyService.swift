import Foundation

struct ReplyService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// Paginated thread for a post. ONE level per call (X.com model):
    /// no `parent` → the post's direct replies; `parent: <replyId>` → that
    /// reply's direct children.
    func replies(for postId: String, parent: String? = nil, cursor: String? = nil, limit: Int = 50) async throws -> (replies: [Reply], nextCursor: String?) {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        if let parent { query.append(.init(name: "parent", value: parent)) }
        let env = try await client.request(
            Endpoint(path: "/posts/\(postId)/replies", method: .GET, query: query, requiresAuth: false),
            as: ReplyListEnvelope.self
        )
        return (env.replies, env.nextCursor)
    }

    /// GET /replies/:id — a single reply, letting the client open any reply
    /// as a full post.
    func fetch(_ replyId: String) async throws -> Reply {
        let env = try await client.request(
            Endpoint(path: "/replies/\(replyId)", method: .GET, requiresAuth: false),
            as: ReplyEnvelope.self
        )
        return env.reply
    }

    func create(forPost postId: String, _ payload: CreateReplyPayload) async throws -> Reply {
        let env = try await client.request(
            Endpoint(path: "/posts/\(postId)/replies", method: .POST, body: payload),
            as: ReplyEnvelope.self
        )
        return env.reply
    }

    /// Toggle endpoint — server returns the resulting state.
    func toggleLike(_ replyId: String) async throws -> Bool {
        struct R: Decodable { let isLiked: Bool }
        let result = try await client.request(
            Endpoint(path: "/replies/\(replyId)/like", method: .POST),
            as: R.self
        )
        return result.isLiked
    }

    func toggleRepost(_ replyId: String) async throws -> Bool {
        struct R: Decodable { let isReposted: Bool }
        let result = try await client.request(
            Endpoint(path: "/replies/\(replyId)/repost", method: .POST),
            as: R.self
        )
        return result.isReposted
    }

    /// POST /replies/:id/save — toggle; server returns the resulting state.
    func toggleSave(_ replyId: String) async throws -> Bool {
        struct R: Decodable { let isSaved: Bool }
        let result = try await client.request(
            Endpoint(path: "/replies/\(replyId)/save", method: .POST),
            as: R.self
        )
        return result.isSaved
    }

    func hide(_ replyId: String) async throws {
        try await client.request(Endpoint(path: "/replies/\(replyId)/hide", method: .POST))
    }

    func delete(_ replyId: String) async throws {
        try await client.request(Endpoint(path: "/replies/\(replyId)", method: .DELETE))
    }
}
