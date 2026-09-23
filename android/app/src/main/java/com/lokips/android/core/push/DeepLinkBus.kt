package com.lokips.android.core.push

import com.lokips.android.core.navigation.LokipsDeepLink
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import javax.inject.Inject
import javax.inject.Singleton

/**
 * One-shot carrier for a notification-tap [PushPayload], from [com.lokips.android.MainActivity]'s
 * launch intent into the nav graph (MainScaffold observes + routes, then [consume]s).
 * The Android parallel of iOS's `routeFromPush` NotificationCenter hop.
 *
 * Also carries [LokipsDeepLink]s — the same hop, but for an App Link (a tapped
 * lokips.com URL) rather than a push. They're kept in separate flows because a
 * cold start can deliver both at once and one must not clobber the other.
 */
@Singleton
class DeepLinkBus @Inject constructor() {
    private val _pending = MutableStateFlow<PushPayload?>(null)
    val pending: StateFlow<PushPayload?> = _pending.asStateFlow()

    private val _pendingWebLink = MutableStateFlow<LokipsDeepLink?>(null)
    val pendingWebLink: StateFlow<LokipsDeepLink?> = _pendingWebLink.asStateFlow()

    fun submit(payload: PushPayload) {
        _pending.value = payload
    }

    fun submit(link: LokipsDeepLink) {
        _pendingWebLink.value = link
    }

    fun consume() {
        _pending.value = null
    }

    fun consumeWebLink() {
        _pendingWebLink.value = null
    }
}
