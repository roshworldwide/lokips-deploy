package com.lokips.android.ui.feature.premium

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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.AlertDialog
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.BuildConfig
import com.lokips.android.core.common.Haptics
import com.lokips.android.data.model.PremiumStatus
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.repository.PaymentsRepository
import com.lokips.android.data.repository.PremiumRepository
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

// Tier accent colors — match iOS `.gray` / `.blue` / `.purple`.
private val TierGray = Color(0xFF8E8E93)
private val TierBlue = Color(0xFF1D9BF0)
private val TierPurple = Color(0xFF7856FF)
private val TierSuccess = Color(0xFF00BA7C)

/**
 * Premium subscription screen — port of iOS `PremiumView`. Three tiers (Basic /
 * Portfolio / Bureaucrat), a monthly/yearly toggle and the web comparison table.
 *
 * Digital-goods gating (App/Play 3.1.1, mirrors iOS `BuildConfig.purchasesEnabled`):
 * when [BuildConfig.PURCHASES_ENABLED] is false the tier table is read-only with a
 * "managed on the web" note instead of active Upgrade buttons. Web-purchased
 * entitlements still display (the current tier is highlighted).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PremiumScreen(
    onBack: () -> Unit,
    vm: PremiumViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Premium", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        PremiumContent(
            status = ui.status,
            purchasesEnabled = BuildConfig.PURCHASES_ENABLED,
            onSubscribe = { tier ->
                vm.subscribe(
                    tier,
                    onSuccess = { toast.show("Upgraded to ${it.label()}") },
                    onFailure = { toast.show("Payment not completed") },
                )
            },
            onCancel = {
                vm.cancel(onDone = { toast.show("Subscription cancelled") })
            },
            processingTier = ui.processingTier,
        )
    }
}

/**
 * Stateless tier table + comparison — the screenshot-testable body. [status] is the
 * current entitlement (null while loading), [purchasesEnabled] gates the Upgrade
 * buttons (false → read-only "manage on the web"). [processingTier] disables the
 * buttons while an order settles.
 */
@Composable
internal fun PremiumContent(
    status: PremiumStatus?,
    purchasesEnabled: Boolean,
    onSubscribe: (SubscriptionTier) -> Unit,
    onCancel: () -> Unit,
    processingTier: SubscriptionTier? = null,
) {
    val colors = LokipsTheme.colors
    var yearly by remember { mutableStateOf(false) }
    var compareKind by remember { mutableStateOf("individual") }
    var activatedTier by remember { mutableStateOf<SubscriptionTier?>(null) }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        // Header
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Lokips Premium", style = LokipsType.sans(28, FontWeight.Bold), color = colors.ink)
            Text(currentTierDescription(status), style = LokipsType.sans(15), color = colors.muted)
        }

        // Billing period (segmented)
        SegmentedToggle(
            options = listOf("Monthly" to false, "Yearly" to true),
            selected = yearly,
            onSelect = { yearly = it },
        )

        Tiers.forEach { card ->
            TierCard(
                card = card,
                yearly = yearly,
                isCurrent = status?.tier == card.tier,
                purchasesEnabled = purchasesEnabled,
                processingTier = processingTier,
                onUpgrade = {
                    if (purchasesEnabled) onSubscribe(card.tier) else activatedTier = card.tier
                },
                onCancel = onCancel,
            )
        }

        if (!purchasesEnabled) {
            Text(
                "Subscriptions are managed on the web. Plans you already have stay active here.",
                style = LokipsType.sans(13),
                color = colors.muted,
                modifier = Modifier.padding(top = 8.dp),
            )
        }

        // Comparison table
        ComparisonTable(compareKind = compareKind, onKindChange = { compareKind = it })
    }

    if (activatedTier != null) {
        val t = activatedTier!!
        AlertDialog(
            onDismissRequest = { activatedTier = null },
            confirmButton = {
                TextButton(onClick = { activatedTier = null }) { Text("OK", color = colors.blue) }
            },
            title = { Text("Plan Activated", style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink) },
            text = { Text("Your ${t.label()} plan is now active.", style = LokipsType.sans(15), color = colors.muted) },
            containerColor = colors.surface,
        )
    }
}

