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

    /// POST /auth/signup. The account is NOT created here any more — the
    /// backend only reserves the name/email for 24h and emails a 6-digit code.
    /// The session comes from `confirmEmailVerification` once the code lands.
    func signUp(_ payload: SignUpPayload) async throws -> SignUpPendingResponse {
        try await client.request(
            Endpoint(
                path: "/auth/signup",
                method: .POST,
                body: payload,
                requiresAuth: false
            ),
            as: SignUpPendingResponse.self
        )
    }

    /// GET /auth/exists?identifier= — is this email/username registered?
    /// Pre-password check in the add-account flow.
    func exists(identifier: String) async throws -> ExistsResponse {
        try await client.request(
            Endpoint(
                path: "/auth/exists",
                method: .GET,
                query: [.init(name: "identifier", value: identifier)],
                requiresAuth: false
            ),
            as: ExistsResponse.self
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

    // MARK: - Change password (in place, authed)

    /// POST /auth/change-password. Bearer-authed; the server verifies
    /// `currentPassword` before accepting the new one and answers 400
    /// "Current password is incorrect." when it doesn't match.
    func changePassword(current: String, new: String) async throws {
        try await client.request(
            Endpoint(
                path: "/auth/change-password",
                method: .POST,
                body: ChangePasswordPayload(currentPassword: current, newPassword: new)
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

    /// POST /auth/email-verify/confirm. Two shapes on the wire:
    ///  - a pending signup was confirmed → `{ ok, token, user }`; the account
    ///    is created right here and this is where the client gets its session;
    ///  - an existing user re-verifying their email → `{ ok }` only.
    @discardableResult
    func confirmEmailVerification(email: String, code: String) async throws -> EmailVerifyConfirmResponse {
        try await client.request(
            Endpoint(
                path: "/auth/email-verify/confirm",
                method: .POST,
                body: ["email": email, "code": code],
                requiresAuth: false
            ),
            as: EmailVerifyConfirmResponse.self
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

struct ChangePasswordPayload: Encodable {
    let currentPassword: String
    let newPassword: String
}

struct AuthResponse: Decodable {
    let token: String
    let user: User
}

/// `201` from `POST /auth/signup`. The account is NOT created yet — the
/// backend only reserves the name/email for 24h and emails a 6-digit code.
/// There is no token and no user until `email-verify/confirm` succeeds, which
/// is what stops an abandoned signup from permanently burning a username.
///
/// `devCode` is echoed by non-production backends only.
struct SignUpPendingResponse: Decodable {
    var pending: Bool = true
    var email: String = ""
    var expiresAt: Int64?
    var devCode: String?

    enum CodingKeys: String, CodingKey { case pending, email, expiresAt, devCode }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        pending = try c.decodeIfPresent(Bool.self, forKey: .pending) ?? true
        email = try c.decodeIfPresent(String.self, forKey: .email) ?? ""
        expiresAt = try c.decodeIfPresent(Int64.self, forKey: .expiresAt)
        devCode = try c.decodeIfPresent(String.self, forKey: .devCode)
    }
}

/// `POST /auth/email-verify/confirm` — `token`/`user` are present only when a
/// pending signup was just confirmed (the account was created by this call).
struct EmailVerifyConfirmResponse: Decodable {
    var ok: Bool = true
    var token: String?
    var user: User?

    enum CodingKeys: String, CodingKey { case ok, token, user }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        token = try c.decodeIfPresent(String.self, forKey: .token)
        user = try c.decodeIfPresent(User.self, forKey: .user)
    }

    /// The `{ ok, token, user }` branch — a brand-new account was just created.
    var session: AuthResponse? {
        guard let token, let user else { return nil }
        return AuthResponse(token: token, user: user)
    }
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
    var address: String?
    var phone: String?
    var phoneVerified: Bool?
    var openToWork: Bool?
    var isHiring: Bool?
    var birthday: String?
    var skills: [String]?
    var isPrivate: Bool?
    var allowMessages: Bool?
    /// "everyone" | "following" | "followers".
    var whoCanMessage: String?
    var interests: [String]?
}

/// Most user-returning endpoints wrap the user in `{ user: ... }`.
struct UserEnvelope: Decodable {
    let user: User
}
