package com.lokips.android.ui.feature.profile

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.LocationOn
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
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.FeatureFlags
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.data.model.DropRingState
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.ImageViewer
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.feature.drops.DropsPalette
import com.lokips.android.ui.feature.drops.DropsTracking
import com.lokips.android.ui.feature.drops.RingGap
import com.lokips.android.ui.feature.drops.RingWidth
import com.lokips.android.ui.feature.feed.PostCardView
import com.lokips.android.ui.theme.LokipsColors
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.feature.search.cssText
import com.lokips.android.ui.feature.search.hairline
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
    /**
     * Item 3, A3: open this user's drops from the avatar's ring. Null when the
     * build has Drops off, which also hides the ring.
     */
    onOpenUserDrops: ((String) -> Unit)? = null,
    viewModel: ProfileViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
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
        onOpenUserDrops = onOpenUserDrops,
        onSelectTab = viewModel::selectTab,
        onLoadMorePosts = viewModel::loadMorePosts,
        onRetry = viewModel::retry,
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
    /** Item 3, A3: open this user's drops from the avatar's ring. */
    onOpenUserDrops: ((String) -> Unit)? = null,
    onSelectTab: (ProfileTab) -> Unit = {},
    onLoadMorePosts: () -> Unit = {},
    onRetry: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    val user = ui.user
    val isSelf = user != null && user.id == currentUserId
    val isCompany = user?.type == UserType.COMPANY
    // Private gate: viewer is neither owner nor a follower of a private account.
    // `isLocked` is the server's own verdict; isPrivate is the client-side fallback.
    val locked = (user?.isLocked == true || user?.isPrivate == true) && !isSelf && !ui.isFollowing

    Column(Modifier.fillMaxSize().background(colors.background)) {
        // X-style solid header (web Profile.tsx): back, then the name over "N posts".
        TopAppBar(
            title = {
                Column {
                    NameWithBadges(
                        user?.name ?: "Profile", user?.isVerified == true,
                        user?.subscriptionTier ?: com.lokips.android.data.model.SubscriptionTier.FREE,
                        style = cssText(20, 24f, FontWeight.Bold),
                        color = colors.ink,
                    )
                    if (user != null && !user.hasBlockedYou) {
                        postCountLabel(user.postsCount, posts.size, ui.postsHasMore)?.let {
                            Text(it, style = cssText(13, 16f), color = colors.muted, maxLines = 1)
                        }
                    }
                }
            },
            navigationIcon = {
                when {
                    onBack != null -> IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
                    onOpenDrawer != null -> IconButton(onClick = onOpenDrawer) { DrawerAvatar(size = 26.dp) }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = colors.background,
                scrolledContainerColor = colors.background,
            ),
        )
        HorizontalDivider(color = colors.hairline)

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
                    item { ProfileHeader(user, ui.isFollowing, ui.followersCount, ui.followPending, isSelf, onOpenFollowers, onOpenFollowing, onOpenProfileViews, onOpenEdit, onFollow = onFollow, onMessage = onMessage, onBlock = onBlock, onUnblock = onUnblock, blockedByMe = user.blockedByMe, onOpenUserDrops = onOpenUserDrops) }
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
                                    "Their posts, tools and reposts are hidden while they're blocked.",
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
                                        modifier = Modifier.padding(start = ScreenPadding, top = 24.dp, end = ScreenPadding),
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
                                item { EmptyStateView(Icons.Outlined.MailOutline, "No reposts yet.", message = "Posts they reposted will show up here.", modifier = Modifier.padding(start = ScreenPadding, top = 32.dp, end = ScreenPadding)) }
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
                        ProfileTab.ABOUT -> {
                            item { AboutUsSection(user) }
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
    /** Item 3, A3: open this user's drops from the avatar's ring. */
    onOpenUserDrops: ((String) -> Unit)? = null,
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    Column {
        // Banner at web/X's 3:1.
        Box(Modifier.fillMaxWidth().aspectRatio(3f)) {
            if (!user.banner.isNullOrBlank()) {
                AsyncImage(user.banner, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            } else {
                Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(colors.blue.copy(alpha = 0.18f), colors.blue.copy(alpha = 0.05f)))))
            }
        }

        // Avatar (start) + actions (end). The avatar is lifted half its height
        // over the banner and reports only its lower half to the layout, so the
        // name block below starts under it with no dead space.
        Row(Modifier.fillMaxWidth().padding(horizontal = ScreenPadding)) {
            // Tap the photo to see it large, as instagram.com does — only
            // when there IS a photo; the initial-letter fallback stays inert.
            val avatarUrl = (user.avatarFullUrl ?: user.avatar)?.takeIf { it.isNotBlank() }
            var viewingAvatar by remember { mutableStateOf(false) }
            var avatarSheet by remember { mutableStateOf(false) }
            // profile_photo_viewed (item 3, D2): the picture opened, from the sheet's "View profile picture" or a direct tap.
            LaunchedEffect(viewingAvatar) {
                if (viewingAvatar) DropsTracking.profilePhotoViewed(user.id, isSelf)
            }
            // Item 3, A3: the ring shows only on this large avatar, only when
            // the viewer may see a live drop, and only behind its flag. The
            // server computes `dropsRing` per viewer, so private accounts and
            // blocks are already accounted for.
            val ringOn = remember { FeatureFlags.isOn(context, FeatureFlags.Flag.PROFILE_DROP_RING_V1) }
            val ring = if (ringOn && onOpenUserDrops != null) user.dropRing else DropRingState.NONE
            val openDrops = { onOpenUserDrops?.invoke(user.id); Unit }
            Box(
                Modifier
                    .layout { measurable, constraints ->
                        val p = measurable.measure(constraints)
                        val lift = p.height / 2
                        layout(p.width, p.height - lift) { p.place(0, -lift) }
                    }
                    .clip(CircleShape).border(4.dp, colors.background, CircleShape)
                    .clickable(
                        // With a ring there is always something to do; without
                        // one, only a real photo is worth a tap, as before.
                        enabled = ring != DropRingState.NONE || avatarUrl != null,
                        onClickLabel = when {
                            ring == DropRingState.NONE -> "View profile photo"
                            avatarUrl == null -> "View drop"
                            else -> "Profile photo options"
                        },
                    ) {
                        when {
                            ring == DropRingState.NONE -> viewingAvatar = true
                            // Nothing to show but the drop, so skip the sheet (A3).
                            avatarUrl == null -> openDrops()
                            else -> avatarSheet = true
                        }
                    }
                    .semantics {
                        if (ring != DropRingState.NONE) {
                            contentDescription = "${user.name}'s profile picture. " +
                                if (ring == DropRingState.UNSEEN) "Has a new drop." else "Has a drop."
                        }
                    },
            ) {
                if (ring == DropRingState.NONE) {
                    UserAvatar(user.name, user.avatar, size = 80.dp)
                } else {
                    // The outer 80 dp is unchanged, so the header does not move
                    // (A3). The photo gives up 11 dp of diameter instead: the
                    // 2.5 dp ring plus the 3 dp gap on each side, the same
                    // numbers as the Drops tray.
                    Box(
                        Modifier
                            .size(80.dp)
                            .border(
                                RingWidth,
                                if (ring == DropRingState.UNSEEN) DropsPalette.Blue else DropsPalette.Silver,
                                CircleShape,
                            )
                            .padding(RingWidth + RingGap)
                            .clip(CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        UserAvatar(user.name, user.avatar, size = 80.dp - (RingWidth + RingGap) * 2)
                    }
                }
            }
            if (viewingAvatar && avatarUrl != null) {
                ImageViewer(imageUrl = avatarUrl, onDismiss = { viewingAvatar = false })
            }
            if (avatarSheet) {
                ProfileAvatarSheet(
                    isSelf = isSelf,
                    onViewDrop = {
                        avatarSheet = false
                        openDrops()
                    },
                    onViewPhoto = {
                        avatarSheet = false
                        viewingAvatar = true
                    },
                    // A3: nothing that works today is lost — on your own profile
                    // the photo is changed from Edit Profile, so that is the
                    // third row rather than a new flow.
                    onChangePhoto = if (isSelf) {
                        {
                            avatarSheet = false
                            onOpenEdit()
                        }
                    } else {
                        null
                    },
                    onDismiss = { avatarSheet = false },
                )
            }

            Spacer(Modifier.weight(1f))
            Row(Modifier.padding(top = SectionGap), verticalAlignment = Alignment.CenterVertically) {
                if (isSelf) {
                    Pill("Edit Profile", filled = false, onClick = onOpenEdit)
                } else {
                    Icon(Icons.Outlined.MailOutline, "Message", tint = colors.ink, modifier = Modifier.size(38.dp).clip(CircleShape).border(1.dp, colors.border, CircleShape).clickable { onMessage() }.padding(9.dp))
                    Spacer(Modifier.size(8.dp))
                    Pill(if (isFollowing) "Following" else "Follow", filled = !isFollowing, enabled = !followPending, onClick = onFollow)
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
        }

        // Name block → bio → company info → meta → counts, 12dp apart (web space-y-3).
        Column(
            Modifier.padding(start = ScreenPadding, end = ScreenPadding, top = 8.dp, bottom = SectionGap),
            verticalArrangement = Arrangement.spacedBy(SectionGap),
        ) {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    // name → seal → crown (handoff 27 Oct 2026); fill = false: a long
                    // name truncates instead of pushing the badges off.
                    NameWithBadges(
                        user.name, user.isVerified, user.subscriptionTier,
                        style = cssText(20, 24f, FontWeight.ExtraBold),
                        color = colors.ink,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (user.type == UserType.COMPANY) {
                        Text("Organization", style = LokipsType.sans(10, FontWeight.Bold), color = colors.muted, modifier = Modifier.clip(PillShape).background(colors.hover).padding(horizontal = 8.dp, vertical = 3.dp))
                    }
                    if (!user.isVerified && isSelf) {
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
                Text("@${user.username}", style = cssText(15, 20f), color = colors.muted)
                if (user.type == UserType.COMPANY && !user.tagline.isNullOrEmpty()) {
                    Text(user.tagline!!, style = LokipsType.sans(16, FontWeight.Medium), color = colors.ink, modifier = Modifier.padding(top = 8.dp))
                }
            }

            if (user.bio.isNotEmpty()) {
                Text(user.bio, style = cssText(15, 20f), color = colors.ink)
            }

            if (user.type == UserType.COMPANY) {
                CompanyInformation(user)
            }

            // Outline icons instead of emoji: emoji render at whatever size and
            // hue the system font picks, which broke the muted grey of this row.
            // Tinted vectors sit on the theme's `muted` token in both schemes.
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(16.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                user.location?.takeIf { it.isNotEmpty() }?.let { MetaItem(Icons.Outlined.LocationOn, it) }
                user.currentRole?.takeIf { it.isNotEmpty() }?.let {
                    MetaItem(Icons.Outlined.WorkOutline, it + (user.professionalCompany?.let { c -> " at $c" } ?: ""))
                }
                user.website?.takeIf { it.isNotEmpty() }?.let {
                    MetaItem(
                        Icons.Outlined.Link,
                        it.removePrefix("https://").removePrefix("http://"),
                        tint = colors.blue,
                    )
                }
                MetaItem(Icons.Outlined.CalendarMonth, "Joined ${RelativeTime.monthYear(user.createdAt)}")
            }

            Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                CountStat(followersCount, "Followers") { onOpenFollowers(user.username) }
                CountStat(user.following, "Following") { onOpenFollowing(user.username) }
            }
        }
    }
}

/**
 * Header subtitle: "1 post", "12 posts", "20+ posts". The server total wins
 * (reposts included, iOS `postCountToolbar`); without one, the loaded count
 * with "+" while more pages exist (web Profile.tsx). Null while still unknown.
 */
internal fun postCountLabel(total: Int?, loaded: Int, hasMore: Boolean): String? {
    if (total == null && loaded == 0 && hasMore) return null
    val n = total ?: loaded
    val plus = total == null && hasMore
    return "${CompactNumber.format(n)}${if (plus) "+" else ""} ${if (n == 1 && !plus) "post" else "posts"}"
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
        Modifier.fillMaxWidth().profileCard(colors).padding(ScreenPadding),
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

/** Icon + label pair for the header's location / role / link / joined row. */
@Composable
private fun MetaItem(icon: ImageVector, text: String, tint: Color = LokipsTheme.colors.muted) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(16.dp))
        Text(text, style = cssText(15, 20f), color = tint, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun CountStat(count: Int, label: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        // Clip before clickable so the ripple follows the rounded hit area
        // instead of flashing a hard rectangle over the bio above it.
        modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { onClick() }.padding(vertical = 2.dp),
    ) {
        Text(CompactNumber.format(count), style = cssText(15, 20f, FontWeight.Bold), color = colors.ink)
        Text(label, style = cssText(15, 20f), color = colors.muted)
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
    Column(Modifier.fillMaxWidth()) {
        TabStrip {
            tabs.forEach { tab ->
                val isSel = tab == selected
                val label = when (tab) {
                    ProfileTab.POSTS -> "Posts"
                    ProfileTab.PROJECTS -> "Projects"
                    ProfileTab.REPOSTS -> "Reposts"
                    ProfileTab.ABOUT -> "About Us"
                }
                // Text-only cell (web: 15px, py-3.5 px-4); the active one gets a
                // 3dp blue bar across the whole cell.
                Column(Modifier.clickable { onSelect(tab) }, horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        label,
                        style = cssText(15, 20f, if (isSel) FontWeight.Bold else FontWeight.Medium),
                        color = if (isSel) colors.ink else colors.muted,
                        maxLines = 1,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                    )
                    Box(Modifier.fillMaxWidth().height(3.dp).background(if (isSel) colors.blue else Color.Transparent))
                }
            }
        }
        // Grounds the tab strip against the feed below it — without this the
        // underline floated over the first post card with nothing to sit on.
        HorizontalDivider(color = colors.hairline)
    }
}

/**
 * Lays tab cells out at equal widths (web `flex-1`) while each label fits its
 * share. Otherwise every cell takes its natural width plus an even split of
 * any slack, and once even that overflows (a company's five tabs on a narrow
 * phone) the strip scrolls.
 */
@Composable
private fun TabStrip(content: @Composable () -> Unit) {
    // fillMaxWidth before horizontalScroll: minWidth stays the viewport, maxWidth goes unbounded.
    Layout(content, Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())) { measurables, constraints ->
        val viewport = constraints.minWidth
        val n = measurables.size
        val natural = measurables.map { it.maxIntrinsicWidth(Constraints.Infinity) }
        val widths = if (natural.all { it * n <= viewport }) {
            MutableList(n) { viewport / n }
        } else {
            val extra = (viewport - natural.sum()).coerceAtLeast(0) / n
            natural.map { it + extra }.toMutableList()
        }
        // Integer division leaves a few px; the last cell takes them so the strip ends flush.
        widths[n - 1] += (viewport - widths.sum()).coerceAtLeast(0)
        val placeables = measurables.mapIndexed { i, m -> m.measure(Constraints.fixedWidth(widths[i])) }
        layout(widths.sum(), placeables.maxOf { it.height }) {
            var x = 0
            placeables.forEach { it.place(x, 0); x += it.width }
        }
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
