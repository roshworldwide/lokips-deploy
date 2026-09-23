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
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Person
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
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.BuildConfig
import com.lokips.android.core.common.Haptics
import com.lokips.android.core.common.LegalLinks
import com.lokips.android.data.model.PremiumStatus
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.UserType
import com.lokips.android.core.payments.userMessage
import com.lokips.android.data.repository.PaymentsRepository
import com.lokips.android.data.repository.PremiumRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.SubscriptionBadge
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject
import kotlin.math.ceil
import kotlin.math.roundToInt

// Web palette (Premium.tsx button/badge styles).
private val Blue500 = Color(0xFF3B82F6)   // portfolio card border
private val Blue600 = Color(0xFF2563EB)   // portfolio price + upgrade-from-free button
// Pulled flat from the tier insignia (SubscriptionBadge.kt) so the accents
// around a seal are the same metal as the seal itself.
private val PortfolioAccent = Color(0xFF2E7FF0)  // cobalt — portfolio active button
private val PortfolioTint = Color(0xFFEDF4FF)
private val PortfolioTintBorder = Color(0xFFBFD8F8)
private val BureaucratAccent = Color(0xFFDC2F2A) // crimson — bureaucrat active button
private val BureaucratTint = Color(0xFFFFF0EE)
private val BureaucratTintBorder = Color(0xFFF7C9C1)
private val DarkInk = Color(0xFF0F1419)   // bureaucrat upgrade-from-free button
private val Green600 = Color(0xFF16A34A)  // savings hint
private val CreateCompanyBlue = Color(0xFF1D9BF0)
private val DisabledBg = Color(0xFFE0E0E0)
private val DisabledFg = Color(0xFF9E9E9E)

/**
 * Premium subscription screen — port of web `Premium.tsx`. An Individual/Company
 * subscription-type toggle drives both the three pricing cards (Basic / Portfolio
 * / Bureaucrat) and the comparison table; a Monthly/Yearly billing toggle drives
 * the prices. Individual users can preview Company plans behind a blur with a
 * "Create Company Account" prompt.
 *
 * Digital-goods gating (App/Play 3.1.1, mirrors iOS `BuildConfig.purchasesEnabled`):
 * when [BuildConfig.PURCHASES_ENABLED] is false the upgrade buttons don't open real
 * checkout (a simulated activation dialog is shown) and a "managed on the web" note
 * is displayed. Web-purchased entitlements still display (current tier highlighted).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PremiumScreen(
    onBack: () -> Unit,
    onCreateCompany: () -> Unit,
    vm: PremiumViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Lokips Subscription", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        PremiumContent(
            status = ui.status,
            purchasesEnabled = BuildConfig.PURCHASES_ENABLED,
            isCompany = ui.isCompany,
            justActivated = ui.justActivated,
            onDismissActivated = vm::clearActivated,
            onSubscribe = { tier, plan, period ->
                vm.subscribe(tier, plan, period) { outcome ->
                    outcome.userMessage()?.let(toast::show)
                }
            },
            onCancel = { vm.cancel(onDone = { toast.show("Subscription cancelled") }) },
            onCreateCompany = onCreateCompany,
            processingTier = ui.processingTier,
        )
    }
}

/**
 * Stateless tier cards + comparison — the screenshot-testable body. [status] is the
 * current entitlement (null while loading), [purchasesEnabled] gates real checkout,
 * [isCompany] hides the Individual/Company toggle and defaults the view to Company.
 * [onSubscribe] receives (tier, plan, period); [processingTier] disables the buttons
 * while an order settles.
 */
