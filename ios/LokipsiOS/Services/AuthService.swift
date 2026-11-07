import Foundation

struct AuthService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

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

    /// Is `username` free to sign up with? Exact and case-insensitive, against
    /// registered accounts only. Servers before Blank 67 don't have it (404) —
    /// see `UsernameAvailability.check`.
    func usernameAvailable(_ username: String) async throws -> UsernameAvailableResponse {
        try await client.request(
            Endpoint(
                path: "/auth/username-available",
                method: .GET,
                query: [.init(name: "username", value: username)],
                requiresAuth: false
            ),
            as: UsernameAvailableResponse.self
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

    /// B9 of `Lokips_Settings_iOS.md`. With two-step verification on, every
    /// login path answers `{ challenge: "two_step", challengeId }` instead
    /// of signing in (C4.2), so the answer is decoded leniently and the
    /// caller is told which of the two it got.
    func signInOrChallenge(_ payload: SignInPayload) async throws -> SignInOutcome {
        let answer = try await client.request(
            Endpoint(path: "/auth/login", method: .POST, body: payload, requiresAuth: false),
            as: LoginAnswer.self
        )
        return try answer.outcome()
    }

    func completeTwoStep(challengeId: String, code: String?, backupCode: String?) async throws -> AuthResponse {
        let answer = try await client.request(
            Endpoint(path: "/auth/login/two-step", method: .POST,
                     body: TwoStepLoginPayload(challengeId: challengeId, code: code, backupCode: backupCode),
                     requiresAuth: false),
            as: LoginAnswer.self
        )
        guard case .signedIn(let response) = try answer.outcome() else { throw APIError.invalidResponse }
        return response
    }

    /// C4.4, public so the login screen knows whether to offer a passkey.
    func authConfig() async throws -> AuthConfigResponse {
        try await client.request(
            Endpoint(path: "/auth/config", method: .GET, requiresAuth: false),
            as: AuthConfigResponse.self
        )
    }

    func passkeyLoginOptions() async throws -> PasskeyLoginOptions {
        try await client.request(
            Endpoint(path: "/auth/passkey/options", method: .POST, requiresAuth: false),
            as: PasskeyLoginOptions.self
        )
    }

    func passkeyLogin(_ credential: PasskeyCredentialBody) async throws -> AuthResponse {
        let answer = try await client.request(
            Endpoint(path: "/auth/passkey", method: .POST, body: credential, requiresAuth: false),
            as: LoginAnswer.self
        )
        guard case .signedIn(let response) = try answer.outcome() else { throw APIError.invalidResponse }
        return response
    }

    func signOut() async throws {
        try await client.request(
            Endpoint(path: "/auth/logout", method: .POST)
        )
    }

    func me() async throws -> User {
        let envelope = try await client.request(
            Endpoint(path: "/auth/me", method: .GET),
            as: UserEnvelope.self
        )
        return envelope.user
    }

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

    func changePassword(current: String, new: String) async throws {
        try await client.request(
            Endpoint(
                path: "/auth/change-password",
                method: .POST,
                body: ChangePasswordPayload(currentPassword: current, newPassword: new)
            )
        )
    }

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

    func requestPhoneVerification(phone: String) async throws {
        try await client.request(
            Endpoint(
                path: "/auth/phone-verify/request",
                method: .POST,
                body: ["phone": phone]
            )
        )
    }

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

    func updateProfile(_ updates: UpdateProfilePayload) async throws -> User {
        let envelope = try await client.request(
            Endpoint(path: "/users/me", method: .PATCH, body: updates),
            as: UserEnvelope.self
        )
        return envelope.user
    }
}

struct SignUpPayload: Encodable {
    let name: String
    let username: String
    let email: String
    let password: String
    var type: UserType = .individual
    var interests: [String] = []
    /// Refer & User Fest (A14). Left out of the JSON when nil.
    var inviteCode: String? = nil
}

/// `GET /auth/username-available`: `reason` is "taken", "invalid" (the format
/// is wrong) or null when available.
struct UsernameAvailableResponse: Decodable, Sendable {
    let available: Bool
    var reason: String?
}

/// The live check under a username field — sign-up step 2 and the company
/// wizard's "Company User ID".
///
/// A pending signup never holds its username (backend migration 051): the
/// name stays free until someone verifies an email with it, so this asks
/// about registered accounts only, and the server checks again when the
/// account is created (a 409 sends the person back to the username step).
enum UsernameAvailability: Equatable, Sendable {
    case available, taken, invalid
    /// The check itself failed — offline, rate-limited, a 5xx. The field says
    /// it couldn't check rather than claiming "available".
    case unknown

    /// `isTakenFallback` answers instead when the server has no
    /// `/auth/username-available` (a 404 from a backend older than Blank 67):
    /// each screen's previous check.
    static func check(
        _ username: String,
        service: AuthService = AuthService(),
        isTakenFallback: @Sendable (String) async throws -> Bool
    ) async -> UsernameAvailability {
        do {
            let answer = try await service.usernameAvailable(username)
            if answer.available { return .available }
            return answer.reason == "invalid" ? .invalid : .taken
        } catch {
            guard let apiError = error as? APIError, case .notFound = apiError else { return .unknown }
            do {
                return try await isTakenFallback(username) ? .taken : .available
            } catch {
                return .unknown
            }
        }
    }
}

/// The sign-up field a server refusal is about: a 409 naming the username —
/// taken when the account was sent, or by someone who verified an email with
/// it first ("username @x was just taken — go back and choose another") — or
/// the email. Sign-up screens take the person back to that field's step with
/// the server's own words; anything else stays where it happened.
enum SignupConflict: Equatable {
    case username(message: String)
    case email(message: String)

    init?(_ error: Error?) {
        guard case .conflict(let message)? = error as? APIError else { return nil }
        if message.localizedCaseInsensitiveContains("username") {
            self = .username(message: message)
        } else if message.localizedCaseInsensitiveContains("email") {
            self = .email(message: message)
        } else {
            return nil
        }
    }
}

struct SignInPayload: Encodable {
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

/// Signed in, or asked for a two-step code first (B9).
enum SignInOutcome: Sendable {
    case signedIn(AuthResponse)
    case twoStep(challengeId: String)
}

/// A login answer that may be either shape. Nothing else decodes this:
/// `AuthResponse` stays exactly as it was for the ~30 places that use it.
struct LoginAnswer: Decodable {
    let token: String?
    let user: User?
    let challenge: String?
    let challengeId: String?

    func outcome() throws -> SignInOutcome {
        if challenge == "two_step", let challengeId { return .twoStep(challengeId: challengeId) }
        guard let token, let user else { throw APIError.invalidResponse }
        return .signedIn(AuthResponse(token: token, user: user))
    }
}

struct TwoStepLoginPayload: Encodable {
    let challengeId: String
    let code: String?
    let backupCode: String?
}

struct AuthConfigResponse: Decodable, Sendable {
    let passkeys: Bool?
}

struct PasskeyLoginOptions: Decodable, Sendable {
    let challenge: String
}

/// The standard WebAuthn `AuthenticationResponseJSON`, built by
/// `PasskeyAuthority` (C4.4).
struct PasskeyCredentialBody: Encodable, Sendable {
    let json: JSONValue
    func encode(to encoder: Encoder) throws { try json.encode(to: encoder) }
}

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

    var session: AuthResponse? {
        guard let token, let user else { return nil }
        return AuthResponse(token: token, user: user)
    }
}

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
    var birthday: String?
    var skills: [String]?
    var isPrivate: Bool?
    var allowMessages: Bool?
    var whoCanMessage: String?
    var interests: [String]?
}

struct UserEnvelope: Decodable {
    let user: User
}
