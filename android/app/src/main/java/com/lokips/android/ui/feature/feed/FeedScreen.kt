package com.lokips.android.ui.feature.feed

import com.lokips.android.ui.components.iconClickable
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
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
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import com.lokips.android.R
import com.lokips.android.data.model.Post
import com.lokips.android.store.FeedStore
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.components.PostCardSkeleton
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import androidx.compose.material.icons.outlined.AutoAwesome

/**
 * Social home — port of iOS `FeedTabView`. Hamburger/logo/bell header, centered
 * Social | Web Network pills + search, the feed, a blue compose FAB, and the
 * Home / Clips / Messages bottom bar (this screen only). Tapping the
 * "Web Network" pill navigates straight to the Tools marketplace (mirrors web's
 * `navigate(AI_NETWORK)` on pill tap).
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
    onOpenVideos: () -> Unit = {},
    // Drops (experimental): null hides the bar's middle item.
    onOpenDrops: (() -> Unit)? = null,
    onOpenMessages: () -> Unit = {},
    viewModel: FeedViewModel = hiltViewModel(),
) {
    val posts by viewModel.posts.collectAsStateWithLifecycle()
    val tab by viewModel.tabState.collectAsStateWithLifecycle()
    val newPosts by viewModel.newPosts.collectAsStateWithLifecycle()
    val listState = rememberLazyListState()

    // On screen = resumed. The "N new posts" check runs now and every two
    // minutes while it stays that way; coming back from the background with
    // the feed showing also kicks off the reopen refresh (see FeedViewModel).
    LifecycleResumeEffect(viewModel) {
        viewModel.onFeedVisible()
        onPauseOrDispose { viewModel.onFeedHidden() }
    }
    // A fresh batch reads from its first post.
    LaunchedEffect(viewModel) {
        viewModel.scrollToTop.collect { listState.scrollToItem(0) }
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
        newPosts = newPosts,
        onShowNewPosts = { viewModel.showNewPosts() },
        onOpenVideos = onOpenVideos,
        onOpenDrops = onOpenDrops,
        onOpenMessages = onOpenMessages,
        listState = listState,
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
    // "N new posts" found by the check — rendered as a floating pill.
    newPosts: NewPostsPill? = null,
    onShowNewPosts: () -> Unit = {},
    // Bottom bar destinations (Home opens the drawer via onOpenDrawer).
    onOpenVideos: () -> Unit = {},
    // Drops (experimental): null hides the bar's middle item.
    onOpenDrops: (() -> Unit)? = null,
    onOpenMessages: () -> Unit = {},
    // Hoisted so a fresh batch / the pill can scroll to the top; it is saveable,
    // so the feed's scroll position also survives navigation + back.
    listState: LazyListState = rememberLazyListState(),
) {
    val colors = LokipsTheme.colors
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
        Column(Modifier.fillMaxSize().padding(bottom = SocialBarHeight)) {
            FeedTopBar(onOpenDrawer, unreadNotifications, onOpenNotifications)
            HomeTabBar(onOpenWebNetwork = onOpenWebNetwork, onOpenSearch = onOpenSearch)
            HorizontalDivider(color = colors.border)

            // The spinner also shows on its own when the app comes back to
            // the foreground (the reopen refresh), so it wears the brand blue.
            val pullState = rememberPullToRefreshState()
            PullToRefreshBox(
                isRefreshing = tab.isRefreshing,
                onRefresh = onRefresh,
                modifier = Modifier.fillMaxSize(),
                state = pullState,
                indicator = {
                    PullToRefreshDefaults.Indicator(
                        state = pullState,
                        isRefreshing = tab.isRefreshing,
                        modifier = Modifier.align(Alignment.TopCenter),
                        containerColor = colors.background,
                        color = colors.blue,
                    )
                },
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

                // Floating "N new posts" pill — tapping refreshes with those
                // posts first and returns to the top of the feed.
                if (newPosts != null) {
                    NewPostsPillView(
                        pill = newPosts,
                        onClick = {
                            onShowNewPosts()
                            scope.launch { listState.animateScrollToItem(0) }
                        },
                        modifier = Modifier.align(Alignment.TopCenter).padding(top = 10.dp),
                    )
                }
            }
        }

        // Compose FAB — sits above the bottom bar.
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 18.dp, bottom = 18.dp + SocialBarHeight)
                .size(56.dp)
                .clip(CircleShape)
                .background(colors.blue)
                .clickable { onOpenCompose() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.Add, "Compose", tint = Color.White, modifier = Modifier.size(26.dp))
        }

        SocialBottomBar(
            onHome = onOpenDrawer,
            onVideos = onOpenVideos,
            onDrops = onOpenDrops,
            onMessages = onOpenMessages,
            onSearch = onOpenSearch,
            modifier = Modifier.align(Alignment.BottomCenter),
        )
    }
}

internal val SocialBarHeight = 64.dp

enum class SocialTab { Home, Clips, Drops, Search, Messages }

/**
 * The lower nav bar (client design 2026-09-30) — only on this landing Social
 * screen, nowhere else. Home is the current screen, so it's always the
 * highlighted item, and tapping it opens the side menu rather than
 * navigating. Clips / Messages open their sections. Since 2026-10-06 it
 * also sits under the Inbox (`selected` highlights the current tab;
 * MainScaffold wires the taps there). Opinions was removed on 2026-10-22.
 *
 * Drops (experimental, 2026-10-17) sits in the middle when [onDrops] is given;
 * MainScaffold passes null unless BuildConfig.DROPS_ENABLED. Search sits after
 * it, as on iOS (Home · Clips · Drops · Search · Messages, 2026-10-27).
 */
