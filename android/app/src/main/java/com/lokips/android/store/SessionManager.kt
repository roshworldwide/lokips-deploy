package com.lokips.android.store

import android.content.Context
import com.lokips.android.core.auth.TokenStore
import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.AuthEventBus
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

    suspend fun signIn(identifier: String, password: String) {
        _lastError.value = null
        try {
            val res = authRepository.signIn(identifier, password)
            tokenStore.write(res.token)
            _phase.value = AuthPhase.SignedIn(res.user)
            saveCachedUser(res.user)
            multiAccountStore.upsert(res.token, res.user)
        } catch (e: ApiError) {
            _lastError.value = e
        }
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
            val res = authRepository.signUp(name, username, email, password, type, interests)
            tokenStore.write(res.token)
            _phase.value = AuthPhase.SignedIn(res.user)
            saveCachedUser(res.user)
            multiAccountStore.upsert(res.token, res.user)
        } catch (e: ApiError) {
            _lastError.value = e
        }
    }

    // MARK: - Multi-account

    suspend fun switchAccount(id: String) {
        val token = multiAccountStore.token(id) ?: return
        tokenStore.write(token)
        cache.edit().remove(KEY_USER).apply()
        _phase.value = AuthPhase.Bootstrapping
        refreshMe()
    }

    // MARK: - Sign out

    suspend fun signOut() {
        user?.id?.let { multiAccountStore.remove(it) }
        runCatching { authRepository.signOut() }
        forceSignOut()
    }

    /** Clear local state without round-tripping (used on 401). */
    private fun forceSignOut() {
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
        } catch (e: ApiError) {
            _lastError.value = e
        }
    }

    suspend fun requestPhoneOtp(e164: String) = authRepository.requestPhoneVerification(e164)

    suspend fun confirmPhoneOtp(e164: String, code: String) {
        val updated = authRepository.confirmPhoneVerification(e164, code)
        _phase.value = AuthPhase.SignedIn(updated)
        saveCachedUser(updated)
    }

    suspend fun requestEmailOtp() {
        user?.email?.let { authRepository.requestEmailVerification(it) }
    }

    suspend fun confirmEmailOtp(code: String) {
        val email = user?.email ?: return
        authRepository.confirmEmailVerification(email, code)
        refreshMe(silently = true)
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
