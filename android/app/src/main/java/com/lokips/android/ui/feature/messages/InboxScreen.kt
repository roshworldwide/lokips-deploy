package com.lokips.android.ui.feature.messages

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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.Mail
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.Conversation
import com.lokips.android.store.InboxStore
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Conversation list — port of iOS `InboxView`. Each row shows the other
 * participant's avatar/name, the last-message preview, the relative time, and an
 * unread badge. Driven by the app-scoped [InboxStore] (which polls). Section →
 * hamburger top bar + a compose action.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InboxScreen(
    onOpenConversation: (String) -> Unit,
    onNewMessage: () -> Unit,
    onOpenDrawer: () -> Unit,
    onOpenProfile: (String) -> Unit = {},
    viewModel: InboxViewModel = hiltViewModel(),
) {
    val conversations by viewModel.conversations.collectAsStateWithLifecycle()
    val isLoading by viewModel.isLoading.collectAsStateWithLifecycle()
    val viewerId = LocalCurrentUser.current?.id ?: viewModel.viewerId

    DisposableEffect(Unit) {
        viewModel.onAppear()
        onDispose { }
    }

    InboxContent(
        conversations = conversations,
        viewerId = viewerId,
        isLoading = isLoading,
        onOpenConversation = onOpenConversation,
        onNewMessage = onNewMessage,
        onOpenDrawer = onOpenDrawer,
        onOpenProfile = onOpenProfile,
        onRefresh = { viewModel.refresh() },
    )
}