@Composable
internal fun PremiumContent(
    status: PremiumStatus?,
    purchasesEnabled: Boolean,
    isCompany: Boolean = false,
    justActivated: SubscriptionTier? = null,
    onDismissActivated: () -> Unit = {},
    onSubscribe: (SubscriptionTier, String, String) -> Unit = { _, _, _ -> },
    onCancel: () -> Unit = {},
    onCreateCompany: () -> Unit = {},
    processingTier: SubscriptionTier? = null,
) {
    val colors = LokipsTheme.colors
    var yearly by remember { mutableStateOf(false) }
    var subscriptionType by remember { mutableStateOf(if (isCompany) "group" else "individual") }
    var successTier by remember { mutableStateOf<SubscriptionTier?>(null) }

    val currentTier = status?.tier ?: SubscriptionTier.FREE
    val daysRemaining = getDaysRemaining(status?.startedAt)
    val isWithinPeriod = daysRemaining > 0
    val accountKind = if (subscriptionType == "group") "company" else "individual"
    val period = if (yearly) "yearly" else "monthly"
    val previewingCompany = !isCompany && subscriptionType == "group"

    val specs = if (accountKind == "company") CompanyTiers else IndividualTiers

    fun triggerSubscribe(tier: SubscriptionTier) {
        if (purchasesEnabled) onSubscribe(tier, subscriptionType, period)
        else successTier = tier // simulated activation (digital-goods gating)
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        // ── Header ──────────────────────────────────────────────────────────
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SubscriptionBadge(tier = SubscriptionTier.PORTFOLIO, size = 40.dp)
                Text("Lokips Subscription", style = LokipsType.sans(24, FontWeight.Bold), color = colors.ink)
            }
            Text("Unlock the full potential of Lokips", style = LokipsType.sans(15), color = colors.muted)

            // Active subscription banner
            if (currentTier != SubscriptionTier.FREE && isWithinPeriod) {
                val isBureaucrat = currentTier == SubscriptionTier.BUREAUCRAT
                val accent = if (isBureaucrat) BureaucratAccent else PortfolioAccent
                val bannerBg = if (isBureaucrat) BureaucratTint else PortfolioTint
                val bannerBorder = if (isBureaucrat) BureaucratTintBorder else PortfolioTintBorder
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(bannerBg)
                        .border(1.dp, bannerBorder, RoundedCornerShape(999.dp))
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    SubscriptionBadge(tier = currentTier, size = 18.dp)
                    Text(
                        "${currentTier.label()} — Active",
                        style = LokipsType.sans(13, FontWeight.SemiBold),
                        color = accent,
                    )
                    Text(
                        "· $daysRemaining ${if (daysRemaining != 1) "days" else "day"} remaining",
                        style = LokipsType.sans(12),
                        color = colors.muted,
                    )
                }
            }
        }

        // ── Subscription type toggle (individual users only) ────────────────
        if (!isCompany) {
            IconSegmentedToggle(
                options = listOf(
                    IconOption("Individual", "individual", Icons.Filled.Person),
                    IconOption("Company", "group", Icons.Filled.Business),
                ),
                selected = subscriptionType,
                onSelect = { subscriptionType = it },
            )
        }

        // ── Billing period toggle (with yearly savings hint) ────────────────
        BillingToggle(
            yearly = yearly,
            onSelect = { yearly = it },
            savingsHint = if (subscriptionType == "individual") "Save ₹500" else null,
        )

        // ── Pricing cards (blur + create-company prompt for company preview) ─
        Box {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .then(if (previewingCompany) Modifier.blur(6.dp) else Modifier),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                specs.forEach { spec ->
                    TierCard(
                        spec = spec,
                        yearly = yearly,
                        subscriptionType = subscriptionType,
                        currentTier = currentTier,
                        isWithinPeriod = isWithinPeriod,
                        daysRemaining = daysRemaining,
                        purchasesEnabled = purchasesEnabled,
                        processingTier = processingTier,
                        onSubscribe = ::triggerSubscribe,
                    )
                }
            }

            if (previewingCompany) {
                Box(
                    modifier = Modifier
                        .matchParentSize()
                        .clip(RoundedCornerShape(16.dp))
                        .background(Color.White.copy(alpha = 0.3f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(CreateCompanyBlue)
                            .clickable { onCreateCompany() }
                            .padding(horizontal = 32.dp, vertical = 14.dp),
                    ) {
                        Text("Create Company Account", style = LokipsType.sans(16, FontWeight.Bold), color = Color.White)
                    }
                }
            }
        }

        if (!purchasesEnabled) {
            Text(
                "Subscriptions are managed on the web. Plans you already have stay active here.",
                style = LokipsType.sans(13),
                color = colors.muted,
            )
        }

        // ── Comparison table ────────────────────────────────────────────────
        ComparisonTable(company = accountKind == "company", currentTier = currentTier)

        // ── Legal links ──────────────────────────────────────────────────────
        LegalLinksRow()
    }

    // Success dialog: real purchase (VM `justActivated`) or simulated (local, when
    // purchases are gated off). Only paid tiers ever populate these.
    (successTier ?: justActivated?.takeIf { it != SubscriptionTier.FREE })?.let { t ->
        SubscriptionSuccessDialog(
            tier = t,
            onDismiss = {
                successTier = null
                onDismissActivated()
            },
        )
    }
}

