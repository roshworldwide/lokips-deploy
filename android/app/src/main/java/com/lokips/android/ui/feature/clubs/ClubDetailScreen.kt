package com.lokips.android.ui.feature.clubs

import android.content.Intent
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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsOff
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material.icons.outlined.Campaign
import androidx.compose.material.icons.outlined.WarningAmber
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.ClubMember
import com.lokips.android.data.model.ClubMemberStatus
import com.lokips.android.data.model.ClubRole
import com.lokips.android.data.model.Post
import com.lokips.android.data.repository.ClubRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.feature.feed.PostCardView
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Tabs in the club detail. */
enum class ClubDetailTab { POSTS, ANNOUNCEMENTS, MEMBERS, ABOUT }

/**
 * Single club — header, segmented Posts/Members/About tabs, join/leave action.
 * Port of iOS `ClubDetailView`. VM-bound shell collects state and delegates to
 * the stateless [ClubDetailContent] so it can be Roborazzi-rendered with a mock.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClubDetailScreen(
    idOrSlug: String,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenAdmin: (String) -> Unit,
    onOpenPost: (String) -> Unit,
    onComposeInClub: (String) -> Unit,
    vm: ClubDetailViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val context = LocalContext.current
    val ui by vm.ui.collectAsStateWithLifecycle()
    var notificationsEnabled by remember { mutableStateOf(true) }

    LaunchedEffect(idOrSlug) { vm.load(idOrSlug) }
    LaunchedEffect(ui.toast) {
        ui.toast?.let { toast.show(it); vm.clearToast() }
    }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        val club = ui.club
        TopAppBar(
            title = {
                Text(
                    club?.name ?: "Club",
                    style = LokipsType.sans(17, FontWeight.SemiBold),
                    color = colors.ink,
                    maxLines = 1,
                )
            },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink)
                }
            },
            actions = {
                if (club != null) {
                    IconButton(onClick = {
                        // Share a real link (web /club/:id) — a bare string share
                        // gave recipients nothing to open (issue 7).
                        val send = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_SUBJECT, "Check out the ${club.name} club on Lokips")
                            putExtra(Intent.EXTRA_TEXT, "Check out the ${club.name} club on Lokips\n${ShareLinks.club(club.id)}")
                        }
                        context.startActivity(Intent.createChooser(send, null))
                    }) {
                        Icon(Icons.Filled.Share, "Share club", tint = colors.ink)
                    }
                    IconButton(onClick = { notificationsEnabled = !notificationsEnabled }) {
                        Icon(
                            if (notificationsEnabled) Icons.Filled.Notifications else Icons.Filled.NotificationsOff,
                            if (notificationsEnabled) "Mute notifications" else "Unmute notifications",
                            tint = colors.ink,
                        )
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        when {
            club != null -> ClubDetailContent(
                club = club,
                isMember = club.isMember == true,
                memberRole = club.memberRole,
                members = ui.members,
                posts = ui.posts,
                selectedTab = ui.tab,
                isMutating = ui.isMutating,
                isOwnerSelf = club.ownerId == ui.currentUserId,
                onSelectTab = vm::selectTab,
                onJoin = vm::join,
                onLeave = vm::leave,
                onOpenAdmin = { onOpenAdmin(club.id) },
                onOpenProfile = onOpenProfile,
                onOpenPost = onOpenPost,
                onComposeInClub = { onComposeInClub(club.id) },
            )

            ui.isLoading -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

            else -> EmptyStateView(
                icon = Icons.Outlined.WarningAmber,
                title = "Club not found",
                message = "The club you're looking for doesn't exist.",
                actionLabel = "Back to Clubs",
                onAction = onBack,
            )
        }
    }
}

/**
 * Stateless club detail body. Takes all data + event lambdas as params — zero
 * VM/repo access — so the screenshot test can render it with a mock [Club].
 * (It reads [LocalFeedStore] only to seed the post cache for [PostCardView],
 * which the test must provide, exactly as the post card itself requires.)
 */