/**
 * Stateless body of [InboxScreen] — extracted so it can be rendered headlessly
 * (Roborazzi) with mock conversations. Owns only transient UI state (the search
 * text and the pull-to-refresh flag).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun InboxContent(
    conversations: List<Conversation>,
    viewerId: String,
    isLoading: Boolean,
    onOpenConversation: (String) -> Unit,
    onNewMessage: () -> Unit,
    onOpenDrawer: () -> Unit,
    onRefresh: suspend () -> Unit,
    onOpenProfile: (String) -> Unit = {},
) {
    val colors = LokipsTheme.colors
    val scope = rememberCoroutineScope()
    var search by remember { mutableStateOf("") }
    var isRefreshing by remember { mutableStateOf(false) }

    val q = search.trim().lowercase()
    val filtered = remember(conversations, q, viewerId) {
        if (q.isEmpty()) conversations
        else conversations.filter { conv ->
            val other = conv.other(viewerId)
            (other?.name?.lowercase()?.contains(q) == true) || (other?.username?.lowercase()?.contains(q) == true)
        }
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        InboxTopBar(onOpenDrawer = onOpenDrawer, onNewMessage = onNewMessage)
        SearchBar(value = search, onValueChange = { search = it }, onClear = { search = "" })
        HorizontalDivider(color = colors.border)

        when {
            isLoading && filtered.isEmpty() ->
                Box(Modifier.fillMaxWidth().weight(1f).padding(40.dp), Alignment.TopCenter) {
                    CircularProgressIndicator(color = colors.blue)
                }

            filtered.isEmpty() ->
                EmptyStateView(
                    icon = Icons.Outlined.Mail,
                    title = "No messages yet",
                    message = "Start a conversation!",
                    actionLabel = "New Message",
                    onAction = onNewMessage,
                )

            else -> PullToRefreshBox(
                isRefreshing = isRefreshing,
                onRefresh = {
                    isRefreshing = true
                    scope.launch { onRefresh(); isRefreshing = false }
                },
                modifier = Modifier.weight(1f),
            ) {
                LazyColumn(Modifier.fillMaxSize()) {
                    items(filtered, key = { it.id }) { conv ->
                        ConversationRow(
                            conv = conv,
                            viewerId = viewerId,
                            onClick = { onOpenConversation(conv.id) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun InboxTopBar(onOpenDrawer: () -> Unit, onNewMessage: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .fillMaxWidth()
            .height(48.dp)
            .padding(horizontal = 12.dp),
    ) {
        DrawerAvatar(
            size = 30.dp,
            modifier = Modifier.align(Alignment.CenterStart).clickable { onOpenDrawer() },
        )
        Text("Messages", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink, modifier = Modifier.align(Alignment.Center))
        Icon(
            Icons.Filled.Edit, "New message", tint = colors.blue,
            modifier = Modifier.align(Alignment.CenterEnd).size(24.dp).iconClickable { onNewMessage() },
        )
    }
}

@Composable
private fun SearchBar(value: String, onValueChange: (String) -> Unit, onClear: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp)
            .clip(LokipsShapes.pill)
            .background(colors.hover)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Filled.Search, null, tint = colors.muted, modifier = Modifier.size(20.dp))
        Box(Modifier.weight(1f)) {
            if (value.isEmpty()) {
                Text("Search messages", style = LokipsType.sans(15), color = colors.muted)
            }
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
                cursorBrush = SolidColor(colors.blue),
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (value.isNotEmpty()) {
            Icon(
                Icons.Filled.Cancel, "Clear", tint = colors.muted,
                modifier = Modifier.size(18.dp).iconClickable { onClear() },
            )
        }
    }
}

@Composable
private fun ConversationRow(
    conv: Conversation,
    viewerId: String,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val other = conv.other(viewerId)
    val hasUnread = conv.unreadCount > 0

    // The ENTIRE row (avatar, name, preview, date) opens the conversation — nothing
    // in an inbox row navigates to the profile (client report issue 4). The profile
    // is reachable from the conversation's top bar instead.
    //
    // The date and the unread count are NOT part of the text column: they sit in a
    // fixed slot at the right edge (an overlay), and the text column reserves that
    // slot as end padding. So the date's width, or having no date, can never move
    // the name or the preview, and every row's text ends at the same x.
    Box(
        Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 10.dp),
    ) {
        Row(
            Modifier.fillMaxWidth().padding(end = INBOX_DATE_SLOT),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            UserAvatar(name = other?.name ?: "?", imageUrl = other?.avatar, size = 48.dp)

            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                // Display name only — no @username in inbox rows (issue 5).
                NameWithBadges(
                    other?.name ?: "Unknown",
                    other?.isVerified == true,
                    other?.subscriptionTier ?: com.lokips.android.data.model.SubscriptionTier.FREE,
                    style = LokipsType.sans(15, if (hasUnread) FontWeight.Bold else FontWeight.SemiBold),
                    color = colors.ink,
                )
                // One line: a long message ends in "…" instead of growing the row.
                Text(
                    previewText(conv, viewerId),
                    style = LokipsType.sans(14, if (hasUnread) FontWeight.Medium else FontWeight.Normal),
                    color = if (hasUnread) colors.ink else colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        Box(Modifier.matchParentSize()) {
            (conv.lastMessage?.createdAt ?: conv.lastMessageAt)?.let { ts ->
                Text(
                    RelativeTime.inbox(ts),
                    modifier = Modifier.align(Alignment.TopEnd).padding(top = 2.dp),
                    style = LokipsType.sans(12),
                    color = if (hasUnread) colors.blue else colors.muted,
                    maxLines = 1,
                    softWrap = false,
                )
            }
            if (hasUnread) {
                Text(
                    "${conv.unreadCount}",
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .clip(LokipsShapes.pill)
                        .background(colors.blue)
                        .padding(horizontal = 7.dp, vertical = 2.dp),
                    style = LokipsType.sans(11, FontWeight.Bold),
                    color = colors.onBrand,
                )
            }
        }
    }
}

/** The right-hand slot the date and the unread count live in, reserved from every row's text. */
private val INBOX_DATE_SLOT = 64.dp

/** One line: a newline inside a message would otherwise start a second one. */
private fun previewText(conv: Conversation, viewerId: String): String =
    conv.lastMessage?.line(viewerId)?.replace(Regex("\\s*\\n+\\s*"), " ") ?: "Start chatting..."

@HiltViewModel
class InboxViewModel @Inject constructor(
    private val inboxStore: InboxStore,
    sessionManager: SessionManager,
) : ViewModel() {

    val viewerId: String = sessionManager.user?.id ?: ""

    val conversations: StateFlow<List<Conversation>> = inboxStore.conversations
    val isLoading: StateFlow<Boolean> = inboxStore.isLoading

    /** iOS `.task { refresh }`. The store also polls while alive, so just kick one fetch. */
    fun onAppear() {
        viewModelScope.launch { inboxStore.refresh() }
    }

    suspend fun refresh() = inboxStore.refresh()
}
