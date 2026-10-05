import Foundation

/// What `POST` / `DELETE /follows/:userId` answer.
///
/// `pending`: the target is private, so the tap sent a follow REQUEST — the
/// button reads "Requested" and no follower is counted until it's approved.
/// `followers`: the target's follower count after the call. Both are optional
/// on the wire — DELETE never sent `pending`, and servers before Blank 67 send
/// no count — so a missing count means "work it out", never "zero".
struct FollowResult: Decodable, Equatable, Sendable {
    var isFollowing: Bool
    var pending: Bool = false
    var followers: Int?

    enum CodingKeys: String, CodingKey { case isFollowing, pending, followers }

    init(isFollowing: Bool, pending: Bool = false, followers: Int? = nil) {
        self.isFollowing = isFollowing
        self.pending = pending
        self.followers = followers
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        isFollowing = try c.decode(Bool.self, forKey: .isFollowing)
        pending = try c.decodeIfPresent(Bool.self, forKey: .pending) ?? false
        followers = try c.decodeIfPresent(Int.self, forKey: .followers)
    }
}

struct FollowService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// Callers hand the result to `AuthStore.setFollowing` so the session's
    /// `followingList` and the profile cache agree with the server.
    func follow(_ userId: String) async throws -> FollowResult {
        let result = try await client.request(
            Endpoint(path: "/follows/\(userId)", method: .POST),
            as: FollowResult.self
        )
        await Analytics.shared.track(.userFollowed, ["target_user_id": .string(userId)])
        return result
    }

    /// Also withdraws a pending follow request (a "Requested" button tapped again).
    func unfollow(_ userId: String) async throws -> FollowResult {
        let result = try await client.request(
            Endpoint(path: "/follows/\(userId)", method: .DELETE),
            as: FollowResult.self
        )
        await Analytics.shared.track(.userUnfollowed, ["target_user_id": .string(userId)])
        return result
    }

    func removeFollower(_ userId: String) async throws {
        try await client.request(
            Endpoint(path: "/follows/followers/\(userId)", method: .DELETE)
        )
    }

    /// Signed in when there's a session, like `UserService.byUsername`: a private
    /// account shows its lists to its approved followers, which the server can
    /// only tell from the token (anonymous, it answered 403 and the list stayed
    /// empty). The route only soft-authenticates.
    func followers(of userId: String) async throws -> [User] {
        struct R: Decodable { let users: [User] }
        let result = try await client.request(
            Endpoint(path: "/users/\(userId)/followers", method: .GET),
            as: R.self
        )
        return result.users
    }

    func following(of userId: String) async throws -> [User] {
        struct R: Decodable { let users: [User] }
        let result = try await client.request(
            Endpoint(path: "/users/\(userId)/following", method: .GET),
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
