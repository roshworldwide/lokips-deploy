import Foundation

struct ToolService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// GET /tools — public; filters out unpublished unless `ownerId` is set.
    func list(
        query: String? = nil,
        category: String? = nil,
        ownerId: String? = nil,
        limit: Int = 50
    ) async throws -> [Tool] {
        try await listPage(query: query, category: category, ownerId: ownerId, limit: limit).tools
    }

    /// GET /tools with the full envelope: the browse path returns a keyset
    /// `nextCursor`; the search path (`q` set) returns `nextCursor: null` plus
    /// `searchMeta` (spell correction + LLM answer / AI insight).
    func listPage(
        query: String? = nil,
        category: String? = nil,
        ownerId: String? = nil,
        cursor: String? = nil,
        limit: Int = 50
    ) async throws -> (tools: [Tool], nextCursor: String?, searchMeta: ToolSearchMeta?) {
        var items: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let query, !query.isEmpty { items.append(.init(name: "q", value: query)) }
        if let category, !category.isEmpty { items.append(.init(name: "category", value: category)) }
        if let ownerId, !ownerId.isEmpty { items.append(.init(name: "ownerId", value: ownerId)) }
        if let cursor, !cursor.isEmpty { items.append(.init(name: "cursor", value: cursor)) }
        let env = try await client.request(
            Endpoint(path: "/tools", method: .GET, query: items, requiresAuth: false),
            as: ToolListEnvelope.self
        )
        return (env.tools, env.nextCursor, env.searchMeta)
    }

    /// GET /tools/saved — viewer's saved tools, ordered by saved_at DESC.
    /// Returns up to 200 server-side; no cursor pagination in v1.
    func savedByMe() async throws -> [Tool] {
        let env = try await client.request(
            Endpoint(path: "/tools/saved", method: .GET),
            as: ToolListEnvelope.self
        )
        return env.tools
    }

    func fetch(_ idOrSlug: String) async throws -> Tool {
        let env = try await client.request(
            Endpoint(path: "/tools/\(idOrSlug)", method: .GET, requiresAuth: false),
            as: ToolEnvelope.self
        )
        return env.tool
    }

    func create(_ payload: CreateToolPayload) async throws -> Tool {
        let env = try await client.request(
            Endpoint(path: "/tools", method: .POST, body: payload),
            as: ToolEnvelope.self
        )
        return env.tool
    }

    func update(_ id: String, _ payload: UpdateToolPayload) async throws -> Tool {
        let env = try await client.request(
            Endpoint(path: "/tools/\(id)", method: .PATCH, body: payload),
            as: ToolEnvelope.self
        )
        return env.tool
    }

    func delete(_ id: String) async throws {
        try await client.request(Endpoint(path: "/tools/\(id)", method: .DELETE))
    }

    // MARK: - Engagement

    func like(_ id: String) async throws {
        try await client.request(Endpoint(path: "/tools/\(id)/like", method: .POST))
    }

    func unlike(_ id: String) async throws {
        try await client.request(Endpoint(path: "/tools/\(id)/like", method: .DELETE))
    }

    func save(_ id: String) async throws {
        try await client.request(Endpoint(path: "/tools/\(id)/save", method: .POST))
    }

    func unsave(_ id: String) async throws {
        try await client.request(Endpoint(path: "/tools/\(id)/save", method: .DELETE))
    }

    /// POST /tools/:id/view — record a tool view (deduped server-side to one
    /// per viewer per hour). Returns the fresh view count.
    @discardableResult
    func recordView(_ id: String) async throws -> ToolViewResponse {
        try await client.request(
            Endpoint(path: "/tools/\(id)/view", method: .POST, requiresAuth: false),
            as: ToolViewResponse.self
        )
    }

    /// GET /tools/:id/collaborators — accepted collaborators; public, powers
    /// the tool page's Collaborators tab.
    func collaborators(toolId: String) async throws -> [ToolCollaboratorPublic] {
        let env = try await client.request(
            Endpoint(path: "/tools/\(toolId)/collaborators", method: .GET, requiresAuth: false),
            as: ToolCollaboratorsEnvelope.self
        )
        return env.collaborators
    }

    func report(_ id: String, reason: String) async throws {
        struct Body: Encodable { let reason: String }
        try await client.request(
            Endpoint(path: "/tools/\(id)/report", method: .POST, body: Body(reason: reason))
        )
        // reason is a picked category, not free text.
        await Analytics.shared.track(.reportSubmitted, [
            "target_type": .string("tool"),
            "reason": .string(reason),
        ])
    }

    // MARK: - Comments

    func comments(for id: String) async throws -> [ToolComment] {
        let env = try await client.request(
            Endpoint(path: "/tools/\(id)/comments", method: .GET, requiresAuth: false),
            as: ToolCommentListEnvelope.self
        )
        return env.comments
    }

    @discardableResult
    func postComment(toolId: String, content: String) async throws -> String {
        struct Body: Encodable { let content: String }
        struct Response: Decodable { let id: String }
        let r = try await client.request(
            Endpoint(path: "/tools/\(toolId)/comments", method: .POST, body: Body(content: content)),
            as: Response.self
        )
        return r.id
    }

    // MARK: - Collaboration

    func requestCollaboration(toolId: String, message: String? = nil) async throws -> String {
        struct Body: Encodable { var message: String? }
        let r = try await client.request(
            Endpoint(
                path: "/tools/\(toolId)/collaborate",
                method: .POST,
                body: Body(message: message)
            ),
            as: CollabRequestResponse.self
        )
        return r.requestId
    }

    func acceptCollaboration(toolId: String, requestId: String) async throws {
        try await client.request(
            Endpoint(
                path: "/tools/\(toolId)/collaborate/\(requestId)/accept",
                method: .POST
            )
        )
        await Analytics.shared.track(.wnCollaborationAccepted, ["tool_id": .string(toolId)])
    }

    func rejectCollaboration(toolId: String, requestId: String) async throws {
        try await client.request(
            Endpoint(path: "/tools/\(toolId)/collaborate/\(requestId)/reject", method: .POST)
        )
    }

    // MARK: - Collaboration management + versions (web ManageProjects)

    /// GET /tools/collaborations/me — incoming requests, tools I collaborate on,
    /// and accepted collaborators per owned tool.
    func myCollaborations() async throws -> MyCollaborations {
        try await client.request(Endpoint(path: "/tools/collaborations/me", method: .GET), as: MyCollaborations.self)
    }

    /// GET /tools/:id/versions — owner sees all; a collaborator sees only theirs.
    func versions(toolId: String) async throws -> [ToolVersion] {
        try await versionsPage(toolId: toolId).versions
    }

    /// Same call with the full envelope: a viewer with no version access gets
    /// `{ versions: [], locked: true }` — surface `locked` so the UI can show
    /// the lock state instead of an empty list.
    func versionsPage(toolId: String) async throws -> (versions: [ToolVersion], locked: Bool) {
        let env = try await client.request(
            Endpoint(path: "/tools/\(toolId)/versions", method: .GET),
            as: ToolVersionsEnvelope.self
        )
        return (env.versions, env.locked)
    }

    /// POST /tools/:id/versions — a collaborator submits a new version.
    func uploadVersion(toolId: String, version: String, notes: String?, fileUrl: String?) async throws -> ToolVersion {
        struct Body: Encodable { let version: String; let notes: String?; let fileUrl: String? }
        return try await client.request(
            Endpoint(path: "/tools/\(toolId)/versions", method: .POST, body: Body(version: version, notes: notes, fileUrl: fileUrl)),
            as: ToolVersionEnvelope.self
        ).version
    }

    func approveVersion(toolId: String, versionId: String) async throws {
        try await client.request(Endpoint(path: "/tools/\(toolId)/versions/\(versionId)/approve", method: .POST))
    }

    func rejectVersion(toolId: String, versionId: String) async throws {
        try await client.request(Endpoint(path: "/tools/\(toolId)/versions/\(versionId)/reject", method: .POST))
    }
}