@Composable
internal fun ClubDetailContent(
    club: Club,
    isMember: Boolean,
    memberRole: ClubRole?,
    members: List<ClubMember>,
    posts: List<Post>,
    selectedTab: ClubDetailTab,
    isMutating: Boolean,
    isOwnerSelf: Boolean,
    onSelectTab: (ClubDetailTab) -> Unit,
    onJoin: () -> Unit,
    onLeave: () -> Unit,
    onOpenAdmin: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenPost: (String) -> Unit,
    onComposeInClub: () -> Unit,
) {
    val colors = LokipsTheme.colors

    // Seed the post cache so PostCardView (SSOT off LocalFeedStore) resolves them.
    val feedStore = LocalFeedStore.current
    LaunchedEffect(posts) { if (posts.isNotEmpty()) feedStore.cache(posts) }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        Header(
            club = club,
            isMember = isMember,
            memberRole = memberRole,
            isMutating = isMutating,
            isOwnerSelf = isOwnerSelf,
            onJoin = onJoin,
            onLeave = onLeave,
            onOpenAdmin = onOpenAdmin,
        )
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(top = 16.dp))
        TabBar(selectedTab = selectedTab, onSelectTab = onSelectTab)
        HorizontalDivider(color = colors.border)

        when (selectedTab) {
            ClubDetailTab.POSTS -> PostsTab(
                posts = posts,
                isMember = isMember,
                onOpenPost = onOpenPost,
                onOpenProfile = onOpenProfile,
                onComposeInClub = onComposeInClub,
            )
            ClubDetailTab.ANNOUNCEMENTS -> AnnouncementsTab()
            ClubDetailTab.MEMBERS -> MembersTab(members = members, onOpenProfile = onOpenProfile)
            ClubDetailTab.ABOUT -> AboutTab(club = club, members = members)
        }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun Header(
    club: Club,
    isMember: Boolean,
    memberRole: ClubRole?,
    isMutating: Boolean,
    isOwnerSelf: Boolean,
    onJoin: () -> Unit,
    onLeave: () -> Unit,
    onOpenAdmin: () -> Unit,
) {
    val colors = LokipsTheme.colors
    // Banner + overlapping avatar.
    Box(Modifier.fillMaxWidth()) {
        Box(Modifier.fillMaxWidth().height(120.dp)) {
            val banner = club.banner
            if (!banner.isNullOrBlank()) {
                AsyncImage(banner, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            } else {
                Box(
                    Modifier.fillMaxSize().background(
                        Brush.linearGradient(
                            listOf(
                                Color(0xFF5E5CE6).copy(alpha = 0.25f),
                                Color(0xFF30B0C7).copy(alpha = 0.25f),
                            ),
                        ),
                    ),
                )
            }
        }
        Box(
            Modifier
                .align(Alignment.BottomStart)
                .offset(x = 16.dp, y = 32.dp)
                .clip(CircleShape)
                .border(4.dp, colors.background, CircleShape),
        ) {
            UserAvatar(club.name, club.avatar, size = 64.dp)
        }
    }
    Spacer(Modifier.height(36.dp))

    Column(
        Modifier.padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(club.name, style = LokipsType.sans(20, FontWeight.Bold), color = colors.ink)
            if (club.isVerified) {
                Icon(Icons.Filled.WorkspacePremium, "Verified", tint = colors.blue, modifier = Modifier.size(16.dp))
            }
            if (club.isPrivate) {
                Icon(Icons.Filled.Lock, "Private", tint = colors.muted, modifier = Modifier.size(12.dp))
            }
        }
        val category = club.category
        if (!category.isNullOrEmpty()) {
            Text(
                category.replaceFirstChar { it.uppercase() },
                style = LokipsType.sans(12, FontWeight.SemiBold),
                color = colors.muted,
            )
        }
        if (club.description.isNotEmpty()) {
            Text(
                club.description,
                style = LokipsType.sans(14),
                color = colors.ink,
                modifier = Modifier.padding(top = 4.dp),
            )
        }
        Row(
            modifier = Modifier.padding(top = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val isAdmin = memberRole == ClubRole.OWNER || memberRole == ClubRole.ADMIN
            Row(
                modifier = if (isAdmin) Modifier.clickable { onOpenAdmin() } else Modifier,
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(Icons.Filled.People, null, tint = colors.muted, modifier = Modifier.size(14.dp))
                Text(
                    "${CompactNumber.format(club.memberCount)} members",
                    style = LokipsType.sans(13),
                    color = colors.muted,
                )
            }
            memberRole?.let { RoleBadge(it) }
        }
        ActionRow(
            club = club,
            isMember = isMember,
            memberRole = memberRole,
            isMutating = isMutating,
            isOwnerSelf = isOwnerSelf,
            onJoin = onJoin,
            onLeave = onLeave,
            onOpenAdmin = onOpenAdmin,
            modifier = Modifier.padding(top = 10.dp),
        )
    }
}

@Composable
private fun ActionRow(
    club: Club,
    isMember: Boolean,
    memberRole: ClubRole?,
    isMutating: Boolean,
    isOwnerSelf: Boolean,
    onJoin: () -> Unit,
    onLeave: () -> Unit,
    onOpenAdmin: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        // The join affordance renders from the SERVER-fetched memberStatus (the
        // detail refetches on entry), so a pending/declined request persists
        // across navigation instead of resetting to "Request to join".
        if (club.memberStatus == ClubMemberStatus.DECLINED) {
            Text(
                "Request declined",
                style = LokipsType.sans(13, FontWeight.SemiBold),
                color = colors.error,
            )
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            when {
                // Waiting on an admin — tap cancels the request.
                club.memberStatus == ClubMemberStatus.PENDING -> OutlinedActionButton(
                    text = "Requested / Pending",
                    enabled = !isMutating && !isOwnerSelf,
                    onClick = onLeave,
                    modifier = Modifier.weight(1f),
                )

                // Declined — re-requesting moves the status back to 'pending'.
                club.memberStatus == ClubMemberStatus.DECLINED -> FilledActionButton(
                    text = "Request to join",
                    enabled = !isMutating,
                    onClick = onJoin,
                    modifier = Modifier.weight(1f),
                )

                isMember -> // Leave — disabled for the owner (can't leave own club).
                    OutlinedActionButton(
                        text = "Leave",
                        enabled = !isMutating && !isOwnerSelf,
                        onClick = onLeave,
                        modifier = Modifier.weight(1f),
                    )
                // BACKEND-GAP: iOS shows a filled "Post" CTA here for active members
                // (ComposePostView(clubId:)). Android's ComposePost flow does not accept
                // a clubId yet, so the in-club "Post" button is intentionally omitted.

                else -> FilledActionButton(
                    text = if (club.requiresApproval) "Request to join" else "Join",
                    enabled = !isMutating,
                    onClick = onJoin,
                    modifier = Modifier.weight(1f),
                )
            }

            // Owner / admin shortcut into the admin panel.
            if (memberRole == ClubRole.OWNER || memberRole == ClubRole.ADMIN) {
                Box(
                    Modifier
                        .height(40.dp)
                        .clip(RoundedCornerShape(50))
                        .border(1.dp, colors.border, RoundedCornerShape(50))
                        .clickable { onOpenAdmin() }
                        .padding(horizontal = 14.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Filled.Settings, "Manage club", tint = colors.ink, modifier = Modifier.size(18.dp))
                }
            }
        }
    }
}

