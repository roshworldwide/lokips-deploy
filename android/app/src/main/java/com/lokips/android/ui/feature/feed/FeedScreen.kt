package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.WarningAmber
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import com.lokips.android.R
import com.lokips.android.data.model.Post
import com.lokips.android.store.FeedStore
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.PostCardSkeleton
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import androidx.compose.material.icons.outlined.AutoAwesome

/**
 * Social home — port of iOS `FeedTabView`. Hamburger/logo/bell header, centered
 * Social | Web Network pills + search, the feed, and a blue compose FAB. No
 * bottom tab bar. Tapping the "Web Network" pill navigates straight to the Tools
 * marketplace (mirrors web's `navigate(AI_NETWORK)` on pill tap).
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
    onOpenVideo: (String) -> Unit = {},
    viewModel: FeedViewModel = hiltViewModel(),
) {
    val posts by viewModel.posts.collectAsStateWithLifecycle()
    val tab by viewModel.tabState.collectAsStateWithLifecycle()
    val newPostsCount by viewModel.newPostsCount.collectAsStateWithLifecycle()

    // Poll page 1 every ~45s, but ONLY while this screen is RESUMED (no
    // background polling). Re-entering RESUMED (incl. app resume) polls
    // immediately, which doubles as the on-resume refresh check.
    val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    LaunchedEffect(lifecycleOwner) {
        lifecycleOwner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                viewModel.pollForNewPosts()
                delay(45_000)
            }
        }
    }

    FeedContent(
        posts = posts,
        tab = tab,
        onOpenDrawer = onOpenDrawer,
        unreadNotifications = unreadNotifications,
        onOpenNotifications = onOpenNotifications,
        onOpenSearch = onOpenSearch,
        onOpenCompose = onOpenCompose,
        onOpenWebNetwork = onOpenWebNetwork,
        onOpenPost = onOpenPost,
        onOpenProfile = onOpenProfile,
        onOpenHashtag = onOpenHashtag,
        onOpenVideo = onOpenVideo,
        onRefresh = { viewModel.refresh() },
        onLoadMore = { viewModel.loadMore() },
        newPostsCount = newPostsCount,
        onShowNewPosts = { viewModel.showNewPosts() },
    )
}

/** Stateless body of [FeedScreen] — header, tab pills, feed list + compose FAB. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun FeedContent(
    posts: List<Post>,
    tab: FeedStore.TabState,
    onOpenDrawer: () -> Unit,
    unreadNotifications: Int,
    onOpenNotifications: () -> Unit,
    onOpenSearch: () -> Unit,
    onOpenCompose: () -> Unit,
    onOpenWebNetwork: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onRefresh: () -> Unit,
    onLoadMore: () -> Unit,
    onOpenVideo: (String) -> Unit = {},
    // Buffered posts found by the background poll — rendered as a floating pill.
    newPostsCount: Int = 0,
    onShowNewPosts: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    // Hoisted so the "new posts" pill can scroll to top; rememberLazyListState is
    // saveable, so the feed's scroll position also survives navigation + back.
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()

    // Feed video autoplay: the predominant (>=60%) visible video post plays
    // inline — muted, looping — through ONE shared ExoPlayer; every other video
    // card shows its poster frame. The player only exists while the feed holds
    // at least one video post and is released with the feed screen.
    val videoUrlsById = remember(posts) {
        posts.filter { it.mediaType == com.lokips.android.data.model.PostMediaType.VIDEO && it.media.isNotEmpty() }
            .associate { it.id to it.media[0] }
    }
    val activeVideoPostId by rememberActiveVideoPostId(listState, videoUrlsById.keys)
    val feedVideoPlayer =
        if (videoUrlsById.isEmpty()) null
        else rememberFeedVideoPlayer(activeVideoPostId?.let { videoUrlsById[it] })

    Box(Modifier.fillMaxSize().background(colors.background)) {
        Column(Modifier.fillMaxSize()) {
            FeedTopBar(onOpenDrawer, unreadNotifications, onOpenNotifications)
            HomeTabBar(onOpenWebNetwork = onOpenWebNetwork, onOpenSearch = onOpenSearch)
            HorizontalDivider(color = colors.border)

            PullToRefreshBox(
                isRefreshing = tab.isRefreshing,
                onRefresh = onRefresh,
                modifier = Modifier.fillMaxSize(),
            ) {
                LazyColumn(Modifier.fillMaxSize(), state = listState) {
                    when {
                        tab.isRefreshing && posts.isEmpty() -> items(5) {
                            PostCardSkeleton()
                            HorizontalDivider(color = colors.border)
                        }
                        // Error state — feed call failed and nothing is cached.
                        tab.error != null && posts.isEmpty() -> item {
                            FeedErrorView(
                                message = tab.error?.message ?: "Failed to load feed.",
                                isRetrying = tab.isRefreshing,
                                onRetry = onRefresh,
                                modifier = Modifier.padding(16.dp),
                            )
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
                            posts.forEachIndexed { index, post ->
                                item(key = post.id) {
                                    PostCardView(
                                        post = post,
                                        onOpenDetail = { onOpenPost(it.id) },
                                        onOpenProfile = onOpenProfile,
                                        onOpenHashtag = onOpenHashtag,
                                        onOpenVideo = { onOpenVideo(it.id) },
                                        inlineVideoPlayer = if (post.id == activeVideoPostId) feedVideoPlayer else null,
                                    )
                                    if (post.id == posts.lastOrNull()?.id) {
                                        LaunchedEffect(post.id) { onLoadMore() }
                                    }
                                }
                                // "Who to follow" is interleaved after every 10th post (10, 20, 30, …),
                                // rather than shown once at the top of the feed.
                                if ((index + 1) % 10 == 0) {
                                    item(key = "who-to-follow-$index") {
                                        WhoToFollowCard(onOpenProfile = onOpenProfile)
                                    }
                                }
                            }
                            when {
                                tab.isLoading -> item {
                                    Row(
                                        Modifier.fillMaxWidth().padding(vertical = 20.dp),
                                        horizontalArrangement = Arrangement.Center,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        CircularProgressIndicator(color = colors.blue, modifier = Modifier.size(18.dp))
                                        Text(
                                            "Loading more posts…",
                                            style = LokipsType.sans(13),
                                            color = colors.muted,
                                            modifier = Modifier.padding(start = 8.dp),
                                        )
                                    }
                                }
                                // Load-more failure row.
                                tab.error != null -> item {
                                    FeedErrorView(
                                        message = "Could not load more: ${tab.error?.message ?: "Failed to load feed."}",
                                        isRetrying = tab.isLoading,
                                        onRetry = onLoadMore,
                                        modifier = Modifier.padding(16.dp),
                                    )
                                }
                                // End of feed — "You're all caught up".
                                !tab.hasMore -> item { CaughtUpSection(isRefreshing = tab.isRefreshing, onRefresh = onRefresh) }
                            }
                        }
                    }
                }

                // Floating "N new posts" pill — tapping prepends the buffered
                // posts and returns to the top of the feed.
                if (newPostsCount > 0) {
                    Row(
                        modifier = Modifier
                            .align(Alignment.TopCenter)
                            .padding(top = 10.dp)
                            .clip(RoundedCornerShape(50))
                            .background(colors.blue)
                            .clickable {
                                onShowNewPosts()
                                scope.launch { listState.animateScrollToItem(0) }
                            }
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(Icons.Filled.ArrowUpward, null, tint = Color.White, modifier = Modifier.size(14.dp))
                        Text(
                            if (newPostsCount == 1) "1 new post" else "$newPostsCount new posts",
                            style = LokipsType.sans(13, FontWeight.SemiBold),
                            color = Color.White,
                        )
                    }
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
                .clickable { onOpenCompose() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.Add, "Compose", tint = Color.White, modifier = Modifier.size(26.dp))
        }
    }
}

/** Retry card shown when a feed call failed — port of web's FeedErrorState. */
@Composable
private fun FeedErrorView(
    message: String,
    isRetrying: Boolean,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(colors.error.copy(alpha = 0.10f))
            .border(1.dp, colors.error.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(Icons.Outlined.WarningAmber, contentDescription = null, tint = colors.error, modifier = Modifier.size(26.dp))
        Text(message, style = LokipsType.sans(14), color = colors.error, textAlign = TextAlign.Center)
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(50))
                .background(colors.error)
                .clickable(enabled = !isRetrying) { onRetry() }
                .padding(horizontal = 18.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (isRetrying) {
                CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(14.dp))
            } else {
                Icon(Icons.Outlined.Refresh, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
            }
            Text("Tap to retry", style = LokipsType.sans(14, FontWeight.Medium), color = Color.White)
        }
    }
}

