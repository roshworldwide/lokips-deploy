package com.lokips.android.ui.feature.notifications

import com.lokips.android.ui.components.iconClickable
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.outlined.Mail
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.LokipsNotification
import com.lokips.android.data.model.NotificationFilter
import com.lokips.android.data.model.NotificationType
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.NameWithInlineBadges
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.NotificationRepository
import com.lokips.android.store.NotificationStore
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.feature.search.cssText
import com.lokips.android.ui.feature.search.hairline
import com.lokips.android.ui.theme.LokipsColors
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Notifications, drawn like X's tab (port of web `pages/Notifications.tsx`):
 * title + settings gear, All | Mentions, then one row per group of
 * notifications ("A and 2 others liked your post"). Tap → mark the whole
 * group read + route to the post / profile. Section, so the header carries
 * the drawer avatar.
 */
@Composable
fun NotificationsScreen(
    onOpenDrawer: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenMessages: () -> Unit,
    onOpenDrops: () -> Unit,
    onOpenSettings: () -> Unit,
    viewModel: NotificationsViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    LaunchedEffect(ui.filter) { viewModel.refresh() }

    NotificationsContent(
        ui = ui,
        onOpenDrawer = onOpenDrawer,
        onSelectFilter = { viewModel.selectFilter(it) },
        onNotificationClick = { viewModel.handleTap(it, onOpenPost, onOpenProfile, onOpenMessages, onOpenDrops) },
        onSeen = { viewModel.markSeen(it) },
        onOpenProfile = onOpenProfile,
        onAccept = { viewModel.respond(it, accept = true) },
        onDecline = { viewModel.respond(it, accept = false) },
        onLoadMore = { viewModel.loadMore() },
        onOpenSettings = onOpenSettings,
    )
}

/**
 * Stateless body of [NotificationsScreen] — takes the resolved [ui] state and
 * plain callbacks so it renders identically without a Hilt/VM host (used by the
 * headless Roborazzi render).
 */