// MARK: - Tier card

private data class TierSpecUi(
    val tier: SubscriptionTier,
    val label: String,
    val features: List<String>,
)

@Composable
private fun TierCard(
    spec: TierSpecUi,
    yearly: Boolean,
    subscriptionType: String,
    currentTier: SubscriptionTier,
    isWithinPeriod: Boolean,
    daysRemaining: Int,
    purchasesEnabled: Boolean,
    processingTier: SubscriptionTier?,
    onSubscribe: (SubscriptionTier) -> Unit,
) {
    val colors = LokipsTheme.colors
    val isCurrent = currentTier == spec.tier
    val accent = when (spec.tier) {
        SubscriptionTier.PORTFOLIO -> Blue500
        SubscriptionTier.BUREAUCRAT -> BureaucratAccent
        else -> colors.border
    }
    // Portfolio always outlined; Bureaucrat outlined only when current; Basic plain.
    val outlined = spec.tier == SubscriptionTier.PORTFOLIO || (spec.tier == SubscriptionTier.BUREAUCRAT && isCurrent)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(colors.surface)
            .then(if (outlined) Modifier.border(2.dp, accent, RoundedCornerShape(16.dp)) else Modifier.border(1.dp, colors.border, RoundedCornerShape(16.dp)))
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        // Badge row (POPULAR / ACTIVE)
        when {
            spec.tier == SubscriptionTier.PORTFOLIO && isCurrent && isWithinPeriod ->
                TierBadge("ACTIVE", PortfolioAccent, spec.tier)
            spec.tier == SubscriptionTier.PORTFOLIO ->
                TierBadge("POPULAR", Blue500, null)
            spec.tier == SubscriptionTier.BUREAUCRAT && isCurrent && isWithinPeriod ->
                TierBadge("ACTIVE", BureaucratAccent, spec.tier)
        }

        // Title + price
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                SubscriptionBadge(tier = spec.tier, size = 20.dp)
                Text(spec.label, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)
            }
            if (spec.tier == SubscriptionTier.FREE) {
                Text("₹0", style = LokipsType.sans(34, FontWeight.Bold), color = colors.ink)
                Text("per month", style = LokipsType.sans(13), color = colors.muted)
            } else {
                Text("₹${getPrice(spec.tier, subscriptionType, yearly)}", style = LokipsType.sans(34, FontWeight.Bold), color = colors.ink)
                Text(
                    if (subscriptionType == "group") "per user/month" else "per month",
                    style = LokipsType.sans(13),
                    color = colors.muted,
                )
                if (yearly) {
                    val savings = getSavings(spec.tier, subscriptionType)
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            "Billed ₹${getYearlyTotal(spec.tier, subscriptionType)} annually",
                            style = LokipsType.sans(11),
                            color = colors.muted,
                        )
                        if (savings > 0) {
                            Text("• Save ₹$savings", style = LokipsType.sans(11, FontWeight.SemiBold), color = Green600)
                        }
                    }
                }
            }
        }

        // Action button
        if (spec.tier == SubscriptionTier.FREE) {
            DisabledButton(if (currentTier == SubscriptionTier.FREE) "Current Plan" else "Free Plan")
        } else {
            val state = if (spec.tier == SubscriptionTier.PORTFOLIO)
                portfolioButtonState(currentTier, isWithinPeriod, daysRemaining)
            else
                bureaucratButtonState(currentTier, isWithinPeriod, daysRemaining)

            val actionable = state.isSubscribe && !state.disabled
            TierButton(
                state = state,
                enabled = actionable && processingTier == null,
                loading = purchasesEnabled && processingTier == spec.tier,
                onClick = { onSubscribe(spec.tier) },
            )
            state.note?.let {
                Text(it, style = LokipsType.sans(11), color = colors.muted, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            }
        }

        // Feature bullets
        spec.features.forEach { f ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
                Icon(Icons.Filled.Check, null, tint = accent, modifier = Modifier.size(16.dp).padding(top = 2.dp))
                Text(f, style = LokipsType.sans(14), color = colors.ink)
            }
        }
    }
}

