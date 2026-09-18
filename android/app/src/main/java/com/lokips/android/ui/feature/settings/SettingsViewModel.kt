package com.lokips.android.ui.feature.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.MutedWords
import com.lokips.android.data.model.AccountActionRequest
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

@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val sessionManager: SessionManager,
    private val api: com.lokips.android.data.remote.LokipsApi,
    private val userRepository: UserRepository,
    private val blockRepository: com.lokips.android.data.repository.BlockRepository,
    val localSettings: LocalSettingsStore,
    val mutedWords: MutedWords,
    val accountBlockStore: AccountBlockStore,
) : ViewModel() {

    init {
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
        val isSaving: Boolean = false,
        val isDeleting: Boolean = false,
        val revision: Int = 0,
    )

    private val _ui = MutableStateFlow(UiState(user = sessionManager.user))
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    init {
        viewModelScope.launch {
            sessionManager.phase.collect { _ui.update { it.copy(user = sessionManager.user) } }
        }
    }

    fun saveName(draft: String) {
        val trimmed = draft.trim()
        if (trimmed.isEmpty()) return
        viewModelScope.launch {
            _ui.update { it.copy(isSaving = true) }
            sessionManager.updateProfile(UpdateProfilePayload(name = trimmed))
            _ui.update { it.copy(isSaving = false, user = sessionManager.user) }
        }
    }

    fun setPrivate(isPrivate: Boolean) {
        viewModelScope.launch {
            sessionManager.updateProfile(UpdateProfilePayload(isPrivate = isPrivate))
            _ui.update { it.copy(user = sessionManager.user) }
        }
    }

    fun setWhoCanMessage(value: String) {
        viewModelScope.launch {
            sessionManager.updateProfile(UpdateProfilePayload(whoCanMessage = value))
            _ui.update { it.copy(user = sessionManager.user) }
        }
    }

    fun toggleInterest(topic: String) {
        val current = _ui.value.user?.interests.orEmpty().toMutableSet()
        if (!current.add(topic)) current.remove(topic)
        viewModelScope.launch {
            sessionManager.updateProfile(UpdateProfilePayload(interests = current.toList()))
            _ui.update { it.copy(user = sessionManager.user) }
        }
    }

    fun deleteAccount(onDeleted: () -> Unit, onError: () -> Unit) {
        viewModelScope.launch {
            _ui.update { it.copy(isDeleting = true) }
            val ok = runCatching { userRepository.deleteAccount() }.isSuccess
            _ui.update { it.copy(isDeleting = false) }
            if (ok) onDeleted() else onError()
        }
    }

    fun deactivateAccount(
        reason: String,
        otherText: String?,
        password: String,
        onDone: () -> Unit,
        onError: (String) -> Unit,
    ) {
        viewModelScope.launch {
            _ui.update { it.copy(isDeleting = true) }
            val result = runCatching {
                api.deactivateAccount(AccountActionRequest(password, reason, otherText))
            }
            _ui.update { it.copy(isDeleting = false) }
            result.fold(
                onSuccess = { onDone() },
                onFailure = { onError(it.message ?: "Couldn't deactivate. Please try again.") },
            )
        }
    }

    fun scheduleAccountDeletion(
        reason: String,
        otherText: String?,
        password: String,
        onDone: (Long?) -> Unit,
        onError: (String) -> Unit,
    ) {
        viewModelScope.launch {
            _ui.update { it.copy(isDeleting = true) }
            val result = runCatching {
                api.scheduleAccountDeletion(AccountActionRequest(password, reason, otherText))
            }
            _ui.update { it.copy(isDeleting = false) }
            result.fold(
                onSuccess = { onDone(it.deletionScheduledAt) },
                onFailure = { onError(it.message ?: "Couldn't schedule deletion. Please try again.") },
            )
        }
    }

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

    fun bump() = _ui.update { it.copy(revision = it.revision + 1) }
}
