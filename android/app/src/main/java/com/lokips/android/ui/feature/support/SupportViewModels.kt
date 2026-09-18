package com.lokips.android.ui.feature.support

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.CreateSupportTicketPayload
import com.lokips.android.data.model.RequestCallbackPayload
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.SupportTicket
import com.lokips.android.data.model.SupportTicketType
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.SupportRepository
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class SupportViewModel @Inject constructor(
    private val supportRepository: SupportRepository,
) : ViewModel() {

    data class UiState(
        val tickets: List<SupportTicket> = emptyList(),
        val isLoading: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    init { load() }

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val tickets = runCatching { supportRepository.myTickets() }.getOrNull()
            _ui.update { it.copy(tickets = tickets ?: it.tickets, isLoading = false) }
        }
    }
}

@HiltViewModel
class FileTicketViewModel @Inject constructor(
    private val supportRepository: SupportRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val isSubmitting: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    val prefillEmail: String get() = sessionManager.user?.email ?: ""

    fun submit(type: SupportTicketType, subject: String, message: String, onCreated: () -> Unit) {
        if (_ui.value.isSubmitting) return
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val payload = CreateSupportTicketPayload(
                type = type,
                subject = subject.trim(),
                message = message.trim(),
            )
            val result = runCatching { supportRepository.fileTicket(payload) }
            result.fold(
                onSuccess = {
                    _ui.update { it.copy(isSubmitting = false) }
                    onCreated()
                },
                onFailure = { e ->
                    _ui.update { it.copy(isSubmitting = false, error = (e as? ApiError)?.message ?: e.message) }
                },
            )
        }
    }
}

@HiltViewModel
class RequestCallbackViewModel @Inject constructor(
    private val supportRepository: SupportRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val isSubmitting: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    val prefillName: String get() = sessionManager.user?.name ?: ""
    val prefillPhone: String get() = sessionManager.user?.phone ?: ""

    val isPhoneEligible: Boolean
        get() {
            val u = sessionManager.user ?: return false
            return u.type == UserType.COMPANY || u.subscriptionTier != SubscriptionTier.FREE
        }

    fun submit(name: String, phone: String, note: String, onSubmitted: () -> Unit) {
        if (_ui.value.isSubmitting) return
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val payload = RequestCallbackPayload(
                name = name.trim(),
                phone = phone.trim(),
                note = note.trim(),
            )
            val result = runCatching { supportRepository.requestCallback(payload) }
            result.fold(
                onSuccess = {
                    _ui.update { it.copy(isSubmitting = false) }
                    onSubmitted()
                },
                onFailure = { e ->
                    _ui.update { it.copy(isSubmitting = false, error = (e as? ApiError)?.message ?: e.message) }
                },
            )
        }
    }
}
