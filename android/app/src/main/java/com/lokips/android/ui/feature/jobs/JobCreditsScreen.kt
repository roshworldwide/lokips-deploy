package com.lokips.android.ui.feature.jobs

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.Haptics
import com.lokips.android.data.model.JobCreditKind
import com.lokips.android.data.model.JobCredits
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.JobRepository
import com.lokips.android.data.repository.PaymentsRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Buy hot-job + hot-apply credits — port of iOS `JobCreditsView`. Shows current
 * balances + (₹) prices and lets the user buy in quantities of 1–10 through the
 * order flow (in dev the order auto-settles; in prod it polls to settlement).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun JobCreditsScreen(
    onBack: () -> Unit,
    vm: JobCreditsViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    var quantity by remember { mutableIntStateOf(1) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("✦ Luxury", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        val credits = ui.credits
        when {
            credits != null -> JobCreditsContent(
                credits = credits,
                isCompany = vm.isCompany,
                quantity = quantity,
                purchasingKind = ui.purchasingKind,
                onQuantityChange = { quantity = it.coerceIn(1, 10) },
                onBuy = { kind ->
                    vm.buy(kind, quantity,
                        onSuccess = { toast.show("Credits added") },
                        onFailure = { toast.show("Payment not completed") },
                    )
                },
            )

            ui.isLoading -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

            else -> EmptyStateView(
                icon = Icons.Filled.LocalFireDepartment,
                title = "Couldn't load credits",
            )
        }
    }
}

/**
 * STATELESS credits body — balances, benefit lists, the buy section, and the
 * "how it works" block. All data arrives via params so the screenshot test can
 * render it directly with a mock [JobCredits] (no VM / Hilt host).
 */
@Composable
internal fun JobCreditsContent(
    credits: JobCredits,
    quantity: Int,
    purchasingKind: JobCreditKind?,
    onQuantityChange: (Int) -> Unit,
    onBuy: (JobCreditKind) -> Unit,
    isCompany: Boolean = false,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        Text(
            "Premium job boosting credits",
            fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted,
        )

        // Balances — companies see Hot Job, individuals see Hot Application.
        Section {
            if (isCompany) {
                BalanceRow("🔥 Hot Job Credits", "${credits.hotJobs}")
            } else {
                BalanceRow("⚡ Hot Application Credits", "${credits.hotApps}")
            }
        }

        // Hot Job — benefits (web LuxuryPage). Companies only (they post jobs).
        if (isCompany) {
            Section(header = "🔥 Hot Job · ₹${credits.prices.hotJob} / credit") {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    BenefitBullet("Pinned at the top of the Work feed")
                    BenefitBullet("Appears first in all search results")
                    BenefitBullet("Distinctive 🔥 HOT badge on your listing")
                    BenefitBullet("Increased visibility across the platform")
                }
            }
        }

        // Hot Application — benefits (web LuxuryPage). Individuals only (they apply).
        if (!isCompany) {
            Section(header = "⚡ Hot Application · ₹${credits.prices.hotApp} / credit") {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    BenefitBullet("Appears at the top of the applicant list")
                    BenefitBullet("Guaranteed 48-hour response from employer")
                    BenefitBullet("Distinctive ⚡ HOT badge on your application")
                    BenefitBullet("Priority review by hiring team")
                }
            }
        }

        // Buy more — gated behind PURCHASES_ENABLED (App/Play 3.1.1: job credits are
        // a digital good, bought on the web for v1; balances above still display + work).
        Section(header = "Buy more") {
            if (com.lokips.android.BuildConfig.PURCHASES_ENABLED) {
                // Quantity stepper
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Quantity: $quantity", style = LokipsType.sans(15), color = colors.ink)
                    Spacer(Modifier.weight(1f))
                    StepperButton(Icons.Filled.Remove, "Decrease", enabled = quantity > 1) { onQuantityChange(quantity - 1) }
                    Spacer(Modifier.size(12.dp))
                    StepperButton(Icons.Filled.Add, "Increase", enabled = quantity < 10) { onQuantityChange(quantity + 1) }
                }
                HorizontalDivider(color = colors.border, modifier = Modifier.padding(vertical = 12.dp))
                // Companies buy Hot Job; individuals buy Hot Application.
                if (isCompany) {
                    PurchaseRow(
                        title = "Hot job × $quantity",
                        price = credits.prices.hotJob * quantity,
                        isPurchasing = purchasingKind == JobCreditKind.HOT_JOB,
                        disabled = purchasingKind != null,
                        onBuy = { onBuy(JobCreditKind.HOT_JOB) },
                    )
                } else {
                    PurchaseRow(
                        title = "Hot apply × $quantity",
                        price = credits.prices.hotApp * quantity,
                        isPurchasing = purchasingKind == JobCreditKind.HOT_APP,
                        disabled = purchasingKind != null,
                        onBuy = { onBuy(JobCreditKind.HOT_APP) },
                    )
                }
            } else {
                Text(
                    "Credits are purchased on lokips.com — your balance here stays in sync.",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                )
            }
        }

        // How it works (web LuxuryPage info block).
        Section(header = "ℹ️ How it works") {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                InfoBullet("Credits are stored in your account and used when posting a Hot Job or submitting a Hot Application.")
                InfoBullet("Hot Jobs are automatically pinned at the top of the feed and search results.")
                InfoBullet("Hot Applications are shown first in the applicant list with a guaranteed 48-hour response commitment.")
                InfoBullet("Each credit is consumed upon use. Unused credits do not expire.")
            }
        }
    }
}

