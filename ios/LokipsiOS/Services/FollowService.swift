import Foundation

struct FollowService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func follow(_ userId: String) async throws -> Bool {
        struct R: Decodable { let isFollowing: Bool }
        let result = try await client.request(
            Endpoint(path: "/follows/\(userId)", method: .POST),
            as: R.self
        )
        await Analytics.shared.track(.userFollowed, ["target_user_id": .string(userId)])
        return result.isFollowing
    }

    func unfollow(_ userId: String) async throws -> Bool {
        struct R: Decodable { let isFollowing: Bool }
        let result = try await client.request(
            Endpoint(path: "/follows/\(userId)", method: .DELETE),
            as: R.self
        )
        await Analytics.shared.track(.userUnfollowed, ["target_user_id": .string(userId)])
        return result.isFollowing
    }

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
