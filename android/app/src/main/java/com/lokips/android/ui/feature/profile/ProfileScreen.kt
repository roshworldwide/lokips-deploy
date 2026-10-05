package com.lokips.android.ui.feature.profile

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.RemoveRedEye
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material.icons.outlined.WorkOutline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.ImageViewer
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.SubscriptionBadge
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.VerifiedBadge
import com.lokips.android.ui.feature.feed.PostCardView
import com.lokips.android.ui.theme.LokipsColors
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.feature.opinions.TopicCard
import com.lokips.android.ui.feature.opinions.rememberCopyLink
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.launch

// ── Profile theme tokens ──────────────────────────────────────────────────
// One radius, one card surface and one spacing scale for every block on the
// page, so Company Information, About Us and the private gate all read as the
// same material instead of drifting
// between 12dp and 16dp corners with three different fills.

/** Every boxed section on the profile. Same 16dp card token as `lokipsCard`. */
private val CardShape = LokipsShapes.card

/** Badges and pills. */
private val PillShape = LokipsShapes.pill

/** Horizontal inset shared by the header, the tabs and every section card. */
private val ScreenPadding = 16.dp

/** Vertical rhythm between stacked sections. */
private val SectionGap = 12.dp

/**
 * Card chrome: clip + surface + hairline border, and deliberately no padding —
 * callers own their inner padding so a `clickable` can sit inside the clip and
 * ripple to the rounded edge rather than to a square.
 */
private fun Modifier.profileCard(colors: LokipsColors): Modifier =
    clip(CardShape).background(colors.surface).border(1.dp, colors.border, CardShape)

/** User profile — port of iOS `ProfileView` / web `Profile.tsx`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(
    username: String,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenFollowers: (String) -> Unit,
    onOpenFollowing: (String) -> Unit,
    onOpenProfileViews: (String) -> Unit,
    onOpenEdit: () -> Unit,
    onOpenConversation: (String) -> Unit,
    onOpenManageProjects: () -> Unit = {},
    onOpenPublishTool: () -> Unit = {},
    onCreatePost: () -> Unit = {},
    onOpenDrawer: (() -> Unit)? = null,
    onBack: (() -> Unit)? = null,
    /** Opens Settings & Privacy → Blocked accounts (the banner's red button). */
    onOpenBlockedSettings: () -> Unit = {},
    /** Opens the reels player on this post's video (feed parity). */
    onOpenVideo: (String) -> Unit = {},
    /** L.Topic slug → its thread; [onWriteLTopic] opens it with the write sheet up. */
    onOpenLTopic: (String) -> Unit = {},
    onWriteLTopic: (String) -> Unit = {},
    viewModel: ProfileViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    val copyLink = rememberCopyLink()
    val scope = rememberCoroutineScope()
    LaunchedEffect(username) { viewModel.load(username) }
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val posts by viewModel.posts.collectAsStateWithLifecycle()
    val reposts by viewModel.reposts.collectAsStateWithLifecycle()
    ProfileContent(
        username = username,
        ui = ui,
        posts = posts,
        reposts = reposts,
        currentUserId = viewModel.currentUserId,
        onOpenPost = onOpenPost,
        onOpenProfile = onOpenProfile,
        onOpenHashtag = onOpenHashtag,
        onOpenFollowers = onOpenFollowers,
        onOpenFollowing = onOpenFollowing,
        onOpenProfileViews = onOpenProfileViews,
        onOpenEdit = onOpenEdit,
        onOpenManageProjects = onOpenManageProjects,
        onOpenPublishTool = onOpenPublishTool,
        onCreatePost = onCreatePost,
        onOpenDrawer = onOpenDrawer,
        onBack = onBack,
        onFollow = viewModel::toggleFollow,
        onMessage = {
            scope.launch {
                // 403 carries the exact copy to show ("Follow @bob to send a message").
                viewModel.openConversation(onError = { toast.show(it) })?.let(onOpenConversation)
            }
        },
        onBlock = {
            // Stays on the profile: the content sections flip to the
            // "You have blocked @user" banner instantly.
            viewModel.blockUser { msg -> toast.show(msg) }
        },
        onUnblock = { viewModel.unblockUser { msg -> toast.show(msg) } },
        onOpenBlockedSettings = onOpenBlockedSettings,
        onOpenVideo = onOpenVideo,
        onOpenLTopic = onOpenLTopic,
        onWriteLTopic = onWriteLTopic,
        onShareLTopic = { copyLink(ShareLinks.opinionTopic(it)) },
        onToggleSaveLTopic = { topic -> viewModel.toggleSaveLTopic(topic) { msg -> toast.show(msg) } },
        onSelectTab = viewModel::selectTab,
        onLoadMorePosts = viewModel::loadMorePosts,
        onRetry = viewModel::retry,
        onRefresh = viewModel::refresh,
    )
}