@Composable
private fun FilledActionButton(text: String, enabled: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Box(
        modifier
            .height(40.dp)
            .clip(RoundedCornerShape(50))
            .background(if (enabled) colors.blue else colors.blueDisabled)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.onBrand)
    }
}

@Composable
private fun OutlinedActionButton(text: String, enabled: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Box(
        modifier
            .height(40.dp)
            .clip(RoundedCornerShape(50))
            .border(1.dp, colors.border, RoundedCornerShape(50))
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text,
            style = LokipsType.sans(15, FontWeight.SemiBold),
            color = if (enabled) colors.ink else colors.muted,
        )
    }
}

@Composable
private fun TabBar(selectedTab: ClubDetailTab, onSelectTab: (ClubDetailTab) -> Unit) {
    Row(Modifier.fillMaxWidth().height(44.dp)) {
        TabButton("Posts", ClubDetailTab.POSTS, selectedTab, onSelectTab, Modifier.weight(1f))
        TabButton("Announcements", ClubDetailTab.ANNOUNCEMENTS, selectedTab, onSelectTab, Modifier.weight(1f))
        TabButton("Members", ClubDetailTab.MEMBERS, selectedTab, onSelectTab, Modifier.weight(1f))
        TabButton("About", ClubDetailTab.ABOUT, selectedTab, onSelectTab, Modifier.weight(1f))
    }
}

@Composable
private fun TabButton(
    title: String,
    value: ClubDetailTab,
    selected: ClubDetailTab,
    onSelect: (ClubDetailTab) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    val isSelected = selected == value
    Column(
        modifier
            .fillMaxSize()
            .clickable { onSelect(value) },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(
            title,
            style = LokipsType.sans(13, if (isSelected) FontWeight.Bold else FontWeight.Normal),
            color = if (isSelected) colors.ink else colors.muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(6.dp))
        Box(
            Modifier
                .width(28.dp)
                .height(3.dp)
                .clip(RoundedCornerShape(50))
                .background(if (isSelected) colors.ink else Color.Transparent),
        )
    }
}

