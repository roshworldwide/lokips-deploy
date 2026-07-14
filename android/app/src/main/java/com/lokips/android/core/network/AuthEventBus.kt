package com.lokips.android.core.network

import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import javax.inject.Inject
import javax.inject.Singleton

/**
 * App-wide channel for "the server rejected our token" — the Android parallel of
 * iOS's `NotificationCenter.lokipsUnauthorized`. [UnauthorizedInterceptor] emits
 * on any 401; `SessionManager` collects and force-signs-out.
 */
@Singleton
class AuthEventBus @Inject constructor() {
    private val _unauthorized = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    val unauthorized: SharedFlow<Unit> = _unauthorized.asSharedFlow()

    fun signalUnauthorized() {
        _unauthorized.tryEmit(Unit)
    }
}
