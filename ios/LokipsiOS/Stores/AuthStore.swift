import Foundation
import SwiftUI

@Observable
@MainActor
final class AuthStore {
    enum Phase: Equatable {
        case bootstrapping
        case signedOut
        case signedIn(User)
        case pendingEmailVerification(email: String)
    }

    private(set) var phase: Phase = .bootstrapping

    /// The backend is in maintenance mode (503 + `error: "MaintenanceMode"` on
    /// every route but `/health`). Kept OUT of `Phase` on purpose: phase writes
    /// go through `transition(to:)`, which parks them in `heldPhase` while an
    /// auth flow holds the UI — maintenance has to take over immediately and
    /// outrank every phase, held or not.
    ///
    /// One-way by design. Nothing clears this but a relaunch: the flag says the
    /// server told us it is down, and only a fresh launch re-checks.
    private(set) var isMaintenance = false

    private(set) var isAuthFlowHeld = false

    private var heldPhase: Phase?

    private(set) var lastError: APIError?

    @ObservationIgnored var onAccountScopedReset: (() -> Void)?

    private var sessionEpoch = 0

    /// Sessions this store is done with — signed out here, or turned down and
    /// already dealt with: a late 401 for one of them changes nothing.
    @ObservationIgnored private var retiredTokens: Set<String> = []
    /// Sessions whose own check is under way (a switch, a refresh): their 401
    /// is handled where it lands, not again by the 401 notification.
    @ObservationIgnored private var checkingTokens: Set<String> = []

    private var pendingPreviousUser: User?

    /// What `heldPhase` was when a held signup parked its pending phase there —
    /// almost always nil — so `abandonPendingSignup` can put it back.
    private var heldPhaseBeforeSignup: Phase?

    /// Follow requests (to private accounts) this session sent and hasn't
    /// withdrawn, keyed by the signed-in account that sent them. Only a backend
    /// older than Blank 67 needs it — the profile then says nothing about a
    /// pending request, and without this "Requested" turned back into "Follow"
    /// on a refresh. In memory only; the server's `isFollowRequested` is the
    /// real record.
    private var followRequestIds: [String: Set<String>] = [:]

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

        // 401s from the client this store signs in through (HTTPClient.shared
        // in the app, so every request's).
        NotificationCenter.default.addObserver(
            forName: .lokipsUnauthorized,
            object: service.client,
            queue: .main
        ) { [weak self] note in
            let rejected = note.userInfo?[HTTPClient.rejectedTokenKey] as? String
            let wasCurrent = note.userInfo?[HTTPClient.rejectedWasCurrentKey] as? Bool ?? false
            Task { @MainActor in
                await self?.sessionRejected(token: rejected, wasCurrent: wasCurrent)
            }
        }

