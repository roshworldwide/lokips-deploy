import Foundation

struct ToolService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func list(
        query: String? = nil,
        category: String? = nil,
        ownerId: String? = nil,
        limit: Int = 50
    ) async throws -> [Tool] {
        try await listPage(query: query, category: category, ownerId: ownerId, limit: limit).tools
    }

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

    @discardableResult
    func recordView(_ id: String) async throws -> ToolViewResponse {
        try await client.request(
            Endpoint(path: "/tools/\(id)/view", method: .POST, requiresAuth: false),
            as: ToolViewResponse.self
        )
    }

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
        await Analytics.shared.track(.reportSubmitted, [
            "target_type": .string("tool"),
            "reason": .string(reason),
        ])
    }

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

    func myCollaborations() async throws -> MyCollaborations {
        try await client.request(Endpoint(path: "/tools/collaborations/me", method: .GET), as: MyCollaborations.self)
    }

    func versions(toolId: String) async throws -> [ToolVersion] {
        try await versionsPage(toolId: toolId).versions
    }

    func versionsPage(toolId: String) async throws -> (versions: [ToolVersion], locked: Bool) {
        let env = try await client.request(
            Endpoint(path: "/tools/\(toolId)/versions", method: .GET),
            as: ToolVersionsEnvelope.self
        )
        return (env.versions, env.locked)
    }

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