@Composable
internal fun NotificationsContent(
    ui: NotificationsViewModel.UiState,
    onOpenDrawer: () -> Unit,
    // Unused: X (and web) dropped "Mark all read" — seen-on-view clears rows.
    // Kept only because NotificationsScreenshotTest still passes it.
    @Suppress("UNUSED_PARAMETER") onMarkAllRead: () -> Unit = {},
    onSelectFilter: (NotificationFilter) -> Unit,
    /** The tapped row's whole group, newest first. */
    onNotificationClick: (List<LokipsNotification>) -> Unit,
    onSeen: (List<String>) -> Unit = {},
    onOpenProfile: (String) -> Unit,
    onAccept: (User) -> Unit,
    onDecline: (User) -> Unit,
    onLoadMore: () -> Unit,
    onOpenSettings: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    val groups = remember(ui.items) { groupNotifications(ui.items) }

    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onOpenDrawer) {
                DrawerAvatar(size = 26.dp)
            }
            Text(
                "Notifications",
                style = cssText(20, 24f, FontWeight.Bold),
                color = colors.ink,
                modifier = Modifier.weight(1f).padding(start = 4.dp),
            )
            IconButton(onClick = onOpenSettings) {
                Icon(Icons.Outlined.Settings, "Notification settings", tint = colors.ink, modifier = Modifier.size(22.dp))
            }
        }

        Tabs(selected = ui.filter, onSelect = onSelectFilter)
        HorizontalDivider(thickness = 1.dp, color = colors.hairline)

        ui.error?.let { err ->
            Box(
                Modifier
                    .fillMaxWidth()
                    .background(colors.like.copy(alpha = 0.08f))
                    .padding(horizontal = 16.dp, vertical = 12.dp),
            ) {
                Text(
                    err.message ?: "Failed to load notifications",
                    style = LokipsType.sans(13, FontWeight.Medium),
                    color = colors.like,
                )
            }
            HorizontalDivider(thickness = 1.dp, color = colors.hairline)
        }

        when {
            ui.isLoading && ui.items.isEmpty() && ui.pendingRequests.isEmpty() ->
                Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                    CircularProgressIndicator(color = colors.blue)
                }

            ui.items.isEmpty() && !ui.showRequests && ui.error == null ->
                EmptyStateView(
                    icon = Icons.Outlined.NotificationsOff,
                    title = "No notifications yet",
                    message = "When someone interacts with your posts or profile, you'll see it here.",
                )

            else -> {
                // Seen-on-view: whatever rows are actually on screen get marked
                // read after a short dwell — every unread id folded into a
                // visible group, no tap needed. Row keys are the group's newest id.
                val listState = rememberLazyListState()
                val latestGroups by rememberUpdatedState(groups)
                LaunchedEffect(listState) {
                    snapshotFlow {
                        listState.layoutInfo.visibleItemsInfo.mapNotNull { it.key as? String }
                    }
                        .debounce(700)
                        .collect { visible ->
                            val ids = latestGroups.filter { it.first().id in visible }.flatMap { g -> g.map { it.id } }
                            if (ids.isNotEmpty()) onSeen(ids)
                        }
                }
                LazyColumn(Modifier.fillMaxSize(), state = listState) {
                if (ui.showRequests) {
                    item {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Follow requests", style = LokipsType.sans(15, FontWeight.Bold), color = colors.ink)
                            Text("${ui.pendingRequests.size}", style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.muted)
                        }
                    }
                    items(ui.pendingRequests, key = { "req-${it.id}" }) { req ->
                        PendingRequestRow(
                            req = req,
                            busy = req.id in ui.pendingBusy,
                            onOpenProfile = onOpenProfile,
                            onAccept = { onAccept(req) },
                            onDecline = { onDecline(req) },
                        )
                    }
                    item { HorizontalDivider(thickness = 1.dp, color = colors.hairline) }
                }

                items(groups, key = { it.first().id }) { group ->
                    NotificationRow(group = group, onClick = { onNotificationClick(group) })
                    if (group === groups.lastOrNull()) {
                        // Keyed on the last loaded item, not the group: a page
                        // the last group absorbs whole must still ask for more.
                        LaunchedEffect(ui.items.last().id) { onLoadMore() }
                    }
                }
                if (ui.isLoadingMore) {
                    item {
                        Box(Modifier.fillMaxWidth().padding(16.dp), Alignment.Center) {
                            CircularProgressIndicator(color = colors.blue, modifier = Modifier.size(24.dp))
                        }
                    }
                } else if (ui.nextCursor == null && ui.items.isNotEmpty()) {
                    item {
                        Box(Modifier.fillMaxWidth().padding(vertical = 24.dp), Alignment.Center) {
                            Text(
                                "You're all caught up",
                                style = LokipsType.sans(12),
                                color = colors.muted,
                            )
                        }
                    }
                }
            }
            }
        }
    }
}

/** All | Mentions — equal halves, a short rounded blue bar under the active one. */
@Composable
private fun Tabs(selected: NotificationFilter, onSelect: (NotificationFilter) -> Unit) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth()) {
        listOf(NotificationFilter.ALL, NotificationFilter.COMMENTS).forEach { f ->
            val active = selected == f
            Box(
                Modifier
                    .weight(1f)
                    .height(52.dp)
                    .clickable { onSelect(f) },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    f.label,
                    style = cssText(15, 20f, if (active) FontWeight.Bold else FontWeight.Medium),
                    color = if (active) colors.ink else colors.muted,
                )
                if (active) {
                    Box(
                        Modifier
                            .align(Alignment.BottomCenter)
                            .size(width = 56.dp, height = 4.dp)
                            .background(colors.blue, LokipsShapes.pill),
                    )
                }
            }
        }
    }
}