private fun currentTierDescription(status: PremiumStatus?): String = when (status?.tier) {
    null -> "Loading…"
    SubscriptionTier.FREE -> "You're on the Basic plan."
    SubscriptionTier.PORTFOLIO -> "You're on Portfolio — thanks for supporting Lokips."
    SubscriptionTier.BUREAUCRAT -> "You're on Bureaucrat — premium support enabled."
}

// MARK: - Tier card

private data class TierCardModel(
    val tier: SubscriptionTier,
    val title: String,
    val monthlyINR: Int,
    val yearlySaveINR: Int,
    val highlights: List<String>,
    val color: Color,
) {
    fun priceLabel(yearly: Boolean): String {
        if (monthlyINR <= 0) return "Free"
        return if (yearly) "₹${formatINR(monthlyINR * 12 - yearlySaveINR)}/yr"
        else "₹${formatINR(monthlyINR)}/mo"
    }

    fun savingLabel(): String? =
        if (yearlySaveINR > 0) "Save ₹${formatINR(yearlySaveINR)}/yr" else null
}

private val Tiers = listOf(
    TierCardModel(
        tier = SubscriptionTier.FREE,
        title = "Basic",
        monthlyINR = 0,
        yearlySaveINR = 0,
        highlights = listOf(
            "All core features",
            "Up to 10M impressions/mo",
            "Standard support",
        ),
        color = TierGray,
    ),
    TierCardModel(
        tier = SubscriptionTier.PORTFOLIO,
        title = "Portfolio",
        monthlyINR = 499,
        yearlySaveINR = 500,
        highlights = listOf(
            "Everything in Basic",
            "Verified badge",
            "Up to 8M impressions/mo before higher revenue tier",
            "Priority feed placement",
        ),
        color = TierBlue,
    ),
    TierCardModel(
        tier = SubscriptionTier.BUREAUCRAT,
        title = "Bureaucrat",
        monthlyINR = 1499,
        yearlySaveINR = 989,
        highlights = listOf(
            "Everything in Portfolio",
            "Bureaucrat badge",
            "Up to 6M impressions/mo before higher revenue tier",
            "Dedicated success contact",
            "Beta feature access",
        ),
        color = TierPurple,
    ),
)

@Composable
private fun TierCard(
    card: TierCardModel,
    yearly: Boolean,
    isCurrent: Boolean,
    purchasesEnabled: Boolean,
    processingTier: SubscriptionTier?,
    onUpgrade: () -> Unit,
    onCancel: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(if (isCurrent) card.color.copy(alpha = 0.08f) else colors.hover)
            .then(
                if (isCurrent) Modifier.border(2.dp, card.color, RoundedCornerShape(14.dp))
                else Modifier,
            )
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(card.title, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
            Spacer(Modifier.weight(1f))
            Column(horizontalAlignment = Alignment.End) {
                Text(card.priceLabel(yearly), style = LokipsType.sans(16, FontWeight.SemiBold), color = card.color)
                if (yearly) {
                    card.savingLabel()?.let {
                        Text(it, style = LokipsType.sans(11, FontWeight.SemiBold), color = TierSuccess)
                    }
                }
            }
        }

        card.highlights.forEach { highlight ->
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.Top) {
                Icon(Icons.Filled.Check, null, tint = card.color, modifier = Modifier.size(14.dp))
                Text(highlight, style = LokipsType.sans(14), color = colors.ink)
            }
        }

        when {
            isCurrent -> {
                // Current plan: Free → disabled "Current plan", paid → "Cancel subscription".
                OutlineActionButton(
                    text = if (card.tier == SubscriptionTier.FREE) "Current plan" else "Cancel subscription",
                    tint = if (card.tier == SubscriptionTier.FREE) colors.muted else colors.error,
                    enabled = card.tier != SubscriptionTier.FREE && processingTier == null,
                    onClick = { if (card.tier != SubscriptionTier.FREE) onCancel() },
                )
            }

            card.tier != SubscriptionTier.FREE -> {
                FilledActionButton(
                    text = "Upgrade",
                    tint = card.color,
                    loading = purchasesEnabled && processingTier == card.tier,
                    enabled = !purchasesEnabled || processingTier == null,
                    onClick = onUpgrade,
                )
            }
        }
    }
}

