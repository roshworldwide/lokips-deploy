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

@HiltViewModel
class ServiceDetailViewModel @Inject constructor(
    private val servicesRepository: ServicesRepository,
) : ViewModel() {

    data class UiState(
        val isSubmitting: Boolean = false,
        val toast: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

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
