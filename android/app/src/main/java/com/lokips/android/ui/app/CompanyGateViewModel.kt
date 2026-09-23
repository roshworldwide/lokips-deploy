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

/** Whether a signed-in company account still owes us its company profile. */
enum class CompanyGateState {
    /** `GET /companies/mine` in flight. */
    CHECKING,

    /** Registered account, no company yet — resume the wizard's remaining steps. */
    NEEDS_COMPANY,

    /** Nothing owed; show the app. */
    READY,
}

/**
 * Answers "is this company account fully registered?" for the signed-in root gate.
 *
 * A company account becomes real the moment its emailed code is confirmed, but the
 * company profile is created by a separate call right after — and the app can be
 * killed in between (client 2026-08-11: reopening dropped the user into the normal
 * app with no company and no way back to the remaining steps).
 *
 * Failures resolve to [CompanyGateState.READY] on purpose: an offline start must
 * not trap a fully-registered company in the wizard.
 */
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

    /** The wizard finished — release the gate without another round trip. */
    fun onCompanyCreated() {
        _state.value = CompanyGateState.READY
    }
}
