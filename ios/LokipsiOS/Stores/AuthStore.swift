import Foundation
import SwiftUI

/// App-wide auth state. Lives at the App level; injected into every view via
/// `Environment(\.authStore)`.
///
/// Three phases:
///   - `.bootstrapping` — initial launch; checking Keychain + hydrating
///   - `.signedOut` — no valid token; show AuthLanding
///   - `.signedIn(User)` — token + user ready; show MainTabView
///
/// Mutations always go through methods on this class — never reach into the
/// internals from views. That keeps the UI deterministic and lets us add
/// telemetry / undo / etc. later.
@Observable
@MainActor
final class AuthStore {
    enum Phase: Equatable {
        case bootstrapping
        case signedOut
        case signedIn(User)
    }

    private(set) var phase: Phase = .bootstrapping

    /// Last error from a sign-in / sign-up attempt. Views can read + display
    /// this; it's cleared on the next attempt.
    private(set) var lastError: APIError?

    private let service: AuthService
    private let tokenStore: TokenStore
    private let cache: UserDefaults
    private let userCacheKey = "lokips.cached_user"

    init(
        service: AuthService = AuthService(),
        tokenStore: TokenStore = .shared,
        cache: UserDefaults = .standard
    ) {
        self.service = service
        self.tokenStore = tokenStore
        self.cache = cache

        // React to global 401s from HTTPClient.
        NotificationCenter.default.addObserver(
            forName: .lokipsUnauthorized,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.forceSignOut()
            }
        }
    }

    // MARK: - Bootstrap

    /// Call once from `LokipsApp` on `.task` to decide whether the user is
    /// signed in. Tries the cached user first so we get a single-frame skip
    /// over the splash, then refreshes from `/auth/me` to catch profile
    /// changes since last launch.
    func bootstrap() async {
        // Optimistic: hand back the cached user immediately if a token exists.
        if await tokenStore.read() != nil, let cached = loadCachedUser() {
            phase = .signedIn(cached)
        }
        // Verify against the server.
        await refreshMe(silently: true)
    }

    /// GET /auth/me. If the token is bad, transitions to signedOut.
    /// `silently: true` suppresses error toasts during bootstrap.
    func refreshMe(silently: Bool = false) async {
        guard await tokenStore.read() != nil else {
            phase = .signedOut
            return
        }
        do {
            let user = try await service.me()
            phase = .signedIn(user)
            saveCachedUser(user)
        } catch APIError.unauthorized {
            forceSignOut()
        } catch let error as APIError {
            if !silently { lastError = error }
            // Keep current phase; don't strand a working user on a flaky network.
            if case .bootstrapping = phase {
                phase = .signedOut
            }
        } catch {
            if case .bootstrapping = phase {
                phase = .signedOut
            }
        }
    }

    // MARK: - Sign in / Sign up

    func signIn(identifier: String, password: String) async {
        lastError = nil
        do {
            let response = try await service.signIn(
                .init(identifier: identifier, password: password)
            )
            await tokenStore.write(response.token)
            phase = .signedIn(response.user)
            saveCachedUser(response.user)
            MultiAccountStore.upsert(token: response.token, user: response.user)
        } catch let error as APIError {
            lastError = error
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }

    func signUp(
        name: String,
        username: String,
        email: String,
        password: String,
        type: UserType = .individual,
        interests: [String] = []
    ) async {
        lastError = nil
        do {
            let response = try await service.signUp(.init(
                name: name,
                username: username,
                email: email,
                password: password,
                type: type,
                interests: interests
            ))
            await tokenStore.write(response.token)
            phase = .signedIn(response.user)
            saveCachedUser(response.user)
            MultiAccountStore.upsert(token: response.token, user: response.user)
        } catch let error as APIError {
            lastError = error
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }

    // MARK: - Multi-account

    /// Switch to another remembered account: swap the active JWT and re-bootstrap
    /// from /auth/me. Mirrors the web's `switchAccount`.
    func switchAccount(to id: String) async {
        guard let token = MultiAccountStore.token(for: id) else { return }
        await tokenStore.write(token)
        cache.removeObject(forKey: userCacheKey)
        phase = .bootstrapping
        await refreshMe()
    }

    // MARK: - Sign out

    func signOut() async {
        if let id = user?.id { MultiAccountStore.remove(id) }
        try? await service.signOut()
        forceSignOut()
    }

    /// Clear local state without round-tripping to the server. Used on 401.
    private func forceSignOut() {
        Task { await tokenStore.delete() }
        cache.removeObject(forKey: userCacheKey)
        phase = .signedOut
    }

    // MARK: - Profile updates

    func updateProfile(_ updates: UpdateProfilePayload) async {
        do {
            let user = try await service.updateProfile(updates)
            phase = .signedIn(user)
            saveCachedUser(user)
        } catch let error as APIError {
            lastError = error
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }

    /// Convenience for the phone-verify flow.
    /// PATCHes `{ phone, phoneVerified: true }`, then broadcast.
    /// Request an SMS OTP for the given E.164 number (rate-limited server-side).
    func requestPhoneOTP(_ e164: String) async throws {
        try await service.requestPhoneVerification(phone: e164)
    }

    /// Confirm the OTP. The server sets `phone` + `phoneVerified` and returns the
    /// refreshed user (phoneVerified can no longer be self-set via PATCH).
    func confirmPhoneOTP(_ e164: String, code: String) async throws {
        let user = try await service.confirmPhoneVerification(phone: e164, code: code)
        phase = .signedIn(user)
        saveCachedUser(user)
    }

    /// Email verification (post-signup gate). The confirm endpoint marks the
    /// account verified by email; we then reload /auth/me so the gate clears.
    func requestEmailOTP() async throws {
        guard let email = user?.email else { return }
        try await service.requestEmailVerification(email: email)
    }

    func confirmEmailOTP(code: String) async throws {
        guard let email = user?.email else { return }
        try await service.confirmEmailVerification(email: email, code: code)
        await refreshMe(silently: true)
    }

    /// Onboarding completion. Returns the refreshed user.
    func completeOnboarding(interests: [String], follow: [String]) async {
        do {
            let user = try await service.completeOnboarding(
                interests: interests,
                follow: follow
            )
            phase = .signedIn(user)
            saveCachedUser(user)
        } catch let error as APIError {
            lastError = error
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }

    // MARK: - Cached user (UserDefaults)

    private func loadCachedUser() -> User? {
        guard let data = cache.data(forKey: userCacheKey) else { return nil }
        return try? JSONDecoder().decode(User.self, from: data)
    }

    private func saveCachedUser(_ user: User) {
        if let data = try? JSONEncoder().encode(user) {
            cache.set(data, forKey: userCacheKey)
        }
    }
}

// MARK: - Convenience derived state

extension AuthStore {
    /// The current user if signed in, else nil. Lets views read user data
    /// without a full pattern-match on phase.
    var user: User? {
        if case .signedIn(let u) = phase { return u }
        return nil
    }

    var isSignedIn: Bool {
        if case .signedIn = phase { return true }
        return false
    }
}

// MARK: - Environment plumbing

private struct AuthStoreKey: EnvironmentKey {
    static let defaultValue = AuthStore()
}

extension EnvironmentValues {
    var authStore: AuthStore {
        get { self[AuthStoreKey.self] }
        set { self[AuthStoreKey.self] = newValue }
    }
}
