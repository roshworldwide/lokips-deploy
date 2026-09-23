package com.lokips.android.ui.feature.services

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.repository.ServicesRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Drives service booking — port of the submit path in iOS `ServiceBookingView`.
 * Booking a real-world service ([ServicesRepository.book]) is allowed and never
 * gated; nothing is charged in-app (paid offline with the expert).
 */
@HiltViewModel
class ServiceDetailViewModel @Inject constructor(
    private val servicesRepository: ServicesRepository,
) : ViewModel() {

    data class UiState(
        val isSubmitting: Boolean = false,
        /** One-shot banner text the screen shows as a toast, then clears. */
        val toast: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    /** Submit the booking form; [onBooked] fires on success (after the toast). */
    fun book(serviceId: String, form: Map<String, String>, onBooked: () -> Unit) {
        if (_ui.value.isSubmitting) return
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true) }
            val ok = runCatching { servicesRepository.book(serviceId, form) }.isSuccess
            _ui.update {
                it.copy(
                    isSubmitting = false,
                    toast = if (ok) "Booking requested — we'll reach out." else "Couldn't submit. Try again.",
                )
            }
            if (ok) onBooked()
        }
    }

    fun consumeToast() = _ui.update { it.copy(toast = null) }
}
