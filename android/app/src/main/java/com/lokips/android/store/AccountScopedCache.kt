package com.lokips.android.store

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/**
 * Wipe an in-memory cache whenever the signed-in account changes.
 *
 * The read-through caches are app-lifetime singletons, so without this a
 * multi-account switch would hand the new account the previous one's profiles,
 * search history and follow state. Bootstrapping is ignored — it's the gap
 * between two phases, not an account of its own.
 */
internal fun CoroutineScope.clearOnAccountChange(
    sessionManager: SessionManager,
    clear: () -> Unit,
) {
    launch {
        var lastUserId: String? = null
        var seenAnyAccount = false
        sessionManager.phase.collect { phase ->
            if (phase is AuthPhase.Bootstrapping) return@collect
            val id = (phase as? AuthPhase.SignedIn)?.user?.id
            if (seenAnyAccount && id != lastUserId) clear()
            if (id != null) seenAnyAccount = true
            lastUserId = id
        }
    }
}
