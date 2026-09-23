package com.lokips.android.ui.feature.payouts

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
import androidx.compose.material.icons.filled.CreditCard
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.repository.PayoutRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.text.NumberFormat
import java.util.Locale
import javax.inject.Inject
import kotlin.math.floor
import kotlin.math.roundToInt

private val PayoutOrange = Color(0xFFFF9500)
private val PayoutGreen = Color(0xFF00BA7C)
private val PayoutRed = Color(0xFFF4212E)

private val inFormat: NumberFormat = NumberFormat.getInstance(Locale("en", "IN"))
private fun fmtMoney(n: Double): String = inFormat.format(floor(n).toLong())

/**
 * Payout history + withdrawal flow — port of the web `RevenueAnalytics.tsx`
 * `BankingSection` withdrawal card + payout history. A banking summary
 * (tap → [onOpenBanking]), a withdrawal card that requests the full estimated
 * earnings after a confirmation dialog, and the payout history list. A
 * withdrawal is money-out, so it is NOT gated by `PURCHASES_ENABLED`; instead
 * it is gated on verified banking + the 30-day cooldown (the server 400s
 * otherwise).
 */
@Composable
fun PayoutsScreen(
    onBack: () -> Unit,
    onOpenBanking: () -> Unit,
    vm: PayoutsViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    PayoutsContent(
        ui = ui,
        onBack = onBack,
        onOpenBanking = onOpenBanking,
        onWithdrawConfirm = { vm.request(onSuccess = { toast.show("Withdrawal request submitted") }) },
    )
}

