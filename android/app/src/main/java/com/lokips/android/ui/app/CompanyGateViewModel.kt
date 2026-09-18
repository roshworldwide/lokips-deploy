package com.lokips.android.ui.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.repository.CompanyRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class CompanyGateState {
    CHECKING,

    NEEDS_COMPANY,

    READY,
}

@HiltViewModel
class CompanyGateViewModel @Inject constructor(
    private val companyRepository: CompanyRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(CompanyGateState.CHECKING)
    val state: StateFlow<CompanyGateState> = _state.asStateFlow()

    init {
        check()
    }

    private fun check() {
        viewModelScope.launch {
            val mine = runCatching { companyRepository.mine() }
            _state.value = when {
                mine.isFailure -> CompanyGateState.READY
                mine.getOrDefault(emptyList()).isEmpty() -> CompanyGateState.NEEDS_COMPANY
                else -> CompanyGateState.READY
            }
        }
    }

    fun onCompanyCreated() {
        _state.value = CompanyGateState.READY
    }
}
