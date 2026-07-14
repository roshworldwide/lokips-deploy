package com.lokips.android.ui.feature.analytics

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.AdCampaignType
import com.lokips.android.data.model.AdStatus
import com.lokips.android.data.model.JobApplicationStatus
import com.lokips.android.data.model.ProfileVisit
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.AdRepository
import com.lokips.android.data.repository.AnalyticsRepository
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.JobRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.UserAvatar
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

private val DashBlue = Color(0xFF1D9BF0)
private val DashGreen = Color(0xFF00BA7C)
private val DashPurple = Color(0xFF7C3AED)
private val DashPink = Color(0xFFF91880)
private val DashInk = Color(0xFF0F1419)

private val inFmt: NumberFormat = NumberFormat.getInstance(Locale("en", "IN"))
private fun grp(n: Int): String = inFmt.format(n.toLong())

/**
 * Analytics Pro — port of the web `EnhancedDashboard.tsx`. Renders the data-driven
 * creator dashboard, or the Company Analytics variant when the signed-in account is
 * a company. Sections whose source metrics the mobile backend does not yet expose
 * (impression time-series, best-time-to-post, company tool viewers) render explicit
 * empty states.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AnalyticsProScreen(
    onBack: () -> Unit,
    onOpenPost: (String) -> Unit = {},
    onNewPost: () -> Unit = {},
    onPublishTool: () -> Unit = {},
    onCreateClub: () -> Unit = {},
    onEditProfile: () -> Unit = {},
    onRaiseFunds: () -> Unit = {},
    onMessages: () -> Unit = {},
    onPostJob: () -> Unit = {},
    onCreateAd: () -> Unit = {},
    vm: AnalyticsProViewModel = hiltViewModel(),
) {
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()
    var timeRange by remember { mutableIntStateOf(7) }
    val quick = QuickActions(onNewPost, onPublishTool, onCreateClub, onEditProfile, onRaiseFunds, onMessages, onPostJob, onCreateAd)

    AnalyticsProContent(
        ui = ui,
        timeRange = timeRange,
        onTimeRange = { timeRange = it },
        onBack = onBack,
        onOpenPost = onOpenPost,
        quick = quick,
    )
}

internal data class QuickActions(
    val onNewPost: () -> Unit = {},
    val onPublishTool: () -> Unit = {},
    val onCreateClub: () -> Unit = {},
    val onEditProfile: () -> Unit = {},
    val onRaiseFunds: () -> Unit = {},
    val onMessages: () -> Unit = {},
    val onPostJob: () -> Unit = {},
    val onCreateAd: () -> Unit = {},
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AnalyticsProContent(
    ui: AnalyticsProViewModel.UiState,
    timeRange: Int,
    onTimeRange: (Int) -> Unit,
    onBack: () -> Unit,
    onOpenPost: (String) -> Unit,
    quick: QuickActions,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text(if (ui.isCompany) "Company Analytics" else "Analytics Pro", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) } },
            actions = { TimeRangeSelector(timeRange, onTimeRange) },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        if (ui.isLoading && !ui.loaded) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(28.dp))
            }
        } else {
            Column(
                modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                val recentProfileViews = ui.profileViews.filter { it.ts >= rangeStart(timeRange) }
                // Overview stat cards
                if (ui.isCompany) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StatCard("👁️", "Impressions", grp(ui.totalImpressions), Modifier.weight(1f))
                        StatCard("📨", "Applications", grp(ui.totalApplications), Modifier.weight(1f))
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StatCard("✅", "Hires", grp(ui.totalHires), Modifier.weight(1f))
                        StatCard("👥", "Followers", grp(ui.followerCount), Modifier.weight(1f))
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StatCard("👤", "Profile Views", grp(recentProfileViews.size), Modifier.weight(1f))
                        StatCard("💼", "Jobs Posted", grp(ui.jobs.size), Modifier.weight(1f))
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StatCard("🔧", "Tools Published", grp(ui.totalTools), Modifier.weight(1f))
                        Box(Modifier.weight(1f))
                    }
                } else {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StatCard("👁️", "Impressions", grp(ui.totalImpressions), Modifier.weight(1f))
                        StatCard("♥️", "Likes", grp(ui.totalLikes), Modifier.weight(1f))
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StatCard("👥", "Followers", grp(ui.followerCount), Modifier.weight(1f))
                        StatCard("👤", "Profile Views", grp(recentProfileViews.size), Modifier.weight(1f))
                    }
                }

                if (ui.isCompany) {
                    CompanySections(ui, recentProfileViews)
                } else {
                    UserSections(ui, recentProfileViews, timeRange, onOpenPost)
                }

                QuickActionsRow(ui.isCompany, quick)
            }
        }
    }
}

private fun rangeStart(days: Int): Long = System.currentTimeMillis() - days.toLong() * 24 * 60 * 60 * 1000

@Composable
private fun TimeRangeSelector(timeRange: Int, onTimeRange: (Int) -> Unit) {
    val colors = LokipsTheme.colors
    var open by remember { mutableStateOf(false) }
    val labels = mapOf(7 to "Last 7 days", 14 to "Last 14 days", 30 to "Last 30 days", 90 to "Last 90 days")
    Box {
        Row(
            modifier = Modifier.clip(RoundedCornerShape(999.dp)).clickable { open = true }.padding(horizontal = 12.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(labels[timeRange] ?: "Last 7 days", style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
            Icon(Icons.Filled.ArrowDropDown, null, tint = colors.muted)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            listOf(7, 14, 30, 90).forEach { d ->
                DropdownMenuItem(
                    text = { Text(labels[d]!!, style = LokipsType.sans(14, if (d == timeRange) FontWeight.Bold else FontWeight.Normal), color = if (d == timeRange) colors.blue else colors.ink) },
                    onClick = { onTimeRange(d); open = false },
                )
            }
        }
    }
}

// ── User dashboard sections ──────────────────────────────────────────────────

@Composable
private fun UserSections(
    ui: AnalyticsProViewModel.UiState,
    recentProfileViews: List<ProfileVisit>,
    timeRange: Int,
    onOpenPost: (String) -> Unit,
) {
    val colors = LokipsTheme.colors

    DashSection("📈", "Impressions Over Time") {
        SectionEmpty("No impression data yet. Impressions are tracked when users view your content.")
    }

    DashSection("👀", "Who Viewed Your Profile") {
        val unique = recentProfileViews.filter { it.viewer != null }
            .groupBy { it.viewer!!.id }.values
            .map { g -> g.maxBy { it.ts } }
            .sortedByDescending { it.ts }
            .take(10)
        if (unique.isEmpty()) {
            SectionEmpty("No profile views recorded yet. Views are tracked when users visit your profile.")
        } else {
            unique.forEach { v ->
                val viewer = v.viewer!!
                Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    UserAvatar(name = viewer.name, imageUrl = viewer.avatar, size = 36.dp)
                    Column(Modifier.weight(1f)) {
                        Text(viewer.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("@${viewer.username}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Text(RelativeTime.short(v.ts), style = LokipsType.sans(11), color = colors.muted)
                }
            }
        }
    }

    DashSection("🔥", "Top Performing Posts") {
        if (ui.posts.isEmpty()) {
            SectionEmpty("Publish posts to see performance analytics.")
        } else {
            ui.posts.sortedByDescending { it.impressions + it.likes * 3 }.take(5).forEachIndexed { i, p ->
                RankedPostRow(i + 1, p, onClick = { onOpenPost(p.id) })
            }
        }
    }

    DashSection("🔧", "Top Performing Tools") {
        if (ui.tools.isEmpty()) {
            SectionEmpty("Publish tools on Web Network to see performance analytics.")
        } else {
            ui.tools.sortedByDescending { it.likes }.take(5).forEachIndexed { i, t ->
                RankedToolRow(i + 1, t)
            }
        }
    }

    DashSection("👥", "Follower Analytics") {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MiniStat("Following", grp(ui.followingCount), DashBlue, Modifier.weight(1f))
                MiniStat("Followers", grp(ui.followerCount), DashGreen, Modifier.weight(1f))
                MiniStat("Mutual", if (ui.mutualCount >= 0) grp(ui.mutualCount) else "—", DashPurple, Modifier.weight(1f))
            }
            if (ui.topIndustries.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Top Industries of Your Followers", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
                    val max = ui.topIndustries.maxOf { it.count }.coerceAtLeast(1)
                    ui.topIndustries.forEach { BarRow(it.label, it.count, it.count.toFloat() / max, DashBlue) }
                }
            }
        }
    }

    DashSection("📊", "Engagement Breakdown") {
        EngagementBreakdown(ui.totalLikes, ui.totalComments, ui.totalReposts, ui.totalSaves)
    }

    DashSection("⏰", "Best Time to Post") {
        SectionEmpty("Not enough data yet. Post more to see when your audience is most active.")
    }

    DashSection("🏢", "Companies Checking Your Tools") {
        SectionEmpty("When users from companies view your tools, they'll appear here.")
    }

    DashSection("📋", "Content Summary") {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MiniStat("Total Posts", grp(ui.totalPosts), DashInk, Modifier.weight(1f))
            MiniStat("Total Tools", grp(ui.totalTools), DashBlue, Modifier.weight(1f))
        }
        Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MiniStat("Code Snippets", grp(ui.codeSnippets), DashPurple, Modifier.weight(1f))
            MiniStat("Media Posts", grp(ui.mediaPosts), DashGreen, Modifier.weight(1f))
        }
    }
}

// ── Company dashboard sections ───────────────────────────────────────────────

@Composable
private fun CompanySections(ui: AnalyticsProViewModel.UiState, recentProfileViews: List<ProfileVisit>) {
    val colors = LokipsTheme.colors

    // Company identity row
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        UserAvatar(name = ui.name, imageUrl = ui.avatar, size = 48.dp)
        Column {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(ui.name, style = LokipsType.sans(18, FontWeight.Black), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (ui.isVerified) Text("✔", style = LokipsType.sans(14, FontWeight.Bold), color = colors.blue)
            }
            Text("@${ui.username}", style = LokipsType.sans(13), color = colors.muted)
        }
    }

    DashSection("📈", "Brand Visibility") {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MiniStat("Impressions", grp(ui.totalImpressions), DashBlue, Modifier.weight(1f))
            MiniStat("Profile Views", grp(recentProfileViews.size), DashGreen, Modifier.weight(1f))
            MiniStat("Followers", grp(ui.followerCount), DashPurple, Modifier.weight(1f))
        }
    }

    DashSection("💼", "Job Posting Performance") {
        if (ui.jobs.isEmpty()) {
            SectionEmpty("Post jobs to see hiring analytics.")
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                ui.jobs.forEach { j ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(j.title, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text("📨 ${grp(j.applications)} applications", style = LokipsType.sans(12), color = colors.muted)
                                Text("✅ ${grp(j.hired)} hired", style = LokipsType.sans(12), color = colors.muted)
                            }
                        }
                    }
                }
            }
        }
    }

    DashSection("📊", "Applicant Pipeline") {
        val p = ui.pipeline
        if (p.total == 0) {
            SectionEmpty("No applications yet. Post jobs to start receiving applications.")
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                PipelineBar("Applied", p.total, p.total, colors.muted)
                PipelineBar("Reviewed", p.reviewed, p.total, DashBlue)
                PipelineBar("Shortlisted", p.shortlisted, p.total, Color(0xFFF97316))
                PipelineBar("Hired", p.hired, p.total, Color(0xFF2E7D32))
                PipelineBar("Rejected", p.rejected, p.total, Color(0xFFDC2626))
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(colors.hover).padding(horizontal = 14.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Application to Hire rate", style = LokipsType.sans(13), color = colors.muted)
                    Text(
                        "${String.format(Locale.US, "%.1f", if (p.total > 0) p.hired * 100.0 / p.total else 0.0)}%",
                        style = LokipsType.sans(13, FontWeight.Bold), color = colors.ink,
                    )
                }
            }
        }
    }

    DashSection("👀", "Who's Checking Your Company") {
        val unique = recentProfileViews.filter { it.viewer != null }.distinctBy { it.viewer!!.id }
        if (unique.isEmpty()) SectionEmpty("When users visit your company profile, they'll appear here.")
        else unique.take(10).forEach { v ->
            val viewer = v.viewer!!
            Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                UserAvatar(name = viewer.name, imageUrl = viewer.avatar, size = 36.dp)
                Column(Modifier.weight(1f)) {
                    Text(viewer.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("@${viewer.username}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
                }
                Text(RelativeTime.short(v.ts), style = LokipsType.sans(11), color = colors.muted)
            }
        }
    }

    DashSection("🔧", "Published Tools Performance") {
        if (ui.tools.isEmpty()) SectionEmpty("Publish tools on Web Network to track their performance.")
        else ui.tools.sortedByDescending { it.likes }.take(5).forEachIndexed { i, t -> RankedToolRow(i + 1, t) }
    }

    DashSection("👥", "Follower Demographics") {
        if (ui.followerSample == 0) {
            SectionEmpty("Grow your followers to see demographic insights.")
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                if (ui.topIndustries.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("By Industry", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
                        val max = ui.topIndustries.maxOf { it.count }.coerceAtLeast(1)
                        ui.topIndustries.forEach { BarRow(it.label, it.count, it.count.toFloat() / max, DashBlue) }
                    }
                }
                if (ui.topRoles.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("By Role", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
                        val max = ui.topRoles.maxOf { it.count }.coerceAtLeast(1)
                        ui.topRoles.forEach { BarRow(it.label, it.count, it.count.toFloat() / max, DashPurple) }
                    }
                }
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(colors.hover).padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Total Followers", style = LokipsType.sans(13), color = colors.muted)
                        Text(grp(ui.followerCount), style = LokipsType.sans(16, FontWeight.Black), color = colors.ink)
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Following", style = LokipsType.sans(13), color = colors.muted)
                        Text(grp(ui.followingCount), style = LokipsType.sans(16, FontWeight.Black), color = colors.ink)
                    }
                }
            }
        }
    }

    DashSection("💰", "Fundraising Analytics") {
        SectionEmpty("Create a fundraising listing in Finance Office to track investor interest.")
    }

    DashSection("📢", "Ad Campaign Performance") {
        if (ui.campaigns.isEmpty()) {
            SectionEmpty("Create ad campaigns in Ads Office to track performance.")
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MiniStat("Active", grp(ui.activeCampaigns), DashInk, Modifier.weight(1f))
                    MiniStat("Total Spend", "₹${grp(ui.totalAdSpend)}", DashBlue, Modifier.weight(1f))
                }
                Column {
                    ui.campaigns.forEach { c ->
                        Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Column(Modifier.weight(1f)) {
                                Text(c.typeName, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
                                Text("₹${grp(c.total)}", style = LokipsType.sans(11), color = colors.muted)
                            }
                            StatusPill(if (c.active) "Active" else "Pending", c.active)
                        }
                    }
                }
            }
        }
    }

    DashSection("📋", "Content Performance") {
        if (ui.posts.isEmpty()) {
            SectionEmpty("Publish posts to see content performance.")
        } else {
            val totalEngagement = ui.posts.sumOf { it.likes + it.comments + it.reposts }
            val totalImp = ui.posts.sumOf { it.impressions }
            val rate = if (totalImp > 0) totalEngagement * 100.0 / totalImp else 0.0
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MiniStat("Total Posts", grp(ui.totalPosts), DashInk, Modifier.weight(1f))
                    MiniStat("Engagement Rate", "${String.format(Locale.US, "%.1f", rate)}%", DashBlue, Modifier.weight(1f))
                    MiniStat("Total Engagement", grp(totalEngagement), DashGreen, Modifier.weight(1f))
                }
            }
        }
    }

    DashSection("✅", "Company Profile Completeness") {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.weight(1f).height(10.dp).clip(RoundedCornerShape(5.dp)).background(colors.hover)) {
                    val barColor = if (ui.profileCompleteness >= 80) Color(0xFF2E7D32) else if (ui.profileCompleteness >= 50) Color(0xFFF97316) else Color(0xFFDC2626)
                    Box(Modifier.fillMaxWidth(ui.profileCompleteness / 100f).height(10.dp).clip(RoundedCornerShape(5.dp)).background(barColor))
                }
                Text("${ui.profileCompleteness}%", style = LokipsType.sans(16, FontWeight.Black), color = colors.ink)
            }
            if (ui.missingProfileFields.isNotEmpty()) {
                Text("Missing:", style = LokipsType.sans(12), color = colors.muted)
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    ui.missingProfileFields.forEach { f ->
                        Box(Modifier.clip(RoundedCornerShape(999.dp)).background(Color(0xFFFFF5F5)).padding(horizontal = 10.dp, vertical = 4.dp)) {
                            Text(f, style = LokipsType.sans(12), color = Color(0xFFDC2626))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PipelineBar(label: String, count: Int, total: Int, color: Color) {
    val colors = LokipsTheme.colors
    val pct = if (total > 0) (count.toFloat() / total).coerceIn(0f, 1f) else 0f
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, style = LokipsType.sans(13, FontWeight.Medium), color = colors.ink)
            Text(grp(count), style = LokipsType.sans(13, FontWeight.Bold), color = color)
        }
        Box(Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)).background(colors.hover)) {
            Box(Modifier.fillMaxWidth(maxOf(pct, 0.02f)).height(8.dp).clip(RoundedCornerShape(4.dp)).background(color))
        }
    }
}

@Composable
private fun StatusPill(text: String, active: Boolean) {
    val bg = if (active) Color(0xFFE8F5E9) else Color(0xFFFFF8E1)
    val fg = if (active) Color(0xFF2E7D32) else Color(0xFFF57F17)
    Box(Modifier.clip(RoundedCornerShape(999.dp)).background(bg).padding(horizontal = 10.dp, vertical = 3.dp)) {
        Text(text, style = LokipsType.sans(11, FontWeight.SemiBold), color = fg)
    }
}

@Composable
private fun BarRow(label: String, count: Int, fraction: Float, color: Color) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, style = LokipsType.sans(13), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            Text(grp(count), style = LokipsType.sans(12), color = colors.muted)
        }
        Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(colors.hover)) {
            Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(6.dp).clip(RoundedCornerShape(3.dp)).background(color))
        }
    }
}

// ── Reusable pieces ──────────────────────────────────────────────────────────

@Composable
private fun DashSection(icon: String, title: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(icon, style = LokipsType.sans(16))
            Text(title, style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
        }
        Column(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.surface).padding(16.dp),
        ) { content() }
    }
}

@Composable
private fun SectionEmpty(text: String) {
    Text(text, style = LokipsType.sans(13), color = LokipsTheme.colors.muted, modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp))
}

@Composable
private fun StatCard(icon: String, label: String, value: String, modifier: Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier.clip(RoundedCornerShape(12.dp)).background(colors.surface).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(icon, style = LokipsType.sans(14))
            Text(label, style = LokipsType.sans(11), color = colors.muted)
        }
        Text(value, style = LokipsType.sans(22, FontWeight.Black), color = colors.ink)
    }
}

@Composable
private fun MiniStat(label: String, value: String, color: Color, modifier: Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier.clip(RoundedCornerShape(10.dp)).background(colors.hover).padding(12.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(value, style = LokipsType.sans(22, FontWeight.Black), color = color, maxLines = 1)
        Text(label, style = LokipsType.sans(11), color = colors.muted, maxLines = 1)
    }
}

@Composable
private fun RankedPostRow(rank: Int, post: AnalyticsProViewModel.PostStat, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth().clickable { onClick() }.padding(vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        RankBadge(rank, if (rank <= 3) colors.ink else colors.hover)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(post.content.ifBlank { "Media post" }, style = LokipsType.sans(14), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("👁️ ${grp(post.impressions)}", style = LokipsType.sans(12), color = colors.muted)
                Text("♥️ ${grp(post.likes)}", style = LokipsType.sans(12), color = colors.muted)
                Text("💬 ${grp(post.comments)}", style = LokipsType.sans(12), color = colors.muted)
                Text("🔄 ${grp(post.reposts)}", style = LokipsType.sans(12), color = colors.muted)
            }
        }
    }
}

@Composable
private fun RankedToolRow(rank: Int, tool: AnalyticsProViewModel.ToolStat) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        RankBadge(rank, if (rank <= 3) colors.blue else colors.hover)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(tool.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("♥️ ${grp(tool.likes)}", style = LokipsType.sans(12), color = colors.muted)
                Text("💬 ${grp(tool.comments)}", style = LokipsType.sans(12), color = colors.muted)
            }
        }
    }
}

@Composable
private fun RankBadge(rank: Int, bg: Color) {
    val colors = LokipsTheme.colors
    Box(
        Modifier.size(24.dp).clip(RoundedCornerShape(12.dp)).background(bg),
        contentAlignment = Alignment.Center,
    ) { Text("$rank", style = LokipsType.sans(12, FontWeight.Bold), color = if (bg == colors.hover) colors.muted else colors.onBrand) }
}

@Composable
private fun EngagementBreakdown(likes: Int, comments: Int, reposts: Int, saves: Int) {
    val colors = LokipsTheme.colors
    val total = likes + comments + reposts + saves
    if (total == 0) {
        SectionEmpty("No engagement data yet.")
        return
    }
    val rows = listOf(
        Triple("Likes", likes, DashPink),
        Triple("Comments", comments, DashBlue),
        Triple("Reposts", reposts, DashGreen),
        Triple("Saves", saves, DashPurple),
    ).filter { it.second > 0 }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.fillMaxWidth().height(12.dp).clip(RoundedCornerShape(6.dp)).background(colors.hover)) {
            rows.forEach { (_, value, color) ->
                Box(Modifier.weight(value.toFloat()).fillMaxHeight().background(color))
            }
        }
        rows.forEach { (label, value, color) ->
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.size(10.dp).clip(RoundedCornerShape(2.dp)).background(color))
                Text(label, style = LokipsType.sans(13), color = colors.ink, modifier = Modifier.weight(1f))
                Text(grp(value), style = LokipsType.sans(13, FontWeight.Bold), color = colors.ink)
                Text("${(value * 100 / total)}%", style = LokipsType.sans(12), color = colors.muted)
            }
        }
    }
}

@Composable
private fun QuickActionsRow(isCompany: Boolean, quick: QuickActions) {
    val colors = LokipsTheme.colors
    val actions = if (isCompany) listOf(
        "💼" to quick.onPostJob, "🔧" to quick.onPublishTool, "✏️" to quick.onNewPost,
        "💰" to quick.onRaiseFunds, "📢" to quick.onCreateAd, "🏢" to quick.onEditProfile,
    ) else listOf(
        "✏️" to quick.onNewPost, "🔧" to quick.onPublishTool, "👥" to quick.onCreateClub,
        "👤" to quick.onEditProfile, "💰" to quick.onRaiseFunds, "💬" to quick.onMessages,
    )
    val labels = if (isCompany) listOf("Post Job", "Publish Tool", "New Post", "Raise Funds", "Create Ad", "Edit Profile")
    else listOf("New Post", "Publish Tool", "Create Club", "Edit Profile", "Raise Funds", "Messages")
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("QUICK ACTIONS", style = LokipsType.sans(11, FontWeight.Medium), color = colors.muted)
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            actions.forEachIndexed { i, (icon, action) ->
                Row(
                    modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(colors.surface).clickable { action() }.padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(icon, style = LokipsType.sans(13))
                    Text(labels[i], style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
                }
            }
        }
    }
}

// MARK: - ViewModel

@HiltViewModel
class AnalyticsProViewModel @Inject constructor(
    private val analyticsRepository: AnalyticsRepository,
    private val postRepository: PostRepository,
    private val toolRepository: ToolRepository,
    private val userRepository: UserRepository,
    private val followRepository: FollowRepository,
    private val jobRepository: JobRepository,
    private val adRepository: AdRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class PostStat(val id: String, val content: String, val impressions: Int, val likes: Int, val comments: Int, val reposts: Int)
    data class ToolStat(val id: String, val name: String, val likes: Int, val comments: Int)
    data class Bar(val label: String, val count: Int)
    data class JobStat(val id: String, val title: String, val applications: Int, val hired: Int)
    data class CampaignStat(val id: String, val typeName: String, val total: Int, val active: Boolean)
    data class Pipeline(
        val total: Int = 0, val reviewed: Int = 0, val shortlisted: Int = 0,
        val hired: Int = 0, val rejected: Int = 0,
    )

    data class UiState(
        val isLoading: Boolean = false,
        val loaded: Boolean = false,
        val isCompany: Boolean = false,
        val name: String = "",
        val username: String = "",
        val avatar: String? = null,
        val isVerified: Boolean = false,
        val totalImpressions: Int = 0,
        val totalLikes: Int = 0,
        val totalReposts: Int = 0,
        val totalComments: Int = 0,
        val totalSaves: Int = 0,
        val totalPosts: Int = 0,
        val totalTools: Int = 0,
        val followerCount: Int = 0,
        val followingCount: Int = 0,
        val mutualCount: Int = -1,        // -1 = not available on backend
        val codeSnippets: Int = 0,
        val mediaPosts: Int = 0,
        val posts: List<PostStat> = emptyList(),
        val tools: List<ToolStat> = emptyList(),
        val profileViews: List<ProfileVisit> = emptyList(),
        val profileCompleteness: Int = 0,
        val missingProfileFields: List<String> = emptyList(),
        // Follower demographics (fetched follower list).
        val followerSample: Int = 0,
        val topIndustries: List<Bar> = emptyList(),
        val topRoles: List<Bar> = emptyList(),
        // Company-only.
        val jobs: List<JobStat> = emptyList(),
        val pipeline: Pipeline = Pipeline(),
        val campaigns: List<CampaignStat> = emptyList(),
        val activeCampaigns: Int = 0,
        val totalAdSpend: Int = 0,
    ) {
        val totalApplications: Int get() = jobs.sumOf { it.applications }
        val totalHires: Int get() = jobs.sumOf { it.hired }
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        val user = sessionManager.user ?: return
        val isCompany = user.type == UserType.COMPANY
        _ui.update { it.copy(isCompany = isCompany) }
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val dashboard = runCatching { analyticsRepository.dashboard() }.getOrNull()
            val posts = runCatching { postRepository.postsByUser(user.id, null, 200).items }.getOrDefault(emptyList())
            val tools = runCatching { toolRepository.list(ownerId = user.id, limit = 100) }.getOrDefault(emptyList())
            val profileViews = runCatching { userRepository.profileViews(user.id) }.getOrDefault(emptyList())
            val followerUsers = runCatching { followRepository.followers(user.id) }.getOrDefault(emptyList())

            // Mutual = followers I also follow (session carries my following ids).
            val followingIds = user.followingList.toSet()
            val mutual = if (followerUsers.isEmpty()) -1 else followerUsers.count { it.id in followingIds }

            // Top industries of followers (comma-split, like web).
            val indMap = LinkedHashMap<String, Int>()
            followerUsers.forEach { f ->
                f.industry?.split(",")?.forEach { raw ->
                    val clean = raw.trim()
                    if (clean.isNotEmpty()) indMap[clean] = (indMap[clean] ?: 0) + 1
                }
            }
            val topIndustries = indMap.entries.sortedByDescending { it.value }.take(5).map { Bar(it.key, it.value) }
            val roleMap = LinkedHashMap<String, Int>()
            followerUsers.forEach { f ->
                val role = f.currentRole?.takeIf { it.isNotBlank() } ?: "Not specified"
                roleMap[role] = (roleMap[role] ?: 0) + 1
            }
            val topRoles = roleMap.entries.sortedByDescending { it.value }.take(5).map { Bar(it.key, it.value) }

            // Company hiring + ad data.
            var jobStats = emptyList<JobStat>()
            var pipeline = Pipeline()
            var campaignStats = emptyList<CampaignStat>()
            var activeCampaigns = 0
            var totalAdSpend = 0
            if (isCompany) {
                val jobs = runCatching { jobRepository.list(publisherId = user.id, limit = 50) }.getOrDefault(emptyList())
                val perJobApps = jobs.map { j ->
                    j to runCatching { jobRepository.applications(j.id) }.getOrDefault(emptyList())
                }
                jobStats = perJobApps.map { (j, apps) ->
                    JobStat(j.id, j.title, apps.size, apps.count { it.status == JobApplicationStatus.ACCEPTED })
                }.sortedByDescending { it.applications }
                val allApps = perJobApps.flatMap { it.second }
                pipeline = Pipeline(
                    total = allApps.size,
                    reviewed = allApps.count { it.status != JobApplicationStatus.PENDING },
                    shortlisted = allApps.count { it.status == JobApplicationStatus.SHORTLISTED },
                    hired = allApps.count { it.status == JobApplicationStatus.ACCEPTED },
                    rejected = allApps.count { it.status == JobApplicationStatus.REJECTED },
                )
                val campaigns = runCatching { adRepository.myCampaigns() }.getOrDefault(emptyList())
                val typeNames = mapOf(
                    AdCampaignType.SOCIAL_FEED to "Social Feed",
                    AdCampaignType.WEB_NETWORK to "Web Network",
                    AdCampaignType.VIDEOS to "Video Ads",
                    AdCampaignType.CLUBS to "Clubs",
                    AdCampaignType.FINANCE_OFFICE to "Finance Office",
                    AdCampaignType.PROFILE to "Profile",
                )
                campaignStats = campaigns.take(5).map { c ->
                    CampaignStat(c.id, typeNames[c.type] ?: c.type.name, c.amount * c.durationDays, c.status == AdStatus.ACTIVE)
                }
                activeCampaigns = campaigns.count { it.status == AdStatus.ACTIVE }
                totalAdSpend = campaigns.sumOf { it.amount * it.durationDays }
            }

            val overview = dashboard?.overview
            val fields = listOf(
                "Company Name" to user.name.isNotBlank(),
                "Bio" to user.bio.isNotBlank(),
                "Location" to !user.location.isNullOrBlank(),
                "Website" to !user.website.isNullOrBlank(),
                "Industry" to !user.industry.isNullOrBlank(),
                "Team Size" to !user.companySize.isNullOrBlank(),
                "Profile Picture" to !user.avatar.isNullOrBlank(),
                "Verified" to user.isVerified,
            )
            val filled = fields.count { it.second }

            _ui.update {
                it.copy(
                    isLoading = false,
                    loaded = true,
                    name = user.name,
                    username = user.username,
                    avatar = user.avatar,
                    isVerified = user.isVerified,
                    totalImpressions = overview?.totalImpressions ?: posts.sumOf { p -> p.impressions },
                    totalLikes = overview?.totalLikes ?: posts.sumOf { p -> p.likes },
                    totalReposts = overview?.totalReposts ?: posts.sumOf { p -> p.reposts },
                    totalComments = posts.sumOf { p -> p.comments },
                    totalSaves = 0,
                    totalPosts = overview?.totalPosts ?: posts.size,
                    totalTools = overview?.totalTools ?: tools.size,
                    followerCount = overview?.totalFollowers ?: user.followers,
                    followingCount = user.following,
                    mutualCount = mutual,
                    codeSnippets = 0,
                    mediaPosts = posts.count { p -> p.media.isNotEmpty() },
                    posts = posts.map { p -> PostStat(p.id, p.content, p.impressions, p.likes, p.comments, p.reposts) },
                    tools = tools.map { t -> ToolStat(t.id, t.name, t.likes, t.comments) },
                    profileViews = profileViews,
                    profileCompleteness = (filled * 100 / fields.size),
                    missingProfileFields = fields.filter { f -> !f.second }.map { f -> f.first },
                    followerSample = followerUsers.size,
                    topIndustries = topIndustries,
                    topRoles = topRoles,
                    jobs = jobStats,
                    pipeline = pipeline,
                    campaigns = campaignStats,
                    activeCampaigns = activeCampaigns,
                    totalAdSpend = totalAdSpend,
                )
            }
        }
    }
}