@Composable
private fun PendingRequestRow(
    req: User,
    busy: Boolean,
    onOpenProfile: (String) -> Unit,
    onAccept: () -> Unit,
    onDecline: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        UserAvatar(
            name = req.name,
            imageUrl = req.avatar,
            size = 40.dp,
            modifier = Modifier.clickable(remember { MutableInteractionSource() }, null) { onOpenProfile(req.username) },
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            NameWithBadges(
                req.name,
                isVerified = req.isVerified,
                tier = req.subscriptionTier,
                style = LokipsType.sans(15, FontWeight.SemiBold),
                color = colors.ink,
            )
            Text("@${req.username} · wants to follow you", style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
        }
        if (busy) {
            CircularProgressIndicator(color = colors.blue, modifier = Modifier.size(20.dp))
        } else {
            Icon(
                Icons.Filled.Check, "Accept", tint = colors.blue,
                modifier = Modifier.size(26.dp).iconClickable { onAccept() },
            )
            Icon(
                Icons.Filled.Close, "Decline", tint = colors.muted,
                modifier = Modifier.size(26.dp).iconClickable { onDecline() },
            )
        }
    }
}

/**
 * One X-style row for a group (newest first): type icon, "**Name** and N
 * others liked your post · Oct 6", a muted two-line preview, and the post's
 * photo on the right when it has one.
 */
@Composable
private fun NotificationRow(group: List<LokipsNotification>, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    val note = group.first()
    val (icon, tint) = typeIcon(note.type, colors)
    val others = group.distinctBy { it.actorId }.size - 1
    val action = actionText(note, group.size)
    // Only the first name gets badges, inline right after it (handoff "Badges after every name", A5).
    val name = buildAnnotatedString {
        if (action != null) withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(note.actorName) }
    }
    val rest = buildAnnotatedString {
        if (action != null) {
            if (others > 0) append(" and $others other${if (others > 1) "s" else ""}")
            append(" $action")
        } else {
            append(note.summary)
        }
        withStyle(SpanStyle(color = colors.muted)) { append(" · ${shortTime(note.createdAt)}") }
    }
    Column(
        Modifier
            .fillMaxWidth()
            .background(if (group.any { !it.isRead }) colors.blue.copy(alpha = 0.05f) else Color.Transparent)
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(Modifier.width(32.dp).padding(top = 2.dp), contentAlignment = Alignment.TopEnd) {
                Icon(icon, null, tint = tint, modifier = Modifier.size(28.dp))
            }
            Column(Modifier.weight(1f)) {
                NameWithInlineBadges(
                    name = name, plainName = name.text,
                    isVerified = action != null && note.payload?.userIsVerified == true,
                    tier = if (action != null) note.payload?.userPlan ?: SubscriptionTier.FREE else SubscriptionTier.FREE,
                    rest = rest, style = cssText(15, 20f), color = colors.ink,
                )
                note.preview?.takeIf { it.isNotBlank() }?.let { preview ->
                    Text(
                        preview,
                        style = cssText(15, 20f),
                        color = colors.muted,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                }
            }
            note.payload?.postImage?.takeIf { it.isNotBlank() }?.let { url ->
                AsyncImage(
                    model = url,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .size(64.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(colors.hover),
                )
            }
        }
        HorizontalDivider(thickness = 1.dp, color = colors.hairline)
    }
}

/** Web `TYPE_ICON`: the glyph and its colour per type. */
private fun typeIcon(type: NotificationType, colors: LokipsColors): Pair<ImageVector, Color> = when (type) {
    NotificationType.LIKE, NotificationType.TOOL_LIKE -> Icons.Filled.Favorite to colors.like
    NotificationType.REPOST -> LokipsIcons.Repost to colors.success
    NotificationType.FOLLOW,
    NotificationType.FOLLOW_REQUEST,
    NotificationType.FOLLOW_ACCEPTED -> Icons.Filled.Person to colors.blue
    NotificationType.REPLY -> LokipsIcons.Reply to colors.blue
    NotificationType.MESSAGE -> Icons.Outlined.Mail to colors.blue
    NotificationType.DROP_MENTION -> LokipsIcons.Drops to colors.blue
    NotificationType.COLLABORATION_REQUEST,
    NotificationType.COLLABORATION_ACCEPTED,
    NotificationType.COLLABORATION_INVITE -> Icons.Filled.Group to colors.success
    NotificationType.TOOL_VERSION_REJECTED -> Icons.Filled.Notifications to colors.error
    else -> Icons.Filled.Notifications to colors.blue
}

