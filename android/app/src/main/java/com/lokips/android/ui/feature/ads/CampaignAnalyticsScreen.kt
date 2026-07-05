package com.lokips.android.ui.feature.ads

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AdsClick
import androidx.compose.material.icons.filled.CurrencyRupee
import androidx.compose.material.icons.filled.Percent
import androidx.compose.material.icons.filled.Visibility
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.AdCampaign
import com.lokips.android.data.model.AdCampaignSummary
import com.lokips.android.data.model.AdStatus
import com.lokips.android.data.model.UpdateAdCampaignPayload
import com.lokips.android.data.repository.AdRepository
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

private val StatBlue = Color(0xFF1D9BF0)
private val StatGreen = Color(0xFF00BA7C)
private val StatPurple = Color(0xFF7856FF)
private val StatusAmber = Color(0xFFF57F17)

/**
 * One campaign's running totals — port of iOS `CampaignAnalyticsView`. Shows
 * impressions / clicks / CTR plus a status segmented control to pause/resume.
 * iOS receives the [AdCampaign] in-process; here the [campaignId] is resolved via
 * the campaigns list (the backend has no single-campaign GET — see report).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CampaignAnalyticsScreen(
    campaignId: String,
    onBack: () -> Unit,
    vm: CampaignAnalyticsViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    LaunchedEffect(campaignId) { vm.load(campaignId) }
    val ui by vm.ui.collectAsStateWithLifecycle()

    CampaignAnalyticsContent(
        campaign = ui.campaign,
        summary = ui.summary,
        status = ui.status,
        isUpdating = ui.isUpdating,
        isLoading = ui.isLoading,
        onBack = onBack,
        onChangeStatus = { vm.updateStatus(it, onDone = { toast.show("Status updated") }) },
    )
}

/** Stateless body of [CampaignAnalyticsScreen] — see that screen's doc for behavior. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CampaignAnalyticsContent(
    campaign: AdCampaign?,
    summary: AdCampaignSummary?,
    status: AdStatus,
    isUpdating: Boolean,
    isLoading: Boolean,
    onBack: () -> Unit,
    onChangeStatus: (AdStatus) -> Unit,
) {
    val colors = LokipsTheme.colors

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Campaign Analytics", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                TextButton(onClick = onBack) { Text("Done", style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.blue) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        when {
            campaign != null -> Column(
                modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Header(campaign)
                StatsRow(summary, campaign.amount)
                StatusControl(
                    status = status,
                    isUpdating = isUpdating,
                    onChange = onChangeStatus,
                )
            }

            isLoading -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

            else -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                Text("Couldn't load campaign", style = LokipsType.sans(15), color = colors.muted)
            }
        }
    }
}

@Composable
private fun Header(campaign: AdCampaign) {
    val colors = LokipsTheme.colors
    val subTypeSuffix = campaign.subType?.let { " — ${it.replace('_', ' ')}" } ?: ""
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(prettyType(campaign.type) + subTypeSuffix, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        Text(
            "₹${"%,d".format(campaign.amount)} · ${campaign.durationDays} ${if (campaign.durationDays == 1) "day" else "days"}",
            style = LokipsType.sans(13),
            color = colors.muted,
        )
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val active = campaign.status == AdStatus.ACTIVE
            Text(
                if (active) "● Active" else "○ Pending Payment",
                style = LokipsType.sans(11, FontWeight.SemiBold),
                color = if (active) StatGreen else StatusAmber,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background((if (active) StatGreen else StatusAmber).copy(alpha = 0.12f))
                    .padding(horizontal = 10.dp, vertical = 3.dp),
            )
            Text("Started ${RelativeTime.absolute(campaign.createdAt)}", style = LokipsType.sans(12), color = colors.muted)
        }
    }
}

@Composable
private fun StatsRow(summary: AdCampaignSummary?, budgetSpent: Int) {
    val ctrPercent = ((summary?.ctr ?: 0.0) * 100).toInt()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            StatCard("Impressions", CompactNumber.format(summary?.impressions ?: 0), Icons.Filled.Visibility, StatBlue, Modifier.weight(1f))
            StatCard("Clicks", CompactNumber.format(summary?.clicks ?: 0), Icons.Filled.AdsClick, StatGreen, Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            StatCard("CTR", "$ctrPercent%", Icons.Filled.Percent, StatPurple, Modifier.weight(1f))
            StatCard("Budget Spent", "₹${"%,d".format(budgetSpent)}", Icons.Filled.CurrencyRupee, StatGreen, Modifier.weight(1f))
        }
    }
}

@Composable
private fun StatCard(label: String, value: String, icon: ImageVector, tint: Color, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(colors.hover)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
        Text(value, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)
        Text(label, style = LokipsType.sans(11), color = colors.muted)
    }
}

@Composable
private fun StatusControl(
    status: AdStatus,
    isUpdating: Boolean,
    onChange: (AdStatus) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Status", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.muted)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(9.dp))
                .background(colors.hover)
                .padding(2.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            AdStatus.entries.forEach { s ->
                val isOn = s == status
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(7.dp))
                        .background(if (isOn) colors.surface else Color.Transparent)
                        .clickable(enabled = !isUpdating) { if (s != status) onChange(s) }
                        .padding(vertical = 7.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        s.label(),
                        style = LokipsType.sans(13, if (isOn) FontWeight.SemiBold else FontWeight.Normal),
                        color = colors.ink,
                    )
                }
            }
        }
        if (isUpdating) {
            CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        }
    }
}

// MARK: - ViewModel

@HiltViewModel
class CampaignAnalyticsViewModel @Inject constructor(
    private val adRepository: AdRepository,
) : ViewModel() {

    data class UiState(
        val campaign: AdCampaign? = null,
        val summary: AdCampaignSummary? = null,
        val status: AdStatus = AdStatus.ACTIVE,
        val isLoading: Boolean = false,
        val isUpdating: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var campaignId: String = ""

    fun load(id: String) {
        campaignId = id
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.campaign == null) }
            // Resolve the campaign from the list (no single-campaign GET endpoint).
            val campaign = runCatching { adRepository.myCampaigns().firstOrNull { it.id == id } }.getOrNull()
            val summary = runCatching { adRepository.summary(id) }.getOrNull()
            _ui.update {
                it.copy(
                    campaign = campaign ?: it.campaign,
                    summary = summary ?: it.summary,
                    status = campaign?.status ?: it.status,
                    isLoading = false,
                )
            }
        }
    }

    fun updateStatus(status: AdStatus, onDone: () -> Unit) {
        val previous = _ui.value.status
        _ui.update { it.copy(status = status, isUpdating = true) }
        viewModelScope.launch {
            val ok = runCatching {
                adRepository.update(campaignId, UpdateAdCampaignPayload(status = status))
            }.isSuccess
            if (ok) {
                _ui.update { it.copy(isUpdating = false) }
                onDone()
            } else {
                // Revert on failure.
                _ui.update { it.copy(status = previous, isUpdating = false) }
            }
        }
    }
}