@Composable
private fun TierBadge(text: String, color: Color, badgeTier: SubscriptionTier?) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(color)
            .padding(horizontal = 12.dp, vertical = 5.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (badgeTier != null) {
            SubscriptionBadge(tier = badgeTier, size = 13.dp)
        }
        Text(text, style = LokipsType.sans(12, FontWeight.SemiBold), color = Color.White)
    }
}

// MARK: - Button state (getPortfolioButtonState / getBureaucratButtonState)

private data class BtnState(
    val label: String,
    val disabled: Boolean,
    val note: String?,
    val isSubscribe: Boolean,
    val bg: Color,
    val fg: Color,
)

private fun daysText(n: Int) = "$n ${if (n != 1) "days" else "day"}"

private fun portfolioButtonState(currentTier: SubscriptionTier, within: Boolean, days: Int): BtnState = when (currentTier) {
    SubscriptionTier.PORTFOLIO ->
        if (within) BtnState("Current Plan", true, "Renews in ${daysText(days)}", false, PortfolioAccent, Color.White)
        else BtnState("Renew Portfolio", false, "Your previous period has ended", true, PortfolioAccent, Color.White)
    SubscriptionTier.BUREAUCRAT ->
        if (within) BtnState("Downgrade Unavailable", true, "Cannot downgrade for ${daysText(days)}", false, DisabledBg, DisabledFg)
        else BtnState("Switch to Portfolio", false, "Your previous period has ended", true, PortfolioAccent, Color.White)
    else -> BtnState("Upgrade to Portfolio", false, null, true, Blue600, Color.White)
}

private fun bureaucratButtonState(currentTier: SubscriptionTier, within: Boolean, days: Int): BtnState = when (currentTier) {
    SubscriptionTier.BUREAUCRAT ->
        if (within) BtnState("Current Plan", true, "Renews in ${daysText(days)}", false, BureaucratAccent, Color.White)
        else BtnState("Renew Bureaucrat", false, "Your previous period has ended", true, BureaucratAccent, Color.White)
    SubscriptionTier.PORTFOLIO -> BtnState("Upgrade to Bureaucrat", false, null, true, BureaucratAccent, Color.White)
    else -> BtnState("Upgrade to Bureaucrat", false, null, true, DarkInk, Color.White)
}

@Composable
private fun TierButton(state: BtnState, enabled: Boolean, loading: Boolean, onClick: () -> Unit) {
    val bg = if (state.disabled) state.bg else if (enabled) state.bg else state.bg.copy(alpha = 0.55f)
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(999.dp))
            .background(bg)
            .clickable(enabled = enabled) { onClick() }
            .padding(vertical = 13.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        } else {
            Text(state.label, style = LokipsType.sans(15, FontWeight.SemiBold), color = state.fg)
        }
    }
}

@Composable
private fun DisabledButton(text: String) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(999.dp))
            .border(1.dp, colors.border, RoundedCornerShape(999.dp))
            .padding(vertical = 13.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.muted)
    }
}

// MARK: - Success dialog (SubscriptionSuccessPopup)

@Composable
private fun SubscriptionSuccessDialog(tier: SubscriptionTier, onDismiss: () -> Unit) {
    val colors = LokipsTheme.colors
    val isPortfolio = tier == SubscriptionTier.PORTFOLIO
    val seal = if (isPortfolio) "cobalt seal" else "crimson seal"
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Continue", color = if (isPortfolio) PortfolioAccent else BureaucratAccent, style = LokipsType.sans(15, FontWeight.Bold))
            }
        },
        icon = { SubscriptionBadge(tier = tier, size = 48.dp) },
        title = {
            Text("${tier.label()} Activated!", style = LokipsType.sans(20, FontWeight.Bold), color = colors.ink, textAlign = TextAlign.Center)
        },
        text = {
            Text(
                "Your ${tier.label()} subscription is now active. Your $seal is now visible across the platform.",
                style = LokipsType.sans(14),
                color = colors.muted,
                textAlign = TextAlign.Center,
            )
        },
        containerColor = colors.surface,
    )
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
    CompareRow("Dashboard analytics", "—", "✓", "✓"),
    CompareRow("Tier insignia", "—", "Portfolio", "Bureaucrat"),
    CompareRow("Support", "Standard", "Quick", "Quick + Call back"),
)