@Composable
private fun FilledActionButton(
    text: String,
    tint: Color,
    loading: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(if (enabled) tint else tint.copy(alpha = 0.5f))
            .clickable(enabled = enabled) { onClick() }
            .padding(vertical = 11.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        } else {
            Text(text, style = LokipsType.sans(15, FontWeight.SemiBold), color = Color.White)
        }
    }
}

@Composable
private fun OutlineActionButton(
    text: String,
    tint: Color,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .border(1.dp, colors.border, RoundedCornerShape(10.dp))
            .clickable(enabled = enabled) { onClick() }
            .padding(vertical = 11.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = LokipsType.sans(15, FontWeight.SemiBold), color = if (enabled) tint else colors.muted)
    }
}

// MARK: - Comparison table (web COMPARE_ROWS)

private data class CompareRow(val feature: String, val free: String, val portfolio: String, val bureaucrat: String)

private val CompareIndividual = listOf(
    CompareRow("Web Network uploads", "3", "6", "10"),
    CompareRow("Private uploads", "6", "15", "Unlimited"),
    CompareRow("Per-project size", "200 MB", "4 GB", "5 GB"),
    CompareRow("Collaboration limit", "10", "20", "Unlimited"),
    CompareRow("Dev consultation", "—", "1 call", "3 calls"),
    CompareRow("RPM boost", "—", "+30%", "+50%"),
    CompareRow("Visibility", "Standard", "Increased", "Highest"),
    CompareRow("Ads on social page", "Shown", "Hidden", "Hidden"),
    CompareRow("Advertisement access", "—", "✓", "✓"),
    CompareRow("Club ownerships", "0", "2", "Unlimited"),
    CompareRow("Ad credits", "—", "—", "₹1,000"),
    CompareRow("Free Hot Job Post", "—", "—", "1"),
    CompareRow("Free Hot Application", "—", "—", "1"),
    CompareRow("Dashboard analytics", "—", "✓", "✓"),
    CompareRow("Crown icon", "—", "Portfolio", "Bureaucrat"),
    CompareRow("Support", "Standard", "Quick", "Quick + Call back"),
)

private val CompareCompany = listOf(
    CompareRow("Visibility", "Standard", "Increased", "Highest"),
    CompareRow("Job postings", "10 free", "Unlimited", "Unlimited"),
    CompareRow("Hot Job Postings", "—", "5", "10"),
    CompareRow("RPM", "Standard", "+15%", "+30%"),
    CompareRow("Ad credits", "—", "₹10,000", "₹25,000"),
    CompareRow("Club ownerships", "2", "20", "Unlimited"),
    CompareRow("Ads on feed", "Shown", "Hidden", "Ad-free"),
    CompareRow("Ask AI", "—", "✓", "✓"),
    CompareRow("Startup consultation", "—", "—", "Free"),
    CompareRow("Recruitment support", "—", "—", "✓"),
    CompareRow("Analytics", "Basic", "Advanced", "Advanced"),
    CompareRow("Crown icon", "—", "Portfolio", "Bureaucrat"),
    CompareRow("Support", "Standard", "Quick + Call", "Quick + Call"),
)

