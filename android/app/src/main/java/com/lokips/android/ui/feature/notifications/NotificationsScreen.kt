package com.lokips.android.ui.feature.notifications

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Cached
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Mail
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.PersonSearch
import androidx.compose.material.icons.outlined.NotificationsOff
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
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.LokipsNotification
import com.lokips.android.data.model.NotificationFilter
import com.lokips.android.data.model.NotificationType
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.NotificationRepository
import com.lokips.android.store.NotificationStore
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import androidx.compose.runtime.snapshotFlow
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Notifications list with horizontal underline filter tabs — port of iOS
 * `NotificationsView`. Tap → mark-read + route to the relevant post / profile.
 * Section, so the top bar carries a hamburger.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationsScreen(
    onOpenDrawer: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenMessages: () -> Unit,
    viewModel: NotificationsViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    LaunchedEffect(ui.filter) { viewModel.refresh() }

    NotificationsContent(
        ui = ui,
        onOpenDrawer = onOpenDrawer,
        onMarkAllRead = { viewModel.markAllRead() },
        onSelectFilter = { viewModel.selectFilter(it) },
        onNotificationClick = { viewModel.handleTap(it, onOpenPost, onOpenProfile, onOpenMessages) },
        onSeen = { viewModel.markSeen(it) },
        onOpenProfile = onOpenProfile,
        onAccept = { viewModel.respond(it, accept = true) },
        onDecline = { viewModel.respond(it, accept = false) },
        onLoadMore = { viewModel.loadMore() },
    )
}

/**
 * Stateless body of [NotificationsScreen] — takes the resolved [ui] state and
 * plain callbacks so it renders identically without a Hilt/VM host (used by the
 * headless Roborazzi render). Behaviour and layout are unchanged from the
 * original screen.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NotificationsContent(
    ui: NotificationsViewModel.UiState,
    onOpenDrawer: () -> Unit,
    onMarkAllRead: () -> Unit,
    onSelectFilter: (NotificationFilter) -> Unit,
    onNotificationClick: (LokipsNotification) -> Unit,
    onSeen: (List<String>) -> Unit = {},
    onOpenProfile: (String) -> Unit,
    onAccept: (User) -> Unit,
    onDecline: (User) -> Unit,
    onLoadMore: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val unreadCount = ui.items.count { !it.isRead }

    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        TopAppBar(
            title = {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Notifications", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
                    if (unreadCount > 0) {
                        Box(
                            modifier = Modifier
                                .background(colors.blue, com.lokips.android.ui.theme.LokipsShapes.pill)
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                "$unreadCount",
                                style = LokipsType.sans(12, FontWeight.Bold),
                                color = Color.White,
                            )
                        }
                    }
                }
            },
            navigationIcon = {
                IconButton(onClick = onOpenDrawer) {
                    DrawerAvatar(size = 26.dp)
                }
            },
            actions = {
                if (unreadCount > 0) {
                    Text(
                        "Mark all read",
                        style = LokipsType.sans(15, FontWeight.SemiBold),
                        color = colors.blue,
                        modifier = Modifier
                            .clickable { onMarkAllRead() }
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        FilterTabs(selected = ui.filter, onSelect = onSelectFilter)
        HorizontalDivider(color = colors.border)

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
            HorizontalDivider(color = colors.border)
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
                // Seen-on-view: whatever notification rows are actually on
                // screen get marked read after a short dwell — scrolling
                // through the page clears the unread highlights, no tap needed.
                val listState = androidx.compose.foundation.lazy.rememberLazyListState()
                LaunchedEffect(listState) {
                    snapshotFlow {
                        listState.layoutInfo.visibleItemsInfo.mapNotNull { it.key as? String }
                    }
                        .debounce(700)
                        .collect { visible -> if (visible.isNotEmpty()) onSeen(visible) }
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
                    item { HorizontalDivider(color = colors.border) }
                }

                items(ui.items, key = { it.id }) { note ->
                    NotificationRow(
                        note = note,
                        onClick = { onNotificationClick(note) },
                    )
                    if (note.id == ui.items.lastOrNull()?.id) {
                        LaunchedEffect(note.id) { onLoadMore() }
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

@Composable
private fun FilterTabs(selected: NotificationFilter, onSelect: (NotificationFilter) -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .height(44.dp)
            .horizontalScroll(rememberScrollState())
            .padding(top = 8.dp),
        verticalAlignment = Alignment.Top,
    ) {
        NotificationFilter.entries.forEach { f ->
            val isSelected = selected == f
            Column(
                modifier = Modifier
                    .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { onSelect(f) },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    f.label,
                    style = LokipsType.sans(15, if (isSelected) FontWeight.Bold else FontWeight.Normal),
                    color = if (isSelected) colors.ink else colors.muted,
                    modifier = Modifier.padding(horizontal = 16.dp),
                )
                Box(
                    Modifier
                        .height(3.dp)
                        .fillMaxWidth()
                        .background(if (isSelected) colors.blue else Color.Transparent, com.lokips.android.ui.theme.LokipsShapes.pill),
                )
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
            Text(req.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
            Text("@${req.username} · wants to follow you", style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
        }
        if (busy) {
            CircularProgressIndicator(color = colors.blue, modifier = Modifier.size(20.dp))
        } else {
            Icon(
                Icons.Filled.Check, "Accept", tint = colors.blue,
                modifier = Modifier.size(26.dp).clickable(remember { MutableInteractionSource() }, null) { onAccept() },
            )
            Icon(
                Icons.Filled.Close, "Decline", tint = colors.muted,
                modifier = Modifier.size(26.dp).clickable(remember { MutableInteractionSource() }, null) { onDecline() },
            )
        }
    }
}

@Composable
private fun NotificationRow(note: LokipsNotification, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    val tint = tintFor(note.type, colors)
    Column(
        Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .background(if (note.isRead) Color.Transparent else colors.blue.copy(alpha = 0.05f)),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier.size(36.dp).background(tint.copy(alpha = 0.16f), CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(iconFor(note.type), null, tint = tint, modifier = Modifier.size(16.dp))
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    val avatar = note.payload?.userAvatar
                    val actorName = note.payload?.userName
                    if (avatar != null && actorName != null) {
                        UserAvatar(name = actorName, imageUrl = avatar, size = 22.dp)
                    }
                    Text(
                        note.summary,
                        style = LokipsType.sans(14, if (note.isRead) FontWeight.Normal else FontWeight.SemiBold),
                        color = colors.ink,
                        maxLines = 2,
                    )
                }
                note.preview?.takeIf { it.isNotEmpty() }?.let { preview ->
                    Text(preview, style = LokipsType.sans(13), color = colors.muted, maxLines = 2)
                }
                Text(RelativeTime.short(note.createdAt), style = LokipsType.sans(12), color = colors.muted)
            }
            if (!note.isRead) {
                Box(Modifier.size(8.dp).background(colors.blue, CircleShape))
            }
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 64.dp))
    }
}

/** Maps the notification type to a Material icon (iOS uses SF Symbols via `iconName`). */
private fun iconFor(type: NotificationType): ImageVector = when (type) {
    NotificationType.FOLLOW, NotificationType.FOLLOW_ACCEPTED -> Icons.Filled.PersonAdd
    NotificationType.FOLLOW_REQUEST -> Icons.Filled.PersonSearch
    NotificationType.LIKE, NotificationType.TOOL_LIKE -> Icons.Filled.Favorite
    NotificationType.REPOST -> Icons.Filled.Cached
    NotificationType.REPLY -> LokipsIcons.Reply
    NotificationType.MESSAGE -> Icons.Filled.Mail
    NotificationType.COLLABORATION_REQUEST,
    NotificationType.COLLABORATION_ACCEPTED,
    NotificationType.COLLABORATION_INVITE -> Icons.Filled.Group
    else -> Icons.Filled.Notifications
}

