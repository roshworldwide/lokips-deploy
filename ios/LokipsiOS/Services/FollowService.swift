import Foundation

struct FollowService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// Follow a user. Backend returns 201 on new follow, 200 if already
    /// following — both decode to the same response shape so we don't care.
    /// Triggers a notification + push to the target user.
    func follow(_ userId: String) async throws -> Bool {
        struct R: Decodable { let isFollowing: Bool }
        let result = try await client.request(
            Endpoint(path: "/follows/\(userId)", method: .POST),
            as: R.self
        )
        return result.isFollowing
    }

    func unfollow(_ userId: String) async throws -> Bool {
        struct R: Decodable { let isFollowing: Bool }
        let result = try await client.request(
            Endpoint(path: "/follows/\(userId)", method: .DELETE),
            as: R.self
        )
        return result.isFollowing
    }

    /// DELETE /follows/followers/:userId — remove a FOLLOWER (drops their
    /// follow of the signed-in account).
    func removeFollower(_ userId: String) async throws {
        try await client.request(
            Endpoint(path: "/follows/followers/\(userId)", method: .DELETE)
        )
    }

    func followers(of userId: String) async throws -> [User] {
        struct R: Decodable { let users: [User] }
        let result = try await client.request(
            Endpoint(path: "/users/\(userId)/followers", method: .GET, requiresAuth: false),
            as: R.self
        )
        return result.users
    }

    func following(of userId: String) async throws -> [User] {
        struct R: Decodable { let users: [User] }
        let result = try await client.request(
            Endpoint(path: "/users/\(userId)/following", method: .GET, requiresAuth: false),
            as: R.self
        )
        return result.users
    }

    // MARK: - Follow requests (private accounts)

    /// People who have requested to follow the signed-in user.
    func pendingRequests() async throws -> [User] {
        struct R: Decodable { let requests: [User] }
        return try await client.request(Endpoint(path: "/follows/requests", method: .GET), as: R.self).requests
    }

    func acceptRequest(_ userId: String) async throws {
        try await client.request(Endpoint(path: "/follows/\(userId)/accept", method: .POST))
    }

    func declineRequest(_ userId: String) async throws {
        try await client.request(Endpoint(path: "/follows/\(userId)/decline", method: .POST))
    }
}