        NotificationCenter.default.addObserver(
            forName: .lokipsMaintenance,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.isMaintenance = true
            }
        }
    }

    private var effectivePhase: Phase { heldPhase ?? phase }

    #if DEBUG
    /// Signs in a stub session for the UI tour, without a request, a token
    /// or anything written to the keychain. Debug builds only, and only
    /// when the launch argument is present (`UITestStubs`).
    func useStubSession(_ user: User) {
        phase = .signedIn(user)
    }
    #endif

    private func transition(to newPhase: Phase) {
        if isAuthFlowHeld {
            heldPhase = newPhase
        } else {
            phase = newPhase
        }
    }

    func holdAuthFlow() {
        isAuthFlowHeld = true
    }

    func releaseAuthFlow() {
        guard isAuthFlowHeld else { return }
        isAuthFlowHeld = false
        if let held = heldPhase {
            heldPhase = nil
            phase = held
        }
    }

    func bootstrap() async {
        if await tokenStore.read() != nil, let cached = loadCachedUser() {
            transition(to: .signedIn(cached))
        }
        await refreshMe(silently: true)
    }

    func refreshMe(silently: Bool = false) async {
        let epoch = sessionEpoch
        guard let token = await tokenStore.read() else {
            transition(to: .signedOut)
            return
        }
        checkingTokens.insert(token)
        defer { checkingTokens.remove(token) }
        do {
            let user = try await service.me()
            guard epoch == sessionEpoch else { return }
            transition(to: .signedIn(user))
            saveCachedUser(user)
            await refreshSavedAccount(user, createIfMissing: true)
        } catch APIError.unauthorized {
            guard epoch == sessionEpoch else { return }
            await activeSessionEnded(token: token)
        } catch let error as APIError {
            guard epoch == sessionEpoch else { return }
            if !silently { lastError = error }
            if case .bootstrapping = effectivePhase {
                transition(to: .signedOut)
            }
        } catch {
            guard epoch == sessionEpoch else { return }
            if case .bootstrapping = effectivePhase {
                transition(to: .signedOut)
            }
        }
    }

    /// B9: set when the server asked for a two-step code instead of signing
    /// in. The login screen shows the code step while it isn't nil.
    private(set) var twoStepChallengeId: String?

    func cancelTwoStep() { twoStepChallengeId = nil }

    func signIn(identifier: String, password: String) async {
        lastError = nil
        twoStepChallengeId = nil
        do {
            let outcome = try await service.signInOrChallenge(
                .init(identifier: identifier, password: password)
            )
            guard case .signedIn(let response) = outcome else {
                if case .twoStep(let challengeId) = outcome { twoStepChallengeId = challengeId }
                return
            }
            sessionEpoch += 1
            await tokenStore.write(response.token)
            if response.user.id != user?.id {
                onAccountScopedReset?()
            }
            transition(to: .signedIn(response.user))
            saveCachedUser(response.user)
            MultiAccountStore.upsert(token: response.token, user: response.user)
            await Analytics.shared.track(.loginSucceeded, ["method": .string("email")])
        } catch let error as APIError {
            lastError = error
            await Analytics.shared.track(.loginFailed, [
                "method": .string("email"),
                "reason": .string(AnalyticsReason.of(error)),
            ])
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
            await Analytics.shared.track(.loginFailed, [
                "method": .string("email"),
                "reason": .string("network"),
            ])
        }
    }

    /// Takes a finished login answer, whichever path produced it — the
    /// password step, the two-step code, or a passkey (B9).
    func adopt(_ response: AuthResponse, method: String = "passkey") async {
        twoStepChallengeId = nil
        sessionEpoch += 1
        await tokenStore.write(response.token)
        if response.user.id != user?.id { onAccountScopedReset?() }
        transition(to: .signedIn(response.user))
        saveCachedUser(response.user)
        MultiAccountStore.upsert(token: response.token, user: response.user)
        await Analytics.shared.track(.loginSucceeded, ["method": .string(method)])
    }

    /// B9: finishes a login the server held for a code (C4.2).
    func completeTwoStep(code: String?, backupCode: String?) async {
        guard let challengeId = twoStepChallengeId else { return }
        lastError = nil
        do {
            let response = try await service.completeTwoStep(
                challengeId: challengeId, code: code, backupCode: backupCode
            )
            await adopt(response, method: "two_step")
        } catch let error as APIError {
            lastError = error
            await Analytics.shared.track(.loginFailed, [
                "method": .string("two_step"),
                "reason": .string(AnalyticsReason.of(error)),
            ])
        } catch {
            lastError = .server(statusCode: 0, message: "Sign-in failed", requestId: nil)
        }
    }

    func signUp(
        name: String,
        username: String,
        email: String,
        password: String,
        type: UserType = .individual,
        interests: [String] = [],
        inviteCode: String? = nil
    ) async {
        lastError = nil
        do {
            let response = try await service.signUp(.init(
                name: name,
                username: username,
                email: email,
                password: password,
                type: type,
                interests: interests,
                inviteCode: inviteCode
            ))
            // Signing up again while a pending signup is in force (a screen
            // that went back without abandoning it) must not overwrite what the
            // first one replaced: `user` reads nil under the pending phase.
            if case .pendingEmailVerification = effectivePhase {} else {
                pendingPreviousUser = user
                heldPhaseBeforeSignup = heldPhase
            }
            let target = response.email.isEmpty ? email : response.email
            transition(to: .pendingEmailVerification(email: target))
            await Analytics.shared.track(.otpSent, ["channel": .string("email")])
        } catch let error as APIError {
            lastError = error
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }

    /// Back from the email-code step of a signup screen that holds the auth
    /// flow (`SignupView`, `CreateCompanyView`): forget the pending signup and
    /// nothing else. The screen under the hold never stopped showing what it
    /// showed before — signed out, or the account being added to — so dropping
    /// the parked pending phase is the whole job. Unlike `cancelPendingSignup`
    /// it never signs out or switches accounts, so the form keeps every field
    /// and can be sent again; re-posting `/auth/signup` for the same email
    /// replaces the server's pending row.
    func abandonPendingSignup() {
        guard case .pendingEmailVerification = effectivePhase else { return }
        let previous = pendingPreviousUser
        pendingPreviousUser = nil
        lastError = nil
        if isAuthFlowHeld {
            heldPhase = heldPhaseBeforeSignup
        } else {
            transition(to: previous.map { .signedIn($0) } ?? .signedOut)
        }
        heldPhaseBeforeSignup = nil
    }

    func cancelPendingSignup() async {
        if case .pendingEmailVerification = effectivePhase {
            let previous = pendingPreviousUser
            pendingPreviousUser = nil
            heldPhaseBeforeSignup = nil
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

    func switchAccount(to id: String) async {
        guard let account = MultiAccountStore.accounts.first(where: { $0.id == id }) else { return }
        let previous = user
        if let previous, previous.id != id {
            await refreshSavedAccount(previous)
        }
        guard await activate(account) == .rejected else { return }
        // That account's session had ended (signed out on another device, a
        // password reset there): it's dropped, and the app stays with the
        // account it was on — never the sign-in screen while one is left.
        ToastCenter.shared.show("@\(account.username) was signed out. Log in to add it again.",
                                systemImage: "person.crop.circle.badge.exclamationmark")
        if let previous, previous.id != id,
           let saved = MultiAccountStore.accounts.first(where: { $0.id == previous.id }),
           await activate(saved) == .active {
            return
        }
        await continueWithNextAccount(after: id)
    }

    /// Logs this account out — this account only (client 2026-10-08: logging
    /// one out logged every account on the device out). Its session is
    /// revoked, and the next saved account, the first the switcher lists,
    /// takes over; the sign-in screen only when none is left.
    func signOut() async {
        let leavingId = user?.id
        if let token = await tokenStore.read() { retiredTokens.insert(token) }
        if let leavingId { MultiAccountStore.remove(leavingId) }
        try? await service.signOut()
        await continueWithNextAccount(after: leavingId)
    }

    /// The server turned a session down (HTTPClient's 401 notification).
    /// `wasCurrent`: it was the session in use, not one a request carried from
    /// before a switch or a logout.
    private func sessionRejected(token: String?, wasCurrent: Bool) async {
        // A request without a session, or one this store is done with or
        // checking itself: nothing more to do.
        guard let token, !retiredTokens.contains(token), !checkingTokens.contains(token) else { return }
        if wasCurrent {
            await activeSessionEnded(token: token)
        } else {
            // Another account's session (a request from before a switch): only
            // its saved row goes. The account in use is untouched.
            retiredTokens.insert(token)
            MultiAccountStore.removeByToken(token)
        }
    }

    /// The account in use was turned away — signed out on another device, a
    /// password reset there, the account gone. Only it goes: the next saved
    /// account takes over, as when it logs out.
    private func activeSessionEnded(token: String) async {
        retiredTokens.insert(token)
        let leaving = user
        MultiAccountStore.removeByToken(token)
        if let id = leaving?.id { MultiAccountStore.remove(id) }
        await tokenStore.deleteIfCurrent(token)
        if let leaving, !MultiAccountStore.accounts.isEmpty {
            ToastCenter.shared.show("@\(leaving.username) was signed out.",
                                    systemImage: "person.crop.circle.badge.exclamationmark")
        }
        await continueWithNextAccount(after: leaving?.id)
    }

    /// The next saved account that still has a session — newest first, the
    /// switcher's order — becomes the one in use; one that doesn't is dropped
    /// on the way. Signed out only when none is left.
    private func continueWithNextAccount(after leavingId: String?) async {
        var tried: Set<String> = []
        if let leavingId { tried.insert(leavingId) }
        while let next = MultiAccountStore.accounts.first(where: { !tried.contains($0.id) }) {
            tried.insert(next.id)
            switch await activate(next) {
            case .active, .unavailable: return
            case .rejected: continue
            }
        }
        forceSignOut()
    }

    private enum Activation { case active, rejected, unavailable }

    /// Makes `account` the one in use: its token stored, its profile fetched.
    /// `.rejected` when its session has ended (the account is dropped),
    /// `.unavailable` when the server couldn't be asked (sign-in screen, error
    /// shown, saved accounts kept).
    private func activate(_ account: SavedAccount) async -> Activation {
        sessionEpoch += 1
        let epoch = sessionEpoch
        await tokenStore.write(account.token)
        onAccountScopedReset?()
        cache.removeObject(forKey: userCacheKey)
        transition(to: .bootstrapping)
        checkingTokens.insert(account.token)
        defer { checkingTokens.remove(account.token) }
        do {
            let me = try await service.me()
            // A later switch or sign-out took over meanwhile: it decides.
            guard epoch == sessionEpoch else { return .active }
            transition(to: .signedIn(me))
            saveCachedUser(me)
            MultiAccountStore.upsert(token: account.token, user: me)
            return .active
        } catch APIError.unauthorized {
            retiredTokens.insert(account.token)
            MultiAccountStore.remove(account.id)
            await tokenStore.deleteIfCurrent(account.token)
            return .rejected
        } catch let error as APIError {
            guard epoch == sessionEpoch else { return .active }
            lastError = error
            transition(to: .signedOut)
            return .unavailable
        } catch {
            guard epoch == sessionEpoch else { return .active }
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
            transition(to: .signedOut)
            return .unavailable
        }
    }

    /// The session's saved account goes too: left behind, it reads as live
    /// until its JWT expires and the login guard turns its owner away.
    private func forceSignOut() {
        sessionEpoch += 1
        if let id = user?.id { MultiAccountStore.remove(id) }
        Task {
            if let token = await tokenStore.read() {
                MultiAccountStore.removeByToken(token)
            }
            await tokenStore.delete()
        }
        cache.removeObject(forKey: userCacheKey)
        // Now rather than when the app hears the new phase: a feed still
        // loading for the old session would land (anonymous, its token gone)
        // and its rows report views on the way out.
        onAccountScopedReset?()
        transition(to: .signedOut)
    }

    @discardableResult
    func updateProfile(_ updates: UpdateProfilePayload) async -> Bool {
        lastError = nil
        let epoch = sessionEpoch
        do {
            let user = try await service.updateProfile(updates)
            guard epoch == sessionEpoch else { return false }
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

    func requestPhoneOTP(_ e164: String) async throws {
        try await service.requestPhoneVerification(phone: e164)
    }

    func confirmPhoneOTP(_ e164: String, code: String) async throws {
        let user = try await service.confirmPhoneVerification(phone: e164, code: code)
        transition(to: .signedIn(user))
        saveCachedUser(user)
    }

    func requestEmailOTP() async throws {
        guard let email = pendingEmail ?? user?.email else { return }
        try await service.requestEmailVerification(email: email)
    }

    func confirmEmailOTP(code: String) async throws {
        guard let email = pendingEmail ?? user?.email else { return }
        let response: EmailVerifyConfirmResponse
        do {
            response = try await service.confirmEmailVerification(email: email, code: code)
        } catch {
            await Analytics.shared.track(.otpFailed, [
                "channel": .string("email"),
                "reason": .string(AnalyticsReason.of(error)),
            ])
            throw error
        }
        await Analytics.shared.track(.otpVerified, ["channel": .string("email")])
        if let session = response.session {
            pendingPreviousUser = nil
            heldPhaseBeforeSignup = nil
            sessionEpoch += 1
            await tokenStore.write(session.token)
            if session.user.id != user?.id {
                onAccountScopedReset?()
            }
            transition(to: .signedIn(session.user))
            saveCachedUser(session.user)
            MultiAccountStore.upsert(token: session.token, user: session.user)
            await Analytics.shared.track(.signupCompleted, ["method": .string("email")])
        } else {
            await refreshMe(silently: true)
        }
    }

    func completeOnboarding(interests: [String], follow: [String]) async {
        do {
            let user = try await service.completeOnboarding(
                interests: interests,
                follow: follow
            )
            transition(to: .signedIn(user))
            saveCachedUser(user)
            await Analytics.shared.track(.onboardingInterestsSaved, [
                "topics": .strings(interests),
                "count": .int(interests.count),
            ])
            await Analytics.shared.track(.onboardingFollowsSaved, ["count": .int(follow.count)])
        } catch let error as APIError {
            lastError = error
        } catch {
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }

    /// A follow, unfollow or follow request the server just confirmed — call it
    /// after every successful `FollowService.follow` / `unfollow`, wherever the
    /// button lives. Without it the signed-in user's `followingList` (fetched at
    /// sign-in) went stale, and every screen deriving "Following" from it —
    /// a profile after a refresh, a post's menu, the Clips pill — read
    /// "Follow" again (Blank 67 B7).
    ///
    /// Updates the cached signed-in user (persisted, so a relaunch agrees) and
    /// its `following` count, remembers a pending request for servers that
    /// don't report one, and moves the target's cached profile
    /// (`ProfileCache`) to match: `followers` from the server's count when it
    /// sent one, otherwise ±1 only when the follow really changed.
    func setFollowing(userId: String, following: Bool, requested: Bool = false, followers: Int? = nil) {
        guard var me = user, me.id != userId else { return }
        let wasFollowing = me.followingList.contains(userId)

        var requests = followRequestIds[me.id] ?? []
        if requested && !following { requests.insert(userId) } else { requests.remove(userId) }
        followRequestIds[me.id] = requests

        ProfileCache.noteFollow(
            of: userId,
            following: following,
            requested: requested && !following,
            followers: followers,
            delta: following == wasFollowing ? 0 : (following ? 1 : -1)
        )

        guard following != wasFollowing else { return }
        if following {
            me.followingList.append(userId)
            me.following += 1
        } else {
            me.followingList.removeAll { $0 == userId }
            me.following = max(0, me.following - 1)
        }
        // In place, not through `transition`: the same account with one more
        // (or fewer) follow is not a phase change, and must not be parked
        // behind a held auth flow.
        if case .signedIn(let held)? = heldPhase, held.id == me.id { heldPhase = .signedIn(me) }
        if case .signedIn(let shown) = phase, shown.id == me.id { phase = .signedIn(me) }
        saveCachedUser(me)
        if ProfileCache.cached(me.username) != nil { ProfileCache.store(me) }
    }

    /// The signed-in account has a follow request out to `userId` (see
    /// `followRequestIds`).
    func hasRequestedToFollow(_ userId: String) -> Bool {
        guard let me = user?.id else { return false }
        return followRequestIds[me]?.contains(userId) ?? false
    }

    private func refreshSavedAccount(_ user: User, createIfMissing: Bool = false) async {
        if let ownToken = MultiAccountStore.token(for: user.id) {
            MultiAccountStore.upsert(token: ownToken, user: user)
        } else if createIfMissing, let token = await tokenStore.read() {
            MultiAccountStore.upsert(token: token, user: user)
        }
    }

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

extension AuthStore {
    var user: User? {
        if case .signedIn(let u) = effectivePhase { return u }
        return nil
    }

    var isSignedIn: Bool {
        if case .signedIn = effectivePhase { return true }
        return false
    }

    var pendingEmail: String? {
        if case .pendingEmailVerification(let email) = effectivePhase { return email }
        return nil
    }
}

private struct AuthStoreKey: @preconcurrency EnvironmentKey {
    @MainActor static let defaultValue = AuthStore()
}

extension EnvironmentValues {
    var authStore: AuthStore {
        get { self[AuthStoreKey.self] }
        set { self[AuthStoreKey.self] = newValue }
    }
}
