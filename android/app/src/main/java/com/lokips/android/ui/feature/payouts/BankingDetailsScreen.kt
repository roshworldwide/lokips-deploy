package com.lokips.android.ui.feature.payouts

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material.icons.filled.Warning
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
import androidx.compose.ui.draw.clip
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

private val VerifiedGreen = Color(0xFF2E7D32)
private val PendingAmber = Color(0xFFF57F17)

/**
 * Banking details form — port of the web `RevenueAnalytics.tsx` `BankingSection`
 * form + status banner. A status banner ("Banking details verified" /
 * "Banking details required") sits above a labelled entry form ("Save & Verify").
 * The account-number field is never pre-filled; the user must re-enter (and
 * confirm) to overwrite. This is money-out plumbing, so it is NOT gated by
 * `PURCHASES_ENABLED`.
 */
@Composable
fun BankingDetailsScreen(
    onBack: () -> Unit,
    vm: BankingDetailsViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    BankingDetailsContent(
        ui = ui,
        onBack = onBack,
        onSave = { vm.save(onSaved = { toast.show("Banking details verified successfully"); onBack() }) },
        onHolderName = vm::onHolderName,
        onAccountNumber = vm::onAccountNumber,
        onConfirmAccountNumber = vm::onConfirmAccountNumber,
        onIfsc = vm::onIfsc,
        onBankName = vm::onBankName,
        onBranchName = vm::onBranchName,
        onPan = vm::onPan,
        onUpiId = vm::onUpiId,
    )
}

/**
 * Stateless banking-form body. Hoisted out of [BankingDetailsScreen] so it can
 * be rendered headlessly (Roborazzi) without a Hilt host — appearance is
 * identical to the wired screen.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun BankingDetailsContent(
    ui: BankingDetailsViewModel.UiState,
    onBack: () -> Unit,
    onSave: () -> Unit,
    onHolderName: (String) -> Unit,
    onAccountNumber: (String) -> Unit,
    onConfirmAccountNumber: (String) -> Unit,
    onIfsc: (String) -> Unit,
    onBankName: (String) -> Unit,
    onBranchName: (String) -> Unit,
    onPan: (String) -> Unit,
    onUpiId: (String) -> Unit,
) {
    val colors = LokipsTheme.colors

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
                        onClick = onSave,
                        enabled = ui.canSave,
                    ) {
                        Text("Save & Verify", style = LokipsType.sans(16, FontWeight.Bold), color = if (ui.canSave) colors.blue else colors.muted)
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
            StatusBanner(ui.existing)

            // Banking Details entry form.
            Section(header = "Banking Details") {
                LabeledField(
                    label = "Account Holder Name *",
                    value = ui.holderName,
                    onValueChange = onHolderName,
                    placeholder = "As per bank records",
                )
                LabeledField(
                    label = "Account Number *",
                    value = ui.accountNumber,
                    onValueChange = onAccountNumber,
                    placeholder = "Enter account number",
                    keyboardType = KeyboardType.Number,
                    isSecure = true,
                )
                LabeledField(
                    label = "Confirm Account Number *",
                    value = ui.confirmAccountNumber,
                    onValueChange = onConfirmAccountNumber,
                    placeholder = "Re-enter account number",
                    keyboardType = KeyboardType.Number,
                )
                if (ui.accountMismatch) {
                    Text("Account numbers do not match.", style = LokipsType.sans(13, FontWeight.Medium), color = colors.error)
                }
                // IFSC/PAN are upper-cased on save in the VM.
                LabeledField(
                    label = "IFSC Code *",
                    value = ui.ifsc,
                    onValueChange = onIfsc,
                    placeholder = "e.g. SBIN0001234",
                )
                LabeledField(
                    label = "Bank Name *",
                    value = ui.bankName,
                    onValueChange = onBankName,
                    placeholder = "e.g. State Bank of India",
                )
                LabeledField(
                    label = "Branch Name",
                    value = ui.branchName,
                    onValueChange = onBranchName,
                    placeholder = "e.g. Koramangala Branch",
                )
                LabeledField(
                    label = "PAN Number *",
                    value = ui.pan,
                    onValueChange = onPan,
                    placeholder = "e.g. ABCDE1234F",
                )
                LabeledField(
                    label = "UPI ID (optional)",
                    value = ui.upiId,
                    onValueChange = onUpiId,
                    placeholder = "e.g. name@upi",
                )
            }

            ui.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
        }
    }
}

@Composable
private fun StatusBanner(existing: BankingDetails?) {
    val colors = LokipsTheme.colors
    val verified = existing?.verified == true
    val accent = if (verified) VerifiedGreen else PendingAmber
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(accent.copy(alpha = 0.10f))
            .border(1.dp, accent.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(
            if (verified) Icons.Filled.Verified else Icons.Filled.Warning,
            null,
            tint = accent,
            modifier = Modifier.size(22.dp),
        )
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                if (verified) "Banking details verified" else "Banking details required",
                style = LokipsType.sans(14, FontWeight.SemiBold),
                color = accent,
            )
            Text(
                if (verified) "${existing?.bankName} · ****${existing?.accountLast4 ?: ""}"
                else "Add your banking details to enable withdrawals.",
                style = LokipsType.sans(12),
                color = colors.muted,
            )
        }
    }
}

@Composable
private fun LabeledField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    keyboardType: KeyboardType = KeyboardType.Text,
    isSecure: Boolean = false,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(label, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
        LokipsTextField(
            value = value,
            onValueChange = onValueChange,
            placeholder = placeholder,
            keyboardType = keyboardType,
            isSecure = isSecure,
        )
    }
}

@Composable
private fun Section(header: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(header.uppercase(), style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
        content()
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
        val confirmAccountNumber: String = "",
        val ifsc: String = "",
        val bankName: String = "",
        val branchName: String = "",
        val pan: String = "",
        val upiId: String = "",
        val isLoading: Boolean = false,
        val isSaving: Boolean = false,
        val error: String? = null,
    ) {
        // Inline "Account numbers do not match." indicator (only once the user
        // has typed something in the confirm field).
        val accountMismatch: Boolean
            get() = confirmAccountNumber.isNotEmpty() && accountNumber != confirmAccountNumber

        // Mirrors web `handleSave`: holder / account / IFSC / bank / PAN are all
        // required, and the two account-number fields must match.
        val canSave: Boolean
            get() = holderName.trim().length >= 2 &&
                accountNumber.trim().length >= 5 &&
                accountNumber == confirmAccountNumber &&
                ifsc.trim().length >= 5 &&
                bankName.trim().length >= 2 &&
                pan.trim().isNotEmpty() &&
                !isSaving
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun onHolderName(v: String) = _ui.update { it.copy(holderName = v) }
    fun onAccountNumber(v: String) = _ui.update { it.copy(accountNumber = v) }
    fun onConfirmAccountNumber(v: String) = _ui.update { it.copy(confirmAccountNumber = v) }
    fun onIfsc(v: String) = _ui.update { it.copy(ifsc = v) }
    fun onBankName(v: String) = _ui.update { it.copy(bankName = v) }
    fun onBranchName(v: String) = _ui.update { it.copy(branchName = v) }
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
            // NOTE: `branchName` is collected for parity with web but the backend
            // `/payouts/banking` payload does not accept it, so it is not sent.
            val payload = SaveBankingPayload(
                holderName = s.holderName.trim(),
                accountNumber = s.accountNumber.trim(),
                ifsc = s.ifsc.trim().uppercase(),
                bankName = s.bankName.trim(),
                pan = s.pan.trim().ifEmpty { null }?.uppercase(),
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
