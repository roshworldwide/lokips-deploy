import Foundation

struct UserService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// Lookup by username (the URL identifier used everywhere in the web app
    /// — never use raw IDs in routes).
    func byUsername(_ username: String) async throws -> User {
        let env = try await client.request(
            Endpoint(path: "/users/\(username)", method: .GET, requiresAuth: false),
            as: UserEnvelope.self
        )
        return env.user
    }

    /// Quick-search the user table by username/name. Used by mention picker,
    /// search dropdown, follow suggestions.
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

    /// Self-verify endpoint (mock — no real verification flow yet on the
    /// backend). Returns the updated user with `isVerified = true`.
    func selfVerify() async throws -> User {
        let env = try await client.request(
            Endpoint(path: "/users/me/verify", method: .POST),
            as: UserEnvelope.self
        )
        return env.user
    }

    /// Permanently delete the signed-in account (Apple Guideline 5.1.1(v)).
    /// Backend soft-deletes + revokes all sessions; the caller must then sign out.
    func deleteAccount() async throws {
        try await client.request(Endpoint(path: "/users/me", method: .DELETE))
    }

    /// Recent profile visitors. Only the profile owner can see this.
    func profileViews(forUserId userId: String) async throws -> [ProfileVisit] {
        struct R: Decodable { let views: [ProfileVisit] }
        let result = try await client.request(
            Endpoint(path: "/users/\(userId)/profile-views", method: .GET),
            as: R.self
        )
        return result.views
    }
}

/// One profile-view event.
struct ProfileVisit: Decodable, Identifiable, Hashable {
    /// Unix-ms when the view happened. Used as the id (unique enough for UI).
    let ts: Int64
    let viewer: UserStub?

    var id: Int64 { ts }
}