/** Persistent end-of-feed banner — port of web's "You're all caught up" section. */
@Composable
private fun CaughtUpSection(isRefreshing: Boolean, onRefresh: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 40.dp, horizontal = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            modifier = Modifier.size(48.dp).clip(CircleShape).background(colors.hover),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Outlined.Check, contentDescription = null, tint = colors.muted, modifier = Modifier.size(24.dp))
        }
        Text("You're all caught up", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        Text(
            "You have seen all new posts. Refresh for more content.",
            style = LokipsType.sans(14),
            color = colors.muted,
            textAlign = TextAlign.Center,
        )
        Row(
            modifier = Modifier
                .padding(top = 10.dp)
                .clip(RoundedCornerShape(50))
                .background(if (isRefreshing) colors.blueDisabled else colors.blue)
                .clickable(enabled = !isRefreshing) { onRefresh() }
                .padding(horizontal = 24.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (isRefreshing) {
                CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(14.dp))
            }
            Text(if (isRefreshing) "Refreshing…" else "Refresh Feed", style = LokipsType.sans(14, FontWeight.Bold), color = Color.White)
        }
    }
}

@Composable
private fun FeedTopBar(onOpenDrawer: () -> Unit, unread: Int, onOpenNotifications: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 12.dp)) {
        DrawerAvatar(
            size = 30.dp,
            modifier = Modifier.align(Alignment.CenterStart).clickable { onOpenDrawer() },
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
private fun HomeTabBar(onOpenWebNetwork: () -> Unit, onOpenSearch: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        Row(Modifier.align(Alignment.Center), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            // "Social" is always the active home tab; tapping "Web Network" navigates
            // straight to the Tools marketplace (mirrors web's navigate-on-tap).
            Pill("Social", active = true) {}
            Pill("Web Network", active = false) { onOpenWebNetwork() }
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
