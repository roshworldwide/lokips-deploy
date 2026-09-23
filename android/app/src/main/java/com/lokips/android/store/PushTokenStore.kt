package com.lokips.android.store

import android.content.Context
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.core.push.PUSH_LOG_TAG
import com.lokips.android.data.repository.DeviceTokenRepository
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

/**
 * FCM device-token lifecycle — the Android parallel of iOS `PushTokenStore`
 * (which manages APNs). Registers the token to `POST /devices/register`
 * (platform "android") and unregisters on sign-out.
 *
 * GUARDED: every Firebase touch is wrapped so the app builds and runs with NO
 * `google-services.json`. If Firebase isn't configured, [isFirebaseConfigured]
 * is false and these become no-ops — no crash. (The runtime notification
 * permission, POST_NOTIFICATIONS on 33+, is requested from the UI, not here.)
 */
@Singleton
class PushTokenStore @Inject constructor(
    private val deviceTokenRepository: DeviceTokenRepository,
    @ApplicationContext private val context: Context,
    @ApplicationScope private val scope: CoroutineScope,
) {
    private val _token = MutableStateFlow<String?>(null)
    val token: StateFlow<String?> = _token.asStateFlow()

    /** Called after sign-in: fetch the current FCM token and register it. */
    fun resyncIfPossible() {
        if (!isFirebaseConfigured()) return
        runCatching {
            FirebaseMessaging.getInstance().token.addOnSuccessListener { handleToken(it) }
        }
    }

    /** Called by [com.lokips.android.core.push.LokipsFirebaseMessagingService] on rotation. */
    fun onNewToken(token: String) = handleToken(token)

    suspend fun handleSignOut() {
        _token.value?.let { runCatching { deviceTokenRepository.unregister(it) } }
        _token.value = null
    }

    private fun handleToken(token: String) {
        _token.value = token
        scope.launch {
            // A failed registration (typically: token minted before sign-in →
            // 401) is retried by resyncIfPossible() after login; log it so an
            // account that never receives a push can be traced to this.
            runCatching { deviceTokenRepository.register(token) }
                .onSuccess { Log.i(PUSH_LOG_TAG, "token.registered") }
                .onFailure { Log.w(PUSH_LOG_TAG, "token.register_failed: ${it.message}") }
        }
    }

    private fun isFirebaseConfigured(): Boolean =
        runCatching { FirebaseApp.getApps(context).isNotEmpty() }.getOrDefault(false)
}
