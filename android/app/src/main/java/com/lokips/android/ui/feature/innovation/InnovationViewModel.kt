package com.lokips.android.ui.feature.innovation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.CreateInnovationIdeaPayload
import com.lokips.android.data.model.InnovationIdea
import com.lokips.android.data.repository.InnovationRepository
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Innovation feed VM — port of iOS `InnovationView` + `CreateInnovationIdeaView`. */
@HiltViewModel
class InnovationViewModel @Inject constructor(
    private val innovationRepository: InnovationRepository,
    private val messageRepository: MessageRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    /** Signed-in user id, or null when logged out — gates the Send Message action. */
    val currentUserId: String? get() = sessionManager.user?.id

    /** Find-or-create a DM conversation with [userId]; returns its id (mirrors web handleSendMessage). */
    suspend fun openConversation(userId: String): String? =
        runCatching { messageRepository.findOrCreate(userId) }.getOrNull()

    data class UiState(
        val ideas: List<InnovationIdea> = emptyList(),
        val query: String = "",
        val isLoading: Boolean = false,
        val isSubmitting: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var searchJob: Job? = null

    init { load() }

    /** Debounced search (300ms) — mirrors iOS `scheduleSearch`. */
    fun onQueryChange(value: String) {
        _ui.update { it.copy(query = value) }
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            delay(300)
            load()
        }
    }

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.ideas.isEmpty()) }
            val q = _ui.value.query.takeIf { it.isNotEmpty() }
            val result = runCatching { innovationRepository.list(query = q) }.getOrNull()
            _ui.update { it.copy(ideas = result ?: it.ideas, isLoading = false) }
        }
    }

    /** Optimistic save toggle with server reconcile — mirrors iOS `toggleSave`. */
    fun toggleSave(idea: InnovationIdea) {
        val idx = _ui.value.ideas.indexOfFirst { it.id == idea.id }
        if (idx < 0) return
        val next = !idea.isSaved
        applySaved(idea.id, next)
        viewModelScope.launch {
            val server = runCatching { innovationRepository.toggleSaved(idea.id) }.getOrNull()
            if (server != null) applySaved(idea.id, server) else applySaved(idea.id, !next) // rollback
        }
    }

    private fun applySaved(id: String, saved: Boolean) {
        _ui.update { state ->
            val i = state.ideas.indexOfFirst { it.id == id }
            if (i < 0) return@update state
            val updated = state.ideas.toMutableList()
            updated[i] = updated[i].copy(isSaved = saved)
            state.copy(ideas = updated)
        }
    }

    /** Create a new idea; prepends it on success and fires [onCreated]. */
    fun create(title: String, body: String, tagsRaw: String, onCreated: () -> Unit) {
        if (_ui.value.isSubmitting) return
        val tags = tagsRaw.split(",").map { it.trim() }.filter { it.isNotEmpty() }
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val result = runCatching {
                innovationRepository.create(CreateInnovationIdeaPayload(title = title, body = body, tags = tags))
            }
            result.fold(
                onSuccess = { idea ->
                    _ui.update { it.copy(isSubmitting = false, ideas = listOf(idea) + it.ideas) }
                    onCreated()
                },
                onFailure = { e ->
                    _ui.update { it.copy(isSubmitting = false, error = (e as? ApiError)?.message ?: e.message) }
                },
            )
        }
    }
}
