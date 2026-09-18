package com.lokips.android.core.push

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DeepLinkBus @Inject constructor() {
    private val _pending = MutableStateFlow<PushPayload?>(null)
    val pending: StateFlow<PushPayload?> = _pending.asStateFlow()

    fun submit(payload: PushPayload) {
        _pending.value = payload
    }

    fun consume() {
        _pending.value = null
    }
}
