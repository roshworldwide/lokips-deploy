package com.lokips.android.ui.feature.payouts

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CreditCard
import androidx.compose.material.icons.filled.CurrencyRupee
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.BankingDetails
import com.lokips.android.data.model.Payout
import com.lokips.android.data.repository.PayoutRepository
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

private val PayoutOrange = Color(0xFFFF9500)
private val PayoutGreen = Color(0xFF00BA7C)
private val PayoutRed = Color(0xFFF4212E)

/**
 * Payout history + request flow — port of iOS `PayoutsView`. A banking summary
 * (tap → [onOpenBanking]), a history list, and a request-payout sheet. Requesting
 * a payout is a withdrawal (money-out), so it is NOT gated by `PURCHASES_ENABLED`.
 * The request action is disabled until banking details are on file (the backend
 * 400s otherwise).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PayoutsScreen(
    onBack: () -> Unit,
    onOpenBanking: () -> Unit,
    vm: PayoutsViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    var showRequest by remember { mutableStateOf(false) }
    val sheetState = rememberModalBottomSheetState()

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            onBack = onBack,
            requestEnabled = ui.banking != null,
            onRequest = { showRequest = true },
        )

        when {
            ui.isLoading && ui.payouts.isEmpty() && ui.banking == null ->
                Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = colors.blue) }

            else -> LazyColumn(Modifier.fillMaxSize()) {
                // Banking
                item { SectionHeader("Banking") }
                item {
                    BankingSection(banking = ui.banking, onOpenBanking = onOpenBanking)
                    HorizontalDivider(color = colors.border)
                }

                // History
                item { SectionHeader("History") }
                if (ui.payouts.isEmpty()) {
                    item {
                        Text(
                            "No payouts yet.",
                            style = LokipsType.sans(13),
                            color = colors.muted,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                        )
                    }
                } else {
                    items(ui.payouts, key = { it.id }) { payout ->
                        PayoutRow(payout)
                        HorizontalDivider(color = colors.border)
                    }
                }
            }
        }
    }

    if (showRequest) {
        ModalBottomSheet(
            onDismissRequest = { showRequest = false },
            sheetState = sheetState,
            containerColor = colors.background,
        ) {
            RequestPayoutSheet(
                onSubmit = { amount ->
                    vm.request(amount, onSuccess = { toast.show("Payout requested") })
                    showRequest = false
                },
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TopAppBar(onBack: () -> Unit, requestEnabled: Boolean, onRequest: () -> Unit) {
    val colors = LokipsTheme.colors
    androidx.compose.material3.TopAppBar(
        title = { Text("Payouts", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
        navigationIcon = {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
        },
        actions = {
            // Request a payout — disabled until banking is on file (the server 400s otherwise).
            IconButton(onClick = onRequest, enabled = requestEnabled) {
                Icon(
                    Icons.Filled.CurrencyRupee,
                    "Request payout",
                    tint = if (requestEnabled) colors.blue else colors.muted,
                )
            }
        },
        colors = androidx.compose.material3.TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
    )
    HorizontalDivider(color = colors.border)
}

@Composable
private fun SectionHeader(text: String) {
    val colors = LokipsTheme.colors
    Text(
        text.uppercase(),
        style = LokipsType.sans(12, FontWeight.SemiBold),
        color = colors.muted,
        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 6.dp),
    )
}

@Composable
private fun BankingSection(banking: BankingDetails?, onOpenBanking: () -> Unit) {
    val colors = LokipsTheme.colors
    if (banking != null) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { onOpenBanking() }
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(banking.bankName, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                Text("•••• ${banking.accountLast4 ?: ""}", style = LokipsType.sans(13), color = colors.muted)
                Text(banking.holderName, style = LokipsType.sans(12), color = colors.muted)
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = colors.muted, modifier = Modifier.size(20.dp))
        }
    } else {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { onOpenBanking() }
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(Icons.Filled.CreditCard, null, tint = colors.blue, modifier = Modifier.size(20.dp))
            Text(
                "Add banking details to enable payouts",
                style = LokipsType.sans(15),
                color = colors.blue,
            )
        }
    }
}

@Composable
private fun PayoutRow(payout: Payout) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("₹${payout.amount}", style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
            Text("Requested ${RelativeTime.short(payout.requestedAt)}", style = LokipsType.sans(12), color = colors.muted)
            val bank = payout.bankName
            val last4 = payout.accountLast4
            if (bank != null && last4 != null) {
                Text("$bank •••• $last4", style = LokipsType.sans(12), color = colors.muted)
            }
        }
        StatusBadge(payout.status)
    }
}

@Composable
private fun StatusBadge(status: Payout.PayoutStatus) {
    val (label, color) = when (status) {
        Payout.PayoutStatus.PROCESSING -> "Processing" to PayoutOrange
        Payout.PayoutStatus.COMPLETED -> "Completed" to PayoutGreen
        Payout.PayoutStatus.REJECTED -> "Rejected" to PayoutRed
    }
    Text(
        label,
        style = LokipsType.sans(11, FontWeight.Bold),
        color = color,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(color.copy(alpha = 0.15f))
            .padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

// MARK: - Request payout sheet

@Composable
private fun RequestPayoutSheet(onSubmit: (Int) -> Unit) {
    val colors = LokipsTheme.colors
    var amount by remember { mutableIntStateOf(1000) }

    Column(
        modifier = Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Request payout", style = LokipsType.sans(20, FontWeight.Bold), color = colors.ink)
            Spacer(Modifier.weight(1f))
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(colors.blue)
                    .clickable { onSubmit(amount) }
                    .padding(horizontal = 18.dp, vertical = 9.dp),
            ) {
                Text("Request", style = LokipsType.sans(15, FontWeight.SemiBold), color = Color.White)
            }
        }

        Text("AMOUNT", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("₹$amount", style = LokipsType.sans(20, FontWeight.Bold), color = colors.ink)
            Spacer(Modifier.weight(1f))
            StepperGlyph(Icons.Filled.Remove, "Decrease", enabled = amount > 100) { amount = (amount - 100).coerceAtLeast(100) }
            Spacer(Modifier.size(12.dp))
            StepperGlyph(Icons.Filled.Add, "Increase", enabled = amount < 10_000_000) { amount = (amount + 100).coerceAtMost(10_000_000) }
        }
        Text(
            "Minimum ₹100. Funds typically arrive in 5–7 business days.",
            style = LokipsType.sans(13),
            color = colors.muted,
        )
    }
}

@Composable
private fun StepperGlyph(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .size(32.dp)
            .clip(RoundedCornerShape(50))
            .background(colors.hover)
            .clickable(enabled = enabled) { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription, tint = if (enabled) colors.ink else colors.muted, modifier = Modifier.size(16.dp))
    }
}

// MARK: - ViewModel

@HiltViewModel
class PayoutsViewModel @Inject constructor(
    private val payoutRepository: PayoutRepository,
) : ViewModel() {

    data class UiState(
        val payouts: List<Payout> = emptyList(),
        val banking: BankingDetails? = null,
        val isLoading: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val payouts = runCatching { payoutRepository.list() }.getOrNull()
            val banking = runCatching { payoutRepository.banking() }.getOrNull()
            _ui.update {
                it.copy(
                    payouts = payouts ?: it.payouts,
                    banking = banking ?: it.banking,
                    isLoading = false,
                )
            }
        }
    }

    fun request(amount: Int, onSuccess: () -> Unit) {
        viewModelScope.launch {
            val payout = runCatching { payoutRepository.request(amount) }.getOrNull()
            if (payout != null) {
                _ui.update { it.copy(payouts = listOf(payout) + it.payouts) }
                onSuccess()
            }
        }
    }
}
