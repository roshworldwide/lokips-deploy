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
