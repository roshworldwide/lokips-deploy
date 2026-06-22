package com.lokips.android.store

import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.Conversation
import com.lokips.android.data.repository.MessageRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Shared inbox state — port of iOS `InboxStore`. Holds the conversation list +
 * the total-unread badge, polling `/conversations` every 10s in the foreground.
 * Per-conversation messages live in the conversation screen's own state.
 */
@Singleton
class InboxStore @Inject constructor(
    private val messageRepository: MessageRepository,
    @ApplicationScope private val scope: CoroutineScope,
) {
    private val _conversations = MutableStateFlow<List<Conversation>>(emptyList())
    val conversations: StateFlow<List<Conversation>> = _conversations.asStateFlow()

    private val _isLoading = MutableStateFlow(false)
    val isLoading: StateFlow<Boolean> = _isLoading.asStateFlow()

    private val _lastError = MutableStateFlow<ApiError?>(null)
    val lastError: StateFlow<ApiError?> = _lastError.asStateFlow()

    /** Sum of per-conversation unread counts — drives the drawer/messages badge. */
    val totalUnread: StateFlow<Int> = _conversations
        .map { list -> list.sumOf { it.unreadCount } }
        .stateIn(scope, SharingStarted.Eagerly, 0)

    private var pollJob: Job? = null
    var pollIntervalMs: Long = 10_000

    fun start() {
        stop()
        pollJob = scope.launch {
            while (isActive) {
                refresh()
                delay(pollIntervalMs)
            }
        }
    }

    fun stop() {
        pollJob?.cancel()
        pollJob = null
    }

    fun reset() {
        stop()
        _conversations.value = emptyList()
        _lastError.value = null
    }

    suspend fun refresh() {
        _isLoading.value = _conversations.value.isEmpty() // shimmer only on first load
        try {
            _conversations.value = messageRepository.conversations()
            _lastError.value = null
        } catch (e: ApiError) {
            _lastError.value = e
        } finally {
            _isLoading.value = false
        }
    }

    /** Optimistically zero a conversation's unread count after the user opens it. */
    fun optimisticallyMarkRead(conversationId: String) {
        _conversations.value = _conversations.value.map {
            if (it.id == conversationId) it.copy(unreadCount = 0) else it
        }
    }
}