private val CompareCompany = listOf(
    CompareRow("Visibility", "Standard", "Increased", "Highest"),
    CompareRow("RPM", "Standard", "+15%", "+30%"),
    CompareRow("Ad credits", "—", "Up to ₹10,000", "Up to ₹25,000"),
    CompareRow("Club ownerships", "2", "20", "Unlimited"),
    CompareRow("Ads on feed & videos", "Shown", "Hidden", "Ad-free"),
    CompareRow("Ask AI", "—", "✓", "✓"),
    CompareRow("Startup consultation", "—", "—", "Free"),
    CompareRow("Recruitment support", "—", "—", "✓"),
    CompareRow("Analytics", "Basic", "Advanced", "Advanced"),
    CompareRow("Tier insignia", "—", "Portfolio", "Bureaucrat"),
    CompareRow("Support", "Standard", "Quick + Call back", "Quick + Call back"),
)

@Composable
private fun ComparisonTable(company: Boolean, currentTier: SubscriptionTier) {
    val colors = LokipsTheme.colors
    val rows = if (company) CompareCompany else CompareIndividual

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            "Compare ${if (company) "Company" else "Individual"} Plans",
            style = LokipsType.sans(18, FontWeight.Bold),
            color = colors.ink,
            modifier = Modifier.padding(top = 12.dp),
        )

        // Header — first column labeled "Basic"
        CompareRowView(CompareRow("Basic", "Portfolio", "Bureaucrat", ""), header = true, currentTier = currentTier)
        HorizontalDivider(color = colors.border)
        rows.forEach { row ->
            CompareRowView(row, header = false, currentTier = currentTier)
            HorizontalDivider(color = colors.border.copy(alpha = 0.5f))
        }
    }
}

@Composable
private fun CompareRowView(row: CompareRow, header: Boolean, currentTier: SubscriptionTier) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (header) {
            // Header row: blank feature slot, then the three tier column labels.
            Spacer(Modifier.weight(1f))
            listOf(
                "Basic" to colors.muted,
                "Portfolio" to Blue600,
                "Bureaucrat" to BureaucratAccent,
            ).forEach { (label, c) ->
                Text(
                    label,
                    style = LokipsType.sans(11, FontWeight.Bold),
                    color = c,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.width(62.dp),
                )
            }
        } else {
            Text(
                row.feature,
                style = LokipsType.sans(11, FontWeight.Medium),
                color = colors.ink,
                modifier = Modifier.weight(1f),
            )
            CompareCell(row.free, if (currentTier == SubscriptionTier.FREE) colors.blue else colors.muted, currentTier == SubscriptionTier.FREE)
            CompareCell(row.portfolio, Blue600, currentTier == SubscriptionTier.PORTFOLIO)
            CompareCell(row.bureaucrat, BureaucratAccent, currentTier == SubscriptionTier.BUREAUCRAT)
        }
    }
}

@Composable
private fun CompareCell(value: String, color: Color, active: Boolean) {
    Text(
        value,
        style = LokipsType.sans(11, if (active) FontWeight.Bold else FontWeight.Normal),
        color = color,
        textAlign = TextAlign.Center,
        modifier = Modifier.width(62.dp),
    )
}

// MARK: - Toggles

private data class IconOption<T>(val label: String, val value: T, val icon: ImageVector)

@Composable
private fun <T> IconSegmentedToggle(
    options: List<IconOption<T>>,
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
        options.forEach { opt ->
            val isOn = opt.value == selected
            Row(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(7.dp))
                    .background(if (isOn) colors.surface else Color.Transparent)
                    .clickable { onSelect(opt.value) }
                    .padding(vertical = 9.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(opt.icon, null, tint = colors.ink, modifier = Modifier.size(16.dp))
                Text(opt.label, style = LokipsType.sans(13, if (isOn) FontWeight.SemiBold else FontWeight.Normal), color = colors.ink)
            }
        }
    }
}

/** Terms of Service / Privacy Policy links (about.lokips.com), centered at the page bottom. */
@Composable
private fun LegalLinksRow() {
    val colors = LokipsTheme.colors
    val uriHandler = LocalUriHandler.current
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 12.dp),
        horizontalArrangement = Arrangement.Center,
    ) {
        Text(
            "Terms of Service",
            style = LokipsType.sans(12, FontWeight.Medium),
            color = colors.muted,
            modifier = Modifier.clickable { uriHandler.openUri(LegalLinks.TERMS) },
        )
        Text("  ·  ", style = LokipsType.sans(12), color = colors.muted)
        Text(
            "Privacy Policy",
            style = LokipsType.sans(12, FontWeight.Medium),
            color = colors.muted,
            modifier = Modifier.clickable { uriHandler.openUri(LegalLinks.PRIVACY) },
        )
    }
}

