package com.lokips.android.ui.feature.ads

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
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.outlined.AddBox
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CurrencyRupee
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.BuildConfig
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.AdCampaign
import com.lokips.android.data.model.AdGoal
import com.lokips.android.data.model.AdStatus
import com.lokips.android.data.model.AdCampaignType
import com.lokips.android.data.repository.AdRepository
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

// Status colors — match iOS `.green` / `.orange` / `.gray`.
private val StatusGreen = Color(0xFF00BA7C)
private val StatusOrange = Color(0xFFFF9500)
private val StatusGray = Color(0xFF8E8E93)
private val AdBlue = Color(0xFF1D9BF0)

/**
 * "Ads Office" — port of iOS `AdsOfficeView`. Lists the user's ad campaigns, each
 * tapping into [onOpenCampaignAnalytics]. Creating a campaign is gated behind
 * [BuildConfig.PURCHASES_ENABLED] (App/Play 3.1.1 — funding a campaign triggers a
 * payment order, so it's a digital good): when false, the create entry points are
 * hidden and the empty-state copy points to the web. Active campaigns still list.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AdsOfficeScreen(
    onBack: () -> Unit,
    onCreateCampaign: () -> Unit,
    onOpenCampaignAnalytics: (String) -> Unit,
    vm: AdsOfficeViewModel = hiltViewModel(),
) {
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    AdsOfficeContent(
        campaigns = ui.campaigns,
        isLoading = ui.isLoading,
        purchasesEnabled = BuildConfig.PURCHASES_ENABLED,
        onBack = onBack,
        onCreateCampaign = onCreateCampaign,
        onOpenCampaignAnalytics = onOpenCampaignAnalytics,
    )
}

/** Stateless body of [AdsOfficeScreen] — see that screen's doc for behavior. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AdsOfficeContent(
    campaigns: List<AdCampaign>,
    isLoading: Boolean,
    purchasesEnabled: Boolean,
    onBack: () -> Unit,
    onCreateCampaign: () -> Unit,
    onOpenCampaignAnalytics: (String) -> Unit,
) {
    val colors = LokipsTheme.colors

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Ads Office", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                if (purchasesEnabled) {
                    IconButton(onClick = onCreateCampaign) {
                        Icon(Icons.Outlined.AddBox, "Create campaign", tint = colors.blue)
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        when {
            isLoading && campaigns.isEmpty() -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

            campaigns.isEmpty() -> EmptyStateView(
                icon = Icons.Filled.Campaign,
                title = "No campaigns yet",
                message = if (purchasesEnabled) "Launch your first ad campaign in a few taps."
                else "Campaigns are created on the web. Active campaigns appear here.",
                actionLabel = if (purchasesEnabled) "Create campaign" else null,
                onAction = if (purchasesEnabled) onCreateCampaign else null,
            )

            else -> LazyColumn(modifier = Modifier.fillMaxSize()) {
                item {
                    val active = campaigns.count { it.status == AdStatus.ACTIVE }
                    val total = campaigns.size
                    val spent = campaigns.sumOf { it.amount }
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        SummaryStat("Active", "$active", accent = true, modifier = Modifier.weight(1f))
                        SummaryStat("Total", "$total", modifier = Modifier.weight(1f))
                        SummaryStat("Spent", "₹${"%,d".format(spent)}", modifier = Modifier.weight(1f))
                    }
                    HorizontalDivider(color = colors.border)
                }
                items(campaigns, key = { it.id }) { campaign ->
                    CampaignRow(campaign, onClick = { onOpenCampaignAnalytics(campaign.id) })
                    HorizontalDivider(color = colors.border)
                }
            }
        }
    }
}

@Composable
private fun CampaignRow(campaign: AdCampaign, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(prettyType(campaign.type), style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
            Spacer(Modifier.weight(1f))
            StatusBadge(campaign.status)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            IconLabel(Icons.Outlined.CurrencyRupee, "${campaign.amount}")
            IconLabel(Icons.Outlined.CalendarMonth, "${campaign.durationDays}d")
            campaign.goal?.let { goal ->
                Text(
                    prettyGoal(goal),
                    style = LokipsType.sans(11, FontWeight.Medium),
                    color = AdBlue,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(AdBlue.copy(alpha = 0.12f))
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                )
            }
        }
        Text(
            "Created ${RelativeTime.short(campaign.createdAt)}",
            style = LokipsType.sans(11),
            color = colors.muted,
        )
    }
}

@Composable
private fun SummaryStat(label: String, value: String, modifier: Modifier = Modifier, accent: Boolean = false) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (accent) AdBlue.copy(alpha = 0.08f) else colors.hover)
            .padding(vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(value, style = LokipsType.sans(20, FontWeight.Bold), color = if (accent) AdBlue else colors.ink)
        Text(label.uppercase(), style = LokipsType.sans(11), color = colors.muted)
    }
}

@Composable
private fun IconLabel(icon: ImageVector, text: String) {
    val colors = LokipsTheme.colors
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        Icon(icon, null, tint = colors.muted, modifier = Modifier.size(14.dp))
        Text(text, style = LokipsType.sans(13), color = colors.muted)
    }
}

@Composable
internal fun StatusBadge(status: AdStatus) {
    val color = statusColor(status)
    Text(
        status.label(),
        style = LokipsType.sans(11, FontWeight.Bold),
        color = color,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(color.copy(alpha = 0.15f))
            .padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

private fun statusColor(status: AdStatus): Color = when (status) {
    AdStatus.ACTIVE -> StatusGreen
    AdStatus.PAUSED -> StatusOrange
    AdStatus.DRAFT -> StatusGray
}

/** "Active" — mirrors iOS `status.rawValue.capitalized`. */
internal fun AdStatus.label(): String = name.lowercase().replaceFirstChar { it.uppercase() }

// Shared display helpers — match iOS `prettyType` / `prettyGoal`.

internal fun prettyType(type: AdCampaignType): String = when (type) {
    AdCampaignType.SOCIAL_FEED -> "Social Feed"
    AdCampaignType.WEB_NETWORK -> "Web Network"
    AdCampaignType.VIDEOS -> "Video Ads"
    AdCampaignType.CLUBS -> "Clubs"
    AdCampaignType.FINANCE_OFFICE -> "Finance Office"
    AdCampaignType.PROFILE -> "Profile Enrichment"
}

/** Goal label — mirrors web GOAL_NAMES (src/pages/AdsOffice.tsx:43-47). */
internal fun prettyGoal(goal: AdGoal): String = when (goal) {
    AdGoal.PROFILE_VISIT -> "Profile Visits"
    AdGoal.WEBSITE_VISIT -> "Website Visits"
    AdGoal.MESSAGE -> "Messages"
}

// MARK: - ViewModel

@HiltViewModel
class AdsOfficeViewModel @Inject constructor(
    private val adRepository: AdRepository,
) : ViewModel() {

    data class UiState(
        val campaigns: List<AdCampaign> = emptyList(),
        val isLoading: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.campaigns.isEmpty()) }
            val campaigns = runCatching { adRepository.myCampaigns() }.getOrNull()
            _ui.update { it.copy(campaigns = campaigns ?: it.campaigns, isLoading = false) }
        }
    }
}
