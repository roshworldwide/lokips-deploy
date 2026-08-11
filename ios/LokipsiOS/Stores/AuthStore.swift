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
        /// Signup accepted, awaiting the emailed OTP. The account does NOT
        /// exist yet (the backend only reserved the username/email), so there
        /// is no user and no token to hold — just the address the code went to.
        case pendingEmailVerification(email: String)
    }

    private(set) var phase: Phase = .bootstrapping

    /// While true, phase transitions are DEFERRED into `heldPhase` instead of
    /// being published — RootView keeps rendering the current phase. Used by the
    /// create-company wizard (a fullScreenCover over AuthLandingView): its
    /// signup → OTP confirm flips signedOut → pendingEmailVerification →
    /// signedIn mid-wizard, and publishing those would unmount the cover's host
    /// and tear the wizard down. Mirror of Android's `holdAuthFlow`.
    private(set) var isAuthFlowHeld = false

    /// The phase to publish once the held flow releases.
    private var heldPhase: Phase?

    /// Last error from a sign-in / sign-up attempt. Views can read + display
    /// this; it's cleared on the next attempt.
    private(set) var lastError: APIError?

    /// The account that was active when the pending signup started (adding a
    /// second account while signed in as A). Its token is still the one in the
    /// token store — signup writes nothing — so cancelling just restores it.
    private var pendingPreviousUser: User?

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

    // MARK: - Phase transitions (hold-aware)

    /// The phase auth LOGIC operates on: the deferred one while a flow is
    /// held, else the published one. Views route on `phase`; internals (and
    /// the `user`/`pendingEmail` conveniences) read this.
    private var effectivePhase: Phase { heldPhase ?? phase }

    /// All phase writes funnel through here so a held flow defers publication.
    private func transition(to newPhase: Phase) {
        if isAuthFlowHeld {
            heldPhase = newPhase
        } else {
            phase = newPhase
        }
    }

    /// Start deferring phase publication (see `isAuthFlowHeld`). Call from a
    /// flow presented over the auth landing that must survive phase flips.
    func holdAuthFlow() {
        isAuthFlowHeld = true
    }

    /// Stop deferring and publish whatever phase the held flow ended on.
    func releaseAuthFlow() {
        guard isAuthFlowHeld else { return }
        isAuthFlowHeld = false
        if let held = heldPhase {
            heldPhase = nil
            phase = held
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
            transition(to: .signedIn(cached))
        }
        // Verify against the server.
        await refreshMe(silently: true)
    }

    /// GET /auth/me. If the token is bad, transitions to signedOut.
    /// `silently: true` suppresses error toasts during bootstrap.
    func refreshMe(silently: Bool = false) async {
        guard await tokenStore.read() != nil else {
            transition(to: .signedOut)
            return
        }
        do {
            let user = try await service.me()
            transition(to: .signedIn(user))
            saveCachedUser(user)
            await refreshSavedAccount(user)
        } catch APIError.unauthorized {
            forceSignOut()
        } catch let error as APIError {
            if !silently { lastError = error }
            // Keep current phase; don't strand a working user on a flaky network.
            if case .bootstrapping = effectivePhase {
                transition(to: .signedOut)
            }
        } catch {
            if case .bootstrapping = effectivePhase {
                transition(to: .signedOut)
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
            transition(to: .signedIn(response.user))
            saveCachedUser(response.user)
            MultiAccountStore.upsert(token: response.token, user: response.user)
        } catch let error as APIError {
            lastError = error
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }

    /// POST /auth/signup. No token and no user come back any more — the
    /// account is only created once the emailed code is confirmed
    /// (`confirmEmailOTP`). Deliberately does NOT touch the token store: when
    /// a second account is being added, the current account's token must
    /// survive a cancelled signup.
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
            pendingPreviousUser = user
            let target = response.email.isEmpty ? email : response.email
            transition(to: .pendingEmailVerification(email: target))
        } catch let error as APIError {
            lastError = error
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }

    /// Cancel a half-finished, just-added account ("← Go back" from the email
    /// verification gate) WITHOUT revoking anything server-side.
    ///
    /// For a signup awaiting its code there is NOTHING to clean up — the
    /// account was never created. Just drop the reservation locally and put
    /// the previous account back on screen (its token was never overwritten).
    ///
    /// For a legacy signed-in-but-unverified account: drop the entry from the
    /// local switcher WITHOUT calling `signOut()` (that would revoke the
    /// brand-new session → "session expired" when re-selecting it later), then
    /// hand off to another remembered account or the landing screen.
    func cancelPendingSignup() async {
        if case .pendingEmailVerification = effectivePhase {
            let previous = pendingPreviousUser
            pendingPreviousUser = nil
            lastError = nil
            if let previous, await tokenStore.read() != nil {
                transition(to: .signedIn(previous))
            } else if let fallback = MultiAccountStore.accounts.first {
                await switchAccount(to: fallback.id)
            } else {
                forceSignOut()
            }
            return
        }

        let pendingId = user?.id
        if let pendingId { MultiAccountStore.remove(pendingId) }
        if let fallback = MultiAccountStore.accounts.first(where: { $0.id != pendingId }) {
            await switchAccount(to: fallback.id)
        } else {
            forceSignOut()
        }
    }

    // MARK: - Multi-account

    /// Activate a remembered account by replaying its stored JWT.
    ///
    /// If that token turns out to be DEAD (revoked server-side — e.g. an
    /// earlier sign-out of that account), every later switch would replay it
    /// and 401 "session expired" forever. So on `.unauthorized`: drop ONLY
    /// that account's row from the switcher (other accounts stay), surface the
    /// error, and land on the auth screen so a fresh sign-in mints a new
    /// session and re-saves the account.
    func switchAccount(to id: String) async {
        guard let token = MultiAccountStore.token(for: id) else { return }
        await tokenStore.write(token)
        cache.removeObject(forKey: userCacheKey)
        transition(to: .bootstrapping)
        do {
            let me = try await service.me()
            transition(to: .signedIn(me))
            saveCachedUser(me)
            MultiAccountStore.upsert(token: token, user: me)
        } catch APIError.unauthorized {
            MultiAccountStore.remove(id)
            await tokenStore.delete()
            cache.removeObject(forKey: userCacheKey)
            lastError = .unauthorized
            transition(to: .signedOut)
        } catch let error as APIError {
            lastError = error
            transition(to: .signedOut)
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
            transition(to: .signedOut)
        }
    }

    // MARK: - Sign out

    /// Sign out of the ACTIVE account only. With other remembered accounts
    /// present, the device is handed to the account that signed in EARLIEST
    /// (A → B → C: A signs out, B takes over — the switcher floats recents to
    /// the top, so the earliest is the LAST row). Only when no other account
    /// remains do we land on the auth screen. Mirrors Android
    /// `SessionManager.signOut`.
    func signOut() async {
        let leavingId = user?.id
        if let leavingId { MultiAccountStore.remove(leavingId) }
        try? await service.signOut()
        if let fallback = MultiAccountStore.accounts.last(where: { $0.id != leavingId }) {
            await switchAccount(to: fallback.id)
        } else {
            forceSignOut()
        }
    }

    /// Clear local state without round-tripping to the server. Used on 401.
    /// Also drops the switcher row holding this same (dead) token so a later
    /// account switch can't replay the revoked session (Android parity —
    /// `SessionManager.forceSignOut` → `MultiAccountStore.removeByToken`).
    private func forceSignOut() {
        Task {
            if let token = await tokenStore.read() {
                MultiAccountStore.removeByToken(token)
            }
            await tokenStore.delete()
        }
        cache.removeObject(forKey: userCacheKey)
        transition(to: .signedOut)
    }

    // MARK: - Profile updates

    /// PATCH /users/me. Returns whether the update landed so callers (e.g. the
    /// create-company profile mirror) can retry a best-effort write.
    @discardableResult
    func updateProfile(_ updates: UpdateProfilePayload) async -> Bool {
        lastError = nil
        do {
            let user = try await service.updateProfile(updates)
            transition(to: .signedIn(user))
            saveCachedUser(user)
            await refreshSavedAccount(user)
            return true
        } catch let error as APIError {
            lastError = error
            return false
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
            return false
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
        transition(to: .signedIn(user))
        saveCachedUser(user)
    }

    /// Email verification. Works both for a PENDING signup (the code confirms
    /// the reservation and creates the account) and for an existing signed-in
    /// account re-verifying its address.
    func requestEmailOTP() async throws {
        guard let email = pendingEmail ?? user?.email else { return }
        try await service.requestEmailVerification(email: email)
    }

    /// Confirm an emailed code. Two outcomes, matching the backend:
    ///  - a PENDING signup was confirmed: the account was created by this call
    ///    and the response carries `{ token, user }` — persist it, remember it
    ///    in the switcher and go signedIn (the root gate then advances to
    ///    onboarding);
    ///  - an already-signed-in user re-verified their address: `{ ok }` only,
    ///    so just refresh `/auth/me` as before.
    func confirmEmailOTP(code: String) async throws {
        guard let email = pendingEmail ?? user?.email else { return }
        let response = try await service.confirmEmailVerification(email: email, code: code)
        if let session = response.session {
            pendingPreviousUser = nil
            await tokenStore.write(session.token)
            transition(to: .signedIn(session.user))
            saveCachedUser(session.user)
            MultiAccountStore.upsert(token: session.token, user: session.user)
        } else {
            await refreshMe(silently: true)
        }
    }

    /// Onboarding completion. Returns the refreshed user.
    func completeOnboarding(interests: [String], follow: [String]) async {
        do {
            let user = try await service.completeOnboarding(
                interests: interests,
                follow: follow
            )
            transition(to: .signedIn(user))
            saveCachedUser(user)
        } catch let error as APIError {
            lastError = error
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }

    /// Keep this account's entry in the switcher (MultiAccountStore) in sync
    /// with the latest profile. Without this, the switcher shows the
    /// name+avatar frozen at sign-in and never reflects a later profile edit.
    private func refreshSavedAccount(_ user: User) async {
        guard let token = await tokenStore.read() else { return }
        MultiAccountStore.upsert(token: token, user: user)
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
    /// without a full pattern-match on phase. Reads the EFFECTIVE phase so a
    /// held flow (create-company wizard) sees its own progress.
    var user: User? {
        if case .signedIn(let u) = effectivePhase { return u }
        return nil
    }

    var isSignedIn: Bool {
        if case .signedIn = effectivePhase { return true }
        return false
    }

    /// Non-nil while a signup is awaiting its emailed code (no account yet).
    var pendingEmail: String? {
        if case .pendingEmailVerification(let email) = effectivePhase { return email }
        return nil
    }
}

// MARK: - Environment plumbing

private struct AuthStoreKey: EnvironmentKey {
    @MainActor static let defaultValue = AuthStore()
}

extension EnvironmentValues {
    var authStore: AuthStore {
        get { self[AuthStoreKey.self] }
        set { self[AuthStoreKey.self] = newValue }
    }
}
