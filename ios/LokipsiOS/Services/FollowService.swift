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
}
