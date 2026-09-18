package com.lokips.android.store

import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.data.repository.NotificationRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class NotificationStore @Inject constructor(
    private val notificationRepository: NotificationRepository,
    @ApplicationScope private val scope: CoroutineScope,
) {
    private val _unreadCount = MutableStateFlow(0)
    val unreadCount: StateFlow<Int> = _unreadCount.asStateFlow()

    private var pollJob: Job? = null
    var pollIntervalMs: Long = 30_000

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
        _unreadCount.value = 0
    }

    suspend fun refresh() {
        runCatching { _unreadCount.value = notificationRepository.unreadCount() }
    }

    fun decrementUnread() {
        if (_unreadCount.value > 0) _unreadCount.value -= 1
    }

    suspend fun markRead(id: String) {
        if (_unreadCount.value > 0) _unreadCount.value -= 1
        runCatching { notificationRepository.markRead(id) }
            .onFailure { _unreadCount.value += 1 }
    }

    suspend fun markAllRead() {
        val snapshot = _unreadCount.value
        _unreadCount.value = 0
        runCatching { notificationRepository.markAllRead() }
            .onFailure { _unreadCount.value = snapshot }
    }
}