@Composable
internal fun SocialBottomBar(
    selected: SocialTab = SocialTab.Home,
    onHome: () -> Unit,
    onVideos: () -> Unit,
    onMessages: () -> Unit,
    onSearch: () -> Unit,
    modifier: Modifier = Modifier,
    onDrops: (() -> Unit)? = null,
) {
    val colors = LokipsTheme.colors
    Column(modifier.fillMaxWidth().height(SocialBarHeight).background(colors.background)) {
        HorizontalDivider(color = colors.border)
        Row(Modifier.fillMaxWidth().weight(1f).selectableGroup(), verticalAlignment = Alignment.CenterVertically) {
            SocialBarItem(LokipsIcons.House, "Home", selected = selected == SocialTab.Home, onClick = onHome)
            SocialBarItem(LokipsIcons.CirclePlay, "Clips", selected = selected == SocialTab.Clips, onClick = onVideos)
            if (onDrops != null) SocialBarItem(LokipsIcons.Drops, "Drops", selected = selected == SocialTab.Drops, onClick = onDrops)
            SocialBarItem(LokipsIcons.Search, "Search", selected = selected == SocialTab.Search, onClick = onSearch)
            SocialBarItem(LokipsIcons.MessageCircle, "Messages", selected = selected == SocialTab.Messages, onClick = onMessages)
        }
    }
}

@Composable
private fun RowScope.SocialBarItem(icon: ImageVector, label: String, selected: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    val tint = if (selected) colors.blue else colors.ink
    Column(
        // Tab role: TalkBack reads "Search, tab, 4 of 5" and "selected" on the current one.
        modifier = Modifier.weight(1f).fillMaxHeight().selectable(selected = selected, role = Role.Tab, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(26.dp))
        Text(label, style = LokipsType.sans(12), color = tint, modifier = Modifier.padding(top = 2.dp))
    }
}

/**
 * The "N new posts" pill (Twitter-style): up arrow, up to three of the new
 * posts' authors as overlapping avatars, and the count (99+ cap).
 */
@Composable
internal fun NewPostsPillView(pill: NewPostsPill, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Row(
        modifier = modifier
            .shadow(6.dp, RoundedCornerShape(50))
            .clip(RoundedCornerShape(50))
            .background(colors.blue)
            .clickable(onClick = onClick)
            .clearAndSetSemantics {
                contentDescription = "${pill.label}. Show them"
                role = Role.Button
            }
            .padding(start = 12.dp, end = 16.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Filled.ArrowUpward, null, tint = Color.White, modifier = Modifier.size(16.dp))
        if (pill.authors.isNotEmpty()) {
            // Each face sits in a ring of the pill's blue so the overlap reads.
            Row(horizontalArrangement = Arrangement.spacedBy((-8).dp)) {
                pill.authors.take(3).forEach { author ->
                    Box(
                        Modifier.size(26.dp).clip(CircleShape).background(colors.blue),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(Modifier.size(22.dp).clip(CircleShape).background(colors.background)) {
                            UserAvatar(name = author.name.ifBlank { author.username }, imageUrl = author.avatar, size = 22.dp)
                        }
                    }
                }
            }
        }
        Text(pill.label, style = LokipsType.sans(14, FontWeight.SemiBold), color = Color.White)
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
                modifier = Modifier.size(24.dp).iconClickable { onOpenNotifications() },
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
            modifier = Modifier.align(Alignment.CenterEnd).padding(end = 12.dp).size(22.dp).iconClickable { onOpenSearch() },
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
