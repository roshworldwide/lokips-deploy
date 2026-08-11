import Foundation

struct UserService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// Lookup by username (the URL identifier used everywhere in the web app
    /// — never use raw IDs in routes).
    ///
    /// A withheld profile (that account blocked the viewer, or it's private
    /// and the viewer doesn't follow it) comes back trimmed to
    /// id/username/name with the gate flag repeated at the envelope level;
    /// fold it onto the user so callers only check `user.hasBlockedYou` /
    /// `user.isLocked`.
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

    /// Who to follow — real recommendations with a popular/random fallback, so
    /// the panel is never empty while data is still being built. Onboarding
    /// used to fake this with `search("a")`, which just matched any name
    /// containing an "a" (client 2026-08-10).
    ///
    /// `interests` is only needed at signup, before they are saved; `context`
    /// is `"signup"` (pins the internal Lokips accounts to the top) or
    /// `"general"` (the default).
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
