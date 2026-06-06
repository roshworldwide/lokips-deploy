import Foundation

/// Thin wrapper over `HTTPClient` for the `/auth/*` and `/users/me` endpoints
/// that participate in authentication.
///
/// The service layer is intentionally dumb: each method maps to one HTTP
/// call and returns its decoded body. Caching, state mutation, and
/// side-effects are the AuthStore's job.
struct AuthService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    // MARK: - Sign up / Sign in

    func signUp(_ payload: SignUpPayload) async throws -> AuthResponse {
        try await client.request(
            Endpoint(
                path: "/auth/signup",
                method: .POST,
                body: payload,
                requiresAuth: false
            ),
            as: AuthResponse.self
        )
    }

    func signIn(_ payload: SignInPayload) async throws -> AuthResponse {
        try await client.request(
            Endpoint(
                path: "/auth/login",
                method: .POST,
                body: payload,
                requiresAuth: false
            ),
            as: AuthResponse.self
        )
    }

    func signOut() async throws {
        // Stateless JWT on the server — the endpoint just returns ok:true.
        // We call it for symmetry and so analytics/audit logs are complete.
        try await client.request(
            Endpoint(path: "/auth/logout", method: .POST)
        )
    }

    /// GET /auth/me. Throws `.unauthorized` if the JWT is missing/expired or
    /// the user row has been deleted on the server.
    func me() async throws -> User {
        let envelope = try await client.request(
            Endpoint(path: "/auth/me", method: .GET),
            as: UserEnvelope.self
        )
        return envelope.user
    }

    // MARK: - Password reset

    func requestPasswordReset(identifier: String) async throws {
        try await client.request(
            Endpoint(
                path: "/auth/password-reset/request",
                method: .POST,
                body: ["identifier": identifier],
                requiresAuth: false
            )
        )
    }

    /// Confirm with the 6-digit CODE the server emails (matches the web flow;
    /// the production reset email carries a code, not a token).
    func confirmPasswordReset(identifier: String, code: String, newPassword: String) async throws {
        try await client.request(
            Endpoint(
                path: "/auth/password-reset/confirm-code",
                method: .POST,
                body: ["identifier": identifier, "code": code, "password": newPassword],
                requiresAuth: false
            )
        )
    }

    // MARK: - Email verify

    func requestEmailVerification(email: String) async throws {
        try await client.request(
            Endpoint(
                path: "/auth/email-verify/request",
                method: .POST,
                body: ["email": email],
                requiresAuth: false
            )
        )
    }

    func confirmEmailVerification(email: String, code: String) async throws {
        try await client.request(
            Endpoint(
                path: "/auth/email-verify/confirm",
                method: .POST,
                body: ["email": email, "code": code],
                requiresAuth: false
            )
        )
    }

    // MARK: - Phone verify (OTP)

    /// POST /auth/phone-verify/request (authed, rate-limited). Sends an SMS OTP.
    func requestPhoneVerification(phone: String) async throws {
        try await client.request(
            Endpoint(
                path: "/auth/phone-verify/request",
                method: .POST,
                body: ["phone": phone]
            )
        )
    }

    /// POST /auth/phone-verify/confirm. On success the server sets `phone` +
    /// `phoneVerified` and returns the updated user.
    @discardableResult
    func confirmPhoneVerification(phone: String, code: String) async throws -> User {
        let envelope = try await client.request(
            Endpoint(
                path: "/auth/phone-verify/confirm",
                method: .POST,
                body: ["phone": phone, "code": code]
            ),
            as: UserEnvelope.self
        )
        return envelope.user
    }

    // MARK: - Onboarding

    func completeOnboarding(interests: [String], follow: [String]) async throws -> User {
        struct Body: Encodable { let interests: [String]; let follow: [String] }
        let envelope = try await client.request(
            Endpoint(
                path: "/auth/onboarding",
                method: .POST,
                body: Body(interests: interests, follow: follow)
            ),
            as: UserEnvelope.self
        )
        return envelope.user
    }

    // MARK: - Profile update (subset used during auth flows)

    /// PATCH /users/me. The full set of fields lives on `UserService`; we
    /// expose this convenience here so PhoneVerify / EditProfile can both
    /// reuse it without a circular import.
    func updateProfile(_ updates: UpdateProfilePayload) async throws -> User {
        let envelope = try await client.request(
            Endpoint(path: "/users/me", method: .PATCH, body: updates),
            as: UserEnvelope.self
        )
        return envelope.user
    }
}

// MARK: - Request / response payloads

struct SignUpPayload: Encodable {
    let name: String
    let username: String
    let email: String
    let password: String
    var type: UserType = .individual
    var interests: [String] = []
}

struct SignInPayload: Encodable {
    /// Backend accepts either email or username on the same field.
    let identifier: String
    let password: String
}

struct AuthResponse: Decodable {
    let token: String
    let user: User
}

/// All fields are optional; only set what you're changing. Phone-verify path
/// sets `phone` + `phoneVerified`. EditProfile sets name/bio/etc.
struct UpdateProfilePayload: Encodable {
    var name: String?
    var bio: String?
    var avatar: String?
    var banner: String?
    var tagline: String?
    var industry: String?
    var companySize: String?
    var country: String?
    var city: String?
    var description: String?
    var currentRole: String?
    var professionalCompany: String?
    var companyLink: String?
    var website: String?
    var location: String?
    var phone: String?
    var phoneVerified: Bool?
    var openToWork: Bool?
    var isHiring: Bool?
    var isPrivate: Bool?
    var allowMessages: Bool?
    var interests: [String]?
}

/// Most user-returning endpoints wrap the user in `{ user: ... }`.
struct UserEnvelope: Decodable {
    let user: User
}
