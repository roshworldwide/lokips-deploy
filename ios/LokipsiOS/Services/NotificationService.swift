import Foundation

struct NotificationService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func list(
        filter: NotificationFilter = .all,
        cursor: String? = nil,
        limit: Int = 20
    ) async throws -> (notifications: [LokipsNotification], nextCursor: String?) {
        var query: [URLQueryItem] = [
            .init(name: "filter", value: filter.rawValue),
            .init(name: "limit", value: String(limit)),
        ]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        let env = try await client.request(
            Endpoint(path: "/notifications", method: .GET, query: query),
            as: NotificationListEnvelope.self
        )
        return (env.notifications, env.nextCursor)
    }

    func unreadCount() async throws -> Int {
        struct R: Decodable { let count: Int }
        let r = try await client.request(
            Endpoint(path: "/notifications/unread-count", method: .GET),
            as: R.self
        )
        return r.count
    }

    /// POST /notifications/read — bulk mark-seen, fired with the ids the user
    /// has actually scrolled into view.
    func markSeen(_ ids: [String]) async throws {
        guard !ids.isEmpty else { return }
        try await client.request(
            Endpoint(path: "/notifications/read", method: .POST, body: NotificationSeenBody(ids: ids))
        )
    }

    func markRead(_ id: String) async throws {
        try await client.request(
            Endpoint(path: "/notifications/\(id)/read", method: .POST)
        )
    }

    func markAllRead() async throws {
        try await client.request(
            Endpoint(path: "/notifications/read-all", method: .POST)
        )
    }
}
