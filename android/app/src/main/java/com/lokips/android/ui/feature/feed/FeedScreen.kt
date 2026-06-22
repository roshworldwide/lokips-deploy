package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.R
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.PostCardSkeleton
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import androidx.compose.material.icons.outlined.AutoAwesome

private enum class HomeTab { SOCIAL, WEB_NETWORK }

/**
 * Social home — port of iOS `FeedTabView`. Hamburger/logo/bell header, centered
 * Social | Web Network pills + search, the feed, and a blue compose FAB. No
 * bottom tab bar. (Web Network = Tools marketplace, lands Phase 3.)
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FeedScreen(
    onOpenDrawer: () -> Unit,
    unreadNotifications: Int,
    onOpenNotifications: () -> Unit,
    onOpenSearch: () -> Unit,
    onOpenCompose: () -> Unit,
    onOpenWebNetwork: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    viewModel: FeedViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    var homeTab by remember { mutableStateOf(HomeTab.SOCIAL) }
    val posts by viewModel.posts.collectAsStateWithLifecycle()
    val tab by viewModel.tabState.collectAsStateWithLifecycle()

    Box(Modifier.fillMaxSize().background(colors.background)) {
        Column(Modifier.fillMaxSize()) {
            FeedTopBar(onOpenDrawer, unreadNotifications, onOpenNotifications)
            HomeTabBar(homeTab, onSelect = { homeTab = it }, onOpenSearch = onOpenSearch)
            HorizontalDivider(color = colors.border)

            when (homeTab) {
                HomeTab.SOCIAL -> PullToRefreshBox(
                    isRefreshing = tab.isRefreshing,
                    onRefresh = { viewModel.refresh() },
                    modifier = Modifier.fillMaxSize(),
                ) {
                    LazyColumn(Modifier.fillMaxSize()) {
                        if (!(tab.isRefreshing && posts.isEmpty())) {
                            item { SocialDiscoverSection(posts, onOpenHashtag, onOpenProfile) }
                        }
                        when {
                            tab.isRefreshing && posts.isEmpty() -> items(5) {
                                PostCardSkeleton()
                                HorizontalDivider(color = colors.border)
                            }
                            posts.isEmpty() -> item {
                                EmptyStateView(
                                    icon = Icons.Outlined.AutoAwesome,
                                    title = "No posts yet",
                                    message = "Be the first to share something.",
                                    actionLabel = "Compose a post",
                                    onAction = onOpenCompose,
                                    modifier = Modifier.padding(top = 40.dp),
                                )
                            }
                            else -> {
                                items(posts, key = { it.id }) { post ->
                                    PostCardView(
                                        post = post,
                                        onOpenDetail = { onOpenPost(it.id) },
                                        onOpenProfile = onOpenProfile,
                                        onOpenHashtag = onOpenHashtag,
                                    )
                                    if (post.id == posts.lastOrNull()?.id) {
                                        LaunchedEffect(post.id) { viewModel.loadMore() }
                                    }
                                }
                                if (tab.isLoading) {
                                    item {
                                        Box(Modifier.fillMaxWidth().padding(20.dp), Alignment.Center) {
                                            CircularProgressIndicator(color = colors.blue)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                HomeTab.WEB_NETWORK -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                    Text("Web Network — Phase 3", style = LokipsType.sans(15), color = colors.muted)
                }
            }
        }

        // Compose FAB
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(18.dp)
                .size(56.dp)
                .clip(CircleShape)
                .background(colors.blue)
                .clickable { if (homeTab == HomeTab.WEB_NETWORK) onOpenWebNetwork() else onOpenCompose() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.Add, "Compose", tint = Color.White, modifier = Modifier.size(26.dp))
        }
    }
}

@Composable
private fun FeedTopBar(onOpenDrawer: () -> Unit, unread: Int, onOpenNotifications: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 12.dp)) {
        Icon(
            Icons.Filled.Menu, "Open navigation", tint = colors.ink,
            modifier = Modifier.align(Alignment.CenterStart).size(26.dp).clickable { onOpenDrawer() },
        )
        Image(
            painter = painterResource(R.drawable.lokips_logo),
            contentDescription = "Lokips",
            contentScale = ContentScale.Crop,
            modifier = Modifier.align(Alignment.Center).size(30.dp).clip(CircleShape),
        )
        Box(Modifier.align(Alignment.CenterEnd)) {
            Icon(
                Icons.Outlined.Notifications, "Notifications", tint = colors.ink,
                modifier = Modifier.size(24.dp).clickable { onOpenNotifications() },
            )
            if (unread > 0) {
                Text(
                    text = if (unread > 9) "9+" else "$unread",
                    style = LokipsType.sans(9, FontWeight.Bold),
                    color = Color.White,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .offset(x = 8.dp, y = (-6).dp)
                        .clip(RoundedCornerShape(50))
                        .background(colors.error)
                        .padding(horizontal = 4.dp, vertical = 1.dp),
                )
            }
        }
    }
}

@Composable
private fun HomeTabBar(active: HomeTab, onSelect: (HomeTab) -> Unit, onOpenSearch: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        Row(Modifier.align(Alignment.Center), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Pill("Social", active == HomeTab.SOCIAL) { onSelect(HomeTab.SOCIAL) }
            Pill("Web Network", active == HomeTab.WEB_NETWORK) { onSelect(HomeTab.WEB_NETWORK) }
        }
        Icon(
            Icons.Outlined.Search, "Search", tint = colors.muted,
            modifier = Modifier.align(Alignment.CenterEnd).padding(end = 12.dp).size(22.dp).clickable { onOpenSearch() },
        )
    }
}

@Composable
private fun Pill(title: String, active: Boolean, onClick: () -> Unit) {
    // Active pill uses the web home's literal #296CD8.
    Text(
        text = title,
        style = LokipsType.sans(15, FontWeight.Medium),
        color = if (active) Color.White else LokipsTheme.colors.muted,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(if (active) Color(0xFF296CD8) else Color.Transparent)
            .clickable { onClick() }
            .padding(horizontal = 24.dp, vertical = 8.dp),
    )
}