@Composable
private fun ComparisonTable(compareKind: String, onKindChange: (String) -> Unit) {
    val colors = LokipsTheme.colors
    val rows = if (compareKind == "company") CompareCompany else CompareIndividual

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Compare plans", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink, modifier = Modifier.padding(top = 12.dp))
        SegmentedToggle(
            options = listOf("Individual" to "individual", "Company" to "company"),
            selected = compareKind,
            onSelect = onKindChange,
        )

        // Header
        CompareRowView(CompareRow("", "Free", "Portfolio", "Bureaucrat"), header = true)
        HorizontalDivider(color = colors.border)
        rows.forEach { row ->
            CompareRowView(row, header = false)
            HorizontalDivider(color = colors.border.copy(alpha = 0.5f))
        }
    }
}

@Composable
private fun CompareRowView(row: CompareRow, header: Boolean) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            row.feature,
            style = LokipsType.sans(11, if (header) FontWeight.Bold else FontWeight.Medium),
            color = if (header) colors.muted else colors.ink,
            modifier = Modifier.weight(1f),
        )
        listOf(row.free, row.portfolio, row.bureaucrat).forEach { v ->
            Text(
                v,
                style = LokipsType.sans(11, if (header) FontWeight.Bold else FontWeight.Normal),
                color = if (header) colors.ink else colors.muted,
                textAlign = TextAlign.Center,
                modifier = Modifier.width(62.dp),
            )
        }
    }
}

// MARK: - Segmented toggle (iOS `.pickerStyle(.segmented)`)

@Composable
private fun <T> SegmentedToggle(
    options: List<Pair<String, T>>,
    selected: T,
    onSelect: (T) -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(9.dp))
            .background(colors.hover)
            .padding(2.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        options.forEach { (label, value) ->
            val isOn = value == selected
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(7.dp))
                    .background(if (isOn) colors.surface else Color.Transparent)
                    .clickable { onSelect(value) }
                    .padding(vertical = 7.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label,
                    style = LokipsType.sans(13, if (isOn) FontWeight.SemiBold else FontWeight.Normal),
                    color = colors.ink,
                )
            }
        }
    }
}

// MARK: - Helpers

private fun formatINR(value: Int): String =
    NumberFormat.getNumberInstance(Locale.US).format(value)

/** "Portfolio" — mirrors iOS `tier.rawValue.capitalized`. */
private fun SubscriptionTier.label(): String =
    name.lowercase().replaceFirstChar { it.uppercase() }

// MARK: - ViewModel

@HiltViewModel
class PremiumViewModel @Inject constructor(
    private val premiumRepository: PremiumRepository,
    private val paymentsRepository: PaymentsRepository,
    private val haptics: Haptics,
) : ViewModel() {

    data class UiState(
        val status: PremiumStatus? = null,
        val isLoading: Boolean = false,
        val processingTier: SubscriptionTier? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val status = runCatching { premiumRepository.status() }.getOrNull()
            _ui.update { it.copy(status = status ?: it.status, isLoading = false) }
        }
    }

    /**
     * Create the subscription order, then run it through checkout (dev auto-settles).
     * Only invoked when `PURCHASES_ENABLED` is true.
     */
    fun subscribe(tier: SubscriptionTier, onSuccess: (SubscriptionTier) -> Unit, onFailure: () -> Unit) {
        viewModelScope.launch {
            _ui.update { it.copy(processingTier = tier) }
            val outcome = runCatching {
                val order = premiumRepository.subscribe(tier)
                paymentsRepository.settle(order)
            }.getOrNull()

            if (outcome == PaymentsRepository.PaymentOutcome.PAID) {
                load()
                haptics.lightTap()
                _ui.update { it.copy(processingTier = null) }
                onSuccess(tier)
            } else {
                _ui.update { it.copy(processingTier = null) }
                onFailure()
            }
        }
    }

    fun cancel(onDone: () -> Unit) {
        viewModelScope.launch {
            _ui.update { it.copy(processingTier = SubscriptionTier.FREE) } // any non-null disables buttons
            val ok = runCatching { premiumRepository.cancel() }.isSuccess
            if (ok) {
                load()
                onDone()
            }
            _ui.update { it.copy(processingTier = null) }
        }
    }
}