@Composable
private fun PostsTab(
    posts: List<Post>,
    isMember: Boolean,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onComposeInClub: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth()) {
        // Active members can post in the club (reuses ComposePost with clubId).
        if (isMember) {
            Text(
                "+ Post in this club",
                style = LokipsType.sans(15, FontWeight.SemiBold),
                color = colors.blue,
                modifier = Modifier.fillMaxWidth().clickable { onComposeInClub() }.padding(16.dp),
            )
            HorizontalDivider(color = colors.border)
        }
        if (posts.isEmpty()) {
            EmptyStateView(
                icon = Icons.AutoMirrored.Outlined.Chat,
                title = "No posts yet",
                message = if (isMember) "Be the first to post in this club." else null,
            )
        } else {
            posts.forEach { post ->
                PostCardView(
                    post = post,
                    onOpenDetail = { onOpenPost(it.id) },
                    onOpenProfile = onOpenProfile,
                    onOpenHashtag = { /* hashtag routing not exposed from club detail */ },
                )
            }
        }
    }
}

@Composable
private fun AnnouncementsTab() {
    // BACKEND-GAP: the web reads club announcements from localStorage; there is no
    // `/clubs/:id/announcements` endpoint, so the app renders the empty state only.
    EmptyStateView(
        icon = Icons.Outlined.Campaign,
        title = "No announcements yet.",
        message = null,
    )
}

@Composable
private fun MembersTab(members: List<ClubMember>, onOpenProfile: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth()) {
        members.forEach { member ->
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable { onOpenProfile(member.user.username) }
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                UserAvatar(member.user.name, member.user.avatar, size = 40.dp)
                Column(Modifier.weight(1f)) {
                    Text(member.user.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                    Text("@${member.user.username}", style = LokipsType.sans(13), color = colors.muted)
                }
                RoleBadge(member.role)
            }
            HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 68.dp))
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AboutTab(club: Club, members: List<ClubMember>) {
    val colors = LokipsTheme.colors
    val joinPolicy = when {
        club.requiresApproval -> "Join with approval"
        club.isPrivate -> "Invite only"
        else -> "Anyone can join"
    }
    val admins = members.filter { it.role == ClubRole.OWNER || it.role == ClubRole.ADMIN }
    val recentMembers = members.sortedByDescending { it.joinedAt }.take(6)

    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
        if (club.description.isNotEmpty()) {
            Section("Description") {
                Text(club.description, style = LokipsType.sans(14), color = colors.ink)
            }
        }
        if (club.tags.isNotEmpty()) {
            Section("Tags") {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    club.tags.forEach { tag ->
                        Text(
                            "#$tag",
                            style = LokipsType.sans(12, FontWeight.Medium),
                            color = colors.ink,
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .background(colors.hover)
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                        )
                    }
                }
            }
        }

        // BACKEND-GAP: the web "Club Rules" section reads club.rules; the backend
        // club model has no rules field, so the section is omitted.

        // Admins
        if (admins.isNotEmpty()) {
            SectionHeading(Icons.Filled.WorkspacePremium, "Admins")
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                admins.forEach { admin -> AboutMemberRow(admin, showBadge = true) }
            }
        }

        // Recent Members
        if (recentMembers.isNotEmpty()) {
            SectionHeading(Icons.Filled.People, "Recent Members")
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                recentMembers.forEach { member -> AboutMemberRow(member, showBadge = false) }
            }
        }

        // Club Details
        SectionHeading(Icons.Filled.Schedule, "Club Details")
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            DetailRow("Created", RelativeTime.absolute(club.createdAt))
            club.category?.takeIf { it.isNotEmpty() }?.let {
                DetailRow("Category", it.replaceFirstChar { c -> c.uppercase() })
            }
            DetailRow("Privacy", if (club.isPrivate) "Private" else "Public")
            DetailRow("Join Policy", joinPolicy)
            // BACKEND-GAP: web shows a Location row from club.location; not in the model.
        }
    }
}

