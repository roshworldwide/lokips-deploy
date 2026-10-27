package com.lokips.android.ui.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.AuthEventBus
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.AuthPhase
import com.lokips.android.store.FeedStore
import com.lokips.android.store.InboxStore
import com.lokips.android.store.NotificationStore
import com.lokips.android.store.PushTokenStore
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.ToastController
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Drives the root: kicks off the auth bootstrap and wires the auth-keyed side
 * effects — the Android parallel of iOS `LokipsApp.handleAuthChange`. On sign-in
 * it starts notification/inbox polling + FCM resync; on sign-out it tears them
 * down.
 */
@HiltViewModel
class RootViewModel @Inject constructor(
    private val sessionManager: SessionManager,
    private val notificationStore: NotificationStore,
    private val inboxStore: InboxStore,
    private val pushTokenStore: PushTokenStore,
    private val authEventBus: AuthEventBus,
    val toastController: ToastController,
    val feedStore: FeedStore,
    val accountBlockStore: AccountBlockStore,
) : ViewModel() {

    val phase: StateFlow<AuthPhase> = sessionManager.phase
    val unreadNotifications: StateFlow<Int> get() = notificationStore.unreadCount
    val isMaintenance: StateFlow<Boolean> = authEventBus.maintenance
        .map { true }
        .stateIn(viewModelScope, SharingStarted.Eagerly, false)

    init {
        viewModelScope.launch { sessionManager.bootstrap() }
        viewModelScope.launch {
            sessionManager.phase
                .distinctUntilChangedBy { it::class }
                .collect { phase ->
                    when (phase) {
                        is AuthPhase.SignedIn -> {
                            notificationStore.start()
                            inboxStore.start()
                            notificationStore.refresh()
                            inboxStore.refresh()
                            pushTokenStore.resyncIfPossible()
                        }
                        AuthPhase.SignedOut -> {
                            pushTokenStore.handleSignOut()
                            notificationStore.reset()
                            inboxStore.reset()
                        }
                        // Awaiting the signup OTP: nothing to start or tear down —
                        // no account exists yet, and any account we were already
                        // signed in as stays live in case the user backs out.
                        is AuthPhase.PendingEmailVerification -> Unit
                        AuthPhase.Bootstrapping -> Unit
                    }
                }
        }
        // The feed cache belongs to one account (its feed, liked/saved state and
        // the posts it has already reported as seen), so clear it on sign-out and
        // whenever a DIFFERENT account signs in — a switch goes SignedIn(A) →
        // SignedIn(B), which the class-keyed collector above never sees. Mirrors
        // iOS `LokipsApp.handleAuthChange` → `resetAccountScopedState`.
        viewModelScope.launch {
            var activeUserId: String? = null
            sessionManager.phase.collect { phase ->
                when (phase) {
                    is AuthPhase.SignedIn -> {
                        val previous = activeUserId
                        if (previous != null && previous != phase.user.id) feedStore.reset()
                        activeUserId = phase.user.id
                    }
                    AuthPhase.SignedOut -> {
                        activeUserId = null
                        feedStore.reset()
                    }
                    is AuthPhase.PendingEmailVerification -> Unit
                    AuthPhase.Bootstrapping -> Unit
                }
            }
        }
    }

    fun signOut() {
        viewModelScope.launch { sessionManager.signOut() }
    }
}