private fun tintFor(type: NotificationType, colors: com.lokips.android.ui.theme.LokipsColors): Color = when (type) {
    NotificationType.LIKE, NotificationType.TOOL_LIKE -> colors.like
    NotificationType.REPOST -> colors.success
    NotificationType.REPLY -> colors.blue
    NotificationType.MESSAGE -> colors.blue
    NotificationType.FOLLOW, NotificationType.FOLLOW_ACCEPTED -> colors.blue
    NotificationType.FOLLOW_REQUEST -> colors.blue
    NotificationType.COLLABORATION_REQUEST,
    NotificationType.COLLABORATION_ACCEPTED,
    NotificationType.COLLABORATION_INVITE -> colors.success
    NotificationType.TOOL_VERSION_REJECTED -> colors.error
    else -> colors.blue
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

    fun markAllRead() {
        viewModelScope.launch {
            notificationStore.markAllRead()
            refresh()
        }
    }

    /**
     * Seen-on-view: ids currently visible on screen. Marks them read locally
     * (rows stay, styled as read) and tells the server in one bulk call.
     */
    fun markSeen(ids: List<String>) {
        val unseen = ids.filter { id -> _ui.value.items.any { it.id == id && !it.isRead } }
        if (unseen.isEmpty()) return
        _ui.update { state ->
            state.copy(items = state.items.map { if (it.id in unseen) it.copy(isRead = true) else it })
        }
        viewModelScope.launch {
            repeat(unseen.size) { notificationStore.decrementUnread() }
            runCatching { notificationRepository.markSeen(unseen) }
                .onFailure { notificationStore.refresh() }
        }
    }

    fun handleTap(
        note: LokipsNotification,
        onOpenPost: (String) -> Unit,
        onOpenProfile: (String) -> Unit,
        onOpenMessages: () -> Unit,
    ) {
        if (!note.isRead) {
            _ui.update { state ->
                state.copy(items = state.items.map { if (it.id == note.id) it.copy(isRead = true) else it })
            }
            viewModelScope.launch { notificationStore.markRead(note.id) }
        }
        when (note.type) {
            NotificationType.LIKE, NotificationType.REPOST, NotificationType.REPLY, NotificationType.TOOL_LIKE ->
                note.postId?.let(onOpenPost)
            NotificationType.FOLLOW, NotificationType.FOLLOW_REQUEST, NotificationType.FOLLOW_ACCEPTED ->
                note.payload?.userHandle?.let(onOpenProfile)
            NotificationType.MESSAGE -> onOpenMessages()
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
