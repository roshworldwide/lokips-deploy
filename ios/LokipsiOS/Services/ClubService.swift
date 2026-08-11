import Foundation

struct ClubService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// GET /clubs?category=&q=&limit=
    func list(category: String? = nil, query: String? = nil, limit: Int = 50) async throws -> [Club] {
        var items: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let category, !category.isEmpty { items.append(.init(name: "category", value: category)) }
        if let query, !query.isEmpty { items.append(.init(name: "q", value: query)) }
        let env = try await client.request(
            Endpoint(path: "/clubs", method: .GET, query: items, requiresAuth: false),
            as: ClubListEnvelope.self
        )
        return env.clubs
    }

    /// Clubs a user belongs to (web Profile "Clubs" tab).
    func clubsByMember(_ userId: String) async throws -> [Club] {
        let env = try await client.request(
            Endpoint(path: "/clubs/by-member/\(userId)", method: .GET, requiresAuth: false),
            as: ClubListEnvelope.self
        )
        return env.clubs
    }

    func create(_ payload: CreateClubPayload) async throws -> Club {
        let env = try await client.request(
            Endpoint(path: "/clubs", method: .POST, body: payload),
            as: ClubEnvelope.self
        )
        return env.club
    }

    /// GET /clubs/:id — works with both id and slug.
    func fetch(_ idOrSlug: String) async throws -> Club {
        let env = try await client.request(
            Endpoint(path: "/clubs/\(idOrSlug)", method: .GET, requiresAuth: false),
            as: ClubEnvelope.self
        )
        return env.club
    }

    func update(_ id: String, _ payload: UpdateClubPayload) async throws -> Club {
        let env = try await client.request(
            Endpoint(path: "/clubs/\(id)", method: .PATCH, body: payload),
            as: ClubEnvelope.self
        )
        return env.club
    }

    /// POST /clubs/:id/join. Returns status — 'active' on open clubs,
    /// 'pending' if the club requires admin approval.
    func join(_ id: String) async throws -> ClubMemberStatus {
        let r = try await client.request(
            Endpoint(path: "/clubs/\(id)/join", method: .POST),
            as: JoinClubResponse.self
        )
        return r.status
    }

    func leave(_ id: String) async throws {
        try await client.request(Endpoint(path: "/clubs/\(id)/leave", method: .POST))
    }

    func members(_ id: String) async throws -> [ClubMember] {
        try await membersWithPending(id).members
    }

    /// GET /clubs/:id/members with the full envelope: `members` holds only
    /// ACTIVE members (server-filtered); `pending` is non-nil only when the
    /// viewer is the club owner/admin and holds outstanding join requests.
    func membersWithPending(_ id: String) async throws -> (members: [ClubMember], pending: [ClubMember]) {
        let env = try await client.request(
            Endpoint(path: "/clubs/\(id)/members", method: .GET, requiresAuth: false),
            as: ClubMemberListEnvelope.self
        )
        return (env.members, env.pending ?? [])
    }

    /// Admin-only.
    func approveMember(clubId: String, userId: String) async throws {
        try await client.request(
            Endpoint(path: "/clubs/\(clubId)/members/\(userId)/approve", method: .POST)
        )
    }

    /// Admin-only. Marks a pending join request 'declined' (the user may
    /// re-request later).
    func denyMember(clubId: String, userId: String) async throws {
        try await client.request(
            Endpoint(path: "/clubs/\(clubId)/members/\(userId)/deny", method: .POST)
        )
    }

    /// Owner-only.
    func promoteToAdmin(clubId: String, userId: String) async throws {
        try await client.request(
            Endpoint(path: "/clubs/\(clubId)/members/\(userId)/admin", method: .POST)
        )
    }

    /// Posts inside the club. Server returns up to 100 — no cursor in v1.
    func posts(_ id: String) async throws -> [Post] {
        let env = try await client.request(
            Endpoint(path: "/clubs/\(id)/posts", method: .GET, requiresAuth: false),
            as: PostListEnvelope.self
        )
        return env.posts
    }

    func reportPost(clubId: String, postId: String, reason: String? = nil) async throws {
        struct Body: Encodable { var reason: String? }
        try await client.request(
            Endpoint(
                path: "/clubs/\(clubId)/posts/\(postId)/report",
                method: .POST,
                body: Body(reason: reason)
            )
        )
    }
}