/** Stateless profile body — Roborazzi-renderable with a mock [ProfileViewModel.UiState] + posts. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ProfileContent(
    username: String,
    ui: ProfileViewModel.UiState,
    posts: List<Post>,
    reposts: List<Post>,
    currentUserId: String?,
    onOpenPost: (String) -> Unit = {},
    onOpenProfile: (String) -> Unit = {},
    onOpenHashtag: (String) -> Unit = {},
    onOpenFollowers: (String) -> Unit = {},
    onOpenFollowing: (String) -> Unit = {},
    onOpenProfileViews: (String) -> Unit = {},
    onOpenEdit: () -> Unit = {},
    onOpenManageProjects: () -> Unit = {},
    onOpenPublishTool: () -> Unit = {},
    onCreatePost: () -> Unit = {},
    onOpenDrawer: (() -> Unit)? = null,
    onBack: (() -> Unit)? = null,
    onFollow: () -> Unit = {},
    onMessage: () -> Unit = {},
    /** Block the profile's owner (menu item; hidden on your own profile). */
    onBlock: () -> Unit = {},
    /** Undo the block (menu item shown while blocked). */
    onUnblock: () -> Unit = {},
    /** Opens Settings & Privacy → Blocked accounts. */
    onOpenBlockedSettings: () -> Unit = {},
    onOpenVideo: (String) -> Unit = {},
    onOpenLTopic: (String) -> Unit = {},
    onWriteLTopic: (String) -> Unit = {},
    onShareLTopic: (String) -> Unit = {},
    onToggleSaveLTopic: (LTopic) -> Unit = {},
    onSelectTab: (ProfileTab) -> Unit = {},
    onLoadMorePosts: () -> Unit = {},
    onRetry: () -> Unit = {},
    /** Pull-to-refresh: fetch the profile again (see [ProfileViewModel.refresh]). */
    onRefresh: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    val user = ui.user
    val isSelf = user != null && user.id == currentUserId
    val isCompany = user?.type == UserType.COMPANY
    // Private gate: viewer is neither owner nor a follower of a private account.
    // `isLocked` is the server's own verdict; isPrivate is the client-side fallback.
    val locked = (user?.isLocked == true || user?.isPrivate == true) && !isSelf && !ui.isFollowing

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text(user?.name ?: "Profile", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink, maxLines = 1) },
            navigationIcon = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    when {
                        onBack != null -> IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
                        onOpenDrawer != null -> IconButton(onClick = onOpenDrawer) { DrawerAvatar(size = 26.dp) }
                    }
                    // Total posts (reposts included), beside the back button — mirrors
                    // iOS `postCountToolbar`. Only renders once the server sends a total;
                    // showing posts-loaded-so-far would misread as the full count.
                    user?.postsCount?.let { count ->
                        Text(
                            "${CompactNumber.format(count)} posts",
                            style = LokipsType.sans(13, FontWeight.Medium),
                            color = colors.muted,
                        )
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        when {
            ui.notFound -> EmptyStateView(
                icon = Icons.Outlined.RemoveRedEye,
                title = "User not found",
                message = "The account @$username doesn't exist on Lokips.",
                modifier = Modifier.padding(top = 40.dp),
            )
            // The fetch FAILED (offline / server). Previously this fell through to
            // the spinner branch and span forever; now it's an explicit retry.
            ui.loadError != null && user == null -> EmptyStateView(
                icon = Icons.Outlined.WarningAmber,
                title = "Couldn't load this profile",
                message = ui.loadError,
                actionLabel = "Try again",
                onAction = onRetry,
                modifier = Modifier.padding(top = 40.dp),
            )
            user == null -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = colors.blue) }
            // Blocked BY this account: the backend withholds the profile, so show
            // the notice alone — no header, tabs, stats or posts.
            user.hasBlockedYou -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                Text(
                    "@${user.username} has blocked you",
                    style = LokipsType.sans(16, FontWeight.SemiBold),
                    color = colors.muted,
                    modifier = Modifier.padding(horizontal = 32.dp),
                )
            }
            else -> {
                // Tabs visible for this profile: About Us only for companies.
                val tabs = ProfileTab.entries.filter { it != ProfileTab.ABOUT || isCompany }
                // Feed-parity video autoplay: the predominant visible video
                // post plays inline (muted toggle lower-right), exactly like
                // the social feed. rememberLazyListState also restores the
                // scroll position when returning from the reels player.
                val listState = androidx.compose.foundation.lazy.rememberLazyListState()
                val videoUrlsById = androidx.compose.runtime.remember(posts, reposts) {
                    (posts + reposts)
                        .filter { it.mediaType == com.lokips.android.data.model.PostMediaType.VIDEO && it.media.isNotEmpty() }
                        .associate { it.id to it.media[0] }
                }
                val activeVideoPostId by com.lokips.android.ui.feature.feed.rememberActiveVideoPostId(listState, videoUrlsById.keys)
                val profileVideoPlayer =
                    if (videoUrlsById.isEmpty()) null
                    else com.lokips.android.ui.feature.feed.rememberFeedVideoPlayer(activeVideoPostId?.let { videoUrlsById[it] })
                // Pull down to fetch the profile again — the follow button and
                // the counts come back from the server, not from a cached guess.
                val pullState = rememberPullToRefreshState()
                PullToRefreshBox(
                    isRefreshing = ui.isRefreshing,
                    onRefresh = onRefresh,
                    modifier = Modifier.fillMaxSize(),
                    state = pullState,
                    indicator = {
                        PullToRefreshDefaults.Indicator(
                            state = pullState,
                            isRefreshing = ui.isRefreshing,
                            modifier = Modifier.align(Alignment.TopCenter),
                            containerColor = colors.background,
                            color = colors.blue,
                        )
                    },
                ) {
                LazyColumn(
                    state = listState,
                    modifier = Modifier.fillMaxSize(),
                    // MainActivity draws edge-to-edge, so the gesture/navigation bar
                    // overlaps the list. Reserving it as CONTENT padding (rather than
                    // padding the list itself) means the last post's like/reply/repost/
                    // share row can always be scrolled clear of the system bars — even
                    // when there's a single post and the list barely overflows.
                    contentPadding = WindowInsets.navigationBars
                        .only(WindowInsetsSides.Bottom)
                        .asPaddingValues(),
                ) {
                    item { ProfileHeader(user, ui.isFollowing, ui.followersCount, ui.followPending, isSelf, onOpenFollowers, onOpenFollowing, onOpenProfileViews, onOpenEdit, onFollow = onFollow, onMessage = onMessage, onBlock = onBlock, onUnblock = onUnblock, blockedByMe = user.blockedByMe, followRequested = ui.followRequested) }
                    item { ProfileTabBar(ui.tab, tabs, onSelectTab) }

                    if (!isSelf && user.blockedByMe) {
                        // Every content section collapses to this banner while
                        // blocked. Red Unblock → Settings & Privacy → Blocked.
                        item {
                            Column(
                                Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 48.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text(
                                    "You have blocked @${user.username}",
                                    style = LokipsType.sans(17, FontWeight.Bold),
                                    color = colors.ink,
                                )
                                Text(
                                    "Their posts, tools, L.Topics and reposts are hidden while they're blocked.",
                                    style = LokipsType.sans(13),
                                    color = colors.muted,
                                    textAlign = TextAlign.Center,
                                )
                                Text(
                                    "Unblock",
                                    style = LokipsType.sans(14, FontWeight.Bold),
                                    color = colors.error,
                                    modifier = Modifier
                                        .padding(top = 6.dp)
                                        // clip BEFORE border+clickable so the ripple
                                        // is capsule-shaped, not a square behind it.
                                        .clip(PillShape)
                                        .border(1.dp, colors.error, PillShape)
                                        .clickable { onOpenBlockedSettings() }
                                        .padding(horizontal = 22.dp, vertical = 9.dp),
                                )
                            }
                        }
                    } else
                    when (ui.tab) {
                        ProfileTab.POSTS -> {
                            if (locked) {
                                item { PrivateAccountGate(user.username, modifier = Modifier.padding(16.dp)) }
                            } else if (posts.isEmpty()) {
                                item {
                                    EmptyStateView(
                                        Icons.Outlined.MailOutline, "No posts yet.",
                                        actionLabel = if (isSelf) "Create your first post" else null,
                                        onAction = if (isSelf) onCreatePost else null,
                                        modifier = Modifier.padding(top = 24.dp),
                                    )
                                }
                            } else {
                                // One pinned post per profile (users.pinned_post_id): lift it
                                // to the top and mark it with the 📌 badge.
                                val pinnedId = user.pinnedPostId
                                val ordered = if (pinnedId == null) posts else
                                    posts.filter { it.id == pinnedId } + posts.filter { it.id != pinnedId }
                                items(ordered, key = { it.id }) { post ->
                                    PostCardView(
                                        post,
                                        onOpenDetail = { onOpenPost(it.id) },
                                        onOpenProfile = onOpenProfile,
                                        onOpenHashtag = onOpenHashtag,
                                        showPinBadge = post.id == pinnedId,
                                        onOpenVideo = { onOpenVideo(it.id) },
                                        inlineVideoPlayer = if (post.id == activeVideoPostId) profileVideoPlayer else null,
                                    )
                                    if (post.id == posts.lastOrNull()?.id) LaunchedEffect(post.id) { onLoadMorePosts() }
                                }
                            }
                        }
                        ProfileTab.PROJECTS -> projectsTab(ui.projects, isSelf, ui.isFollowing, user.username, onOpenManageProjects, onOpenPublishTool, onFollow = onFollow)
                        ProfileTab.REPOSTS -> {
                            if (reposts.isEmpty()) {
                                item { EmptyStateView(Icons.Outlined.MailOutline, "No reposts yet.", message = "Posts they reposted will show up here.", modifier = Modifier.padding(top = 32.dp)) }
                            } else {
                                items(reposts, key = { it.id }) { post ->
                                    PostCardView(
                                        post,
                                        onOpenDetail = { onOpenPost(it.id) },
                                        onOpenProfile = onOpenProfile,
                                        onOpenHashtag = onOpenHashtag,
                                        onOpenVideo = { onOpenVideo(it.id) },
                                        inlineVideoPlayer = if (post.id == activeVideoPostId) profileVideoPlayer else null,
                                    )
                                }
                            }
                        }
                        ProfileTab.LTOPICS -> {
                            if (ui.ltopics.isEmpty()) {
                                item { EmptyStateView(Icons.Outlined.ChatBubbleOutline, "No L.Topics yet.", message = "L.Topics they start will show up here.", modifier = Modifier.padding(top = 32.dp)) }
                            } else {
                                items(ui.ltopics, key = { it.id }) { topic ->
                                    // Same card as the Opinions home, by design.
                                    TopicCard(
                                        topic = topic,
                                        onOpen = { onOpenLTopic(topic.slug) },
                                        onWrite = { onWriteLTopic(topic.slug) },
                                        onShare = { onShareLTopic(topic.slug) },
                                        onToggleSave = { onToggleSaveLTopic(topic) },
                                        onOpenCreator = onOpenProfile,
                                    )
                                }
                            }
                        }
                        ProfileTab.ABOUT -> {
                            item { AboutUsSection(user) }
                        }
                    }
                }
                }
            }
        }
    }
}

