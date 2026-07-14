package com.lokips.android.ui.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.store.MultiAccountStore
import com.lokips.android.store.SavedAccount
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Supplies the NavDrawer account-switcher: other stored accounts + a switch action. */
@HiltViewModel
class DrawerAccountsViewModel @Inject constructor(
    private val multiAccountStore: MultiAccountStore,
    private val sessionManager: SessionManager,
) : ViewModel() {

    fun otherAccounts(currentUserId: String?): List<SavedAccount> =
        multiAccountStore.accounts.filter { it.id != currentUserId }

    fun switchAccount(id: String) {
        viewModelScope.launch { sessionManager.switchAccount(id) }
    }
}
