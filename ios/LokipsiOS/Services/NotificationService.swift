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

    /// The server takes at most this many ids per call and refuses the
    /// whole call above it.
    static let seenBatchLimit = 100

    /// Read as `EmptyResponse` so a refusal (a 429 from the per-IP limit, a
    /// 400, a 5xx) throws: the no-result `request(_:)` doesn't check the
    /// status, so a read the server never stored used to look like it had
    /// worked — until the next fresh load, such as signing in again, showed
    /// it unread.
    func markSeen(_ ids: [String]) async throws {
        for start in stride(from: 0, to: ids.count, by: Self.seenBatchLimit) {
            let batch = Array(ids[start..<min(start + Self.seenBatchLimit, ids.count)])
            _ = try await client.request(
                Endpoint(path: "/notifications/read", method: .POST, body: NotificationSeenBody(ids: batch)),
                as: EmptyResponse.self
            )
        }
    }

    func markRead(_ id: String) async throws {
        _ = try await client.request(
            Endpoint(path: "/notifications/\(id)/read", method: .POST),
            as: EmptyResponse.self
        )
    }

    func markAllRead() async throws {
        _ = try await client.request(
            Endpoint(path: "/notifications/read-all", method: .POST),
            as: EmptyResponse.self
        )
    }
}
