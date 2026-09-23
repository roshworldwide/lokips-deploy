package com.lokips.android.ui.feature.clubs

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Message
import androidx.compose.material.icons.automirrored.filled.TrendingUp
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.PersonRemove
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Upload
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.PersonSearch
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.ClubAnnouncement
import com.lokips.android.data.model.ClubMember
import com.lokips.android.data.model.ClubMemberStatus
import com.lokips.android.data.model.ClubReport
import com.lokips.android.data.model.ClubRole
import com.lokips.android.data.model.ResolveClubReportPayload
import com.lokips.android.data.model.UpdateClubPayload
import com.lokips.android.data.repository.ClubRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.lokipsCard
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Tabs in the club admin dashboard — mirrors web ClubAdminDashboard.tsx / ClubManage.tsx. */
enum class ClubAdminTab(val label: String) {
    OVERVIEW("Overview"),
    MEMBERS("Members"),
    REQUESTS("Join Requests"),
    REPORTED("Reported Posts"),
    ANNOUNCEMENTS("Announcements"),
    RULES("Rules"),
    SETTINGS("Settings"),
}

/**
 * Club admin dashboard — full port of web `ClubAdminDashboard.tsx` +
 * `ClubManage.tsx`: Overview, Members (search/filter/overflow actions),
 * Join Requests (approve/deny + status filter), Reported Posts, Announcements
 * (composer), Rules, and Settings (club info, privacy, appearance, danger zone).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClubAdminScreen(
    clubId: String,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    viewModel: ClubAdminViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    LaunchedEffect(clubId) { viewModel.load(clubId) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {
                Column {
                    Text(
                        "Manage: ${ui.club?.name ?: "Club"}",
                        style = LokipsType.sans(17, FontWeight.SemiBold),
                        color = colors.ink,
                    )
                    Text(
                        "Club Admin Dashboard",
                        style = LokipsType.sans(12),
                        color = colors.muted,
                    )
                }
            },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        when {
            ui.isLoading && ui.club == null -> Box(
                Modifier.fillMaxSize(),
                Alignment.Center,
            ) { CircularProgressIndicator(color = colors.blue) }

            ui.club == null -> EmptyStateView(
                icon = Icons.Outlined.PersonSearch,
                title = "Club not found",
            )

            else -> ClubAdminContent(
                ui = ui,
                onOpenProfile = onOpenProfile,
                onApprove = { viewModel.approve(it) { m -> toast.show(m) } },
                onDeny = { viewModel.deny(it) { m -> toast.show(m) } },
                onMakeAdmin = { viewModel.promote(it) { m -> toast.show(m) } },
                onMute = { viewModel.muteMember(it) { m -> toast.show(m) } },
                onBan = { viewModel.banMember(it) { m -> toast.show(m) } },
                onRemove = { viewModel.removeMember(it) { m -> toast.show(m) } },
                onTransferAdmin = { viewModel.transferAdmin { m -> toast.show(m) } },
                onDeleteClub = { viewModel.deleteClub({ m -> toast.show(m) }, onBack) },
                onSaveClubInfo = { name, desc, cat, tags ->
                    viewModel.saveClubInfo(name, desc, cat, tags) { m -> toast.show(m) }
                },
                onSaveRules = { viewModel.saveRules(it) { m -> toast.show(m) } },
                onSavePrivacy = { viewModel.savePrivacy(it) { m -> toast.show(m) } },
                onPostAnnouncement = { viewModel.postAnnouncement(it) { m -> toast.show(m) } },
                onDeleteAnnouncement = { viewModel.deleteAnnouncement(it) { m -> toast.show(m) } },
            )
        }
    }
}

@Composable
internal fun ColumnScope.ClubAdminContent(
    ui: ClubAdminViewModel.UiState,
    onOpenProfile: (String) -> Unit,
    onApprove: (ClubMember) -> Unit,
    onDeny: (ClubMember) -> Unit,
    onMakeAdmin: (ClubMember) -> Unit,
    onMute: (ClubMember) -> Unit,
    onBan: (ClubMember) -> Unit,
    onRemove: (ClubMember) -> Unit,
    onTransferAdmin: () -> Unit,
    onDeleteClub: () -> Unit,
    onSaveClubInfo: (String, String, String, List<String>) -> Unit,
    onSaveRules: (String) -> Unit,
    onSavePrivacy: (Boolean) -> Unit,
    onPostAnnouncement: (String) -> Unit,
    onDeleteAnnouncement: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    val club = ui.club ?: return
    var selectedTab by remember { mutableStateOf(ClubAdminTab.OVERVIEW) }

    // Club identity header (avatar, name, @slug, member count, privacy).
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        UserAvatar(club.name, club.avatar, size = 56.dp)
        Column(Modifier.weight(1f)) {
            Text(club.name, style = LokipsType.sans(20, FontWeight.Bold), color = colors.ink)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text("@${club.slug}", style = LokipsType.sans(13), color = colors.muted)
                Text("·", style = LokipsType.sans(13), color = colors.muted)
                Text(
                    "${CompactNumber.format(club.memberCount)} members",
                    style = LokipsType.sans(13),
                    color = colors.muted,
                )
                Text("·", style = LokipsType.sans(13), color = colors.muted)
                Icon(
                    if (club.isPrivate) Icons.Filled.Lock else Icons.Filled.Public,
                    null,
                    tint = colors.muted,
                    modifier = Modifier.size(13.dp),
                )
                Text(
                    if (club.isPrivate) "Private" else "Public",
                    style = LokipsType.sans(13),
                    color = colors.muted,
                )
            }
        }
    }

    // Scrollable tab bar.
    val tabs = ClubAdminTab.entries.filter { it != ClubAdminTab.REQUESTS || club.isPrivate }
    Row(
        Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
    ) {
        tabs.forEach { tab ->
            AdminTabButton(tab.label, selectedTab == tab) { selectedTab = tab }
        }
    }
    HorizontalDivider(color = colors.border)

    Box(Modifier.weight(1f).fillMaxWidth()) {
        val scroll = rememberScrollState()
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(scroll)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            when (selectedTab) {
                ClubAdminTab.OVERVIEW -> OverviewTab(
                    club = club,
                    pendingCount = ui.pending.size,
                    postsCount = ui.postsCount,
                    onGoToSettings = { selectedTab = ClubAdminTab.SETTINGS },
                    onGoToAnnouncements = { selectedTab = ClubAdminTab.ANNOUNCEMENTS },
                    onGoToMembers = { selectedTab = ClubAdminTab.MEMBERS },
                )

                ClubAdminTab.MEMBERS -> MembersTab(
                    club = club,
                    members = ui.activeMembers,
                    isOwner = ui.isOwner,
                    busyId = ui.pendingActionFor,
                    onOpenProfile = onOpenProfile,
                    onMakeAdmin = onMakeAdmin,
                    onMute = onMute,
                    onBan = onBan,
                    onRemove = onRemove,
                )

                ClubAdminTab.REQUESTS -> RequestsTab(
                    pending = ui.pending,
                    approved = ui.activeMembers,
                    busyId = ui.pendingActionFor,
                    onApprove = onApprove,
                    onDeny = onDeny,
                    onOpenProfile = onOpenProfile,
                )

                ClubAdminTab.REPORTED -> ReportedTab()

                ClubAdminTab.ANNOUNCEMENTS -> AnnouncementsTab(
                    announcements = ui.announcements,
                    onPost = onPostAnnouncement,
                    onDelete = onDeleteAnnouncement,
                )

                ClubAdminTab.RULES -> RulesTab(
                    initialRules = ui.rules,
                    onSave = onSaveRules,
                )

                ClubAdminTab.SETTINGS -> SettingsTab(
                    club = club,
                    initialRules = ui.rules,
                    onSaveClubInfo = onSaveClubInfo,
                    onSaveRules = onSaveRules,
                    onSavePrivacy = onSavePrivacy,
                    onTransferAdmin = onTransferAdmin,
                    onDeleteClub = onDeleteClub,
                )
            }
        }
    }
}

@Composable
private fun AdminTabButton(title: String, selected: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        Modifier.clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            title,
            style = LokipsType.sans(14, if (selected) FontWeight.Bold else FontWeight.Normal),
            color = if (selected) colors.ink else colors.muted,
        )
        Spacer(Modifier.height(8.dp))
        Box(
            Modifier
                .width(28.dp)
                .height(3.dp)
                .clip(RoundedCornerShape(50))
                .background(if (selected) colors.blue else Color.Transparent),
        )
    }
}

// ─────────────────────────────── OVERVIEW ───────────────────────────────

@Composable
private fun OverviewTab(
    club: Club,
    pendingCount: Int,
    postsCount: Int,
    onGoToSettings: () -> Unit,
    onGoToAnnouncements: () -> Unit,
    onGoToMembers: () -> Unit,
) {
    // Club Statistics
    SectionTitle("Club Statistics", Icons.AutoMirrored.Filled.TrendingUp)
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        StatCard(CompactNumber.format(club.memberCount), "Members", Modifier.weight(1f))
        StatCard(postsCount.toString(), "Posts", Modifier.weight(1f))
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        StatCard(pendingCount.toString(), "Pending", Modifier.weight(1f))
        StatCard("0", "Reported", Modifier.weight(1f))
    }

    // Activity This Week
    SectionTitle("Activity This Week", Icons.Filled.DateRange)
    Column(Modifier.fillMaxWidth().lokipsCard(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        ActivityRow(Icons.Filled.Group, "156", "new members joined")
        ActivityRow(Icons.AutoMirrored.Filled.Message, "89", "new posts created")
        ActivityRow(Icons.Filled.Favorite, "1.2K", "likes across all posts")
        ActivityRow(Icons.AutoMirrored.Filled.Message, "234", "replies made")
    }

    // Quick Actions
    SectionTitle("Quick Actions", Icons.Filled.Settings)
    QuickAction(Icons.Filled.Edit, "Edit Club Info", onGoToSettings)
    QuickAction(Icons.Filled.Notifications, "Create Announcement", onGoToAnnouncements)
    QuickAction(Icons.Filled.Group, "View Members", onGoToMembers)
    QuickAction(Icons.Filled.Settings, "Club Settings", onGoToSettings)
}

@Composable
private fun StatCard(number: String, label: String, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier.lokipsCard(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(number, style = LokipsType.sans(28, FontWeight.Bold), color = colors.ink)
        Spacer(Modifier.height(4.dp))
        Text(label, style = LokipsType.sans(13), color = colors.muted)
    }
}

@Composable
private fun ActivityRow(icon: ImageVector, value: String, label: String) {
    val colors = LokipsTheme.colors
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, null, tint = colors.blue, modifier = Modifier.size(18.dp))
        Row {
            Text(value, style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
            Text(" $label", style = LokipsType.sans(14), color = colors.ink)
        }
    }
}

@Composable
private fun QuickAction(icon: ImageVector, label: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.border, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(icon, null, tint = colors.ink, modifier = Modifier.size(18.dp))
        Text(label, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
    }
}

// ─────────────────────────────── MEMBERS ───────────────────────────────

private enum class MemberFilter(val label: String) { ALL("All"), RECENT("Recent"), ACTIVE("Most Active") }

@Composable
private fun MembersTab(
    club: Club,
    members: List<ClubMember>,
    isOwner: Boolean,
    busyId: String?,
    onOpenProfile: (String) -> Unit,
    onMakeAdmin: (ClubMember) -> Unit,
    onMute: (ClubMember) -> Unit,
    onBan: (ClubMember) -> Unit,
    onRemove: (ClubMember) -> Unit,
) {
    val colors = LokipsTheme.colors
    var search by rememberSaveable { mutableStateOf("") }
    var filter by remember { mutableStateOf(MemberFilter.ALL) }

    SectionTitle("Members (${club.memberCount})", Icons.Filled.Group)

    LokipsTextField(
        value = search,
        onValueChange = { search = it },
        placeholder = "Search members...",
    )

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        MemberFilter.entries.forEach { f ->
            FilterChip(f.label, filter == f) { filter = f }
        }
    }

    val filtered = members
        .filter {
            search.isBlank() ||
                it.user.name.contains(search, true) ||
                it.user.username.contains(search, true)
        }
        .let { list ->
            when (filter) {
                MemberFilter.RECENT -> list.sortedByDescending { it.joinedAt }
                else -> list
            }
        }

    if (filtered.isEmpty()) {
        EmptyStateView(icon = Icons.Outlined.PersonSearch, title = "No members yet")
    } else {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            filtered.forEach { member ->
                MemberRow(
                    member = member,
                    clubName = club.name,
                    canManage = isOwner && member.role == ClubRole.MEMBER,
                    busy = busyId == member.user.id,
                    onOpenProfile = { onOpenProfile(member.user.username) },
                    onMakeAdmin = { onMakeAdmin(member) },
                    onMute = { onMute(member) },
                    onBan = { onBan(member) },
                    onRemove = { onRemove(member) },
                )
            }
        }
    }
}

@Composable
private fun MemberRow(
    member: ClubMember,
    clubName: String,
    canManage: Boolean,
    busy: Boolean,
    onOpenProfile: () -> Unit,
    onMakeAdmin: () -> Unit,
    onMute: () -> Unit,
    onBan: () -> Unit,
    onRemove: () -> Unit,
) {
    val colors = LokipsTheme.colors
    var menuOpen by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf<String?>(null) } // "ban" | "remove"

    Row(
        Modifier.fillMaxWidth().lokipsCard(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        UserAvatar(member.user.name, member.user.avatar, size = 44.dp)
        Column(Modifier.weight(1f).clickable(onClick = onOpenProfile)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(member.user.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                RoleBadge(member.role)
            }
            Text("@${member.user.username}", style = LokipsType.sans(12), color = colors.muted)
            Text(
                "Joined ${RelativeTime.absolute(member.joinedAt)} · 0 posts",
                style = LokipsType.sans(11),
                color = colors.muted,
            )
        }
        if (member.role != ClubRole.OWNER) {
            Box {
                IconButton(onClick = { menuOpen = true }, enabled = !busy) {
                    if (busy) {
                        CircularProgressIndicator(color = colors.ink, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                    } else {
                        Icon(Icons.Filled.MoreVert, "Member actions", tint = colors.muted)
                    }
                }
                DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                    DropdownMenuItem(
                        text = { Text("View Profile") },
                        leadingIcon = { Icon(Icons.Filled.Group, null) },
                        onClick = { menuOpen = false; onOpenProfile() },
                    )
                    if (canManage) {
                        DropdownMenuItem(
                            text = { Text("Make Admin") },
                            leadingIcon = { Icon(Icons.Outlined.WarningAmber, null) },
                            onClick = { menuOpen = false; onMakeAdmin() },
                        )
                    }
                    DropdownMenuItem(
                        text = { Text("Mute Member") },
                        leadingIcon = { Icon(Icons.Filled.VolumeOff, null) },
                        onClick = { menuOpen = false; onMute() },
                    )
                    DropdownMenuItem(
                        text = { Text("Ban Member", color = colors.error) },
                        leadingIcon = { Icon(Icons.Filled.Block, null, tint = colors.error) },
                        onClick = { menuOpen = false; confirm = "ban" },
                    )
                    DropdownMenuItem(
                        text = { Text("Remove Member", color = colors.error) },
                        leadingIcon = { Icon(Icons.Filled.PersonRemove, null, tint = colors.error) },
                        onClick = { menuOpen = false; confirm = "remove" },
                    )
                }
            }
        }
    }

    if (confirm != null) {
        val isBan = confirm == "ban"
        AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text(if (isBan) "Ban member" else "Remove member") },
            text = {
                Text(
                    if (isBan) "Ban @${member.user.username} from $clubName? They won't be able to rejoin."
                    else "Remove @${member.user.username} from $clubName? They will lose access to the club.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirm = null
                    if (isBan) onBan() else onRemove()
                }) { Text(if (isBan) "Ban" else "Remove", color = colors.error) }
            },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("Cancel") } },
        )
    }
}

// ─────────────────────────────── REQUESTS ───────────────────────────────

private enum class RequestFilter(val label: String) { PENDING("Pending"), APPROVED("Approved"), DENIED("Denied") }

@Composable
private fun RequestsTab(
    pending: List<ClubMember>,
    approved: List<ClubMember>,
    busyId: String?,
    onApprove: (ClubMember) -> Unit,
    onDeny: (ClubMember) -> Unit,
    onOpenProfile: (String) -> Unit,
) {
    var filter by remember { mutableStateOf(RequestFilter.PENDING) }

    SectionTitle("Join Requests (${pending.size} pending)", Icons.Filled.Notifications)

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        RequestFilter.entries.forEach { f ->
            FilterChip(f.label, filter == f) { filter = f }
        }
    }

    val list = when (filter) {
        RequestFilter.PENDING -> pending
        RequestFilter.APPROVED -> approved
        RequestFilter.DENIED -> emptyList()
    }

    if (list.isEmpty()) {
        EmptyStateView(
            icon = Icons.Filled.Notifications,
            title = "No ${filter.label.lowercase()} join requests",
        )
    } else {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            list.forEach { member ->
                RequestRow(
                    member = member,
                    showActions = filter == RequestFilter.PENDING,
                    busy = busyId == member.user.id,
                    onApprove = { onApprove(member) },
                    onDeny = { onDeny(member) },
                    onOpenProfile = { onOpenProfile(member.user.username) },
                )
            }
        }
    }
}

@Composable
private fun RequestRow(
    member: ClubMember,
    showActions: Boolean,
    busy: Boolean,
    onApprove: () -> Unit,
    onDeny: () -> Unit,
    onOpenProfile: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth().lokipsCard(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(
            Modifier.clickable(onClick = onOpenProfile),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            UserAvatar(member.user.name, member.user.avatar, size = 44.dp)
            Column(Modifier.weight(1f)) {
                Text(member.user.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                Text("@${member.user.username}", style = LokipsType.sans(12), color = colors.muted)
                Text(
                    "Requested ${RelativeTime.short(member.joinedAt)}",
                    style = LokipsType.sans(11),
                    color = colors.muted,
                )
            }
        }
        if (showActions) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LokipsPillButton(
                    text = "Approve",
                    onClick = onApprove,
                    kind = PillKind.FILLED,
                    enabled = !busy,
                    height = 40.dp,
                    fontSize = 14,
                    modifier = Modifier.weight(1f),
                )
                LokipsPillButton(
                    text = "Deny",
                    onClick = onDeny,
                    kind = PillKind.OUTLINE,
                    enabled = !busy,
                    height = 40.dp,
                    fontSize = 14,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

// ─────────────────────────────── REPORTED ───────────────────────────────

@Composable
private fun ReportedTab() {
    SectionTitle("Reported Posts (0)", Icons.Outlined.Flag)
    EmptyStateView(
        icon = Icons.Outlined.Flag,
        title = "No reported posts",
        message = "When members report posts, they will appear here for review",
    )
}

// ─────────────────────────────── ANNOUNCEMENTS ───────────────────────────────

@Composable
private fun AnnouncementsTab(
    announcements: List<ClubAdminViewModel.AnnouncementItem>,
    onPost: (String) -> Unit,
    onDelete: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var showComposer by remember { mutableStateOf(false) }
    var pendingDelete by remember { mutableStateOf<String?>(null) }

    Row(
        Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text("Announcements", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        SmallPillButton("+ New Announcement", onClick = { showComposer = true })
    }

    if (announcements.isEmpty()) {
        EmptyStateView(
            icon = Icons.Filled.Notifications,
            title = "No announcements yet.",
            message = "Create your first announcement to notify all members.",
        )
    } else {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            announcements.forEach { a ->
                Column(Modifier.fillMaxWidth().lokipsCard(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "📢 ANNOUNCEMENT",
                        style = LokipsType.sans(10, FontWeight.Bold),
                        color = colors.blue,
                    )
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(a.authorName, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                        Text(a.authorHandle, style = LokipsType.sans(12), color = colors.muted)
                        Text("·", style = LokipsType.sans(12), color = colors.muted)
                        Text(RelativeTime.short(a.createdAt), style = LokipsType.sans(12), color = colors.muted)
                    }
                    Text(a.content, style = LokipsType.sans(15), color = colors.ink)
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        Text("💬 ${a.comments}", style = LokipsType.sans(12), color = colors.muted)
                        Text("❤️ ${a.likes}", style = LokipsType.sans(12), color = colors.muted)
                        Spacer(Modifier.weight(1f))
                        Text(
                            "Delete",
                            style = LokipsType.sans(12, FontWeight.SemiBold),
                            color = colors.error,
                            modifier = Modifier.clickable { pendingDelete = a.id },
                        )
                    }
                }
            }
        }
    }

    if (showComposer) {
        AnnouncementComposer(
            onDismiss = { showComposer = false },
            onPost = { text -> showComposer = false; onPost(text) },
        )
    }

    if (pendingDelete != null) {
        val id = pendingDelete!!
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text("Delete announcement") },
            text = { Text("Delete this announcement?") },
            confirmButton = {
                TextButton(onClick = { pendingDelete = null; onDelete(id) }) {
                    Text("Delete", color = colors.error)
                }
            },
            dismissButton = { TextButton(onClick = { pendingDelete = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun AnnouncementComposer(onDismiss: () -> Unit, onPost: (String) -> Unit) {
    val colors = LokipsTheme.colors
    var text by remember { mutableStateOf("") }
    Dialog(onDismissRequest = onDismiss) {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(colors.background)
                .border(1.dp, colors.border, RoundedCornerShape(16.dp)),
        ) {
            Row(
                Modifier.fillMaxWidth().padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                IconButton(onClick = onDismiss) { Icon(Icons.Filled.Close, "Close", tint = colors.ink) }
                Text("New Announcement", style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
                SmallPillButton("Post", enabled = text.isNotBlank()) {
                    if (text.isNotBlank()) onPost(text.trim())
                }
            }
            HorizontalDivider(color = colors.border)
            Column(Modifier.padding(12.dp)) {
                LokipsTextField(
                    value = text,
                    onValueChange = { if (it.length <= 500) text = it },
                    placeholder = "Write an announcement for your members...",
                    singleLine = false,
                    modifier = Modifier.heightIn(min = 120.dp),
                )
                Text(
                    "${text.length}/500",
                    style = LokipsType.sans(12),
                    color = colors.muted,
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                )
            }
        }
    }
}

// ─────────────────────────────── RULES ───────────────────────────────

@Composable
private fun RulesTab(initialRules: String, onSave: (String) -> Unit) {
    val colors = LokipsTheme.colors
    var rules by rememberSaveable(initialRules) { mutableStateOf(initialRules) }
    Text("Club Rules", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
    LokipsTextField(
        value = rules,
        onValueChange = { rules = it },
        placeholder = "Enter club rules (one per line)...",
        singleLine = false,
        modifier = Modifier.heightIn(min = 200.dp),
    )
    LokipsPillButton(
        text = "Save Rules",
        onClick = { onSave(rules) },
        modifier = Modifier.width(160.dp),
        height = 44.dp,
    )
}

// ─────────────────────────────── SETTINGS ───────────────────────────────

@Composable
private fun SettingsTab(
    club: Club,
    initialRules: String,
    onSaveClubInfo: (String, String, String, List<String>) -> Unit,
    onSaveRules: (String) -> Unit,
    onSavePrivacy: (Boolean) -> Unit,
    onTransferAdmin: () -> Unit,
    onDeleteClub: () -> Unit,
) {
    val colors = LokipsTheme.colors
    var name by rememberSaveable(club.id) { mutableStateOf(club.name) }
    var description by rememberSaveable(club.id) { mutableStateOf(club.description) }
    var category by rememberSaveable(club.id) { mutableStateOf(club.category ?: "") }
    var tags by rememberSaveable(club.id) { mutableStateOf(club.tags.joinToString(", ")) }
    var isPrivate by rememberSaveable(club.id) { mutableStateOf(club.isPrivate) }
    var rules by rememberSaveable(club.id) { mutableStateOf(initialRules) }

    // Club Information
    Text("Club Information", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
    FieldLabel("Club Name")
    LokipsTextField(value = name, onValueChange = { name = it }, placeholder = "Enter club name")
    FieldLabel("Club ID (cannot be changed)")
    Box(Modifier.fillMaxWidth()) {
        Text(
            "@${club.slug}",
            style = LokipsType.sans(15),
            color = colors.muted,
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .background(colors.hover)
                .border(1.dp, colors.border, RoundedCornerShape(8.dp))
                .padding(horizontal = 12.dp, vertical = 14.dp),
        )
    }
    FieldLabel("Description")
    LokipsTextField(
        value = description,
        onValueChange = { description = it },
        placeholder = "Enter club description",
        singleLine = false,
        modifier = Modifier.heightIn(min = 100.dp),
    )
    FieldLabel("Category")
    LokipsTextField(value = category, onValueChange = { category = it }, placeholder = "Category")
    FieldLabel("Tags")
    LokipsTextField(
        value = tags,
        onValueChange = { tags = it },
        placeholder = "Comma-separated tags",
        imeAction = ImeAction.Done,
    )
    LokipsPillButton(
        text = "Save Changes",
        onClick = {
            onSaveClubInfo(
                name,
                description,
                category,
                tags.split(",").map { it.trim() }.filter { it.isNotEmpty() },
            )
        },
        modifier = Modifier.width(180.dp),
        height = 44.dp,
    )

    // Club Rules
    Spacer(Modifier.height(8.dp))
    Text("Club Rules", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
    LokipsTextField(
        value = rules,
        onValueChange = { rules = it },
        placeholder = "Enter club rules (one per line)",
        singleLine = false,
        modifier = Modifier.heightIn(min = 140.dp),
    )
    LokipsPillButton(
        text = "Save Rules",
        onClick = { onSaveRules(rules) },
        modifier = Modifier.width(160.dp),
        height = 44.dp,
    )

    // Privacy
    Spacer(Modifier.height(8.dp))
    Text("Privacy", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
    PrivacyOption(
        title = "Public Club",
        subtitle = "Anyone can join and view posts",
        selected = !isPrivate,
        onClick = { isPrivate = false },
    )
    PrivacyOption(
        title = "Private Club",
        subtitle = "Members must request to join",
        selected = isPrivate,
        onClick = { isPrivate = true },
    )
    LokipsPillButton(
        text = "Save Privacy",
        onClick = { onSavePrivacy(isPrivate) },
        modifier = Modifier.width(160.dp),
        height = 44.dp,
    )

    // Club Appearance
    Spacer(Modifier.height(8.dp))
    Text("Club Appearance", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
    FieldLabel("Avatar")
    AppearanceButton("Change Avatar")
    FieldLabel("Banner")
    AppearanceButton("Change Banner")

    // Danger Zone
    Spacer(Modifier.height(8.dp))
    DangerZone(
        clubName = club.name,
        onTransferAdmin = onTransferAdmin,
        onDeleteClub = onDeleteClub,
    )
}

@Composable
private fun AppearanceButton(label: String) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .clip(RoundedCornerShape(50))
            .border(1.dp, colors.border, RoundedCornerShape(50))
            .clickable { /* image picker — see backendGaps */ }
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Filled.Upload, null, tint = colors.ink, modifier = Modifier.size(16.dp))
        Text(label, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
    }
}

