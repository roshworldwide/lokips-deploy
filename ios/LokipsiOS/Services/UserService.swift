import Foundation

struct UserService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func byUsername(_ username: String) async throws -> User {
        let env = try await client.request(
            Endpoint(path: "/users/\(username)", method: .GET, requiresAuth: false),
            as: UserProfileEnvelope.self
        )
        var user = env.user
        user.hasBlockedYou = user.hasBlockedYou || env.hasBlockedYou
        user.isLocked = user.isLocked || env.isLocked
        return user
    }

    func search(_ q: String, limit: Int = 20) async throws -> [User] {
        struct R: Decodable { let users: [User] }
        let result = try await client.request(
            Endpoint(
                path: "/users/search",
                method: .GET,
                query: [
                    .init(name: "q", value: q),
                    .init(name: "limit", value: String(limit)),
                ],
                requiresAuth: false
            ),
            as: R.self
        )
        return result.users
    }

    func suggested(
        limit: Int = 10,
        interests: [String] = [],
        context: String? = nil
    ) async throws -> [User] {
        struct R: Decodable { let users: [User] }
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if !interests.isEmpty {
            query.append(.init(name: "interests", value: interests.joined(separator: ",")))
        }
        if let context {
            query.append(.init(name: "context", value: context))
        }
        let result = try await client.request(
            Endpoint(path: "/users/suggested", method: .GET, query: query),
            as: R.self
        )
        return result.users
    }

    func selfVerify() async throws -> User {
        let env = try await client.request(
            Endpoint(path: "/users/me/verify", method: .POST),
            as: UserEnvelope.self
        )
        return env.user
    }

    func deleteAccount() async throws {
        try await client.request(Endpoint(path: "/users/me", method: .DELETE))
    }

    func profileViews(forUserId userId: String) async throws -> [ProfileVisit] {
        struct R: Decodable { let views: [ProfileVisit] }
        let result = try await client.request(
            Endpoint(path: "/users/\(userId)/profile-views", method: .GET),
            as: R.self
        )
        return result.views
    }
}

struct ProfileVisit: Decodable, Identifiable, Hashable {
    let ts: Int64
    let viewer: UserStub?

    var id: Int64 { ts }
}