/**
 * Stateless payout history + withdrawal body. Hoisted out of [PayoutsScreen] so
 * it can be rendered headlessly (Roborazzi) without a Hilt host — appearance is
 * identical to the wired screen.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PayoutsContent(
    ui: PayoutsViewModel.UiState,
    onBack: () -> Unit,
    onOpenBanking: () -> Unit,
    onWithdrawConfirm: () -> Unit,
) {
    val colors = LokipsTheme.colors

    var showConfirm by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(onBack = onBack)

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

                // Withdrawal — only once banking is verified (mirrors web).
                if (ui.banking?.verified == true) {
                    item { SectionHeader("Withdrawal") }
                    item {
                        WithdrawalCard(
                            estimated = ui.estimated,
                            canWithdraw = ui.canWithdraw,
                            daysRemaining = ui.daysRemaining,
                            onWithdraw = { showConfirm = true },
                        )
                        HorizontalDivider(color = colors.border)
                    }
                }

                // History
                item { SectionHeader("Payout History") }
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

    if (showConfirm) {
        WithdrawConfirmDialog(
            amount = ui.estimated,
            onConfirm = {
                showConfirm = false
                onWithdrawConfirm()
            },
            onCancel = { showConfirm = false },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TopAppBar(onBack: () -> Unit) {
    val colors = LokipsTheme.colors
    androidx.compose.material3.TopAppBar(
        title = { Text("Payouts", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
        navigationIcon = {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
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
                "Add your banking details to enable withdrawals.",
                style = LokipsType.sans(15),
                color = colors.blue,
            )
        }
    }
}

@Composable
private fun WithdrawalCard(estimated: Double, canWithdraw: Boolean, daysRemaining: Int, onWithdraw: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("₹${fmtMoney(estimated)}", style = LokipsType.sans(22, FontWeight.Black), color = colors.ink)
            Text(
                if (canWithdraw) "Available now"
                else "Available in $daysRemaining day${if (daysRemaining != 1) "s" else ""}",
                style = LokipsType.sans(12),
                color = colors.muted,
            )
        }
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(999.dp))
                .background(if (canWithdraw) colors.blue else colors.muted.copy(alpha = 0.3f))
                .clickable(enabled = canWithdraw) { onWithdraw() }
                .padding(horizontal = 28.dp, vertical = 11.dp),
        ) {
            Text("Withdraw", style = LokipsType.sans(14, FontWeight.Bold), color = Color.White)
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

// MARK: - Withdraw confirmation

@Composable
private fun WithdrawConfirmDialog(amount: Double, onConfirm: () -> Unit, onCancel: () -> Unit) {
    val colors = LokipsTheme.colors
    AlertDialog(
        onDismissRequest = onCancel,
        confirmButton = { TextButton(onClick = onConfirm) { Text("Confirm") } },
        dismissButton = { TextButton(onClick = onCancel) { Text("Cancel") } },
        title = { Text("Confirm Withdrawal", style = LokipsType.sans(18, FontWeight.Black), color = colors.ink) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Estimated amount:", style = LokipsType.sans(14), color = colors.muted)
                Text("₹${fmtMoney(amount)}", style = LokipsType.sans(28, FontWeight.Black), color = colors.ink)
                Text(
                    "Earnings will reset after withdrawal. Next withdrawal available in 30 days.",
                    style = LokipsType.sans(12),
                    color = colors.muted,
                )
            }
        },
        containerColor = colors.surface,
    )
}

// MARK: - ViewModel

@HiltViewModel
class PayoutsViewModel @Inject constructor(
    private val payoutRepository: PayoutRepository,
    private val postRepository: PostRepository,
    private val toolRepository: com.lokips.android.data.repository.ToolRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val payouts: List<Payout> = emptyList(),
        val banking: BankingDetails? = null,
        val estimated: Double = 0.0,
        val daysRemaining: Int = 30,
        val canWithdraw: Boolean = false,
        val isLoading: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        val user = sessionManager.user
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val payouts = runCatching { payoutRepository.list() }.getOrNull()
            val banking = runCatching { payoutRepository.banking() }.getOrNull()

            // Estimated earnings — mirrors the analytics revenue computation
            // (video 24,285.71–42,500 / photo-text 300–500 / tools 7,142.85–12,500
            // per 1M impressions; tool impressions = server-counted views).
            val posts = user?.let {
                runCatching { postRepository.postsByUser(it.id, null, 200).items }.getOrDefault(emptyList())
            } ?: emptyList()
            val tools = user?.let {
                runCatching { toolRepository.list(ownerId = it.id, limit = 100) }.getOrDefault(emptyList())
            } ?: emptyList()
            val videoImpr = posts.filter { it.mediaType == PostMediaType.VIDEO }.sumOf { it.impressions }
            val photoTextImpr = posts.filter { it.mediaType != PostMediaType.VIDEO }.sumOf { it.impressions }
            val toolImpr = tools.sumOf { it.views }
            val totalImpr = videoImpr + photoTextImpr + toolImpr
            val totalLow = videoImpr / 1_000_000.0 * 24_285.71 + photoTextImpr / 1_000_000.0 * 300.0 + toolImpr / 1_000_000.0 * 7_142.85
            val totalHigh = videoImpr / 1_000_000.0 * 42_500.0 + photoTextImpr / 1_000_000.0 * 500.0 + toolImpr / 1_000_000.0 * 12_500.0
            val estimated = (totalLow + totalHigh) / 2

            // Withdrawal timing — last completed payout, else 30d ago.
            val lastWithdrawal = (payouts ?: emptyList())
                .firstOrNull { it.status == Payout.PayoutStatus.COMPLETED }?.requestedAt
                ?: (System.currentTimeMillis() - 30L * 24 * 60 * 60 * 1000)
            val daysInPeriod = Math.ceil((System.currentTimeMillis() - lastWithdrawal) / (24.0 * 60 * 60 * 1000)).toInt()
            val daysRemaining = (30 - daysInPeriod).coerceAtLeast(0)
            // TEST MODE — mirrors web (requiredFollowers=1, requiredImpressions=1).
            val isEligible = (user?.followers ?: 0) >= 1 && totalImpr >= 1
            val canWithdraw = daysInPeriod >= 30 && isEligible && banking?.verified == true

            _ui.update {
                it.copy(
                    payouts = payouts ?: it.payouts,
                    banking = banking ?: it.banking,
                    estimated = estimated,
                    daysRemaining = daysRemaining,
                    canWithdraw = canWithdraw,
                    isLoading = false,
                )
            }
        }
    }

    /** Withdraw the full estimated earnings (mirrors web `handleWithdraw`). */
    fun request(onSuccess: () -> Unit) {
        val amount = _ui.value.estimated.roundToInt()
        viewModelScope.launch {
            val payout = runCatching { payoutRepository.request(amount) }.getOrNull()
            if (payout != null) {
                // Earnings reset after withdrawal; next available in 30 days.
                _ui.update {
                    it.copy(
                        payouts = listOf(payout) + it.payouts,
                        daysRemaining = 30,
                        canWithdraw = false,
                    )
                }
                onSuccess()
            }
        }
    }
}