@Composable
private fun AboutMemberRow(member: ClubMember, showBadge: Boolean) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.border, RoundedCornerShape(12.dp))
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        UserAvatar(member.user.name, member.user.avatar, size = 40.dp)
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(member.user.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                if (showBadge) RoleBadge(member.role)
            }
            Text("@${member.user.username}", style = LokipsType.sans(12), color = colors.muted)
            Text("Joined ${RelativeTime.absolute(member.joinedAt)}", style = LokipsType.sans(11), color = colors.muted)
        }
    }
}

@Composable
private fun DetailRow(label: String, value: String) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = LokipsType.sans(13), color = colors.muted)
        Text(value, style = LokipsType.sans(13), color = colors.ink)
    }
}

@Composable
private fun SectionHeading(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String) {
    val colors = LokipsTheme.colors
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(icon, null, tint = colors.ink, modifier = Modifier.size(18.dp))
        Text(title, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
    }
}

@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(title, style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
        content()
    }
}

@HiltViewModel
class ClubDetailViewModel @Inject constructor(
    private val clubRepository: ClubRepository,
    sessionManager: SessionManager,
) : ViewModel() {

    val currentUserId: String? = sessionManager.user?.id

    data class UiState(
        val club: Club? = null,
        val members: List<ClubMember> = emptyList(),
        val posts: List<Post> = emptyList(),
        val tab: ClubDetailTab = ClubDetailTab.POSTS,
        val isLoading: Boolean = false,
        val isMutating: Boolean = false,
        val error: String? = null,
        val toast: String? = null,
        val currentUserId: String? = null,
    )

    private val _ui = MutableStateFlow(UiState(currentUserId = currentUserId))
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load(idOrSlug: String) {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true, error = null) }
            val result = runCatching {
                coroutineScope {
                    val clubD = async { runCatching { clubRepository.fetch(idOrSlug) }.getOrNull() }
                    val postsD = async { runCatching { clubRepository.posts(idOrSlug) }.getOrDefault(emptyList()) }
                    val membersD = async { runCatching { clubRepository.members(idOrSlug) }.getOrDefault(emptyList()) }
                    Triple(clubD.await(), postsD.await(), membersD.await())
                }
            }
            result
                .onSuccess { (club, posts, members) ->
                    _ui.update {
                        it.copy(
                            club = club ?: it.club,
                            posts = posts,
                            members = members,
                            isLoading = false,
                            error = if (club == null && it.club == null) "Couldn't load club." else null,
                        )
                    }
                }
                .onFailure { e ->
                    _ui.update { it.copy(isLoading = false, error = e.message ?: "Couldn't load club.") }
                }
        }
    }

    fun selectTab(tab: ClubDetailTab) = _ui.update { it.copy(tab = tab) }

    fun clearToast() = _ui.update { it.copy(toast = null) }

    fun join() {
        val club = _ui.value.club ?: return
        if (_ui.value.isMutating) return
        _ui.update { it.copy(isMutating = true) }
        viewModelScope.launch {
            val status = runCatching { clubRepository.join(club.id) }.getOrNull()
            if (status != null) {
                _ui.update { state ->
                    val c = state.club ?: return@update state.copy(isMutating = false)
                    // 'active' on open clubs; 'pending' when approval is needed
                    // (including a re-request after a declined one).
                    state.copy(
                        isMutating = false,
                        club = c.copy(
                            isMember = status == ClubMemberStatus.ACTIVE,
                            memberStatus = status,
                            memberRole = if (status == ClubMemberStatus.ACTIVE) ClubRole.MEMBER else null,
                            memberCount = if (status == ClubMemberStatus.ACTIVE) c.memberCount + 1 else c.memberCount,
                        ),
                    )
                }
            } else {
                _ui.update { it.copy(isMutating = false, toast = "Couldn't join") }
            }
        }
    }

    fun leave() {
        val club = _ui.value.club ?: return
        if (_ui.value.isMutating) return
        _ui.update { it.copy(isMutating = true) }
        viewModelScope.launch {
            val ok = runCatching { clubRepository.leave(club.id) }.isSuccess
            if (ok) {
                _ui.update { state ->
                    val c = state.club ?: return@update state.copy(isMutating = false)
                    val wasActive = c.memberStatus == ClubMemberStatus.ACTIVE
                    state.copy(
                        isMutating = false,
                        club = c.copy(
                            isMember = false,
                            memberStatus = null,
                            memberRole = null,
                            memberCount = if (wasActive && c.memberCount > 0) c.memberCount - 1 else c.memberCount,
                        ),
                    )
                }
            } else {
                _ui.update { it.copy(isMutating = false, toast = "Couldn't leave") }
            }
        }
    }
}
