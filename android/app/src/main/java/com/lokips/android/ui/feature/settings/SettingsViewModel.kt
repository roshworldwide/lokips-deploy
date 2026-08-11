package com.lokips.android.ui.feature.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.MutedWords
import com.lokips.android.data.model.UpdateProfilePayload
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.BlockedAccount
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Settings & Privacy view-model — port of iOS `SettingsView`'s action layer.
 *
 * Backend-backed state (display name, `isPrivate`, interests) flows through
 * [SessionManager.updateProfile] (PATCH /users/me) exactly like iOS
 * `authStore.updateProfile(...)`. Account deletion goes through
 * [UserRepository.deleteAccount] (DELETE /users/me, Apple 5.1.1) and then the
 * caller signs out.
 *
 * The local-only stores ([LocalSettingsStore], [MutedWords], [AccountBlockStore])
 * are exposed for the screen to read/mutate directly — they're synchronous
 * SharedPreferences, the parallel of iOS reading `@AppStorage` straight from the
 * View. A monotonically-increasing [UiState.revision] is bumped after any local
 * mutation so the screen recomposes off these non-observable stores.
 */
@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val sessionManager: SessionManager,
    private val userRepository: UserRepository,
    private val blockRepository: com.lokips.android.data.repository.BlockRepository,
    val localSettings: LocalSettingsStore,
    val mutedWords: MutedWords,
    val accountBlockStore: AccountBlockStore,
) : ViewModel() {

    init {
        // The blocked/muted lists are SERVER truth — a block made from any
        // profile or post menu (or another device) must appear here instantly
        // on open, not only blocks made through this screen's local store.
        viewModelScope.launch {
            runCatching {
                val blocked = blockRepository.blocked().map { com.lokips.android.store.BlockedAccount(it.id, it.name, it.username, it.avatar) }
                val muted = blockRepository.muted().map { com.lokips.android.store.BlockedAccount(it.id, it.name, it.username, it.avatar) }
                accountBlockStore.replaceBlocked(blocked)
                accountBlockStore.replaceMuted(muted)
            }
            bump()
        }
    }

    data class UiState(
        val user: User? = null,
        /** True while a profile save (name / isPrivate / interests) is in flight. */
        val isSaving: Boolean = false,
        /** True while DELETE /users/me is in flight. */
        val isDeleting: Boolean = false,
        /** Bumped on every local-store mutation so the screen re-reads them. */
        val revision: Int = 0,
    )

    private val _ui = MutableStateFlow(UiState(user = sessionManager.user))
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    init {
        // Track the signed-in user so name/email/phone/isPrivate/interests stay live.
        viewModelScope.launch {
            sessionManager.phase.collect { _ui.update { it.copy(user = sessionManager.user) } }
        }
    }

    // MARK: - Account / Privacy / Content (backend)

    /** Save the display name — PATCH /users/me { name }. Blank trims to a no-op. */
    fun saveName(draft: String) {
        val trimmed = draft.trim()
        if (trimmed.isEmpty()) return
        viewModelScope.launch {
            _ui.update { it.copy(isSaving = true) }
            sessionManager.updateProfile(UpdateProfilePayload(name = trimmed))
            _ui.update { it.copy(isSaving = false, user = sessionManager.user) }
        }
    }

    /** Toggle the private-account flag — PATCH /users/me { isPrivate }. */
    fun setPrivate(isPrivate: Boolean) {
        viewModelScope.launch {
            sessionManager.updateProfile(UpdateProfilePayload(isPrivate = isPrivate))
            _ui.update { it.copy(user = sessionManager.user) }
        }
    }

    /**
     * Who may open a DM with you — PATCH /users/me { whoCanMessage }.
     * "everyone" | "following" (people you follow) | "followers".
     */
    fun setWhoCanMessage(value: String) {
        viewModelScope.launch {
            sessionManager.updateProfile(UpdateProfilePayload(whoCanMessage = value))
            _ui.update { it.copy(user = sessionManager.user) }
        }
    }

    /** Toggle a single interest topic — PATCH /users/me { interests } (full set). */
    fun toggleInterest(topic: String) {
        val current = _ui.value.user?.interests.orEmpty().toMutableSet()
        if (!current.add(topic)) current.remove(topic)
        viewModelScope.launch {
            sessionManager.updateProfile(UpdateProfilePayload(interests = current.toList()))
            _ui.update { it.copy(user = sessionManager.user) }
        }
    }

    // MARK: - Account deletion (DELETE /users/me → sign out)

    /**
     * Permanently delete the account, then run [onDeleted] (the caller's sign-out).
     * On failure runs [onError] so the screen can toast. Mirrors iOS
     * `deleteAccount()` → `authStore.signOut()`.
     */
    fun deleteAccount(onDeleted: () -> Unit, onError: () -> Unit) {
        viewModelScope.launch {
            _ui.update { it.copy(isDeleting = true) }
            val ok = runCatching { userRepository.deleteAccount() }.isSuccess
            _ui.update { it.copy(isDeleting = false) }
            if (ok) onDeleted() else onError()
        }
    }

    // MARK: - Local stores (muted words / blocked / muted)

    fun addMutedWord(word: String) {
        mutedWords.add(word)
        bump()
    }

    fun removeMutedWord(word: String) {
        mutedWords.remove(word)
        bump()
    }

    fun unblock(account: BlockedAccount) {
        accountBlockStore.unblock(account.id)
        bump()
        viewModelScope.launch { runCatching { blockRepository.unblock(account.id) } }
    }

    fun unmute(account: BlockedAccount) {
        accountBlockStore.unmute(account.id)
        bump()
        viewModelScope.launch { runCatching { blockRepository.unmute(account.id) } }
    }

    /** Force the screen to re-read the synchronous local stores. */
    fun bump() = _ui.update { it.copy(revision = it.revision + 1) }
}