/**
 * Web `actionText`: what follows the bold name. Other types fall back to
 * [LokipsNotification.summary] minus the leading actor; null when the summary
 * has no actor ("Your update to X was approved") — the row shows it whole.
 */
private fun actionText(note: LokipsNotification, count: Int): String? = when (note.type) {
    NotificationType.LIKE -> "liked your post"
    NotificationType.REPOST -> "reposted your post"
    NotificationType.TOOL_LIKE -> "liked your tool"
    NotificationType.FOLLOW -> "followed you"
    NotificationType.FOLLOW_REQUEST -> "wants to follow you"
    NotificationType.FOLLOW_ACCEPTED -> "accepted your follow request"
    NotificationType.REPLY -> "replied to your post"
    NotificationType.MESSAGE -> if (count > 1) "sent you $count messages" else "sent you a message"
    NotificationType.DROP_MENTION -> "mentioned you in their drop"
    else -> note.summary.takeIf { it.startsWith(note.actorName) }?.removePrefix(note.actorName)?.trim()
}

private const val GROUP_WINDOW_MS = 24 * 60 * 60 * 1000L

private fun groupKey(n: LokipsNotification): String? = when (n.type) {
    NotificationType.LIKE, NotificationType.REPOST -> n.postId?.let { "${n.type}:$it" }
    NotificationType.TOOL_LIKE -> n.toolId?.let { "tool_like:$it" }
    NotificationType.FOLLOW -> "follow"
    NotificationType.MESSAGE -> n.conversationId?.let { "message:$it" }
    else -> null
}

/**
 * Web `groupNotifications`: one row per (type, target) within a day of the
 * group's newest item — "A and 2 others liked your post", "Bapu sent you 5
 * messages". Input and output are newest first; a group sits where its newest
 * item was.
 */
internal fun groupNotifications(list: List<LokipsNotification>): List<List<LokipsNotification>> {
    val groups = mutableListOf<MutableList<LokipsNotification>>()
    val open = HashMap<String, MutableList<LokipsNotification>>()
    for (n in list) {
        val key = groupKey(n)
        val g = key?.let { open[it] }
        if (g != null && g[0].createdAt - n.createdAt < GROUP_WINDOW_MS) {
            g += n
            continue
        }
        val fresh = mutableListOf(n)
        groups += fresh
        if (key != null) open[key] = fresh
    }
    return groups
}

/** Web `shortTime` (X's date): "now", "5m", "3h", then "Oct 6" (+ year when not this year). */
internal fun shortTime(unixMs: Long, now: Long = System.currentTimeMillis()): String {
    val seconds = (now - unixMs) / 1000
    return when {
        seconds < 60 -> "now"
        seconds < 3_600 -> "${seconds / 60}m"
        seconds < 86_400 -> "${seconds / 3_600}h"
        else -> RelativeTime.absolute(unixMs)
    }
}