// ── Projects tab (Web Network / Offline sub-tabs) ──
@OptIn(ExperimentalMaterial3Api::class)
private fun androidx.compose.foundation.lazy.LazyListScope.projectsTab(
    projects: List<Tool>,
    isSelf: Boolean,
    isFollowing: Boolean,
    username: String,
    onOpenManageProjects: () -> Unit,
    onOpenPublishTool: () -> Unit,
    onFollow: () -> Unit,
) {
    item {
        var sub by remember { mutableStateOf(ProjectsSub.LIVE) }
        val live = projects.filter { it.isPublished }
        val offline = projects.filter { !it.isPublished }
        val colors = LokipsTheme.colors
        Column(Modifier.fillMaxWidth().padding(ScreenPadding), verticalArrangement = Arrangement.spacedBy(SectionGap)) {
            if (isSelf) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    Pill("Manage Projects", filled = true, onClick = onOpenManageProjects)
                }
            }
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                SegmentedButton(selected = sub == ProjectsSub.LIVE, onClick = { sub = ProjectsSub.LIVE }, shape = SegmentedButtonDefaults.itemShape(0, 2)) { Text("Web Network (${live.size})") }
                SegmentedButton(selected = sub == ProjectsSub.OFFLINE, onClick = { sub = ProjectsSub.OFFLINE }, shape = SegmentedButtonDefaults.itemShape(1, 2)) { Text("Offline (${offline.size})") }
            }
            when (sub) {
                ProjectsSub.LIVE -> {
                    if (live.isEmpty()) {
                        EmptyStateView(
                            Icons.Outlined.WorkOutline, "No live tools on Web Network yet.",
                            actionLabel = if (isSelf) "Publish your first tool" else null,
                            onAction = if (isSelf) onOpenPublishTool else null,
                        )
                    } else {
                        live.forEach { tool -> ProjectRow(tool) }
                    }
                }
                ProjectsSub.OFFLINE -> {
                    if (!isSelf && !isFollowing) {
                        // Offline projects are private — followers/owner only.
                        Column(Modifier.fillMaxWidth().padding(vertical = 24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(Icons.Filled.Lock, null, tint = colors.muted, modifier = Modifier.size(40.dp))
                            Text("Projects are private", style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
                            Text("Follow @$username to see their projects and request collaboration", style = LokipsType.sans(14), color = colors.muted)
                            Pill("Follow", filled = true, onClick = onFollow)
                        }
                    } else if (offline.isEmpty()) {
                        EmptyStateView(
                            Icons.Filled.Lock, "No offline projects yet.",
                            actionLabel = if (isSelf) "Create your first private project" else null,
                            onAction = if (isSelf) onOpenPublishTool else null,
                        )
                    } else {
                        offline.forEach { tool -> ProjectRow(tool) }
                    }
                }
            }
        }
    }
}