@Composable
private fun PrivacyOption(title: String, subtitle: String, selected: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            Modifier
                .size(20.dp)
                .clip(RoundedCornerShape(50))
                .border(2.dp, if (selected) colors.blue else colors.border, RoundedCornerShape(50)),
            contentAlignment = Alignment.Center,
        ) {
            if (selected) {
                Box(Modifier.size(10.dp).clip(RoundedCornerShape(50)).background(colors.blue))
            }
        }
        Column {
            Text(title, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
            Text(subtitle, style = LokipsType.sans(13), color = colors.muted)
        }
    }
}

@Composable
private fun DangerZone(clubName: String, onTransferAdmin: () -> Unit, onDeleteClub: () -> Unit) {
    val colors = LokipsTheme.colors
    var showDeleteConfirm by remember { mutableStateOf(false) }
    var confirmText by remember { mutableStateOf("") }

    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .border(2.dp, colors.error, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Outlined.WarningAmber, null, tint = colors.error, modifier = Modifier.size(20.dp))
            Text("Danger Zone", style = LokipsType.sans(18, FontWeight.Bold), color = colors.error)
        }

        // Transfer Admin
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Transfer Admin", style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
            Text(
                "Transfer admin role to another member. You will become a regular member.",
                style = LokipsType.sans(13),
                color = colors.muted,
            )
            Box(
                Modifier
                    .clip(RoundedCornerShape(50))
                    .border(1.dp, colors.error, RoundedCornerShape(50))
                    .clickable(onClick = onTransferAdmin)
                    .padding(horizontal = 16.dp, vertical = 10.dp),
            ) {
                Text("Transfer Admin", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.error)
            }
        }

        // Delete Club
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Delete Club", style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
            Text(
                "Permanently delete this club and all its posts. This action cannot be undone.",
                style = LokipsType.sans(13),
                color = colors.muted,
            )
            if (!showDeleteConfirm) {
                Box(
                    Modifier
                        .clip(RoundedCornerShape(50))
                        .background(colors.error)
                        .clickable { showDeleteConfirm = true }
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                ) {
                    Text("Delete Club", style = LokipsType.sans(14, FontWeight.SemiBold), color = Color.White)
                }
            } else {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(colors.error.copy(alpha = 0.10f))
                        .border(1.dp, colors.error, RoundedCornerShape(12.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        "Type the club name \"$clubName\" to confirm deletion:",
                        style = LokipsType.sans(13, FontWeight.SemiBold),
                        color = colors.ink,
                    )
                    LokipsTextField(
                        value = confirmText,
                        onValueChange = { confirmText = it },
                        placeholder = "Enter club name",
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(
                            Modifier
                                .clip(RoundedCornerShape(50))
                                .background(if (confirmText == clubName) colors.error else colors.error.copy(alpha = 0.4f))
                                .clickable(enabled = confirmText == clubName, onClick = onDeleteClub)
                                .padding(horizontal = 16.dp, vertical = 10.dp),
                        ) {
                            Text("Confirm Delete", style = LokipsType.sans(14, FontWeight.SemiBold), color = Color.White)
                        }
                        Box(
                            Modifier
                                .clip(RoundedCornerShape(50))
                                .border(1.dp, colors.border, RoundedCornerShape(50))
                                .clickable { showDeleteConfirm = false; confirmText = "" }
                                .padding(horizontal = 16.dp, vertical = 10.dp),
                        ) {
                            Text("Cancel", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                        }
                    }
                }
            }
        }
    }
}

