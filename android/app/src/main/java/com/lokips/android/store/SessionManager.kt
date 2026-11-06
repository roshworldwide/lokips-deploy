package com.lokips.android.store

import android.content.Context
import com.lokips.android.core.auth.TokenStore
import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.AuthEventBus
import com.lokips.android.data.model.AuthResponse
import com.lokips.android.data.model.UpdateProfilePayload
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.AuthRepository
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** Top-level auth phase — port of iOS `AuthStore.Phase`. */
sealed interface AuthPhase {
    data object Bootstrapping : AuthPhase
    data object SignedOut : AuthPhase
    data class SignedIn(val user: User) : AuthPhase

    /**
     * Signup accepted, awaiting the emailed OTP. The account does NOT exist yet
     * (the backend only reserved the username/email), so there is no user and no
     * token to hold — just the address the code went to.
     */
    data class PendingEmailVerification(val email: String) : AuthPhase
}

/**
 * App-wide auth state — the Android parallel of iOS `AuthStore`. Hilt singleton
 * (app-graph), exposed as a [StateFlow] the root gate collects. All mutations go
 * through methods here; views never touch the internals.
 */
@Singleton
class SessionManager @Inject constructor(
    private val authRepository: AuthRepository,
    private val tokenStore: TokenStore,
    private val authEventBus: AuthEventBus,
    private val multiAccountStore: MultiAccountStore,
    private val json: Json,
    private val pushTokenStore: PushTokenStore,
    private val referInviteStore: com.lokips.android.core.refer.ReferInviteStore,
    @ApplicationContext context: Context,
    @ApplicationScope scope: CoroutineScope,
) {
    private val cache = context.getSharedPreferences("lokips_session", Context.MODE_PRIVATE)

    private val _phase = MutableStateFlow<AuthPhase>(AuthPhase.Bootstrapping)
    val phase: StateFlow<AuthPhase> = _phase.asStateFlow()

    /** Last sign-in / sign-up error; cleared on the next attempt. */
    private val _lastError = MutableStateFlow<ApiError?>(null)
    val lastError: StateFlow<ApiError?> = _lastError.asStateFlow()

    val user: User? get() = (_phase.value as? AuthPhase.SignedIn)?.user
    val isSignedIn: Boolean get() = _phase.value is AuthPhase.SignedIn

    /** Non-null while a signup is awaiting its emailed code (no account yet). */
    val pendingEmail: String?
        get() = (_phase.value as? AuthPhase.PendingEmailVerification)?.email

    /**
     * The account that was active when the pending signup started (adding a second
     * account while signed in as A). Its token is still the one in [tokenStore] —
     * signup writes nothing — so cancelling just restores this phase.
     */
    private var pendingPreviousUser: User? = null

    init {
        // React to global 401s from the network layer (iOS: .lokipsUnauthorized).
        scope.launch { authEventBus.unauthorized.collect { forceSignOut() } }
    }

    // MARK: - Bootstrap

    suspend fun bootstrap() {
        if (tokenStore.read() != null) {
            loadCachedUser()?.let { _phase.value = AuthPhase.SignedIn(it) }
        }
        refreshMe(silently = true)
    }

    suspend fun refreshMe(silently: Boolean = false) {
        if (tokenStore.read() == null) {
            _phase.value = AuthPhase.SignedOut
            return
        }
        try {
            val me = authRepository.me()
            _phase.value = AuthPhase.SignedIn(me)
            saveCachedUser(me)
            refreshSavedAccount(me)
        } catch (e: ApiError) {
            if (e is ApiError.Unauthorized) {
                forceSignOut()
            } else {
                if (!silently) _lastError.value = e
                if (_phase.value is AuthPhase.Bootstrapping) _phase.value = AuthPhase.SignedOut
            }
        }
    }

    // MARK: - Sign in / up

    /**
     * Returns the `challengeId` when the account has two-step verification on: the password was
     * right, there is no session yet, and [signInTwoStep] must finish the login with a code. Null
     * otherwise — signed in, or failed (see [lastError]).
     */
    suspend fun signIn(identifier: String, password: String): String? {
        _lastError.value = null
        try {
            val res = authRepository.signIn(identifier, password)
            val token = res.token
            val user = res.user
            if (token != null && user != null) {
                adopt(AuthResponse(token, user))
            } else if (res.challenge == "two_step" && res.challengeId != null) {
                return res.challengeId
            } else {
                _lastError.value = ApiError.InvalidResponse
            }
        } catch (e: ApiError) {
            _lastError.value = e
        }
        return null
    }

    /** The second step of a two-step login: a 6-digit [code], or one backup code when [isBackup]. */
    suspend fun signInTwoStep(challengeId: String, code: String, isBackup: Boolean) {
        _lastError.value = null
        try {
            adopt(
                authRepository.signInTwoStep(
                    challengeId = challengeId,
                    code = if (isBackup) null else code,
                    backupCode = if (isBackup) code else null,
                ),
            )
        } catch (e: ApiError) {
            _lastError.value = e
        }
    }

    /** Logs in with a passkey assertion ([assertionJson] from Credential Manager). It is a whole login: no password, no code. */
    suspend fun signInWithPasskey(assertionJson: String) {
        _lastError.value = null
        try {
            adopt(authRepository.signInWithPasskey(assertionJson))
        } catch (e: ApiError) {
            _lastError.value = e
        }
    }

    /** A login that returned a session, however it was reached. */
    private fun adopt(res: AuthResponse) {
        tokenStore.write(res.token)
        _phase.value = AuthPhase.SignedIn(res.user)
        saveCachedUser(res.user)
        multiAccountStore.upsert(res.token, res.user)
    }

    suspend fun signUp(
        name: String,
        username: String,
        email: String,
        password: String,
        type: UserType = UserType.INDIVIDUAL,
        interests: List<String> = emptyList(),
    ) {
        _lastError.value = null
        try {
            // Refer & User Fest C3: the invite code goes out from HERE, not from a
            // sign-up screen, so every path that creates an account carries it —
            // SignupScreen and CreateCompanyScreen both come through here, and
            // neither needs to know invite codes exist.
            val res = authRepository.signUp(name, username, email, password, type, interests, referInviteStore.code)
            // NOTE: no token and no user come back any more — the account is only
            // created once the emailed code is confirmed. Deliberately do NOT touch
            // the token store: when a second account is being added, the current
            // account's token must survive a cancelled signup.
            pendingPreviousUser = user
            _phase.value = AuthPhase.PendingEmailVerification(res.email.ifBlank { email })
        } catch (e: ApiError) {
            _lastError.value = e
        }
    }

    // MARK: - Multi-account

    /**
     * Activate a remembered account by replaying its stored JWT.
     *
     * If that token turns out to be DEAD (revoked server-side — e.g. an earlier
     * sign-out of that account), every later switch would replay it and 401
     * "session expired" forever. So on Unauthorized: drop ONLY that account's
     * row from the switcher (other accounts stay), surface the error, and land
     * on the login screen so a fresh sign-in mints a new session and re-saves
     * the account.
     */
    suspend fun switchAccount(id: String) {
        val token = multiAccountStore.token(id) ?: return
        tokenStore.write(token)
        cache.edit().remove(KEY_USER).apply()
        _phase.value = AuthPhase.Bootstrapping
        try {
            val me = authRepository.me()
            _phase.value = AuthPhase.SignedIn(me)
            saveCachedUser(me)
            refreshSavedAccount(me)
        } catch (e: ApiError) {
            if (e is ApiError.Unauthorized) {
                multiAccountStore.remove(id)
                tokenStore.clear()
                cache.edit().remove(KEY_USER).apply()
                _lastError.value = e
                _phase.value = AuthPhase.SignedOut
            } else {
                _lastError.value = e
                _phase.value = AuthPhase.SignedOut
            }
        }
    }

    // MARK: - Sign out

    suspend fun signOut() {
        val leavingId = user?.id
        leavingId?.let { multiAccountStore.remove(it) }
        // MUST run before authRepository.signOut(): that call revokes the
        // session server-side, and /devices/unregister requires a valid,
        // still-live Authorization header (requireUser). Unregistering after
        // the revoke — as RootViewModel's SignedOut observer used to be the
        // only caller of this — always 401s, silently, leaving this device
        // registered to receive the departing account's pushes indefinitely.
        runCatching { pushTokenStore.handleSignOut() }
        runCatching { authRepository.signOut() }
        // Multi-account: signing out of ONE account hands the device to the
        // account that signed in EARLIEST (A → B → C: A signs out, B takes
        // over — the switcher floats recents to the top, so the earliest is
        // the LAST row). Only when no other account remains do we land on the
        // auth screen. Re-adding A later goes through "Add existing account".
        val fallback = multiAccountStore.accounts.lastOrNull { it.id != leavingId }
        if (fallback != null) {
            switchAccount(fallback.id)
        } else {
            forceSignOut()
        }
    }

    /**
     * Cancel a half-finished, just-added account (e.g. "← Go back" from the email
     * verification / onboarding step) WITHOUT revoking it server-side. Returns to
     * the most recent other account if one exists; otherwise signs out locally to
     * the landing screen.
     *
     * The old behaviour called [signOut], which hit `/auth/logout` and revoked the
     * brand-new session — so re-selecting that account later returned 401 "session
     * expired" (the "works only after hours" report). It also dropped straight to
     * the auth landing instead of back to the account the user was already using.
     */
    suspend fun cancelPendingAccount() {
        // New contract: a signup awaiting its code has NOTHING to clean up server-
        // side or in the switcher — the account was never created. Just drop the
        // reservation locally and put the previous account back on screen (its
        // token was never overwritten).
        if (_phase.value is AuthPhase.PendingEmailVerification) {
            val previous = pendingPreviousUser
            pendingPreviousUser = null
            _lastError.value = null
            val fallback = multiAccountStore.accounts.firstOrNull()
            if (previous != null && tokenStore.read() != null) {
                _phase.value = AuthPhase.SignedIn(previous)
            } else if (fallback != null) {
                switchAccount(fallback.id)
            } else {
                forceSignOut()
            }
            return
        }

        val pendingId = user?.id
        // Drop the half-finished account from the local switcher (it isn't verified/
        // onboarded yet), but do NOT revoke it on the server — the user can still
        // sign into it later with the credentials they just set.
        pendingId?.let { multiAccountStore.remove(it) }
        val fallback = multiAccountStore.accounts.firstOrNull { it.id != pendingId }
        if (fallback != null) {
            switchAccount(fallback.id)
        } else {
            forceSignOut()
        }
    }

    /** Clear local state without round-tripping (used on 401 and silent expiry). */
    private fun forceSignOut() {
        // The active token is dead (401/revoked/expired). Drop this account's
        // row from the switcher too — otherwise a later "switch" replays the dead
        // JWT and 401s forever, and the stale row reads as "still signed in on
        // this device" (the 12–14 day lock-out). Keyed on the user id, NOT the
        // token: UnauthorizedInterceptor has already cleared the token by the
        // time this runs, so a token lookup found nothing and the row survived.
        user?.id?.let { multiAccountStore.remove(it) }
        tokenStore.read()?.let { multiAccountStore.removeByToken(it) }
        tokenStore.clear()
        cache.edit().remove(KEY_USER).apply()
        _phase.value = AuthPhase.SignedOut
    }

    // MARK: - Profile / onboarding / verification

    suspend fun updateProfile(updates: UpdateProfilePayload): Boolean {
        _lastError.value = null
        return try {
            val updated = authRepository.updateProfile(updates)
            _phase.value = AuthPhase.SignedIn(updated)
            saveCachedUser(updated)
            refreshSavedAccount(updated)
            true
        } catch (e: ApiError) {
            _lastError.value = e
            false
        }
    }

    suspend fun completeOnboarding(interests: List<String>, follow: List<String>) {
        try {
            val updated = authRepository.completeOnboarding(interests, follow)
            _phase.value = AuthPhase.SignedIn(updated)
            saveCachedUser(updated)
            refreshSavedAccount(updated)
        } catch (e: ApiError) {
            _lastError.value = e
        }
    }

    /**
     * Keep this account's entry in the switcher (MultiAccountStore) in sync with
     * the latest profile. Without this, the drawer/switcher shows the name+avatar
     * frozen at sign-in and never reflects a later profile edit.
     */
    private fun refreshSavedAccount(user: User) {
        val token = tokenStore.read() ?: return
        multiAccountStore.upsert(token, user)
    }

    /**
     * Fold a [User] returned by an out-of-band call (account reactivation /
     * cancel-deletion) into the live session — same tail as [updateProfile]
     * without re-hitting the network for it.
     */
    fun applyUpdatedUser(updated: User) {
        _phase.value = AuthPhase.SignedIn(updated)
        saveCachedUser(updated)
        refreshSavedAccount(updated)
    }

    suspend fun requestPhoneOtp(e164: String) = authRepository.requestPhoneVerification(e164)

    suspend fun confirmPhoneOtp(e164: String, code: String) {
        val updated = authRepository.confirmPhoneVerification(e164, code)
        _phase.value = AuthPhase.SignedIn(updated)
        saveCachedUser(updated)
    }

    /** Resend the code — for a pending signup as well as an existing account. */
    suspend fun requestEmailOtp(email: String? = null) {
        val target = email ?: pendingEmail ?: user?.email ?: return
        authRepository.requestEmailVerification(target)
    }

    /**
     * Confirm an emailed code.
     *
     * Two outcomes, matching the backend:
     *  - a PENDING signup was confirmed: the account was created by this call and
     *    the response carries `{ token, user }` — persist it, remember it in the
     *    switcher and go SignedIn (the root gate then advances to onboarding);
     *  - an already-signed-in user re-verified their address: `{ ok }` only, so
     *    just refresh `me` as before.
     */
    suspend fun confirmEmailOtp(code: String, email: String? = null) {
        val target = email ?: pendingEmail ?: user?.email ?: return
        val session = authRepository.confirmEmailVerification(target, code).session
        if (session != null) {
            pendingPreviousUser = null
            // The account exists as of this response, so the invite has been
            // spent. Cleared only here and not at sign-up: sign-up merely parks
            // a pending registration, and a cancelled or restarted one must not
            // throw away a real invite.
            referInviteStore.clear()
            tokenStore.write(session.token)
            _phase.value = AuthPhase.SignedIn(session.user)
            saveCachedUser(session.user)
            multiAccountStore.upsert(session.token, session.user)
        } else {
            refreshMe(silently = true)
        }
    }

    // MARK: - Cached user

    private fun loadCachedUser(): User? =
        cache.getString(KEY_USER, null)
            ?.let { runCatching { json.decodeFromString(User.serializer(), it) }.getOrNull() }

    private fun saveCachedUser(user: User) {
        cache.edit().putString(KEY_USER, json.encodeToString(User.serializer(), user)).apply()
    }

    private companion object {
        const val KEY_USER = "cached_user"
    }
}