private enum class ProjectsSub { LIVE, OFFLINE }

@Composable
private fun ProjectRow(tool: Tool) {
    RowItem(title = tool.name, subtitle = tool.category, avatarName = tool.name, avatarUrl = tool.image) {}
}

// ── About Us tab (company) ──
@Composable
private fun AboutUsSection(user: User) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth().padding(ScreenPadding)) {
        Column(Modifier.fillMaxWidth().profileCard(colors).padding(20.dp), verticalArrangement = Arrangement.spacedBy(SectionGap)) {
            Text("About Us", style = LokipsType.sans(20, FontWeight.SemiBold), color = colors.ink)
            val text = user.description?.takeIf { it.isNotBlank() } ?: user.bio.takeIf { it.isNotBlank() } ?: "No description available."
            Text(text, style = LokipsType.sans(15), color = colors.ink)
        }
    }
}

@Composable
private fun PrivateAccountGate(username: String, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier.fillMaxWidth().profileCard(colors).padding(vertical = 40.dp, horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Filled.Lock, null, tint = colors.muted, modifier = Modifier.size(44.dp))
        Text("This account is private", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
        Text("Follow @$username to see their posts.", style = LokipsType.sans(14), color = colors.muted)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ProfileHeader(
    user: User,
    isFollowing: Boolean,
    followersCount: Int,
    followPending: Boolean,
    isSelf: Boolean,
    onOpenFollowers: (String) -> Unit,
    onOpenFollowing: (String) -> Unit,
    onOpenProfileViews: (String) -> Unit,
    onOpenEdit: () -> Unit,
    onFollow: () -> Unit,
    onMessage: () -> Unit,
    /** Block this user (not shown on your own profile). */
    onBlock: () -> Unit = {},
    onUnblock: () -> Unit = {},
    /** True when the viewer has blocked this profile → menu shows Unblock. */
    blockedByMe: Boolean = false,
    /** A follow request to this private account is waiting → "Requested". */
    followRequested: Boolean = false,
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    Column {
        // Banner + overlapping avatar
        Box(Modifier.fillMaxWidth().height(140.dp)) {
            if (!user.banner.isNullOrBlank()) {
                AsyncImage(user.banner, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            } else {
                Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(colors.blue.copy(alpha = 0.18f), colors.blue.copy(alpha = 0.05f)))))
            }
            Box(Modifier.align(Alignment.BottomStart).offset(x = 16.dp, y = 40.dp)) {
                // Tap the photo to see it large, as instagram.com does — only
                // when there IS a photo; the initial-letter fallback stays inert.
                val avatarUrl = user.avatar?.takeIf { it.isNotBlank() }
                var viewingAvatar by remember { mutableStateOf(false) }
                Box(
                    Modifier.clip(CircleShape).border(4.dp, colors.background, CircleShape)
                        .clickable(enabled = avatarUrl != null, onClickLabel = "View profile photo") { viewingAvatar = true },
                ) {
                    UserAvatar(user.name, user.avatar, size = 80.dp)
                }
                if (viewingAvatar && avatarUrl != null) {
                    ImageViewer(imageUrl = avatarUrl, onDismiss = { viewingAvatar = false }, circular = true)
                }
            }
        }

        // Action row (right-aligned)
        Row(Modifier.fillMaxWidth().padding(horizontal = ScreenPadding, vertical = SectionGap), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
            Spacer(Modifier.weight(1f))
            if (isSelf) {
                Pill("Edit Profile", filled = false, onClick = onOpenEdit)
            } else {
                Icon(Icons.Outlined.MailOutline, "Message", tint = colors.ink, modifier = Modifier.size(38.dp).clip(CircleShape).border(1.dp, colors.border, CircleShape).clickable { onMessage() }.padding(9.dp))
                Spacer(Modifier.size(8.dp))
                // "Requested" is outlined like "Following" — it isn't an
                // invitation to tap Follow again — and tapping it withdraws.
                Pill(
                    when {
                        isFollowing -> "Following"
                        followRequested -> "Requested"
                        else -> "Follow"
                    },
                    filled = !isFollowing && !followRequested,
                    enabled = !followPending,
                    onClick = onFollow,
                )
            }
            Spacer(Modifier.size(8.dp))
            var showMenu by remember { mutableStateOf(false) }
            Box {
                Icon(Icons.Filled.MoreHoriz, "More options", tint = colors.ink, modifier = Modifier.size(38.dp).clip(CircleShape).border(1.dp, colors.border, CircleShape).clickable { showMenu = true }.padding(9.dp))
                DropdownMenu(expanded = showMenu, onDismissRequest = { showMenu = false }) {
                    DropdownMenuItem(
                        text = { Text("Share Profile") },
                        onClick = {
                            showMenu = false
                            // "Join me on Lokips" + profile link only (client spec 2026-08-14).
                            ShareLinks.send(context, ShareLinks.profileMessage(user.username), "Share Profile")
                        },
                    )
                    // "Professional Details" used to sit here, pushing a screen of
                    // its own. Those sections now live inside Edit Profile
                    // (2026-08-16), so the menu is just Share + Block again.

                    // Block ↔ Unblock — only on someone else's profile. The
                    // label follows the LIVE state so a blocked user can always
                    // be unblocked from the same menu, instantly.
                    if (!isSelf) {
                        DropdownMenuItem(
                            text = { Text(if (blockedByMe) "Unblock @${user.username}" else "Block @${user.username}", color = colors.error) },
                            onClick = {
                                showMenu = false
                                if (blockedByMe) onUnblock() else onBlock()
                            },
                        )
                    }
                }
            }
        }

        Column(Modifier.padding(horizontal = ScreenPadding, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(user.name, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)
                if (user.type == UserType.COMPANY) {
                    Text("Organization", style = LokipsType.sans(10, FontWeight.Bold), color = colors.muted, modifier = Modifier.clip(PillShape).background(colors.hover).padding(horizontal = 8.dp, vertical = 3.dp))
                }
                SubscriptionBadge(user.subscriptionTier, size = 24.dp)
                if (user.isVerified) {
                    VerifiedBadge(user.type, size = 18.dp)
                } else if (isSelf) {
                    // Reads "Verify" (web parity) rather than "Coming Soon" — the
                    // pill names the action, and the dialog is what explains that
                    // it isn't live yet. Blue outline marks it as the one tappable
                    // thing in this row; verification never hits the backend.
                    var showVerifyComingSoon by remember { mutableStateOf(false) }
                    Text(
                        "Verify",
                        style = LokipsType.sans(12, FontWeight.SemiBold),
                        color = colors.blue,
                        modifier = Modifier
                            .clip(PillShape)
                            .border(1.dp, colors.blue, PillShape)
                            .clickable { showVerifyComingSoon = true }
                            .padding(horizontal = 12.dp, vertical = 4.dp),
                    )
                    if (showVerifyComingSoon) {
                        AlertDialog(
                            onDismissRequest = { showVerifyComingSoon = false },
                            title = { Text("Verification is coming soon", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
                            text = {
                                Text(
                                    "We're still building the verified badge, so there's nothing to apply for just yet. " +
                                        "Keep your profile and professional details up to date — we'll let you know here the moment it opens up.",
                                    style = LokipsType.sans(15),
                                    color = colors.muted,
                                )
                            },
                            confirmButton = {
                                TextButton(onClick = { showVerifyComingSoon = false }) { Text("Got it", color = colors.blue) }
                            },
                            containerColor = colors.surface,
                        )
                    }
                }
            }
            Text("@${user.username}", style = LokipsType.sans(15), color = colors.muted)

            if (user.type == UserType.COMPANY && !user.tagline.isNullOrEmpty()) {
                Text(user.tagline!!, style = LokipsType.sans(16, FontWeight.Medium), color = colors.ink, modifier = Modifier.padding(top = 6.dp))
            }
            if (user.bio.isNotEmpty()) {
                Text(user.bio, style = LokipsType.sans(15), color = colors.ink, modifier = Modifier.padding(top = 8.dp))
            }

            if (user.type == UserType.COMPANY) {
                CompanyInformation(user)
            }

            // Outline icons instead of emoji: emoji render at whatever size and
            // hue the system font picks, which broke the muted grey of this row.
            // Tinted vectors sit on the theme's `muted` token in both schemes.
            FlowRow(
                modifier = Modifier.padding(top = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                user.currentRole?.takeIf { it.isNotEmpty() }?.let {
                    MetaItem(Icons.Outlined.WorkOutline, it + (user.professionalCompany?.let { c -> " at $c" } ?: ""))
                }
                user.location?.takeIf { it.isNotEmpty() }?.let { MetaItem(Icons.Outlined.LocationOn, it) }
                user.website?.takeIf { it.isNotEmpty() }?.let {
                    MetaItem(
                        Icons.Outlined.Link,
                        it.removePrefix("https://").removePrefix("http://"),
                        tint = colors.blue,
                    )
                }
                Text(
                    "Joined ${RelativeTime.monthYear(user.createdAt)}",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(20.dp), modifier = Modifier.padding(top = SectionGap)) {
                CountStat(followersCount, "Followers") { onOpenFollowers(user.username) }
                CountStat(user.following, "Following") { onOpenFollowing(user.username) }
            }

        }
    }
}

@Composable
private fun CompanyInformation(user: User) {
    val colors = LokipsTheme.colors
    val rows = buildList {
        user.industry?.takeIf { it.isNotBlank() }?.let { add("Industry" to it) }
        user.companySize?.takeIf { it.isNotBlank() }?.let { add("Company Size" to it) }
        listOfNotNull(user.city?.takeIf { it.isNotBlank() }, user.country?.takeIf { it.isNotBlank() })
            .takeIf { it.isNotEmpty() }?.let { add("Location" to it.joinToString(", ")) }
        user.phone?.takeIf { it.isNotBlank() }?.let { add("Phone" to it) }
    }
    if (rows.isEmpty()) return
    Column(
        Modifier.fillMaxWidth().padding(top = SectionGap).profileCard(colors).padding(ScreenPadding),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text("COMPANY INFORMATION", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
        rows.forEach { (label, value) ->
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("$label:", style = LokipsType.sans(14), color = colors.muted)
                Text(value, style = LokipsType.sans(14, FontWeight.Medium), color = colors.ink)
            }
        }
    }
}

@Composable
private fun meta(text: String) {
    Text(text, style = LokipsType.sans(14), color = LokipsTheme.colors.muted)
}

/** Icon + label pair for the header's role / location / link / joined row. */
@Composable
private fun MetaItem(icon: ImageVector, text: String, tint: Color = LokipsTheme.colors.muted) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(15.dp))
        Text(text, style = LokipsType.sans(14), color = tint, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun CountStat(count: Int, label: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        // Clip before clickable so the ripple follows the rounded hit area
        // instead of flashing a hard rectangle over the bio above it.
        modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { onClick() }.padding(vertical = 2.dp),
    ) {
        Text("$count", style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
        Text(label, style = LokipsType.sans(14), color = colors.muted)
    }
}

@Composable
private fun Pill(text: String, filled: Boolean, enabled: Boolean = true, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    // Disabled pills previously looked identical to enabled ones — an in-flight
    // Follow tap gave no feedback. `blueDisabled` is the token for exactly this.
    val fill = when {
        !filled -> Color.Transparent
        enabled -> colors.blue
        else -> colors.blueDisabled
    }
    Text(
        text, style = LokipsType.sans(14, FontWeight.Bold),
        color = when {
            filled -> colors.onBrand
            enabled -> colors.ink
            else -> colors.muted
        },
        modifier = Modifier
            .clip(PillShape)
            .background(fill)
            .border(1.dp, if (filled) Color.Transparent else colors.border, PillShape)
            .clickable(enabled = enabled) { onClick() }
            .padding(horizontal = 20.dp, vertical = 9.dp),
    )
}

@Composable
private fun ProfileTabBar(selected: ProfileTab, tabs: List<ProfileTab>, onSelect: (ProfileTab) -> Unit) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth().padding(top = SectionGap)) {
        Row(Modifier.fillMaxWidth()) {
            tabs.forEach { tab ->
                val isSel = tab == selected
                val label = when (tab) {
                    ProfileTab.POSTS -> "Posts"
                    ProfileTab.PROJECTS -> "Projects"
                    ProfileTab.REPOSTS -> "Reposts"
                    ProfileTab.LTOPICS -> "L.Topics"
                    ProfileTab.ABOUT -> "About Us"
                }
                Column(
                    modifier = Modifier.weight(1f).clickable { onSelect(tab) }.padding(top = 6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    // IntrinsicSize.Max collapses this inner column to the label's
                    // own width, so the underline hugs the word instead of running
                    // the full width of the cell.
                    Column(
                        modifier = Modifier.width(IntrinsicSize.Max),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(
                            label,
                            style = LokipsType.sans(14, if (isSel) FontWeight.Bold else FontWeight.Medium),
                            color = if (isSel) colors.ink else colors.muted,
                            maxLines = 1,
                        )
                        Spacer(Modifier.height(8.dp))
                        Box(Modifier.fillMaxWidth().height(3.dp).clip(PillShape).background(if (isSel) colors.blue else Color.Transparent))
                    }
                }
            }
        }
        // Grounds the tab strip against the feed below it — without this the
        // underline floated over the first post card with nothing to sit on.
        HorizontalDivider(color = colors.border)
    }
}

@Composable
private fun RowItem(title: String, subtitle: String?, avatarName: String?, avatarUrl: String?, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Row(Modifier.fillMaxWidth().clickable { onClick() }.padding(horizontal = ScreenPadding, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (avatarName != null) UserAvatar(avatarName, avatarUrl, size = 40.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (!subtitle.isNullOrEmpty()) Text(subtitle, style = LokipsType.sans(13), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = colors.muted, modifier = Modifier.size(18.dp))
        }
        // Inset to the text column (16 + 40 + 12), matching `UserRow` in
        // ProfileComponents so list dividers line up across the feature.
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 68.dp))
    }
}