@Composable
private fun BillingToggle(yearly: Boolean, onSelect: (Boolean) -> Unit, savingsHint: String?) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(9.dp))
            .background(colors.hover)
            .padding(2.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        // Monthly
        Box(
            modifier = Modifier
                .weight(1f)
                .clip(RoundedCornerShape(7.dp))
                .background(if (!yearly) colors.surface else Color.Transparent)
                .clickable { onSelect(false) }
                .padding(vertical = 9.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text("Monthly", style = LokipsType.sans(13, if (!yearly) FontWeight.SemiBold else FontWeight.Normal), color = colors.ink)
        }
        // Yearly (+ optional savings hint)
        Row(
            modifier = Modifier
                .weight(1f)
                .clip(RoundedCornerShape(7.dp))
                .background(if (yearly) colors.surface else Color.Transparent)
                .clickable { onSelect(true) }
                .padding(vertical = 9.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Yearly", style = LokipsType.sans(13, if (yearly) FontWeight.SemiBold else FontWeight.Normal), color = colors.ink)
            if (savingsHint != null) {
                Text(savingsHint, style = LokipsType.sans(11, FontWeight.SemiBold), color = Green600)
            }
        }
    }
}

// MARK: - Pricing (Premium.tsx portfolioPricing / bureaucratePricing)

private data class Pricing(val monthly: Int, val yearly: Int, val savings: Int)

private val PortfolioPricing = mapOf(
    "individual" to Pricing(499, 5499, 489),
    "group" to Pricing(7000, 84000, 0),
)
private val BureaucratPricing = mapOf(
    "individual" to Pricing(999, 10999, 989),
    "group" to Pricing(12000, 144000, 0),
)

private fun pricingFor(tier: SubscriptionTier, type: String): Pricing =
    if (tier == SubscriptionTier.PORTFOLIO) PortfolioPricing.getValue(type) else BureaucratPricing.getValue(type)

private fun getPrice(tier: SubscriptionTier, type: String, yearly: Boolean): Int {
    val p = pricingFor(tier, type)
    return if (yearly) (p.yearly / 12.0).roundToInt() else p.monthly
}

private fun getYearlyTotal(tier: SubscriptionTier, type: String): Int = pricingFor(tier, type).yearly

private fun getSavings(tier: SubscriptionTier, type: String): Int =
    if (type == "individual") pricingFor(tier, type).savings else 0

// MARK: - Helpers

/** Days left in the 30-day period (0 if expired / no plan) — web getDaysRemaining. */
private fun getDaysRemaining(startedAt: Long?): Int {
    if (startedAt == null) return 0
    val elapsed = System.currentTimeMillis() - startedAt
    val remaining = 30L * 24 * 60 * 60 * 1000 - elapsed
    return if (remaining > 0) ceil(remaining / (24.0 * 60 * 60 * 1000)).toInt() else 0
}

/** "Portfolio" — mirrors iOS `tier.rawValue.capitalized`. */
private fun SubscriptionTier.label(): String =
    name.lowercase().replaceFirstChar { it.uppercase() }

// MARK: - Feature specs (subscriptionTiers.ts TIER_BENEFITS)

private val IndividualTiers = listOf(
    TierSpecUi(
        SubscriptionTier.FREE, "Basic",
        listOf(
            "3 Web Network project uploads",
            "6 Private project uploads",
            "200 MB per project limit",
            "Can accept up to 10 collaboration requests",
        ),
    ),
    TierSpecUi(
        SubscriptionTier.PORTFOLIO, "Portfolio",
        listOf(
            "6 Web Network project uploads",
            "15 Private project uploads",
            "4 GB per project limit",
            "Can accept up to 20 collaboration requests",
            "1 Free Developer Consultation call",
            "30% higher RPM (Get paid more per million impressions)",
            "Increased visibility in search & social feed",
            "No ads on social page",
            "Access to Advertisement",
            "2 Club Ownerships",
            "Portfolio insignia at profile",
            "Access to dashboard analytics",
            "Quick support",
        ),
    ),
    TierSpecUi(
        SubscriptionTier.BUREAUCRAT, "Bureaucrat",
        listOf(
            "10 Web Network project uploads",
            "Unlimited Private project uploads",
            "5 GB per project limit",
            "Unlimited collaboration requests",
            "3 Free Developer Consultation calls",
            "50% higher RPM (Get paid more per million impressions)",
            "Highest visibility on Lokips",
            "No ads on social page",
            "Access to Advertisement",
            "Unlimited Club Ownership",
            "₹1,000 Ad Credits",
            "Bureaucrat insignia at profile",
            "Access to dashboard analytics",
            "Quick support & Call back requests",
        ),
    ),
)

private val CompanyTiers = listOf(
    TierSpecUi(
        SubscriptionTier.FREE, "Basic",
        listOf(
            "Standard visibility",
            "Standard RPM",
            "2 Club Ownerships",
            "Standard Support",
            "Basic Analytics",
        ),
    ),
    TierSpecUi(
        SubscriptionTier.PORTFOLIO, "Portfolio",
        listOf(
            "Increased visibility",
            "15% higher RPM (Earn more per million impressions)",
            "Up to ₹10,000 Ad Credits",
            "20 Club Ownerships",
            "No ads on social feed and videos",
            "Access to Ask AI",
            "Quick Support & Call back requests",
            "Advanced Dashboard Analytics",
            "Portfolio insignia at profile",
        ),
    ),
    TierSpecUi(
        SubscriptionTier.BUREAUCRAT, "Bureaucrat",
        listOf(
            "Highest visibility",
            "30% higher RPM (Earn more per million impressions)",
            "Up to ₹25,000 Ad Credits",
            "Unlimited Club Ownerships",
            "Ad-free experience",
            "Access to Ask AI",
            "Quick Support & Call back requests",
            "Free Startup Consultation",
            "Advanced Dashboard Analytics",
            "Bureaucrat insignia at profile",
            "Recruitment support",
        ),
    ),
)

// MARK: - ViewModel

@HiltViewModel
class PremiumViewModel @Inject constructor(
    private val premiumRepository: PremiumRepository,
    private val paymentsRepository: PaymentsRepository,
    private val sessionManager: SessionManager,
    private val haptics: Haptics,
) : ViewModel() {

    data class UiState(
        val status: PremiumStatus? = null,
        val isLoading: Boolean = false,
        val isCompany: Boolean = false,
        val processingTier: SubscriptionTier? = null,
        /** Set after a successful paid subscribe so the screen shows the activated dialog. */
        val justActivated: SubscriptionTier? = null,
    )

    private val _ui = MutableStateFlow(UiState(isCompany = sessionManager.user?.type == UserType.COMPANY))
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true, isCompany = sessionManager.user?.type == UserType.COMPANY) }
            val status = runCatching { premiumRepository.status() }.getOrNull()
            _ui.update { it.copy(status = status ?: it.status, isLoading = false) }
        }
    }

    /**
     * Create the (server-priced) subscription order, then run it through Razorpay
     * checkout (a backend with payments disabled auto-settles, so the sheet is
     * skipped). Only invoked when `PURCHASES_ENABLED` is true. On success the
     * screen shows the tier-activated dialog; [onSettled] carries every outcome so
     * a dismissed sheet isn't reported as a failure.
     */
    fun subscribe(
        tier: SubscriptionTier,
        plan: String,
        period: String,
        onSettled: (PaymentsRepository.PaymentOutcome) -> Unit,
    ) {
        viewModelScope.launch {
            _ui.update { it.copy(processingTier = tier) }
            val outcome = runCatching {
                val order = premiumRepository.subscribe(tier, plan, period)
                paymentsRepository.settle(order)
            }.getOrElse { PaymentsRepository.PaymentOutcome.FAILED }

            if (outcome == PaymentsRepository.PaymentOutcome.PAID) {
                load()
                // Refresh the signed-in user so the new tier lands in the session
                // immediately — this is what makes the insignia appear next to the
                // username on the profile and in feed author rows after upgrade.
                sessionManager.refreshMe(silently = true)
                haptics.lightTap()
                _ui.update { it.copy(processingTier = null, justActivated = tier) }
            } else {
                _ui.update { it.copy(processingTier = null) }
            }
            onSettled(outcome)
        }
    }

    fun clearActivated() {
        _ui.update { it.copy(justActivated = null) }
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
