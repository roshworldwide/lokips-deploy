package com.lokips.android.ui.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.AuthPhase
import com.lokips.android.store.FeedStore
import com.lokips.android.store.InboxStore
import com.lokips.android.store.NotificationStore
import com.lokips.android.store.PushTokenStore
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.ToastController
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class RootViewModel @Inject constructor(
    private val sessionManager: SessionManager,
    private val notificationStore: NotificationStore,
    private val inboxStore: InboxStore,
    private val pushTokenStore: PushTokenStore,
    val toastController: ToastController,
    val feedStore: FeedStore,
    val accountBlockStore: AccountBlockStore,
) : ViewModel() {

    val phase: StateFlow<AuthPhase> = sessionManager.phase
    val unreadNotifications: StateFlow<Int> get() = notificationStore.unreadCount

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
