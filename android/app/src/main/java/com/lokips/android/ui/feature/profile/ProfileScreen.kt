package com.lokips.android.ui.feature.profile

import android.content.Intent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.RemoveRedEye
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material.icons.outlined.WorkOutline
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.data.model.Job
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.SubscriptionBadge
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.VerifiedBadge
import com.lokips.android.ui.components.workRingColor
import com.lokips.android.ui.feature.feed.PostCardView
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.launch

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
    onOpenJob: (String) -> Unit = {},
    onOpenManageProjects: () -> Unit = {},
    onOpenPublishTool: () -> Unit = {},
    onCreatePost: () -> Unit = {},
    onPostJob: () -> Unit = {},
    onOpenDrawer: (() -> Unit)? = null,
    onBack: (() -> Unit)? = null,
    /** Opens Settings & Privacy → Blocked accounts (the banner's red button). */
    onOpenBlockedSettings: () -> Unit = {},
    /** Opens the reels player on this post's video (feed parity). */
    onOpenVideo: (String) -> Unit = {},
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
        onOpenJob = onOpenJob,
        onOpenManageProjects = onOpenManageProjects,
        onOpenPublishTool = onOpenPublishTool,
        onCreatePost = onCreatePost,
        onPostJob = onPostJob,
        onOpenDrawer = onOpenDrawer,
        onBack = onBack,
        onFollow = viewModel::toggleFollow,
        onVerify = { viewModel.verify { msg -> toast.show(msg) } },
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
    onOpenJob: (String) -> Unit = {},
    onOpenManageProjects: () -> Unit = {},
    onOpenPublishTool: () -> Unit = {},
    onCreatePost: () -> Unit = {},
    onPostJob: () -> Unit = {},
    onOpenDrawer: (() -> Unit)? = null,
    onBack: (() -> Unit)? = null,
    onFollow: () -> Unit = {},
    onVerify: () -> Unit = {},
    onMessage: () -> Unit = {},
    /** Block the profile's owner (menu item; hidden on your own profile). */
    onBlock: () -> Unit = {},
    /** Undo the block (menu item shown while blocked). */
    onUnblock: () -> Unit = {},
    /** Opens Settings & Privacy → Blocked accounts. */
    onOpenBlockedSettings: () -> Unit = {},
    onOpenVideo: (String) -> Unit = {},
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
        TopAppBar(
            title = { Text(user?.name ?: "Profile", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink, maxLines = 1) },
            navigationIcon = {
                when {
                    onBack != null -> IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
                    onOpenDrawer != null -> IconButton(onClick = onOpenDrawer) { DrawerAvatar(size = 26.dp) }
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
                // Tabs visible for this profile: About Us and Work only for
                // companies (individuals can't post jobs, so no Work tab).
                val tabs = ProfileTab.entries.filter {
                    (it != ProfileTab.ABOUT || isCompany) && (it != ProfileTab.WORK || isCompany)
                }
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
                    item { ProfileHeader(user, ui.isFollowing, ui.followersCount, ui.followPending, ui.isVerifying, isSelf, onOpenFollowers, onOpenFollowing, onOpenProfileViews, onOpenEdit, onFollow = onFollow, onVerify = onVerify, onMessage = onMessage, onBlock = onBlock, onUnblock = onUnblock, blockedByMe = user.blockedByMe) }
                    item { ProfileTabBar(ui.tab, tabs, ui.jobs.size, onSelectTab) }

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
                                    "Their posts, tools, clubs and reposts are hidden while they're blocked.",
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
                                        .border(1.dp, colors.error, RoundedCornerShape(50))
                                        .clip(RoundedCornerShape(50))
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
                        ProfileTab.CLUBS -> {
                            if (ui.clubs.isEmpty()) {
                                item { EmptyStateView(Icons.Outlined.MailOutline, "No clubs joined yet.", message = "Clubs they've joined will show up here.", modifier = Modifier.padding(top = 32.dp)) }
                            } else {
                                items(ui.clubs, key = { it.id }) { club ->
                                    RowItem(title = club.name, subtitle = "${club.memberCount} ${if (club.memberCount == 1) "member" else "members"}", avatarName = club.name, avatarUrl = club.avatar) {}
                                }
                            }
                        }
                        ProfileTab.WORK -> {
                            if (ui.jobs.isEmpty()) {
                                item {
                                    EmptyStateView(
                                        Icons.Outlined.WorkOutline, "No job listings yet.",
                                        actionLabel = if (isSelf) "Post a job opportunity" else null,
                                        onAction = if (isSelf) onPostJob else null,
                                        modifier = Modifier.padding(top = 24.dp),
                                    )
                                }
                            } else {
                                items(ui.jobs, key = { it.id }) { job ->
                                    JobListingCard(job, user.name, user.username, isSelf, onClick = { onOpenJob(job.id) })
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
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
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

// ── Work tab: a job listing card ──
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun JobListingCard(job: Job, publisherName: String, publisherHandle: String, isSelf: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth().clickable { onClick() }.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .border(1.dp, if (job.isHot) Color(0xFFFB923C) else colors.border, RoundedCornerShape(16.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (job.isHot) {
                Text("🔥 HOT JOB", style = LokipsType.sans(11, FontWeight.ExtraBold), color = Color.White, modifier = Modifier.clip(RoundedCornerShape(50)).background(Color(0xFFFF6B35)).padding(horizontal = 10.dp, vertical = 3.dp))
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(publisherName, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                Text("· @$publisherHandle · ${RelativeTime.short(job.createdAt)}", style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
            }
            Text(job.title, style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink)
            if (job.description.isNotEmpty()) Text(job.description, style = LokipsType.sans(14), color = colors.muted, maxLines = 2)

            FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                job.locationLine.takeIf { it.isNotEmpty() }?.let { meta("📍 $it") }
                job.type?.let { meta("💼 ${it.name.lowercase().replace('_', ' ').replaceFirstChar { c -> c.uppercase() }}") }
                job.salary?.takeIf { it.isNotEmpty() }?.let { meta("💰 $it") }
            }
            if (job.tags.isNotEmpty()) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    job.tags.take(5).forEach { tag ->
                        Text(tag, style = LokipsType.sans(12, FontWeight.Medium), color = colors.ink, modifier = Modifier.clip(RoundedCornerShape(50)).background(colors.hover).padding(horizontal = 10.dp, vertical = 4.dp))
                    }
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                when {
                    isSelf -> Text("Your Listing", style = LokipsType.sans(12, FontWeight.Medium), color = colors.muted, modifier = Modifier.clip(RoundedCornerShape(50)).background(colors.hover).padding(horizontal = 10.dp, vertical = 5.dp))
                    // `hasApplied` rides along on every job payload — don't invite a
                    // second application the server would refuse (client 2026-08-11).
                    job.hasApplied -> Text("✓ ${job.appliedLabel}", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.success, modifier = Modifier.clip(RoundedCornerShape(50)).background(colors.success.copy(alpha = 0.12f)).padding(horizontal = 10.dp, vertical = 5.dp))
                    else -> Pill("Apply Now →", filled = true, onClick = onClick)
                }
            }
        }
    }
}

// ── About Us tab (company) ──
@Composable
private fun AboutUsSection(user: User) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth().padding(16.dp)) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).border(1.dp, colors.border, RoundedCornerShape(12.dp)).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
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
        modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).border(1.dp, colors.border, RoundedCornerShape(16.dp)).padding(vertical = 40.dp, horizontal = 24.dp),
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
    isVerifying: Boolean,
    isSelf: Boolean,
    onOpenFollowers: (String) -> Unit,
    onOpenFollowing: (String) -> Unit,
    onOpenProfileViews: (String) -> Unit,
    onOpenEdit: () -> Unit,
    onFollow: () -> Unit,
    onVerify: () -> Unit,
    onMessage: () -> Unit,
    /** Block this user (not shown on your own profile). */
    onBlock: () -> Unit = {},
    onUnblock: () -> Unit = {},
    /** True when the viewer has blocked this profile → menu shows Unblock. */
    blockedByMe: Boolean = false,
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
                // The 4dp separator ring doubles as the open-to-work / hiring
                // ring. Passing ringColor to UserAvatar instead would draw it
                // UNDER this border and be completely painted over.
                Box(
                    Modifier.clip(CircleShape).border(
                        4.dp,
                        workRingColor(user.openToWork, user.isHiring) ?: colors.background,
                        CircleShape,
                    ),
                ) {
                    UserAvatar(user.name, user.avatar, size = 80.dp)
                }
            }
        }

        // Action row (right-aligned)
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
            Spacer(Modifier.weight(1f))
            if (isSelf) {
                Pill("Edit Profile", filled = false, onClick = onOpenEdit)
            } else {
                Icon(Icons.Outlined.MailOutline, "Message", tint = colors.ink, modifier = Modifier.size(36.dp).clip(CircleShape).border(1.dp, colors.border, CircleShape).clickable { onMessage() }.padding(8.dp))
                Spacer(Modifier.size(8.dp))
                Pill(if (isFollowing) "Following" else "Follow", filled = !isFollowing, enabled = !followPending, onClick = onFollow)
            }
            Spacer(Modifier.size(8.dp))
            var showMenu by remember { mutableStateOf(false) }
            Box {
                Icon(Icons.Filled.MoreHoriz, "More options", tint = colors.ink, modifier = Modifier.size(36.dp).clip(CircleShape).border(1.dp, colors.border, CircleShape).clickable { showMenu = true }.padding(8.dp))
                DropdownMenu(expanded = showMenu, onDismissRequest = { showMenu = false }) {
                    DropdownMenuItem(
                        text = { Text("Share Profile") },
                        onClick = {
                            showMenu = false
                            // Canonical web route (`/profile/:username`) — the old
                            // `lokips.com/@user` shape has no web route, so the SPA
                            // catch-all dumped share recipients on the social feed
                            // (client 2026-08-16, issue 7).
                            val url = ShareLinks.profile(user.username)
                            val send = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, url)
                            }
                            context.startActivity(Intent.createChooser(send, "Share Profile"))
                        },
                    )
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

        Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(user.name, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)
                if (user.type == UserType.COMPANY) {
                    Text("Organization", style = LokipsType.sans(10, FontWeight.Bold), color = colors.muted, modifier = Modifier.clip(RoundedCornerShape(50)).background(colors.hover).padding(horizontal = 7.dp, vertical = 2.dp))
                }
                SubscriptionBadge(user.subscriptionTier, size = 18.dp)
                if (user.isVerified) {
                    VerifiedBadge(user.type, size = 18.dp)
                } else if (isSelf) {
                    Text("Verify", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.blue, modifier = Modifier.clip(RoundedCornerShape(50)).border(1.dp, colors.blue, RoundedCornerShape(50)).clickable(enabled = !isVerifying) { onVerify() }.padding(horizontal = 10.dp, vertical = 3.dp))
                }
            }
            Text("@${user.username}", style = LokipsType.sans(15), color = colors.muted)

            if (user.openToWork || user.isHiring) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                    if (user.openToWork) StatusBadge("🟢 Open to Work", colors.success)
                    if (user.isHiring) StatusBadge("🟣 Hiring", Color(0xFF7856FF))
                }
            }
            if (user.type == UserType.COMPANY && !user.tagline.isNullOrEmpty()) {
                Text(user.tagline!!, style = LokipsType.sans(16, FontWeight.Medium), color = colors.ink, modifier = Modifier.padding(top = 6.dp))
            }
            if (user.bio.isNotEmpty()) {
                Text(user.bio, style = LokipsType.sans(15), color = colors.ink, modifier = Modifier.padding(top = 8.dp))
            }

            if (user.type == UserType.COMPANY) {
                CompanyInformation(user)
            }

            FlowRow(modifier = Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                user.currentRole?.takeIf { it.isNotEmpty() }?.let { meta("💼 $it" + (user.professionalCompany?.let { c -> " at $c" } ?: "")) }
                user.location?.takeIf { it.isNotEmpty() }?.let { meta("📍 $it") }
                user.website?.takeIf { it.isNotEmpty() }?.let { Text("🔗 " + it.removePrefix("https://").removePrefix("http://"), style = LokipsType.sans(14), color = colors.blue) }
                meta("📅 Joined ${RelativeTime.short(user.createdAt)}")
            }

            Row(horizontalArrangement = Arrangement.spacedBy(16.dp), modifier = Modifier.padding(top = 12.dp)) {
                CountStat(followersCount, "Followers") { onOpenFollowers(user.username) }
                CountStat(user.following, "Following") { onOpenFollowing(user.username) }
            }

        }

        // Professional Details — individual users only.
        if (user.type != UserType.COMPANY) {
            ProfessionalDetails(user)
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
        Modifier.fillMaxWidth().padding(top = 12.dp).clip(RoundedCornerShape(12.dp)).background(colors.hover.copy(alpha = 0.4f)).border(1.dp, colors.border, RoundedCornerShape(12.dp)).padding(16.dp),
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
private fun ProfessionalDetails(user: User) {
    val colors = LokipsTheme.colors
    val rows = buildList {
        val position = listOfNotNull(
            user.currentRole?.takeIf { it.isNotBlank() },
            user.professionalCompany?.takeIf { it.isNotBlank() }?.let { "at $it" },
        ).joinToString(" ")
        if (position.isNotBlank()) add("Current Position" to position)
        user.industry?.takeIf { it.isNotBlank() }?.let { add("Industry" to it) }
    }
    if (rows.isEmpty()) return
    var expanded by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).clip(RoundedCornerShape(12.dp)).border(1.dp, colors.border, RoundedCornerShape(12.dp))) {
        Row(
            Modifier.fillMaxWidth().clickable { expanded = !expanded }.padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Professional Details", style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
                if (user.openToWork) {
                    Text("Open to Work", style = LokipsType.sans(10, FontWeight.SemiBold), color = colors.success, modifier = Modifier.clip(RoundedCornerShape(50)).background(colors.success.copy(alpha = 0.12f)).padding(horizontal = 8.dp, vertical = 2.dp))
                }
            }
            Icon(Icons.Filled.KeyboardArrowDown, null, tint = colors.muted, modifier = Modifier.rotate(if (expanded) 180f else 0f))
        }
        AnimatedVisibility(expanded) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                rows.forEach { (label, value) ->
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(label, style = LokipsType.sans(12), color = colors.muted)
                        Text(value, style = LokipsType.sans(14), color = colors.ink)
                    }
                }
            }
        }
    }
}

