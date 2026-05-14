import Foundation

struct InnovationService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// GET /innovation/ideas
    func list(query: String? = nil, limit: Int = 50) async throws -> [InnovationIdea] {
        var items: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let query, !query.isEmpty { items.append(.init(name: "q", value: query)) }
        let env = try await client.request(
            Endpoint(path: "/innovation/ideas", method: .GET, query: items, requiresAuth: false),
            as: InnovationIdeaListEnvelope.self
        )
        return env.ideas
    }

    func create(_ payload: CreateInnovationIdeaPayload) async throws -> InnovationIdea {
        let env = try await client.request(
            Endpoint(path: "/innovation/ideas", method: .POST, body: payload),
            as: InnovationIdeaEnvelope.self
        )
        return env.idea
    }

    /// Toggle save endpoint. Returns the resulting state.
    func toggleSaved(_ id: String) async throws -> Bool {
        let r = try await client.request(
            Endpoint(path: "/innovation/ideas/\(id)/save", method: .POST),
            as: ToggleSavedResponse.self
        )
        return r.isSaved
    }
}
