package com.lokips.android.ui.feature.analytics

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Repeat
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.outlined.AccountCircle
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.data.model.AnalyticsDashboard
import com.lokips.android.data.model.RevenueSummary
import com.lokips.android.data.repository.AnalyticsRepository
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.Locale
import javax.inject.Inject

private val StatBlue = Color(0xFF1D9BF0)
private val StatPink = Color(0xFFF91880)
private val StatGreen = Color(0xFF00BA7C)
private val StatPurple = Color(0xFF7856FF)
private val StatIndigo = Color(0xFF5856D6)
private val StatTeal = Color(0xFF30B0C7)

/**
 * Creator dashboard — port of iOS `RevenueAnalyticsView`. Estimated-revenue hero,
 * a 2-up overview grid and a top-posts list. Earnings (money-out), so NOT gated by
 * `PURCHASES_ENABLED`. iOS links to Payouts from the toolbar and to a post detail
 * from each top post; [onOpenPayouts] / [onOpenPost] are optional so route wiring
 * only needs [onBack].
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RevenueAnalyticsScreen(
    onBack: () -> Unit,
    onOpenPayouts: () -> Unit = {},
    onOpenPost: (String) -> Unit = {},
    vm: RevenueAnalyticsViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Revenue & Analytics", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                IconButton(onClick = onOpenPayouts) {
                    Icon(Icons.Outlined.CurrencyRupee, "Payouts", tint = colors.ink)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            RevenueHero(revenue = ui.revenue, isLoading = ui.isLoading)
            OverviewGrid(ui.dashboard?.overview)
            TopPostsSection(
                posts = ui.dashboard?.topPosts.orEmpty(),
                isLoading = ui.isLoading,
                onOpenPost = onOpenPost,
            )
        }
    }
}

@Composable
private fun RevenueHero(revenue: RevenueSummary?, isLoading: Boolean) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(
                Brush.linearGradient(
                    listOf(StatPurple.copy(alpha = 0.15f), StatBlue.copy(alpha = 0.10f)),
                ),
            )
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text("Estimated revenue", style = LokipsType.sans(13), color = colors.muted)
        Text("₹${estimatedInrString(revenue)}", style = LokipsType.sans(36, FontWeight.Black), color = colors.ink)
        when {
            revenue != null -> Text(
                "${revenue.posts.impressions} post · ${revenue.ads.impressions} ad impressions",
                style = LokipsType.sans(13),
                color = colors.muted,
            )
            isLoading -> CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        }
    }
}

private fun estimatedInrString(revenue: RevenueSummary?): String =
    revenue?.let { String.format(Locale.US, "%.2f", it.total.estimatedInr) } ?: "—"

@Composable
private fun OverviewGrid(overview: AnalyticsDashboard.Overview?) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Overview", style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
        val tiles = listOf(
            StatTileModel("Posts", CompactNumber.format(overview?.totalPosts ?: 0), Icons.AutoMirrored.Filled.Chat, StatBlue),
            StatTileModel("Likes", CompactNumber.format(overview?.totalLikes ?: 0), Icons.Filled.Favorite, StatPink),
            StatTileModel("Reposts", CompactNumber.format(overview?.totalReposts ?: 0), Icons.Filled.Repeat, StatGreen),
            StatTileModel("Impressions", CompactNumber.format(overview?.totalImpressions ?: 0), Icons.Filled.Visibility, StatPurple),
            StatTileModel("Followers", CompactNumber.format(overview?.totalFollowers ?: 0), Icons.Filled.Group, StatIndigo),
            StatTileModel("Profile views", CompactNumber.format(overview?.profileViews ?: 0), Icons.Outlined.AccountCircle, StatTeal),
        )
        LazyVerticalGrid(
            columns = GridCells.Fixed(2),
            modifier = Modifier.fillMaxWidth().heightForRows(tiles.size),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            userScrollEnabled = false,
        ) {
            items(tiles) { tile -> StatTile(tile) }
        }
    }
}

// The grid sits inside a vertical scroll, so give it a fixed height (2 columns,
// ~96dp per tile row + 8dp gaps).
private fun Modifier.heightForRows(count: Int): Modifier {
    val rows = (count + 1) / 2
    return this.height((rows * 96 + (rows - 1) * 8).dp)
}

private data class StatTileModel(val label: String, val value: String, val icon: ImageVector, val color: Color)

@Composable
private fun StatTile(tile: StatTileModel) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(colors.hover)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(tile.icon, null, tint = tile.color, modifier = Modifier.size(20.dp))
        Text(tile.value, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)
        Text(tile.label, style = LokipsType.sans(12), color = colors.muted)
    }
}

@Composable
private fun TopPostsSection(
    posts: List<AnalyticsDashboard.TopPost>,
    isLoading: Boolean,
    onOpenPost: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Top posts", style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
        when {
            posts.isNotEmpty() -> posts.forEach { post ->
                TopPostRow(post, onClick = { onOpenPost(post.id) })
            }
            !isLoading -> Text(
                "No posts yet — share something to see it here.",
                style = LokipsType.sans(13),
                color = colors.muted,
            )
        }
    }
}

@Composable
private fun TopPostRow(post: AnalyticsDashboard.TopPost, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(colors.hover)
            .clickable { onClick() }
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(post.content, style = LokipsType.sans(14), color = colors.ink, maxLines = 3, overflow = TextOverflow.Ellipsis)
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
            StatInline(Icons.Filled.Favorite, CompactNumber.format(post.likes), StatPink)
            StatInline(Icons.Filled.Visibility, CompactNumber.format(post.impressions), StatPurple)
        }
    }
}

@Composable
private fun StatInline(icon: ImageVector, value: String, tint: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(14.dp))
        Text(value, style = LokipsType.sans(12), color = tint)
    }
}

// MARK: - ViewModel

@HiltViewModel
class RevenueAnalyticsViewModel @Inject constructor(
    private val analyticsRepository: AnalyticsRepository,
) : ViewModel() {

    data class UiState(
        val dashboard: AnalyticsDashboard? = null,
        val revenue: RevenueSummary? = null,
        val isLoading: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val dashboard = runCatching { analyticsRepository.dashboard() }.getOrNull()
            val revenue = runCatching { analyticsRepository.revenue() }.getOrNull()
            _ui.update {
                it.copy(
                    dashboard = dashboard ?: it.dashboard,
                    revenue = revenue ?: it.revenue,
                    isLoading = false,
                )
            }
        }
    }
}