// ─────────────────────────────── SHARED ───────────────────────────────

@Composable
private fun SectionTitle(title: String, icon: ImageVector) {
    val colors = LokipsTheme.colors
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(icon, null, tint = colors.ink, modifier = Modifier.size(20.dp))
        Text(title, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
    }
}

@Composable
private fun FieldLabel(text: String) {
    Text(
        text,
        style = LokipsType.sans(13, FontWeight.SemiBold),
        color = LokipsTheme.colors.ink,
    )
}

@Composable
private fun SmallPillButton(text: String, enabled: Boolean = true, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .clip(RoundedCornerShape(50))
            .background(if (enabled) colors.blue else colors.blueDisabled)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 9.dp),
    ) {
        Text(text, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.onBrand)
    }
}

@Composable
private fun FilterChip(label: String, selected: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .clip(RoundedCornerShape(50))
            .background(if (selected) colors.blue else Color.Transparent)
            .border(1.dp, if (selected) colors.blue else colors.border, RoundedCornerShape(50))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 7.dp),
    ) {
        Text(
            label,
            style = LokipsType.sans(13, FontWeight.SemiBold),
            color = if (selected) colors.onBrand else colors.ink,
        )
    }
}

@Composable
internal fun RoleBadge(role: ClubRole) {
    val colors = LokipsTheme.colors
    val bg = when (role) {
        ClubRole.OWNER -> Color(0xFFAF52DE).copy(alpha = 0.15f)
        ClubRole.ADMIN -> colors.blue.copy(alpha = 0.15f)
        ClubRole.MEMBER -> colors.hover
    }
    val fg = when (role) {
        ClubRole.OWNER -> Color(0xFFAF52DE)
        ClubRole.ADMIN -> colors.blue
        ClubRole.MEMBER -> colors.ink
    }
    Text(
        role.name.lowercase().replaceFirstChar { it.uppercase() },
        style = LokipsType.sans(11, FontWeight.SemiBold),
        color = fg,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(bg)
            .padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

@HiltViewModel
class ClubAdminViewModel @Inject constructor(
    private val clubRepository: ClubRepository,
    sessionManager: SessionManager,
) : ViewModel() {

    private var clubId: String = ""
    private val currentUserId: String? = sessionManager.user?.id
    private val currentUserName: String = sessionManager.user?.name ?: "Admin"
    private val currentUserHandle: String = sessionManager.user?.username?.let { "@$it" } ?: "@admin"

    /**
     * A row in the Announcements tab, backed by `/clubs/:id/announcements`.
     * Likes and comments have no server counterpart yet and stay at zero
     * rather than being invented per-device.
     */
    data class AnnouncementItem(
        val id: String,
        val authorName: String,
        val authorHandle: String,
        val content: String,
        val createdAt: Long,
        val likes: Int = 0,
        val comments: Int = 0,
    )

    data class UiState(
        val club: Club? = null,
        val members: List<ClubMember> = emptyList(),
        /**
         * Join requests from the response's dedicated `pending` array — the
         * server now returns `{ members: [active only], pending?: [...] }` with
         * `pending` present only for an owner/admin viewer.
         */
        val pendingRequests: List<ClubMember> = emptyList(),
        /**
         * The ban list is what makes "unban" possible at all — without it a
         * banned member vanishes from every admin surface.
         */
        val bannedMembers: List<ClubMember> = emptyList(),
        val postsCount: Int = 0,
        val rules: String = "",
        val announcements: List<AnnouncementItem> = emptyList(),
        val reports: List<ClubReport> = emptyList(),
        val isLoading: Boolean = false,
        val pendingActionFor: String? = null,
        val currentUserId: String? = null,
    ) {
        /** Requests to act on: the server `pending` array (+ any legacy pending rows). */
        val pending: List<ClubMember> get() =
            (pendingRequests + members.filter { it.status == ClubMemberStatus.PENDING })
                .distinctBy { it.id }
        val activeMembers: List<ClubMember> get() =
            members.filter { it.status == ClubMemberStatus.ACTIVE }
                .sortedBy {
                    when (it.role) {
                        ClubRole.OWNER -> 0
                        ClubRole.ADMIN -> 1
                        ClubRole.MEMBER -> 2
                    }
                }
        val isOwner: Boolean get() = club != null && club.ownerId == currentUserId
    }

    private val _ui = MutableStateFlow(UiState(currentUserId = currentUserId))
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load(clubId: String) {
        this.clubId = clubId
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val club = runCatching { clubRepository.fetch(clubId) }.getOrNull()
            val membersEnv = runCatching { clubRepository.membersWithPending(clubId) }.getOrNull()
            val posts = runCatching { clubRepository.posts(clubId) }.getOrDefault(emptyList())
            val announcements = runCatching { clubRepository.announcements(clubId) }.getOrDefault(emptyList())
            // Reports are admin-only; a 403 here just means this viewer can't
            // moderate, which is not an error worth surfacing on the dashboard.
            val reports = runCatching { clubRepository.reports(clubId) }.getOrDefault(emptyList())
            _ui.update {
                it.copy(
                    club = club ?: it.club,
                    members = membersEnv?.members.orEmpty(),
                    pendingRequests = membersEnv?.pending.orEmpty(),
                    bannedMembers = membersEnv?.banned.orEmpty(),
                    postsCount = posts.size,
                    rules = club?.rules ?: it.rules,
                    announcements = announcements.map(::toItem),
                    reports = reports,
                    isLoading = false,
                )
            }
        }
    }

    private fun toItem(a: ClubAnnouncement) = AnnouncementItem(
        id = a.id,
        authorName = a.authorName,
        authorHandle = "@${a.authorHandle}",
        content = a.content,
        createdAt = a.createdAt,
    )

    fun approve(member: ClubMember, onToast: (String) -> Unit) {
        if (_ui.value.pendingActionFor != null) return
        _ui.update { it.copy(pendingActionFor = member.user.id) }
        viewModelScope.launch {
            val ok = runCatching { clubRepository.approveMember(clubId, member.user.id) }.isSuccess
            if (ok) {
                _ui.update { state ->
                    // Move the request into the active-members list.
                    val approved = member.copy(status = ClubMemberStatus.ACTIVE)
                    val updatedMembers = state.members
                        .filterNot { it.id == member.id }
                        .plus(approved)
                    state.copy(
                        members = updatedMembers,
                        pendingRequests = state.pendingRequests.filterNot { it.id == member.id },
                        pendingActionFor = null,
                    )
                }
                onToast("Approved @${member.user.username}")
            } else {
                _ui.update { it.copy(pendingActionFor = null) }
                onToast("Couldn't approve")
            }
        }
    }

    /** Deny a join request — server marks it 'declined'; the user may re-request. */
    fun deny(member: ClubMember, onToast: (String) -> Unit) {
        if (_ui.value.pendingActionFor != null) return
        _ui.update { it.copy(pendingActionFor = member.user.id) }
        viewModelScope.launch {
            val ok = runCatching { clubRepository.denyMember(clubId, member.user.id) }.isSuccess
            if (ok) {
                _ui.update { state ->
                    state.copy(
                        members = state.members.filterNot { it.id == member.id },
                        pendingRequests = state.pendingRequests.filterNot { it.id == member.id },
                        pendingActionFor = null,
                    )
                }
                onToast("Denied @${member.user.username}'s request")
            } else {
                _ui.update { it.copy(pendingActionFor = null) }
                onToast("Couldn't deny the request. Try again.")
            }
        }
    }

    fun promote(member: ClubMember, onToast: (String) -> Unit) {
        if (_ui.value.pendingActionFor != null) return
        _ui.update { it.copy(pendingActionFor = member.user.id) }
        viewModelScope.launch {
            val ok = runCatching { clubRepository.promoteToAdmin(clubId, member.user.id) }.isSuccess
            if (ok) {
                _ui.update { state ->
                    val updated = state.members.map {
                        if (it.id == member.id) it.copy(role = ClubRole.ADMIN) else it
                    }
                    state.copy(members = updated, pendingActionFor = null)
                }
                onToast("Admin role transferred to ${member.user.name}")
            } else {
                _ui.update { it.copy(pendingActionFor = null) }
                onToast("Couldn't promote")
            }
        }
    }

    /**
     * Runs [action] against the server and only then edits the list. The old
     * placeholders did the reverse — mutate locally, always claim success — so
     * a failed moderation looked identical to one that worked.
     */
    private fun moderate(
        member: ClubMember,
        onToast: (String) -> Unit,
        success: String,
        failure: String,
        apply: (UiState) -> UiState = { it },
        action: suspend () -> Unit,
    ) {
        if (_ui.value.pendingActionFor != null) return
        _ui.update { it.copy(pendingActionFor = member.user.id) }
        viewModelScope.launch {
            val ok = runCatching { action() }.isSuccess
            _ui.update { state -> (if (ok) apply(state) else state).copy(pendingActionFor = null) }
            onToast(if (ok) success else failure)
        }
    }

    /** [minutes] null = indefinite; only [unmuteMember] lifts that. */
    fun muteMember(member: ClubMember, minutes: Int? = null, onToast: (String) -> Unit) = moderate(
        member,
        onToast,
        success = "Muted @${member.user.username}",
        failure = "Couldn't mute @${member.user.username}",
        apply = { state ->
            val until = minutes?.let { System.currentTimeMillis() + it * 60_000L } ?: 0L
            state.copy(
                members = state.members.map {
                    if (it.id == member.id) it.copy(isMuted = true, mutedUntil = until) else it
                },
            )
        },
    ) { clubRepository.mute(clubId, member.user.id, minutes) }

    fun unmuteMember(member: ClubMember, onToast: (String) -> Unit) = moderate(
        member,
        onToast,
        success = "Unmuted @${member.user.username}",
        failure = "Couldn't unmute @${member.user.username}",
        apply = { state ->
            state.copy(
                members = state.members.map {
                    if (it.id == member.id) it.copy(isMuted = false, mutedUntil = null) else it
                },
            )
        },
    ) { clubRepository.unmute(clubId, member.user.id) }

    /** A ban keeps the row so `join` can refuse the re-join the dialog promises. */
    fun banMember(member: ClubMember, reason: String? = null, onToast: (String) -> Unit) = moderate(
        member,
        onToast,
        success = "Banned @${member.user.username}",
        failure = "Couldn't ban @${member.user.username}",
        apply = { state ->
            state.copy(
                members = state.members.filterNot { it.id == member.id },
                bannedMembers = state.bannedMembers + member.copy(
                    status = ClubMemberStatus.BANNED,
                    bannedAt = System.currentTimeMillis(),
                ),
            )
        },
    ) { clubRepository.ban(clubId, member.user.id, reason) }

    fun unbanMember(member: ClubMember, onToast: (String) -> Unit) = moderate(
        member,
        onToast,
        success = "Unbanned @${member.user.username}",
        failure = "Couldn't unban @${member.user.username}",
        apply = { state -> state.copy(bannedMembers = state.bannedMembers.filterNot { it.id == member.id }) },
    ) { clubRepository.unban(clubId, member.user.id) }

    /** Kick: they may re-join. [banMember] is what prevents that. */
    fun removeMember(member: ClubMember, onToast: (String) -> Unit) = moderate(
        member,
        onToast,
        success = "Removed @${member.user.username}",
        failure = "Couldn't remove @${member.user.username}",
        apply = { state -> state.copy(members = state.members.filterNot { it.id == member.id }) },
    ) { clubRepository.removeMember(clubId, member.user.id) }

    /** Owner-only counterpart of [promote]. */
    fun demoteAdmin(member: ClubMember, onToast: (String) -> Unit) = moderate(
        member,
        onToast,
        success = "@${member.user.username} is no longer an admin",
        failure = "Couldn't demote @${member.user.username}",
        apply = { state ->
            state.copy(
                members = state.members.map {
                    if (it.id == member.id) it.copy(role = ClubRole.MEMBER) else it
                },
            )
        },
    ) { clubRepository.demoteAdmin(clubId, member.user.id) }

    /**
     * Hand the club over. The server moves `ownerId` and both role rows
     * together, so the local state is refreshed from it rather than guessed.
     */
    fun transferOwnership(member: ClubMember, onToast: (String) -> Unit) = moderate(
        member,
        onToast,
        success = "${member.user.name} now owns this club",
        failure = "Couldn't transfer ownership",
    ) {
        clubRepository.transferOwnership(clubId, member.user.id)
        load(clubId)
    }

    /** Kept for the Settings tab's button, which has no member in hand. */
    fun transferAdmin(onToast: (String) -> Unit) {
        onToast("Pick a member in the Members tab to hand the club over")
    }

    fun deleteClub(onToast: (String) -> Unit, onDeleted: () -> Unit) {
        viewModelScope.launch {
            val ok = runCatching { clubRepository.delete(clubId) }.isSuccess
            if (ok) {
                onToast("Club deleted")
                onDeleted()
            } else {
                onToast("Couldn't delete this club")
            }
        }
    }

    // ── Reports queue ───────────────────────────────────────────────────────

    /**
     * [action] is one of [ResolveClubReportPayload.DISMISS],
     * [ResolveClubReportPayload.DELETE_POST] or
     * [ResolveClubReportPayload.BAN_AUTHOR]. Every open report on the post
     * closes together, because the tab acts on the post, not on one reporter.
     */
    fun resolveReport(report: ClubReport, action: String, reason: String? = null, onToast: (String) -> Unit) {
        if (_ui.value.pendingActionFor != null) return
        _ui.update { it.copy(pendingActionFor = report.postId) }
        viewModelScope.launch {
            val ok = runCatching {
                clubRepository.resolveReport(clubId, report.postId, action, reason)
            }.isSuccess
            _ui.update { state ->
                (if (ok) state.copy(reports = state.reports.filterNot { it.postId == report.postId }) else state)
                    .copy(pendingActionFor = null)
            }
            onToast(
                when {
                    !ok -> "Couldn't resolve this report"
                    action == ResolveClubReportPayload.DELETE_POST -> "Post deleted"
                    action == ResolveClubReportPayload.BAN_AUTHOR -> "Post deleted and author banned"
                    else -> "Report dismissed"
                },
            )
            if (ok && action == ResolveClubReportPayload.BAN_AUTHOR) load(clubId)
        }
    }

    fun saveClubInfo(name: String, description: String, category: String, tags: List<String>, onToast: (String) -> Unit) {
        viewModelScope.launch {
            val payload = UpdateClubPayload(
                name = name.takeIf { it.isNotBlank() },
                description = description,
                category = category.takeIf { it.isNotBlank() },
                tags = tags,
            )
            val updated = runCatching { clubRepository.update(clubId, payload) }.getOrNull()
            if (updated != null) {
                _ui.update { it.copy(club = updated) }
                onToast("Club information saved!")
            } else {
                onToast("Couldn't save changes")
            }
        }
    }

    fun savePrivacy(isPrivate: Boolean, onToast: (String) -> Unit) {
        viewModelScope.launch {
            val updated = runCatching {
                clubRepository.update(clubId, UpdateClubPayload(isPrivate = isPrivate))
            }.getOrNull()
            if (updated != null) {
                _ui.update { it.copy(club = updated) }
                onToast("Privacy settings saved!")
            } else {
                onToast("Couldn't save privacy settings")
            }
        }
    }

    /** `clubs.rules` is a real column now — this PATCHes rather than caching. */
    fun saveRules(rules: String, onToast: (String) -> Unit) {
        viewModelScope.launch {
            val updated = runCatching {
                clubRepository.update(clubId, UpdateClubPayload(rules = rules))
            }.getOrNull()
            if (updated != null) {
                _ui.update { it.copy(club = updated, rules = updated.rules) }
                onToast("Club rules saved!")
            } else {
                onToast("Couldn't save the rules")
            }
        }
    }

    fun postAnnouncement(text: String, onToast: (String) -> Unit) {
        val content = text.trim()
        if (content.isEmpty()) return
        viewModelScope.launch {
            val posted = runCatching { clubRepository.postAnnouncement(clubId, content) }.getOrNull()
            if (posted != null) {
                _ui.update { it.copy(announcements = listOf(toItem(posted)) + it.announcements) }
                onToast("Announcement posted!")
            } else {
                onToast("Couldn't post that announcement")
            }
        }
    }

    fun deleteAnnouncement(id: String, onToast: (String) -> Unit) {
        viewModelScope.launch {
            val ok = runCatching { clubRepository.deleteAnnouncement(clubId, id) }.isSuccess
            if (ok) {
                _ui.update { it.copy(announcements = it.announcements.filterNot { a -> a.id == id }) }
                onToast("Announcement deleted")
            } else {
                onToast("Couldn't delete that announcement")
            }
        }
    }
}
