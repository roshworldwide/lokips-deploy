package com.lokips.android.store

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.data.repository.DeviceTokenRepository
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class PushTokenStore @Inject constructor(
    private val deviceTokenRepository: DeviceTokenRepository,
    @ApplicationContext private val context: Context,
    @ApplicationScope private val scope: CoroutineScope,
) {
    private val _token = MutableStateFlow<String?>(null)
    val token: StateFlow<String?> = _token.asStateFlow()

    fun resyncIfPossible() {
        if (!isFirebaseConfigured()) return
        runCatching {
            FirebaseMessaging.getInstance().token.addOnSuccessListener { handleToken(it) }
        }
    }

    fun onNewToken(token: String) = handleToken(token)

    suspend fun handleSignOut() {
        _token.value?.let { runCatching { deviceTokenRepository.unregister(it) } }
        _token.value = null
    }

    private fun handleToken(token: String) {
        _token.value = token
        scope.launch { runCatching { deviceTokenRepository.register(token) } }
    }

    private fun isFirebaseConfigured(): Boolean =
        runCatching { FirebaseApp.getApps(context).isNotEmpty() }.getOrDefault(false)
}