@Composable
private fun BenefitBullet(text: String) {
    val colors = LokipsTheme.colors
    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("✓", style = LokipsType.sans(14, FontWeight.Bold), color = colors.success)
        Text(text, style = LokipsType.sans(14), color = colors.ink)
    }
}

@Composable
private fun InfoBullet(text: String) {
    val colors = LokipsTheme.colors
    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("•", fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted)
        Text(text, fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted)
    }
}

@Composable
private fun Section(
    header: String? = null,
    footer: String? = null,
    content: @Composable () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        header?.let { Text(it.uppercase(), style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted) }
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(colors.surface)
                .border(1.dp, colors.border, RoundedCornerShape(12.dp))
                .padding(14.dp),
        ) { content() }
        footer?.let { Text(it, fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted) }
    }
}

@Composable
private fun BalanceRow(label: String, value: String) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = LokipsType.sans(15), color = colors.ink)
        Spacer(Modifier.weight(1f))
        Text(value, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.muted)
    }
}

@Composable
private fun PurchaseRow(
    title: String,
    price: Int,
    isPurchasing: Boolean,
    disabled: Boolean,
    onBuy: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = LokipsType.sans(15), color = colors.ink)
            Text("₹$price", fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted)
        }
        Box(
            modifier = Modifier
                .heightIn(min = 32.dp)
                .clip(RoundedCornerShape(50))
                .background(if (disabled) colors.blueDisabled else colors.blue)
                .clickable(enabled = !disabled) { onBuy() }
                .padding(horizontal = 16.dp, vertical = 7.dp),
            contentAlignment = Alignment.Center,
        ) {
            if (isPurchasing) {
                CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
            } else {
                Text("Buy", style = LokipsType.sans(14, FontWeight.SemiBold), color = Color.White)
            }
        }
    }
}

@Composable
private fun StepperButton(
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

@HiltViewModel
class JobCreditsViewModel @Inject constructor(
    private val jobRepository: JobRepository,
    private val paymentsRepository: PaymentsRepository,
    private val haptics: Haptics,
    private val sessionManager: SessionManager,
) : ViewModel() {

    /** Companies post jobs (Hot Job credits); individuals apply (Hot Application
     *  credits). Each only sees the credit type relevant to them. */
    val isCompany: Boolean get() = sessionManager.user?.type == UserType.COMPANY

    data class UiState(
        val credits: JobCredits? = null,
        val isLoading: Boolean = false,
        val purchasingKind: JobCreditKind? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val credits = runCatching { jobRepository.credits() }.getOrNull()
            _ui.update { it.copy(credits = credits, isLoading = false) }
        }
    }

    fun buy(kind: JobCreditKind, quantity: Int, onSuccess: () -> Unit, onFailure: () -> Unit) {
        viewModelScope.launch {
            _ui.update { it.copy(purchasingKind = kind) }
            val outcome = runCatching {
                val order = jobRepository.buyCredits(kind = kind, quantity = quantity)
                paymentsRepository.settle(order)
            }.getOrNull()

            if (outcome == PaymentsRepository.PaymentOutcome.PAID) {
                // Refresh balances, then confirm.
                val credits = runCatching { jobRepository.credits() }.getOrNull()
                _ui.update { it.copy(credits = credits ?: it.credits, purchasingKind = null) }
                haptics.lightTap()
                onSuccess()
            } else {
                _ui.update { it.copy(purchasingKind = null) }
                onFailure()
            }
        }
    }
}
