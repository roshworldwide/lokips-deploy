package com.lokips.android.ui.feature.payouts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.HourglassEmpty
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.BankingDetails
import com.lokips.android.data.model.SaveBankingPayload
import com.lokips.android.data.repository.PayoutRepository
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

private val VerifiedGreen = Color(0xFF00BA7C)
private val PendingOrange = Color(0xFFFF9500)

/**
 * Banking details form — port of iOS `BankingDetailsView`. Shows the saved account
 * (masked: last-4 only — the backend never returns the full number) plus an Update
 * form. The account-number field is never pre-filled; the user must re-enter to
 * overwrite. This is money-out plumbing, so it is NOT gated by `PURCHASES_ENABLED`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BankingDetailsScreen(
    onBack: () -> Unit,
    vm: BankingDetailsViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Banking", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                if (ui.isSaving) {
                    CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(18.dp).padding(end = 4.dp))
                } else {
                    TextButton(
                        onClick = { vm.save(onSaved = { toast.show("Banking updated"); onBack() }) },
                        enabled = ui.canSave,
                    ) {
                        Text("Save", style = LokipsType.sans(16, FontWeight.Bold), color = if (ui.canSave) colors.blue else colors.muted)
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            ui.existing?.let { CurrentSection(it) }

            // Update form
            Section(header = "Update") {
                LokipsTextField(value = ui.holderName, onValueChange = vm::onHolderName, placeholder = "Account holder name")
                Spacer(Modifier.size(10.dp))
                LokipsTextField(value = ui.accountNumber, onValueChange = vm::onAccountNumber, placeholder = "Account number", keyboardType = KeyboardType.Number)
                Spacer(Modifier.size(10.dp))
                // IFSC/PAN are upper-cased on save in the VM (the shared field has no capitalization hint).
                LokipsTextField(value = ui.ifsc, onValueChange = vm::onIfsc, placeholder = "IFSC")
                Spacer(Modifier.size(10.dp))
                LokipsTextField(value = ui.bankName, onValueChange = vm::onBankName, placeholder = "Bank name")
                Spacer(Modifier.size(10.dp))
                LokipsTextField(value = ui.pan, onValueChange = vm::onPan, placeholder = "PAN (optional)")
                Spacer(Modifier.size(10.dp))
                LokipsTextField(value = ui.upiId, onValueChange = vm::onUpiId, placeholder = "UPI ID (optional)")
            }

            ui.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
        }
    }
}

@Composable
private fun CurrentSection(existing: BankingDetails) {
    val colors = LokipsTheme.colors
    Section(header = "Current") {
        LabeledRow("Holder", existing.holderName)
        Spacer(Modifier.size(10.dp))
        LabeledRow("Bank", existing.bankName)
        Spacer(Modifier.size(10.dp))
        LabeledRow("Account", "•••• ${existing.accountLast4 ?: ""}")
        Spacer(Modifier.size(12.dp))
        if (existing.verified) {
            IconStatus(Icons.Filled.Verified, "Verified", VerifiedGreen)
        } else {
            IconStatus(Icons.Filled.HourglassEmpty, "Pending verification", PendingOrange)
        }
    }
}

@Composable
private fun LabeledRow(label: String, value: String) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = LokipsType.sans(15), color = colors.muted)
        Spacer(Modifier.weight(1f))
        Text(value, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
    }
}

@Composable
private fun IconStatus(icon: androidx.compose.ui.graphics.vector.ImageVector, text: String, tint: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(18.dp))
        Text(text, style = LokipsType.sans(14, FontWeight.SemiBold), color = tint)
    }
}

@Composable
private fun Section(header: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(header.uppercase(), style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.surface)
                .padding(0.dp),
        ) { content() }
    }
}

// MARK: - ViewModel

@HiltViewModel
class BankingDetailsViewModel @Inject constructor(
    private val payoutRepository: PayoutRepository,
) : ViewModel() {

    data class UiState(
        val existing: BankingDetails? = null,
        val holderName: String = "",
        val accountNumber: String = "",
        val ifsc: String = "",
        val bankName: String = "",
        val pan: String = "",
        val upiId: String = "",
        val isLoading: Boolean = false,
        val isSaving: Boolean = false,
        val error: String? = null,
    ) {
        // Mirrors iOS `canSave`.
        val canSave: Boolean
            get() = holderName.trim().length >= 2 &&
                accountNumber.trim().length >= 5 &&
                ifsc.trim().length >= 5 &&
                bankName.trim().length >= 2 &&
                !isSaving
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun onHolderName(v: String) = _ui.update { it.copy(holderName = v) }
    fun onAccountNumber(v: String) = _ui.update { it.copy(accountNumber = v) }
    fun onIfsc(v: String) = _ui.update { it.copy(ifsc = v) }
    fun onBankName(v: String) = _ui.update { it.copy(bankName = v) }
    fun onPan(v: String) = _ui.update { it.copy(pan = v) }
    fun onUpiId(v: String) = _ui.update { it.copy(upiId = v) }

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val existing = runCatching { payoutRepository.banking() }.getOrNull()
            _ui.update {
                if (existing == null) {
                    it.copy(isLoading = false)
                } else {
                    it.copy(
                        existing = existing,
                        holderName = existing.holderName,
                        bankName = existing.bankName,
                        // accountNumber NOT pre-filled — backend only ever returns last 4.
                        ifsc = existing.ifsc,
                        pan = existing.pan ?: "",
                        upiId = existing.upiId ?: "",
                        isLoading = false,
                    )
                }
            }
        }
    }

    fun save(onSaved: () -> Unit) {
        val s = _ui.value
        if (!s.canSave) return
        viewModelScope.launch {
            _ui.update { it.copy(isSaving = true, error = null) }
            val payload = SaveBankingPayload(
                holderName = s.holderName.trim(),
                accountNumber = s.accountNumber.trim(),
                ifsc = s.ifsc.trim().uppercase(),
                bankName = s.bankName.trim(),
                pan = s.pan.ifEmpty { null }?.uppercase(),
                upiId = s.upiId.ifEmpty { null },
            )
            try {
                payoutRepository.saveBanking(payload)
                _ui.update { it.copy(isSaving = false) }
                onSaved()
            } catch (e: ApiError) {
                _ui.update { it.copy(isSaving = false, error = e.message) }
            }
        }
    }
}