@HiltViewModel
class NotificationsViewModel @Inject constructor(
    private val notificationRepository: NotificationRepository,
    private val notificationStore: NotificationStore,
    private val followRepository: FollowRepository,
) : ViewModel() {

    data class UiState(
        val filter: NotificationFilter = NotificationFilter.ALL,
        val items: List<LokipsNotification> = emptyList(),
        val nextCursor: String? = null,
        val isLoading: Boolean = false,
        val isLoadingMore: Boolean = false,
        val pendingRequests: List<User> = emptyList(),
        val pendingBusy: Set<String> = emptySet(),
        val error: ApiError? = null,
    ) {
        /** Web parity: follow-request strip shows on All + Followers tabs only. */
        val showRequests: Boolean
            get() = (filter == NotificationFilter.ALL || filter == NotificationFilter.FOLLOWS) && pendingRequests.isNotEmpty()
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun selectFilter(filter: NotificationFilter) {
        if (_ui.value.filter == filter) return
        _ui.update { it.copy(filter = filter) }
    }

    fun refresh() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val filter = _ui.value.filter
            try {
                val page = notificationRepository.list(filter = filter, cursor = null, limit = 20)
                retireTransient(page.items)
                _ui.update { it.copy(items = page.items.filter { n -> n.type.persistsInApp }, nextCursor = page.nextCursor, error = null) }
            } catch (e: ApiError) {
                _ui.update { it.copy(error = e) }
            } finally {
                _ui.update { it.copy(isLoading = false) }
            }
            val requests = runCatching { followRepository.pendingRequests() }.getOrDefault(emptyList())
            _ui.update { it.copy(pendingRequests = requests) }
        }
    }

    fun loadMore() {
        val cursor = _ui.value.nextCursor ?: return
        if (_ui.value.isLoadingMore) return
        viewModelScope.launch {
            _ui.update { it.copy(isLoadingMore = true) }
            try {
                val page = notificationRepository.list(filter = _ui.value.filter, cursor = cursor, limit = 20)
                retireTransient(page.items)
                _ui.update { it.copy(items = it.items + page.items.filter { n -> n.type.persistsInApp }, nextCursor = page.nextCursor) }
            } catch (_: ApiError) {
                // best-effort
            } finally {
                _ui.update { it.copy(isLoadingMore = false) }
            }
        }
    }

    /**
     * Push-only rows are hidden from the list but still unread server-side —
     * left alone, the bell keeps a badge nobody can clear. The push itself was
     * the delivery, so retire them on sight (iOS `retireTransient`).
     */
    private fun retireTransient(items: List<LokipsNotification>) {
        val ids = items.filter { !it.type.persistsInApp && !it.isRead }.map { it.id }
        if (ids.isEmpty()) return
        viewModelScope.launch {
            runCatching { notificationRepository.markSeen(ids) }
            notificationStore.refresh()
        }
    }

    /**
     * Seen-on-view (and taps): marks the given ids read locally (rows stay,
     * styled as read) and tells the server in bulk calls.
     */
    fun markSeen(ids: List<String>) {
        val unseen = ids.filter { id -> _ui.value.items.any { it.id == id && !it.isRead } }
        if (unseen.isEmpty()) return
        _ui.update { state ->
            state.copy(items = state.items.map { if (it.id in unseen) it.copy(isRead = true) else it })
        }
        viewModelScope.launch {
            repeat(unseen.size) { notificationStore.decrementUnread() }
            // The backend takes at most 100 ids per call; a big group can hold more.
            runCatching { unseen.chunked(100).forEach { notificationRepository.markSeen(it) } }
                .onFailure { notificationStore.refresh() }
        }
    }

    /** A tap reads every notification folded into the row, then routes on the newest. */
    fun handleTap(
        group: List<LokipsNotification>,
        onOpenPost: (String) -> Unit,
        onOpenProfile: (String) -> Unit,
        onOpenMessages: () -> Unit,
        onOpenDrops: () -> Unit,
    ) {
        val note = group.firstOrNull() ?: return
        markSeen(group.map { it.id })
        when (note.type) {
            NotificationType.LIKE, NotificationType.REPOST, NotificationType.REPLY, NotificationType.TOOL_LIKE ->
                note.postId?.let(onOpenPost)
            NotificationType.FOLLOW, NotificationType.FOLLOW_REQUEST, NotificationType.FOLLOW_ACCEPTED ->
                note.payload?.userHandle?.let(onOpenProfile)
            NotificationType.MESSAGE -> onOpenMessages()
            NotificationType.DROP_MENTION -> onOpenDrops()
            else -> Unit // tools / account rows have no screen to open yet
        }
    }

    fun respond(req: User, accept: Boolean) {
        viewModelScope.launch {
            _ui.update { it.copy(pendingBusy = it.pendingBusy + req.id) }
            try {
                if (accept) followRepository.acceptRequest(req.id) else followRepository.declineRequest(req.id)
                _ui.update { it.copy(pendingRequests = it.pendingRequests.filterNot { u -> u.id == req.id }) }
            } catch (_: Exception) {
                // best-effort — leave the row in place
            } finally {
                _ui.update { it.copy(pendingBusy = it.pendingBusy - req.id) }
            }
        }
    }
}
