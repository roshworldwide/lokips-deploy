package com.lokips.android.core.push

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import javax.inject.Inject
import javax.inject.Singleton

/**
 * One-shot carrier for a notification-tap [PushPayload], from [com.lokips.android.MainActivity]'s
 * launch intent into the nav graph (MainScaffold observes + routes, then [consume]s).
 * The Android parallel of iOS's `routeFromPush` NotificationCenter hop.
 */
@Singleton
class DeepLinkBus @Inject constructor() {
    private val _pending = MutableStateFlow<PushPayload?>(null)
    val pending: StateFlow<PushPayload?> = _pending.asStateFlow()

    fun submit(payload: PushPayload) {
        _pending.value = payload
    }

    fun consume() {
        _pending.value = null
    }
}