@Composable
private fun meta(text: String) {
    Text(text, style = LokipsType.sans(14), color = LokipsTheme.colors.muted)
}

@Composable
private fun StatusBadge(text: String, color: Color) {
    Text(text, style = LokipsType.sans(11, FontWeight.SemiBold), color = color, modifier = Modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.12f)).padding(horizontal = 8.dp, vertical = 3.dp))
}

@Composable
private fun CountStat(count: Int, label: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.clickable { onClick() }) {
        Text("$count", style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
        Text(label, style = LokipsType.sans(14), color = colors.muted)
    }
}

@Composable
private fun Pill(text: String, filled: Boolean, enabled: Boolean = true, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Text(
        text, style = LokipsType.sans(14, FontWeight.Bold),
        color = if (filled) colors.onBrand else colors.ink,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(if (filled) colors.blue else Color.Transparent)
            .border(1.dp, if (filled) Color.Transparent else colors.border, RoundedCornerShape(50))
            .clickable(enabled = enabled) { onClick() }
            .padding(horizontal = 20.dp, vertical = 8.dp),
    )
}

@Composable
private fun ProfileTabBar(selected: ProfileTab, tabs: List<ProfileTab>, workCount: Int, onSelect: (ProfileTab) -> Unit) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth().padding(top = 12.dp)) {
        tabs.forEach { tab ->
            val isSel = tab == selected
            val label = when (tab) {
                ProfileTab.POSTS -> "Posts"
                ProfileTab.PROJECTS -> "Projects"
                ProfileTab.REPOSTS -> "Reposts"
                ProfileTab.CLUBS -> "Clubs"
                ProfileTab.WORK -> if (workCount > 0) "Work ($workCount)" else "Work"
                ProfileTab.ABOUT -> "About Us"
            }
            Column(
                modifier = Modifier.weight(1f).clickable { onSelect(tab) }.padding(top = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(label, style = LokipsType.sans(14, if (isSel) FontWeight.Bold else FontWeight.Normal), color = if (isSel) colors.ink else colors.muted, maxLines = 1)
                Box(Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(50)).background(if (isSel) colors.blue else Color.Transparent))
            }
        }
    }
}

@Composable
private fun RowItem(title: String, subtitle: String?, avatarName: String?, avatarUrl: String?, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Row(Modifier.fillMaxWidth().clickable { onClick() }.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (avatarName != null) UserAvatar(avatarName, avatarUrl, size = 40.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                if (!subtitle.isNullOrEmpty()) Text(subtitle, style = LokipsType.sans(13), color = colors.muted)
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = colors.muted, modifier = Modifier.size(18.dp))
        }
        HorizontalDivider(color = colors.border)
    }
}
