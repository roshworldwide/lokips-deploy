package com.lokips.android.ui.feature.analytics

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.CurrencyRupee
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.BankingDetails
import com.lokips.android.data.model.Payout
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.repository.AnalyticsRepository
import com.lokips.android.data.repository.PayoutRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ToolRepository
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

private val AccentPurple = Color(0xFF7C3AED)
private val AccentBlue = Color(0xFF1D9BF0)
private val AccentGreen = Color(0xFF00BA7C)

private val inFormat: NumberFormat = NumberFormat.getInstance(Locale("en", "IN"))
private fun fmtInt(n: Number): String = inFormat.format(n.toLong())
private fun fmtMoney(n: Double): String = inFormat.format(floor(n).toLong())

/**
 * Revenue & Analytics — port of the web `RevenueAnalytics.tsx`. Shows an
 * eligibility gate until the creator qualifies, then a tabbed earnings view
 * (Overview / Video Posts / Posts / Web Network). Earnings (money-out) so NOT
 * gated by `PURCHASES_ENABLED`. Banking lives in the separate Payouts screen,
 * reachable from the toolbar rupee action.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RevenueAnalyticsScreen(
    onBack: () -> Unit,
    onOpenPayouts: () -> Unit = {},
    onOpenPost: (String) -> Unit = {},
    vm: RevenueAnalyticsViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    RevenueAnalyticsContent(
        ui = ui,
        onBack = onBack,
        onOpenPayouts = onOpenPayouts,
        onWithdraw = { vm.withdraw { toast.show("Withdrawal request submitted") } },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun RevenueAnalyticsContent(
    ui: RevenueAnalyticsViewModel.UiState,
    onBack: () -> Unit,
    onOpenPayouts: () -> Unit,
    onWithdraw: () -> Unit,
) {
    val colors = LokipsTheme.colors
    var activeTab by remember { mutableStateOf(RevenueTab.OVERVIEW) }
    var showWithdraw by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Revenue & Analytics", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                IconButton(onClick = onOpenPayouts) {
                    Icon(Icons.Outlined.CurrencyRupee, "Banking & Payouts", tint = colors.ink)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        when {
            ui.isLoading && !ui.loaded -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(28.dp))
            }

            !ui.isEligible -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
                EligibilityCard(ui)
            }

            else -> Column(Modifier.fillMaxSize()) {
                RevenueTabBar(activeTab) { activeTab = it }
                HorizontalDivider(color = colors.border)
                Column(
                    modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(20.dp),
                ) {
                    Spacer(Modifier.height(4.dp))
                    when (activeTab) {
                        RevenueTab.OVERVIEW -> OverviewSection(ui, onWithdraw = { showWithdraw = true })
                        RevenueTab.VIDEO -> CategorySection(
                            title = "Video Post Earnings", cat = ui.video, items = ui.videoItems,
                            rateLabel = "₹24,285 — ₹42,500 per 1M impressions", rateInfo = RATE_INFO[0].tooltip,
                        )
                        RevenueTab.POSTS -> CategorySection(
                            title = "Social Feed Post Earnings", cat = ui.posts, items = ui.postItems,
                            rateLabel = "₹300 — ₹500 per 1M impressions", rateInfo = RATE_INFO[1].tooltip,
                        )
                        RevenueTab.TOOLS -> CategorySection(
                            title = "Web Network Project Earnings", cat = ui.tools, items = ui.toolItems,
                            rateLabel = "₹7,142 — ₹12,500 per 1M impressions", rateInfo = RATE_INFO[2].tooltip,
                        )
                    }
                    Spacer(Modifier.height(60.dp))
                }
            }
        }
    }

    if (showWithdraw) {
        WithdrawConfirmDialog(
            amount = ui.estimated,
            onConfirm = {
                showWithdraw = false
                onWithdraw()
            },
            onCancel = { showWithdraw = false },
        )
    }
}

private enum class RevenueTab(val label: String) {
    OVERVIEW("Overview"), VIDEO("Video Posts"), POSTS("Posts"), TOOLS("Web Network")
}

@Composable
private fun RevenueTabBar(active: RevenueTab, onSelect: (RevenueTab) -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
    ) {
        RevenueTab.entries.forEach { tab ->
            val selected = tab == active
            Column(
                modifier = Modifier.clickable { onSelect(tab) }.padding(horizontal = 16.dp, vertical = 14.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(11.dp),
            ) {
                Text(
                    tab.label,
                    style = LokipsType.sans(14, if (selected) FontWeight.Bold else FontWeight.Normal),
                    color = if (selected) colors.ink else colors.muted,
                )
                Box(
                    Modifier.height(3.dp).width(28.dp).clip(RoundedCornerShape(2.dp))
                        .background(if (selected) colors.blue else Color.Transparent),
                )
            }
        }
    }
}

// ── Eligibility gate ─────────────────────────────────────────────────────────

@Composable
private fun EligibilityCard(ui: RevenueAnalyticsViewModel.UiState) {
    val colors = LokipsTheme.colors
    val tierName = when (ui.subscriptionTier) {
        SubscriptionTier.PORTFOLIO -> "Portfolio"
        SubscriptionTier.BUREAUCRAT -> "Bureaucrat"
        else -> "Basic"
    }
    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(
                Modifier.size(80.dp).clip(CircleShape).background(colors.hover),
                contentAlignment = Alignment.Center,
            ) { Text("💰", style = LokipsType.sans(34)) }
            Text("Lokips Revenue Sharing", style = LokipsType.sans(22, FontWeight.Black), color = colors.ink)
            Text(
                "Earn money from your content. Meet the requirements below to unlock revenue sharing.",
                style = LokipsType.sans(14), color = colors.muted,
            )
            Box(Modifier.clip(RoundedCornerShape(999.dp)).background(colors.hover).padding(horizontal = 16.dp, vertical = 6.dp)) {
                Text("Your tier: $tierName", style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
            }
        }

        // Requirements card
        Column(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                .background(colors.surface).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            Text("REQUIREMENTS", style = LokipsType.sans(11, FontWeight.Medium), color = colors.muted)
            RequirementRow(
                label = "Followers",
                current = fmtInt(ui.followerCount),
                required = fmtInt(ui.requiredFollowers),
                met = ui.followerCount >= ui.requiredFollowers,
                progress = ui.followerProgress,
            )
            RequirementRow(
                label = "Total Impressions",
                current = fmtInt(ui.totalImpressions),
                required = fmtInt(ui.requiredImpressions),
                met = ui.totalImpressions >= ui.requiredImpressions,
                progress = ui.impressionProgress,
                footnote = "From social feed posts + video views + web network projects",
            )
        }

        // Tier comparison
        Column(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.hover).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Impression requirements by tier:", style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TierChip("Basic", "1M", ui.subscriptionTier == SubscriptionTier.FREE, Modifier.weight(1f))
                TierChip("Portfolio", "500K", ui.subscriptionTier == SubscriptionTier.PORTFOLIO, Modifier.weight(1f))
                TierChip("Bureaucrat", "200K", ui.subscriptionTier == SubscriptionTier.BUREAUCRAT, Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun RequirementRow(label: String, current: String, required: String, met: Boolean, progress: Float, footnote: String? = null) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (met) {
                    Box(Modifier.size(22.dp).clip(CircleShape).background(colors.success), contentAlignment = Alignment.Center) {
                        Icon(Icons.Filled.Check, null, tint = Color.White, modifier = Modifier.size(14.dp))
                    }
                } else {
                    Box(Modifier.size(22.dp).clip(CircleShape).background(colors.border))
                }
                Text(label, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
            }
            Text("$current / $required", style = LokipsType.sans(14, FontWeight.Bold), color = if (met) colors.success else colors.ink)
        }
        ProgressBar(progress, if (met) colors.success else colors.blue)
        if (footnote != null) Text(footnote, style = LokipsType.sans(12), color = colors.muted)
    }
}

@Composable
private fun ProgressBar(progress: Float, color: Color, height: androidx.compose.ui.unit.Dp = 8.dp) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().height(height).clip(RoundedCornerShape(height / 2)).background(colors.hover)) {
        Box(Modifier.fillMaxWidth(progress.coerceIn(0f, 1f)).height(height).clip(RoundedCornerShape(height / 2)).background(color))
    }
}

@Composable
private fun TierChip(tier: String, req: String, active: Boolean, modifier: Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier.clip(RoundedCornerShape(10.dp))
            .background(if (active) colors.ink else colors.surface)
            .padding(vertical = 10.dp, horizontal = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(tier, style = LokipsType.sans(12), color = if (active) colors.onBrand.copy(alpha = 0.8f) else colors.muted)
        Text(req, style = LokipsType.sans(16, FontWeight.Black), color = if (active) colors.onBrand else colors.ink)
    }
}

// ── Overview ───────────────────────────────────────────────────────────────

@Composable
private fun OverviewSection(ui: RevenueAnalyticsViewModel.UiState, onWithdraw: () -> Unit) {
    val colors = LokipsTheme.colors
    // Estimated earnings hero
    Column(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color(0xFF0F1419)).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text("ESTIMATED EARNINGS (THIS PERIOD)", style = LokipsType.sans(12), color = Color(0xFF9CA3AF))
        Text("₹${fmtMoney(ui.totalLow)} — ₹${fmtMoney(ui.totalHigh)}", style = LokipsType.sans(30, FontWeight.Black), color = Color.White)
        Text("Estimated: ₹${fmtMoney(ui.estimated)}", style = LokipsType.sans(14), color = Color(0xFF9CA3AF))
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    if (ui.canWithdraw) "Available for withdrawal"
                    else "Withdrawal available in ${ui.daysRemaining} day${if (ui.daysRemaining != 1) "s" else ""}",
                    style = LokipsType.sans(12), color = Color(0xFF9CA3AF),
                )
                Text("Resets on the 30th day", style = LokipsType.sans(12), color = Color(0xFF9CA3AF))
            }
            if (ui.canWithdraw) {
                Box(
                    Modifier.clip(RoundedCornerShape(999.dp)).background(AccentBlue).clickable { onWithdraw() }
                        .padding(horizontal = 24.dp, vertical = 10.dp),
                ) { Text("Withdraw", style = LokipsType.sans(14, FontWeight.Bold), color = Color.White) }
            }
        }
    }

    // Category breakdown cards
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        EarningsCategoryCard("🎬", "Video Posts", ui.video, AccentPurple, Modifier.weight(1f))
        EarningsCategoryCard("📱", "Posts", ui.posts, AccentBlue, Modifier.weight(1f))
        EarningsCategoryCard("🔧", "Web Network", ui.tools, AccentGreen, Modifier.weight(1f))
    }

    // Revenue split
    Column(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
            .background(colors.surface).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("REVENUE SPLIT", style = LokipsType.sans(11, FontWeight.Medium), color = colors.muted)
        Row(Modifier.fillMaxWidth().height(12.dp).clip(RoundedCornerShape(6.dp)).background(colors.hover)) {
            val total = ui.estimated
            if (total > 0) {
                val vShare = ((ui.video.low + ui.video.high) / 2 / total).toFloat()
                val pShare = ((ui.posts.low + ui.posts.high) / 2 / total).toFloat()
                val tShare = ((ui.tools.low + ui.tools.high) / 2 / total).toFloat()
                if (vShare > 0f) Box(Modifier.weight(vShare).fillMaxHeight().background(AccentPurple))
                if (pShare > 0f) Box(Modifier.weight(pShare).fillMaxHeight().background(AccentBlue))
                if (tShare > 0f) Box(Modifier.weight(tShare).fillMaxHeight().background(AccentGreen))
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            LegendDot(AccentPurple, "Videos")
            LegendDot(AccentBlue, "Posts")
            LegendDot(AccentGreen, "Web Network")
        }
    }

    // Current rates
    RateCard()
}

@Composable
private fun LegendDot(color: Color, label: String) {
    val colors = LokipsTheme.colors
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(Modifier.size(8.dp).clip(RoundedCornerShape(2.dp)).background(color))
        Text(label, style = LokipsType.sans(12), color = colors.muted)
    }
}

@Composable
private fun EarningsCategoryCard(icon: String, label: String, cat: RevenueAnalyticsViewModel.Category, color: Color, modifier: Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier.clip(RoundedCornerShape(12.dp)).background(colors.surface).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(icon, style = LokipsType.sans(16))
            Text(label, style = LokipsType.sans(12), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Text("₹${fmtMoney((cat.low + cat.high) / 2)}", style = LokipsType.sans(16, FontWeight.Black), color = colors.ink)
        Text("${String.format(Locale.US, "%.1f", cat.impressions / 1000.0)}K impr", style = LokipsType.sans(11), color = colors.muted)
        Box(Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(2.dp)).background(colors.hover)) {
            Box(Modifier.fillMaxWidth(if (cat.impressions > 0) 0.6f else 0f).height(3.dp).clip(RoundedCornerShape(2.dp)).background(color))
        }
    }
}

private data class RateInfo(val label: String, val rate: String, val tooltip: String)

private val RATE_INFO = listOf(
    RateInfo(
        "Video Posts", "₹24,285 — ₹42,500 / 1M impr",
        "Creators earn a revenue share from ads served against their video posts on the platform. Lokips retains a 2% platform commission, with the remaining 98% distributed directly to the creator. Actual earnings vary based on ad delivery volume and engagement.",
    ),
    RateInfo(
        "Social Feed Posts", "₹300 — ₹500 / 1M impr",
        "Creators earn from a pooled revenue fund generated by advertising placements across the social feed. This fund is distributed proportionally among eligible creators based on their share of total feed impressions during the period.",
    ),
    RateInfo(
        "Web Network Projects", "₹7,142 — ₹12,500 / 1M impr",
        "Creators earn from a pooled revenue fund sourced from Hotspot placements, Spring Boost advertising, and Recommendation ad units displayed in proximity to their published projects on the Web Network.",
    ),
)

@Composable
private fun RateCard() {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.surface).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("CURRENT RATES", style = LokipsType.sans(11, FontWeight.Medium), color = colors.muted)
        RATE_INFO.forEachIndexed { i, r ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(r.label, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
                    InfoTooltip(r.label, r.tooltip)
                }
                Text(r.rate, style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.ink)
            }
            if (i < RATE_INFO.size - 1) HorizontalDivider(color = colors.border)
        }
    }
}

@Composable
private fun InfoTooltip(title: String, info: String) {
    val colors = LokipsTheme.colors
    var open by remember { mutableStateOf(false) }
    Box(
        Modifier.size(16.dp).clip(CircleShape).background(colors.hover).clickable { open = true },
        contentAlignment = Alignment.Center,
    ) {
        Text("?", style = LokipsType.sans(10, FontWeight.Bold), color = colors.muted)
    }
    if (open) {
        AlertDialog(
            onDismissRequest = { open = false },
            confirmButton = { TextButton(onClick = { open = false }) { Text("Got it") } },
            title = { Text(title, style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink) },
            text = { Text(info, style = LokipsType.sans(14), color = colors.muted) },
            containerColor = colors.surface,
        )
    }
}

// ── Category detail pane ─────────────────────────────────────────────────────

@Composable
private fun CategorySection(
    title: String,
    cat: RevenueAnalyticsViewModel.Category,
    items: List<RevenueAnalyticsViewModel.ContentItem>,
    rateLabel: String,
    rateInfo: String,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
            Text("₹${fmtMoney(cat.low)} — ₹${fmtMoney(cat.high)} estimated", style = LokipsType.sans(13), color = colors.muted)
        }
        // Rate info row
        Row(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(colors.surface).padding(14.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(rateLabel, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
            InfoTooltip(title, rateInfo)
        }
        // 3-stat grid
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            StatBox(fmtInt(cat.impressions), "Total Impressions", Modifier.weight(1f))
            StatBox(fmtInt(cat.adImpressions), "Ad Impressions", Modifier.weight(1f))
            StatBox(items.size.toString(), "Content Items", Modifier.weight(1f))
        }
        Text("CONTENT PERFORMANCE", style = LokipsType.sans(11, FontWeight.Medium), color = colors.muted)
        if (items.isEmpty()) {
            Column(Modifier.fillMaxWidth().padding(vertical = 28.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("No content in this category yet.", style = LokipsType.sans(14), color = colors.muted)
            }
        } else {
            val ranked = items.sortedByDescending { it.impressions }.take(10)
            ranked.forEachIndexed { i, item ->
                val share = if (cat.impressions > 0) item.impressions.toDouble() / cat.impressions else 0.0
                ContentPerfRow(i + 1, item.name, item.impressions, (cat.low * share + cat.high * share) / 2)
            }
        }
    }
}

@Composable
private fun StatBox(value: String, label: String, modifier: Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier.clip(RoundedCornerShape(10.dp)).background(colors.surface).padding(12.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(value, style = LokipsType.sans(18, FontWeight.Black), color = colors.ink, maxLines = 1)
        Text(label, style = LokipsType.sans(11), color = colors.muted, maxLines = 1)
    }
}

@Composable
private fun ContentPerfRow(rank: Int, name: String, impressions: Int, estimated: Double) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(
            Modifier.size(28.dp).clip(CircleShape).background(if (rank <= 3) colors.ink else colors.hover),
            contentAlignment = Alignment.Center,
        ) { Text("$rank", style = LokipsType.sans(11, FontWeight.Bold), color = if (rank <= 3) colors.onBrand else colors.muted) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(name, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${fmtInt(impressions)} impressions", style = LokipsType.sans(11), color = colors.muted)
        }
        Column(horizontalAlignment = Alignment.End) {
            Text("₹${fmtMoney(estimated)}", style = LokipsType.sans(13, FontWeight.Bold), color = colors.ink)
            Text("est.", style = LokipsType.sans(10), color = colors.muted)
        }
    }
}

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
                Text("Earnings will reset after withdrawal. Next withdrawal available in 30 days.", style = LokipsType.sans(12), color = colors.muted)
            }
        },
        containerColor = colors.surface,
    )
}

// MARK: - ViewModel

@HiltViewModel
class RevenueAnalyticsViewModel @Inject constructor(
    private val postRepository: PostRepository,
    private val toolRepository: ToolRepository,
    private val payoutRepository: PayoutRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class Category(val low: Double, val high: Double, val impressions: Int, val adImpressions: Int)
    data class ContentItem(val id: String, val name: String, val impressions: Int)

    data class UiState(
        val isLoading: Boolean = false,
        val loaded: Boolean = false,
        val followerCount: Int = 0,
        val totalImpressions: Int = 0,
        val subscriptionTier: SubscriptionTier = SubscriptionTier.FREE,
        val video: Category = Category(0.0, 0.0, 0, 0),
        val posts: Category = Category(0.0, 0.0, 0, 0),
        val tools: Category = Category(0.0, 0.0, 0, 0),
        val videoItems: List<ContentItem> = emptyList(),
        val postItems: List<ContentItem> = emptyList(),
        val toolItems: List<ContentItem> = emptyList(),
        val totalLow: Double = 0.0,
        val totalHigh: Double = 0.0,
        val estimated: Double = 0.0,
        val banking: BankingDetails? = null,
        val payouts: List<Payout> = emptyList(),
        val daysRemaining: Int = 30,
        val canWithdraw: Boolean = false,
    ) {
        // Followers gate is a flat 500 for every tier. The impression gate scales
        // down for paid tiers: Basic/free 1M, Portfolio 500K, Bureaucrat 200K.
        val requiredFollowers: Int get() = 500
        val requiredImpressions: Int get() = when (subscriptionTier) {
            SubscriptionTier.BUREAUCRAT -> 200_000
            SubscriptionTier.PORTFOLIO -> 500_000
            else -> 1_000_000
        }
        val isEligible: Boolean get() = followerCount >= requiredFollowers && totalImpressions >= requiredImpressions
        val followerProgress: Float get() = (followerCount.toFloat() / requiredFollowers).coerceIn(0f, 1f)
        val impressionProgress: Float get() = (totalImpressions.toFloat() / requiredImpressions).coerceIn(0f, 1f)
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        val user = sessionManager.user ?: return
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val posts = runCatching { postRepository.postsByUser(user.id, null, 200).items }.getOrDefault(emptyList())
            val tools = runCatching { toolRepository.list(ownerId = user.id, limit = 100) }.getOrDefault(emptyList())
            val payouts = runCatching { payoutRepository.list() }.getOrDefault(emptyList())
            val banking = runCatching { payoutRepository.banking() }.getOrNull()

            val videoPosts = posts.filter { it.mediaType == PostMediaType.VIDEO }
            val nonVideoPosts = posts.filter { it.mediaType != PostMediaType.VIDEO }
            val videoImpr = videoPosts.sumOf { it.impressions }
            val photoTextImpr = nonVideoPosts.sumOf { it.impressions }
            // Tool "impressions" = server-counted views (POST /tools/:id/view, migration 024).
            val toolImpr = tools.sumOf { it.views }
            val totalImpr = videoImpr + photoTextImpr + toolImpr

            fun cat(impr: Int, lowRate: Double, highRate: Double, adDivisor: Int) = Category(
                low = impr / 1_000_000.0 * lowRate,
                high = impr / 1_000_000.0 * highRate,
                impressions = impr,
                adImpressions = impr / adDivisor,
            )
            val video = cat(videoImpr, 24_285.71, 42_500.0, 5)
            val postsCat = cat(photoTextImpr, 300.0, 500.0, 20)
            val toolsCat = cat(toolImpr, 7_142.85, 12_500.0, 10)
            val totalLow = video.low + postsCat.low + toolsCat.low
            val totalHigh = video.high + postsCat.high + toolsCat.high
            val estimated = (totalLow + totalHigh) / 2

            fun item(id: String, text: String, impr: Int) = ContentItem(
                id = id,
                name = text.trim().ifEmpty { "Content" }.take(60),
                impressions = impr,
            )

            // Withdrawal timing — last completed payout, else 30d ago.
            val lastWithdrawal = payouts.firstOrNull { it.status == Payout.PayoutStatus.COMPLETED }?.requestedAt
                ?: (System.currentTimeMillis() - 30L * 24 * 60 * 60 * 1000)
            val daysInPeriod = ((System.currentTimeMillis() - lastWithdrawal) / (24.0 * 60 * 60 * 1000)).let { Math.ceil(it).toInt() }
            val daysRemaining = (30 - daysInPeriod).coerceAtLeast(0)

            val next = UiState(
                isLoading = false,
                loaded = true,
                followerCount = user.followers,
                totalImpressions = totalImpr,
                subscriptionTier = user.subscriptionTier,
                video = video, posts = postsCat, tools = toolsCat,
                videoItems = videoPosts.map { item(it.id, it.content, it.impressions) },
                postItems = nonVideoPosts.map { item(it.id, it.content, it.impressions) },
                toolItems = tools.map { ContentItem(it.id, it.name, it.views) },
                totalLow = totalLow, totalHigh = totalHigh, estimated = estimated,
                banking = banking, payouts = payouts,
                daysRemaining = daysRemaining,
            )
            _ui.update {
                next.copy(
                    canWithdraw = daysInPeriod >= 30 && next.isEligible && banking?.verified == true,
                )
            }
        }
    }

    fun withdraw(onSuccess: () -> Unit) {
        val amount = _ui.value.estimated.toInt()
        viewModelScope.launch {
            runCatching { payoutRepository.request(amount) }
                .onSuccess { p ->
                    _ui.update { it.copy(payouts = listOf(p) + it.payouts, canWithdraw = false, daysRemaining = 30) }
                    onSuccess()
                }
        }
    }
}
