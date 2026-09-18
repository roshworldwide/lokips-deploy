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

sealed interface AuthPhase {
    data object Bootstrapping : AuthPhase
    data object SignedOut : AuthPhase
    data class SignedIn(val user: User) : AuthPhase

    data class PendingEmailVerification(val email: String) : AuthPhase
}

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

    private val _lastError = MutableStateFlow<ApiError?>(null)
    val lastError: StateFlow<ApiError?> = _lastError.asStateFlow()

    val user: User? get() = (_phase.value as? AuthPhase.SignedIn)?.user
    val isSignedIn: Boolean get() = _phase.value is AuthPhase.SignedIn

    val pendingEmail: String?
        get() = (_phase.value as? AuthPhase.PendingEmailVerification)?.email

    private var pendingPreviousUser: User? = null

    init {
        scope.launch { authEventBus.unauthorized.collect { forceSignOut() } }
    }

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
            pendingPreviousUser = user
            _phase.value = AuthPhase.PendingEmailVerification(res.email.ifBlank { email })
        } catch (e: ApiError) {
            _lastError.value = e
        }
    }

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

    suspend fun signOut() {
        val leavingId = user?.id
        leavingId?.let { multiAccountStore.remove(it) }
        runCatching { authRepository.signOut() }
        val fallback = multiAccountStore.accounts.lastOrNull { it.id != leavingId }
        if (fallback != null) {
            switchAccount(fallback.id)
        } else {
            forceSignOut()
        }
    }

    suspend fun cancelPendingAccount() {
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
        pendingId?.let { multiAccountStore.remove(it) }
        val fallback = multiAccountStore.accounts.firstOrNull { it.id != pendingId }
        if (fallback != null) {
            switchAccount(fallback.id)
        } else {
            forceSignOut()
        }
    }

    fun activeToken(): String? = tokenStore.read()

    private fun forceSignOut() {
        tokenStore.read()?.let { multiAccountStore.removeByToken(it) }
        tokenStore.clear()
        cache.edit().remove(KEY_USER).apply()
        _phase.value = AuthPhase.SignedOut
    }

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

    private fun refreshSavedAccount(user: User) {
        val token = tokenStore.read() ?: return
        multiAccountStore.upsert(token, user)
    }

    suspend fun requestPhoneOtp(e164: String) = authRepository.requestPhoneVerification(e164)

    suspend fun confirmPhoneOtp(e164: String, code: String) {
        val updated = authRepository.confirmPhoneVerification(e164, code)
        _phase.value = AuthPhase.SignedIn(updated)
        saveCachedUser(updated)
    }

    suspend fun requestEmailOtp(email: String? = null) {
        val target = email ?: pendingEmail ?: user?.email ?: return
        authRepository.requestEmailVerification(target)
    }

    suspend fun confirmEmailOtp(code: String, email: String? = null) {
        val target = email ?: pendingEmail ?: user?.email ?: return
        val session = authRepository.confirmEmailVerification(target, code).session
        if (session != null) {
            pendingPreviousUser = null
            tokenStore.write(session.token)
            _phase.value = AuthPhase.SignedIn(session.user)
            saveCachedUser(session.user)
            multiAccountStore.upsert(session.token, session.user)
        } else {
            refreshMe(silently = true)
        }
    }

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
