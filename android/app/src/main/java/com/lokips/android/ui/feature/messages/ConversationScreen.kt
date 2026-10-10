package com.lokips.android.ui.feature.messages

import com.lokips.android.ui.components.iconClickable
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Done
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.IntOffset
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.input.pointer.pointerInput
import kotlin.math.abs
import kotlin.math.roundToInt
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.Message
import com.lokips.android.data.model.SendMessagePayload
import com.lokips.android.data.model.UserStub
import com.lokips.android.data.repository.BlockRepository
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.store.InboxStore
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.ImageViewer
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.feature.search.cssText
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.ByteArrayOutputStream
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import java.util.UUID
import javax.inject.Inject
import kotlin.math.min

/**
 * Thread view + composer — port of web `Messages.tsx` `ChatView`. Bubbles right
 * for own (blue) / left for other (hover surface), grouped into runs (same
 * sender, < 5 min apart): one tail, one time/ticks line and the other's avatar
 * once, on the run's last bubble. Swipe → reply; long-press → action sheet; the
 * photo icon attaches an image. Re-fetches every 6s while open.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ConversationScreen(
    conversationId: String,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    /** A shared non-video post → its detail page. Required: see [MessageBubble]. */
    onOpenPost: (String) -> Unit,
    /** A shared clip → the Clips player starting on it (`VideosRoute(startPostId)`). */
    onOpenClip: (String) -> Unit,
    viewModel: ConversationViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val toast = LocalToastController.current
    val colors = LokipsTheme.colors

    LaunchedEffect(conversationId) { viewModel.start(conversationId) }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        uri?.let { viewModel.attachImage(it) }
    }

    ConversationContent(
        ui = ui,
        viewerId = viewModel.viewerId,
        onBack = onBack,
        onOpenProfile = onOpenProfile,
        // Same rule as a feed video: a clip plays in Clips, anything else
        // opens as a post. Identical for sender and recipient.
        onOpenSharedPost = { post -> if (post.isVideo) onOpenClip(post.id) else onOpenPost(post.id) },
        onReply = { viewModel.setReplyTarget(it) },
        onLongPress = { viewModel.setActionTarget(it) },
        onDeleteMessage = { msg, scope ->
            viewModel.deleteMessage(msg, scope) { err -> toast.show(err, Icons.Filled.Cancel, colors.error) }
        },
        onDismissActions = { viewModel.setActionTarget(null) },
        onLoadOlder = { viewModel.loadOlder() },
        onCancelReply = { viewModel.setReplyTarget(null) },
        onDraftChange = { viewModel.onDraftChange(it) },
        onPickImage = { imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
        onRemoveImage = { viewModel.removeAttachment() },
        onSend = { viewModel.send { toast.show("Send failed", Icons.Filled.Cancel, colors.error) } },
        onToggleBlock = {
            val handle = ui.otherHandle?.let { "@$it" } ?: "user"
            viewModel.toggleBlock(
                onResult = { isBlocked ->
                    if (isBlocked) {
                        // A fresh block ends the thread — leave the screen.
                        toast.show("Blocked $handle")
                        onBack()
                    } else {
                        toast.show("Unblocked $handle")
                    }
                },
                onError = { toast.show(it, Icons.Filled.Cancel, colors.error) },
            )
        },
        onToggleMute = {
            viewModel.toggleMute(
                onResult = { isMuted -> toast.show(if (isMuted) "Muted" else "Unmuted") },
                onError = { toast.show(it, Icons.Filled.Cancel, colors.error) },
            )
        },
        onToggleFollow = {
            viewModel.toggleFollow(onError = { toast.show(it, Icons.Filled.Cancel, colors.error) })
        },
    )
}

/**
 * Stateless body of [ConversationScreen] — extracted so the populated thread can
 * be rendered headlessly (Roborazzi) with mock messages.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ConversationContent(
    ui: ConversationViewModel.UiState,
    viewerId: String,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onReply: (Message) -> Unit,
    onLongPress: (Message) -> Unit = {},
    onDeleteMessage: (Message, String) -> Unit = { _, _ -> },
    onDismissActions: () -> Unit = {},
    onLoadOlder: () -> Unit,
    onCancelReply: () -> Unit,
    onDraftChange: (String) -> Unit,
    onPickImage: () -> Unit,
    onRemoveImage: () -> Unit,
    onSend: () -> Unit,
    onToggleBlock: () -> Unit = {},
    onToggleMute: () -> Unit = {},
    onToggleFollow: () -> Unit = {},
    onOpenSharedPost: (Message.SharedPost) -> Unit = {},
) {
    val colors = LokipsTheme.colors
    // Hoisted here, not kept per bubble: the 6s poll scrolls the list to a new
    // message, which would dispose an off-screen bubble and its open viewer.
    var viewingImage by remember { mutableStateOf<String?>(null) }

    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background)
            // Lift the composer above the keyboard (ime) and, when it's closed,
            // above the gesture/navigation bar. union() = max per side, so the
            // two never double-count. Top inset is handled by the shell.
            .windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars)),
    ) {
        TopAppBar(
            title = {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.clickable(enabled = ui.otherHandle != null, interactionSource = remember { MutableInteractionSource() }, indication = null) {
                        ui.otherHandle?.let(onOpenProfile)
                    },
                ) {
                    UserAvatar(name = ui.otherName ?: "?", imageUrl = ui.otherAvatar, size = 40.dp)
                    Column {
                        Text(
                            ui.otherName ?: "Conversation",
                            style = cssText(15, 20f, FontWeight.Bold),
                            color = colors.ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        ui.otherHandle?.let {
                            Text("@$it", style = cssText(13, 16f), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink)
                }
            },
            actions = {
                var showMenu by remember { mutableStateOf(false) }
                Box {
                    IconButton(onClick = { showMenu = true }) {
                        Icon(Icons.Filled.MoreVert, "More", tint = colors.ink)
                    }
                    DropdownMenu(expanded = showMenu, onDismissRequest = { showMenu = false }) {
                        DropdownMenuItem(
                            leadingIcon = { Icon(Icons.Outlined.AccountCircle, null, tint = colors.ink) },
                            text = { Text("View profile") },
                            onClick = { showMenu = false; ui.otherHandle?.let(onOpenProfile) },
                        )
                        DropdownMenuItem(
                            leadingIcon = { Icon(Icons.Outlined.PersonAdd, null, tint = colors.ink) },
                            text = { Text(if (ui.isFollowing) "Unfollow" else "Follow") },
                            onClick = { showMenu = false; onToggleFollow() },
                        )
                        DropdownMenuItem(
                            leadingIcon = { Icon(Icons.Outlined.NotificationsOff, null, tint = colors.ink) },
                            text = { Text(if (ui.isMuted) "Unmute" else "Mute") },
                            onClick = { showMenu = false; onToggleMute() },
                        )
                        DropdownMenuItem(
                            leadingIcon = { Icon(Icons.Outlined.Block, null, tint = colors.error) },
                            text = { Text(if (ui.isBlocked) "Unblock" else "Block", color = colors.error) },
                            onClick = { showMenu = false; onToggleBlock() },
                        )
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        MessagesList(
            ui = ui,
            viewerId = viewerId,
            onReply = onReply,
            onLongPress = onLongPress,
            onLoadOlder = onLoadOlder,
            onOpenSharedPost = onOpenSharedPost,
            onOpenImage = { viewingImage = it },
            modifier = Modifier.weight(1f),
        )

        HorizontalDivider(color = colors.border)
        ReplyChip(ui = ui, viewerId = viewerId, onCancel = onCancelReply)
        Composer(
            ui = ui,
            onDraftChange = onDraftChange,
            onPickImage = onPickImage,
            onRemoveImage = onRemoveImage,
            onSend = onSend,
        )
    }

    // Long-press action sheet: Copy / Delete for me / Delete for everyone.
    ui.actionTarget?.let { target ->
        MessageActionSheet(
            message = target,
            isMine = target.isMine(viewerId),
            onDismiss = onDismissActions,
            onDelete = { scope -> onDeleteMessage(target, scope) },
        )
    }

    viewingImage?.let { url -> ImageViewer(imageUrl = url, onDismiss = { viewingImage = null }) }
}

/** WhatsApp-style bottom sheet shown after a 1.5s press on a bubble. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MessageActionSheet(
    message: Message,
    isMine: Boolean,
    onDismiss: () -> Unit,
    onDelete: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    val clipboard = LocalClipboardManager.current
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = colors.background) {
        Column(Modifier.fillMaxWidth().padding(bottom = 24.dp)) {
            SheetRow("Copy", colors.ink) {
                clipboard.setText(AnnotatedString(message.body))
                onDismiss()
            }
            SheetRow("Delete for me", colors.ink) { onDelete("me") }
            if (isMine) {
                SheetRow("Delete for everyone", colors.error) { onDelete("everyone") }
            }
        }
    }
}

@Composable
private fun SheetRow(label: String, color: Color, onClick: () -> Unit) {
    Text(
        label,
        style = LokipsType.sans(16, FontWeight.SemiBold),
        color = color,
        modifier = Modifier.fillMaxWidth().clickable { onClick() }.padding(horizontal = 20.dp, vertical = 16.dp),
    )
}

@Composable
private fun MessagesList(
    ui: ConversationViewModel.UiState,
    viewerId: String,
    onReply: (Message) -> Unit,
    onLongPress: (Message) -> Unit,
    onLoadOlder: () -> Unit,
    onOpenSharedPost: (Message.SharedPost) -> Unit,
    onOpenImage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    // The list holds more rows than messages (date separators, "load older"), so
    // scrolling to `messages.size - 1` stopped short and a message the 6s poll
    // brought in sat below the fold until the user left and came back.
    val itemCount = (if (ui.hasOlder) 1 else 0) + ui.messages.size +
        ui.messages.indices.count { shouldShowDate(ui.messages[it], ui.messages.getOrNull(it - 1)) }
    // Born already at the bottom (re-made when the first messages arrive), so
    // opening a chat never visibly scrolls down from the top.
    val listState = remember(ui.messages.isEmpty()) {
        androidx.compose.foundation.lazy.LazyListState(firstVisibleItemIndex = (itemCount - 1).coerceAtLeast(0))
    }
    LaunchedEffect(itemCount) {
        if (ui.messages.isNotEmpty()) listState.animateScrollToItem(itemCount - 1)
    }

    when {
        ui.isLoading && ui.messages.isEmpty() ->
            Box(modifier.fillMaxWidth(), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

        ui.messages.isEmpty() ->
            Column(
                modifier = modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 60.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("✉️", style = LokipsType.sans(40))
                Text(
                    "Start a conversation with ${ui.otherName ?: "them"}",
                    style = LokipsType.sans(16, FontWeight.SemiBold),
                    color = colors.ink,
                )
                Text(
                    "Messages are private between you two.",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                )
            }

        // Spacing lives on each row (2dp inside a run, 12dp after it), not here.
        else -> LazyColumn(
            state = listState,
            modifier = modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
        ) {
            if (ui.hasOlder) {
                item(key = "load-older") {
                    LoadOlderButton(loading = ui.loadingOlder, onClick = onLoadOlder)
                }
            }
            ui.messages.forEachIndexed { index, message ->
                val previous = if (index > 0) ui.messages[index - 1] else null
                if (shouldShowDate(message, previous)) {
                    item(key = "date-${message.id}") { DateSeparator(message.createdAt) }
                }
                item(key = message.id) {
                    val (first, last) = runEdges(ui.messages, index)
                    MessageBubble(
                        message = message,
                        first = first,
                        last = last,
                        viewerId = viewerId,
                        otherName = ui.otherName,
                        otherAvatar = ui.otherAvatar,
                        otherDeliveredAt = ui.otherDeliveredAt,
                        quoted = message.replyTo?.let { id -> ui.messages.firstOrNull { it.id == id } },
                        onReply = onReply,
                        onLongPress = onLongPress,
                        onOpenSharedPost = onOpenSharedPost,
                        onOpenImage = onOpenImage,
                    )
                }
            }
        }
    }
}

@Composable
private fun LoadOlderButton(loading: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().padding(vertical = 8.dp), Alignment.Center) {
        Row(
            modifier = Modifier
                .clip(com.lokips.android.ui.theme.LokipsShapes.pill)
                .background(colors.hover)
                .clickable(enabled = !loading) { onClick() }
                .padding(horizontal = 18.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (loading) {
                CircularProgressIndicator(color = colors.muted, strokeWidth = 2.dp, modifier = Modifier.size(14.dp))
            }
            Text("Load older messages", style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.muted)
        }
    }
}

/** Plain centred day label; with the 12dp after a run above it, 16dp each side. */
@Composable
private fun DateSeparator(ts: Long) {
    Text(
        dayLabel(ts),
        style = cssText(13, 16f, FontWeight.Medium),
        color = LokipsTheme.colors.muted,
        textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 16.dp),
    )
}

/**
 * §3: "Card height = media height. No extra caption block." The card is only
 * the photo or video — the post's own text is deliberately not rendered, and
 * the sender's note is a separate bubble above. Overlays match the Send screen:
 * handle pill lower-right, type badge upper-right. Port of iOS
 * `ConversationView.sharedPostCard`; keep the two in step.
 */
@Composable
private fun SharedPostCard(post: Message.SharedPost?, onOpen: (Message.SharedPost) -> Unit) {
    val colors = LokipsTheme.colors
    if (post == null) {
        // `sharedPostId` set but no post: deleted after sharing. Distinguishable
        // from "never shared", which is why the id stays set.
        Text(
            "This post is no longer available",
            style = LokipsType.sans(13),
            color = colors.muted,
            modifier = Modifier
                .widthIn(max = 240.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(colors.hover)
                .padding(12.dp),
        )
        return
    }
    Box(
        modifier = Modifier
            .size(width = 240.dp, height = 260.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(Color.Black)
            // §3: "Tap card opens the original post." This clickable always
            // existed; the tap died because no caller passed a handler — the
            // bubble's `onOpenPost = {}` default was never overridden.
            .clickable { onOpen(post) },
        contentAlignment = Alignment.Center,
    ) {
        AsyncImage(
            model = post.firstMediaUrl,
            contentDescription = null,
            // Fit, never crop — the media rule applies here too.
            contentScale = ContentScale.Fit,
            modifier = Modifier.fillMaxSize(),
        )
        // Play button only on video, per the spec.
        if (post.isVideo) {
            Icon(
                Icons.Filled.PlayArrow,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(40.dp),
            )
        }
        Box(
            Modifier.align(Alignment.TopEnd).padding(6.dp).size(24.dp)
                .clip(CircleShape).background(Color.Black.copy(alpha = 0.6f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                if (post.isVideo) Icons.Filled.Videocam else Icons.Filled.Image,
                contentDescription = if (post.isVideo) "Video" else "Photo",
                tint = Color.White,
                modifier = Modifier.size(13.dp),
            )
        }
        post.author?.let { author ->
            Row(
                Modifier.align(Alignment.BottomEnd).padding(6.dp)
                    .clip(RoundedCornerShape(50)).background(Color.Black.copy(alpha = 0.55f))
                    .padding(horizontal = 7.dp, vertical = 3.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                AsyncImage(
                    model = author.avatar,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(16.dp).clip(CircleShape),
                )
                Spacer(Modifier.size(4.dp))
                Text(
                    "@${author.username}",
                    style = LokipsType.sans(11, FontWeight.SemiBold),
                    color = Color.White,
                )
            }
        }
    }
}

@Composable
private fun MessageBubble(
    message: Message,
    /** First / last bubble of its run ([runEdges]): corners, avatar, meta line. */
    first: Boolean,
    last: Boolean,
    viewerId: String,
    otherName: String?,
    otherAvatar: String?,
    otherDeliveredAt: Long,
    /** The message this one replies to, when it's loaded. */
    quoted: Message?,
    onReply: (Message) -> Unit,
    onLongPress: (Message) -> Unit,
    /**
     * §3: tapping a share card opens the original post. Deliberately NOT
     * defaulted any more: a `= {}` default here is exactly how the card shipped
     * dead on both sides of the chat.
     */
    onOpenSharedPost: (Message.SharedPost) -> Unit,
    /** Tapping a photo opens it full screen ([ImageViewer]). */
    onOpenImage: (String) -> Unit,
) {
    val isMine = message.isMine(viewerId)
    val isShare = !message.deletedForEveryone && message.sharedPostId != null

    Column(Modifier.fillMaxWidth().padding(bottom = if (last) 12.dp else 2.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp, if (isMine) Alignment.End else Alignment.Start),
            verticalAlignment = Alignment.Bottom,
        ) {
            // The other's avatar once per run, beside its last bubble.
            if (!isMine) {
                if (last) {
                    UserAvatar(name = otherName ?: "?", imageUrl = otherAvatar, size = 28.dp)
                } else {
                    Spacer(Modifier.size(28.dp))
                }
            }

            // WhatsApp gestures: drag the bubble sideways to reply to that exact
            // message; press and hold 1.5s for the action sheet.
            var dragX by remember(message.id) { mutableFloatStateOf(0f) }
            // 40dp ≈ WhatsApp's travel — 56dp proved too far on small screens
            // ("can't swipe to reply" report).
            val swipeTriggerPx = with(LocalDensity.current) { 40.dp.toPx() }
            Column(
                modifier = Modifier
                    .widthIn(max = 280.dp)
                    .offset { IntOffset(dragX.roundToInt(), 0) }
                    .pointerInput(message.id) {
                        detectHorizontalDragGestures(
                            onDragEnd = {
                                if (abs(dragX) >= swipeTriggerPx) onReply(message)
                                dragX = 0f
                            },
                            onDragCancel = { dragX = 0f },
                        ) { _, delta ->
                            dragX = (dragX + delta).coerceIn(-90f, 90f)
                        }
                    }
                    .pointerInput(message.id) {
                        detectTapGestures(
                            onLongPress = { onLongPress(message) },
                        )
                    },
                horizontalAlignment = if (isMine) Alignment.End else Alignment.Start,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                // §3 inbox share card. The sender's note is a normal bubble ABOVE
                // the card rather than a caption attached to it.
                if (!isShare || message.body.isNotEmpty() || quoted != null) {
                    BubbleBody(
                        message = message,
                        isMine = isMine,
                        first = first,
                        last = last,
                        quoted = quoted,
                        viewerId = viewerId,
                        otherName = otherName,
                        onOpenImage = onOpenImage,
                    )
                }
                if (isShare) SharedPostCard(post = message.sharedPost, onOpen = onOpenSharedPost)
            }
        }

        if (last) {
            MessageMetaRow(
                message = message,
                isMine = isMine,
                otherDeliveredAt = otherDeliveredAt,
                modifier = Modifier
                    .align(if (isMine) Alignment.End else Alignment.Start)
                    // Theirs lines up with the bubble: 28dp avatar + 8dp gap.
                    .padding(start = if (isMine) 0.dp else 36.dp, top = 4.dp),
            )
        }
    }
}

/**
 * One bubble: reply quote, photo, document, then the text. Mine blue / theirs
 * hover; a tombstone is outlined, italic and muted.
 */
@Composable
private fun BubbleBody(
    message: Message,
    isMine: Boolean,
    first: Boolean,
    last: Boolean,
    quoted: Message?,
    viewerId: String,
    otherName: String?,
    onOpenImage: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    val deleted = message.deletedForEveryone
    // A document's file also lives in mediaUrl — only a real photo renders (and
    // opens) as an image.
    val photoUrl = message.mediaUrl?.takeIf { message.document == null && !deleted }
    val pending = message.id.startsWith("tmp-") && !message.sendFailed
    val shape = bubbleShape(isMine, first, last)
    val content = when {
        deleted -> colors.muted
        isMine -> colors.onBrand
        else -> colors.ink
    }
    val bodyStyle = cssText(15, 20f)

    Column(
        modifier = Modifier
            // A photo bubble has a fixed width the image fills; a text bubble
            // hugs its widest line so the quote block spans the whole bubble.
            .then(if (photoUrl != null) Modifier.width(240.dp) else Modifier.width(IntrinsicSize.Max))
            .alpha(if (pending) 0.6f else 1f)
            .clip(shape)
            .then(
                if (deleted) Modifier.border(1.dp, colors.border, shape)
                else Modifier.background(if (isMine) colors.blue else colors.hover),
            )
            .padding(if (photoUrl != null) PaddingValues(4.dp) else PaddingValues(horizontal = 14.dp, vertical = 8.dp)),
    ) {
        if (deleted) {
            Text("This message was deleted", style = bodyStyle.copy(fontStyle = FontStyle.Italic), color = content)
        } else {
            quoted?.let {
                ReplyQuote(
                    quoted = it,
                    label = if (it.senderId == viewerId) "You" else (otherName ?: "Them"),
                    isMine = isMine,
                    content = content,
                    modifier = Modifier.padding(
                        start = if (photoUrl != null) 4.dp else 0.dp,
                        end = if (photoUrl != null) 4.dp else 0.dp,
                        top = if (photoUrl != null) 4.dp else 0.dp,
                        bottom = 6.dp,
                    ),
                )
            }

            photoUrl?.let { url ->
                AsyncImage(
                    model = url,
                    contentDescription = "Photo",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 120.dp, max = 320.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(colors.hover)
                        .clickable { onOpenImage(url) },
                )
            }

            message.document?.let { doc ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = if (message.body.isNotEmpty()) 6.dp else 0.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(insetFill(isMine))
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Icon(Icons.Filled.Description, null, tint = content, modifier = Modifier.size(24.dp))
                    Column {
                        Text(
                            doc.name,
                            style = cssText(14, 20f, FontWeight.SemiBold),
                            color = content,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(formatBytes(doc.size), style = cssText(12, 16f), color = content.copy(alpha = 0.7f))
                    }
                }
            }

            if (message.body.isNotEmpty()) {
                Text(
                    message.body,
                    style = bodyStyle,
                    color = content,
                    modifier = if (photoUrl != null) Modifier.padding(start = 10.dp, end = 10.dp, top = 6.dp, bottom = 4.dp) else Modifier,
                )
            }
        }
    }
}

/** Web's run corners: 20 on the outside, 6 where a run's bubbles meet, 4 on its tail. */
private fun bubbleShape(isMine: Boolean, first: Boolean, last: Boolean): RoundedCornerShape {
    val joined = if (first) 20.dp else 6.dp
    val tail = if (last) 4.dp else 6.dp
    return if (isMine) {
        RoundedCornerShape(topStart = 20.dp, topEnd = joined, bottomEnd = tail, bottomStart = 20.dp)
    } else {
        RoundedCornerShape(topStart = joined, topEnd = 20.dp, bottomEnd = 20.dp, bottomStart = tail)
    }
}

/** Tint behind the quote and document blocks inside a bubble. */
@Composable
private fun insetFill(isMine: Boolean): Color {
    val colors = LokipsTheme.colors
    return when {
        isMine -> colors.onBrand.copy(alpha = 0.15f)
        colors.isDark -> colors.ink.copy(alpha = 0.10f)
        else -> colors.ink.copy(alpha = 0.05f)
    }
}

/** The replied-to message inside a bubble: 3dp start bar, sender, two lines. */
@Composable
private fun ReplyQuote(quoted: Message, label: String, isMine: Boolean, content: Color, modifier: Modifier) {
    val bar = if (isMine) LokipsTheme.colors.onBrand.copy(alpha = 0.7f) else LokipsTheme.colors.blue
    Column(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(insetFill(isMine))
            .drawBehind { drawRect(bar, size = Size(3.dp.toPx(), size.height)) }
            .padding(start = 13.dp, end = 10.dp, top = 6.dp, bottom = 6.dp),
    ) {
        Text(label, style = cssText(13, 18f, FontWeight.SemiBold), color = content, maxLines = 1)
        Text(
            quoteText(quoted),
            style = cssText(13, 18f),
            color = content.copy(alpha = 0.9f),
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/**
 * Under a run's last bubble: sent time ("h:mm AM/PM") plus, for the viewer's
 * own messages, a spinner while sending, then ticks — one = sent, two grey =
 * delivered (the recipient's app has fetched it), two blue = read (they opened
 * the chat). A failed send shows "Failed to send" instead.
 */
@Composable
private fun MessageMetaRow(message: Message, isMine: Boolean, otherDeliveredAt: Long, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        if (message.sendFailed) {
            // Delivery failed (e.g. blocked): no ticks.
            Text("Failed to send", style = cssText(12, 16f, FontWeight.SemiBold), color = colors.error)
            Icon(Icons.Outlined.ErrorOutline, null, tint = colors.error, modifier = Modifier.size(12.dp))
        } else {
            Text(bubbleTime(message.createdAt), style = cssText(12, 16f), color = colors.muted)
            if (isMine && !message.deletedForEveryone) {
                if (message.id.startsWith("tmp-")) {
                    CircularProgressIndicator(color = colors.muted, strokeWidth = 1.5.dp, modifier = Modifier.size(12.dp))
                } else {
                    val (icon, tint, label) = when {
                        message.readAt != null -> Triple(Icons.Filled.DoneAll, colors.blue, "Read")
                        message.createdAt <= otherDeliveredAt -> Triple(Icons.Filled.DoneAll, colors.muted, "Delivered")
                        else -> Triple(Icons.Filled.Done, colors.muted, "Sent")
                    }
                    Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(15.dp))
                }
            }
        }
    }
}

/** "3:42 PM" in the device's timezone. */
private fun bubbleTime(epochMs: Long): String =
    java.time.Instant.ofEpochMilli(epochMs)
        .atZone(java.time.ZoneId.systemDefault())
        .format(java.time.format.DateTimeFormatter.ofPattern("h:mm a"))

@Composable
private fun ReplyChip(ui: ConversationViewModel.UiState, viewerId: String, onCancel: () -> Unit) {
    val colors = LokipsTheme.colors
    val target = ui.replyingTo ?: return
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(colors.surface)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(LokipsIcons.Reply, null, tint = colors.blue, modifier = Modifier.size(18.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(0.dp)) {
            Text(
                "Replying to ${if (target.isMine(viewerId)) "yourself" else (ui.otherName ?: "them")}",
                style = LokipsType.sans(12, FontWeight.SemiBold),
                color = colors.ink,
            )
            Text(target.preview, style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
        }
        Icon(
            Icons.Filled.Cancel, "Cancel reply", tint = colors.muted,
            modifier = Modifier.size(20.dp).iconClickable { onCancel() },
        )
    }
}

/**
 * Web composer: one rounded hover-tinted field holding the photo button, the
 * text and the send button (blue once there's something to send). The picked
 * photo's thumbnail sits above it while it uploads.
 */
@Composable
private fun Composer(
    ui: ConversationViewModel.UiState,
    onDraftChange: (String) -> Unit,
    onPickImage: () -> Unit,
    onRemoveImage: () -> Unit,
    onSend: () -> Unit,
) {
    val colors = LokipsTheme.colors
    // Page background, not surface: in dark mode surface == hover and the
    // field would vanish into it.
    Column(Modifier.fillMaxWidth().background(colors.background).padding(horizontal = 12.dp, vertical = 10.dp)) {
        if (ui.attachedImageUri != null) {
            Row(
                Modifier.fillMaxWidth().padding(bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box {
                    AsyncImage(
                        model = ui.attachedImageUri,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.size(64.dp).clip(RoundedCornerShape(10.dp)),
                    )
                    Icon(
                        Icons.Filled.Cancel, "Remove image", tint = colors.ink,
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .size(20.dp)
                            .clip(CircleShape)
                            .background(colors.background)
                            .clickable(remember { MutableInteractionSource() }, null) { onRemoveImage() },
                    )
                }
                if (ui.uploadingAttachment) {
                    CircularProgressIndicator(color = colors.blue, modifier = Modifier.padding(start = 8.dp).size(20.dp))
                }
            }
        }

        val canSend = ui.canSend && !ui.isSending
        val textStyle = cssText(15, 20f)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(colors.hover)
                .padding(horizontal = 6.dp, vertical = 4.dp),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            IconButton(onClick = onPickImage, enabled = !ui.uploadingAttachment, modifier = Modifier.size(36.dp)) {
                Icon(Icons.Filled.Image, "Send a photo", tint = colors.blue, modifier = Modifier.size(20.dp))
            }
            Box(Modifier.weight(1f).padding(vertical = 8.dp)) {
                if (ui.draft.isEmpty()) {
                    Text("Start a new message", style = textStyle, color = colors.muted, maxLines = 1)
                }
                BasicTextField(
                    value = ui.draft,
                    onValueChange = onDraftChange,
                    textStyle = textStyle.copy(color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    maxLines = 6,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            IconButton(onClick = onSend, enabled = canSend, modifier = Modifier.size(36.dp)) {
                Icon(
                    Icons.AutoMirrored.Filled.Send, "Send",
                    tint = if (canSend) colors.blue else colors.muted.copy(alpha = 0.6f),
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}

// MARK: - Helpers

private fun shouldShowDate(message: Message, previous: Message?): Boolean {
    if (previous == null) return true
    return localDate(message.createdAt) != localDate(previous.createdAt)
}

private fun localDate(unixMs: Long, zone: ZoneId = ZoneId.systemDefault()): LocalDate =
    Instant.ofEpochMilli(unixMs).atZone(zone).toLocalDate()

private fun dayLabel(ts: Long): String = dayLabel(localDate(ts), localDate(System.currentTimeMillis()))

/** Web `dayLabel`: "Today", "Yesterday", a weekday within the week, else "Oct 3" (+ year when not this year). */
internal fun dayLabel(date: LocalDate, today: LocalDate): String {
    val days = ChronoUnit.DAYS.between(date, today)
    return when {
        days == 0L -> "Today"
        days == 1L -> "Yesterday"
        days in 2L..6L -> DateTimeFormatter.ofPattern("EEEE", Locale.US).format(date)
        date.year == today.year -> DateTimeFormatter.ofPattern("MMM d", Locale.US).format(date)
        else -> DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US).format(date)
    }
}

internal const val RUN_GAP_MS = 5 * 60 * 1000L

/**
 * Web `sameRun`: same sender, under 5 minutes apart. Also the same local day,
 * because a date separator between two messages breaks the run on web too.
 */
internal fun sameRun(a: Message?, b: Message?, zone: ZoneId = ZoneId.systemDefault()): Boolean =
    a != null && b != null && a.senderId == b.senderId &&
        abs(b.createdAt - a.createdAt) < RUN_GAP_MS &&
        localDate(a.createdAt, zone) == localDate(b.createdAt, zone)

/** (first, last) of the run holding `messages[index]`. A failed send always ends its run so "Failed to send" shows. */
internal fun runEdges(messages: List<Message>, index: Int, zone: ZoneId = ZoneId.systemDefault()): Pair<Boolean, Boolean> {
    val message = messages[index]
    val first = !sameRun(messages.getOrNull(index - 1), message, zone)
    val last = message.sendFailed || !sameRun(message, messages.getOrNull(index + 1), zone)
    return first to last
}

/** The quoted line in a reply: the text, else what the message carries. A document's file rides in mediaUrl, so it's checked first. */
internal fun quoteText(m: Message): String = m.body.ifEmpty {
    when {
        m.document != null -> m.document.name
        m.mediaUrl != null -> "Photo"
        m.sharedPostId != null -> "Shared a post"
        else -> "Message"
    }
}

private fun formatBytes(bytes: Int): String {
    if (bytes < 1024) return "$bytes B"
    val kb = bytes / 1024.0
    if (kb < 1024) return String.format(Locale.US, "%.0f KB", kb)
    return String.format(Locale.US, "%.1f MB", kb / 1024.0)
}

@HiltViewModel
class ConversationViewModel @Inject constructor(
    @ApplicationContext private val context: Context,
    private val messageRepository: MessageRepository,
    private val uploadRepository: UploadRepository,
    private val blockRepository: BlockRepository,
    private val followRepository: FollowRepository,
    private val inboxStore: InboxStore,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val messages: List<Message> = emptyList(),
        val otherId: String? = null,
        val otherName: String? = null,
        val otherHandle: String? = null,
        val otherAvatar: String? = null,
        val isBlocked: Boolean = false,
        val isMuted: Boolean = false,
        val isFollowing: Boolean = false,
        val isLoading: Boolean = false,
        val hasOlder: Boolean = false,
        val loadingOlder: Boolean = false,
        val draft: String = "",
        val isSending: Boolean = false,
        val replyingTo: Message? = null,
        val attachedImageUri: Uri? = null,
        val uploadedMediaUrl: String? = null,
        val uploadingAttachment: Boolean = false,
        val error: ApiError? = null,
        /** The other participant's delivery watermark (epoch ms): my messages
         *  with createdAt <= this show the second (delivered) tick. */
        val otherDeliveredAt: Long = 0L,
        /** Message whose long-press action sheet is open (null = closed). */
        val actionTarget: Message? = null,
    ) {
        val canSend: Boolean
            get() = draft.trim().isNotEmpty() || uploadedMediaUrl != null
    }

    val viewerId: String = sessionManager.user?.id ?: ""

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var conversationId: String = ""
    private var hasInitialized = false
    private var pollJob: Job? = null
    /** Cursor to the next (older) page; captured from the first load, advanced by loadOlder(). */
    private var olderCursor: String? = null

    /** Open/close the long-press action sheet for a message. */
    fun setActionTarget(message: Message?) {
        _ui.update { it.copy(actionTarget = message) }
    }

    /**
     * Delete a message. `scope` is "me" (hide locally) or "everyone"
     * (tombstone for both sides — sender only).
     */
    fun deleteMessage(message: Message, scope: String, onError: (String) -> Unit) {
        _ui.update { it.copy(actionTarget = null) }
        viewModelScope.launch {
            runCatching { messageRepository.deleteMessage(conversationId, message.id, scope) }
                .onSuccess {
                    _ui.update { st ->
                        st.copy(
                            messages = if (scope == "everyone") {
                                st.messages.map { m ->
                                    if (m.id == message.id) {
                                        m.copy(body = "", mediaUrl = null, document = null, deletedForEveryone = true)
                                    } else m
                                }
                            } else {
                                st.messages.filter { m -> m.id != message.id }
                            },
                        )
                    }
                }
                .onFailure { onError((it as? ApiError)?.message ?: "Couldn't delete this message.") }
        }
    }

    fun start(conversationId: String) {
        if (hasInitialized) return
        hasInitialized = true
        this.conversationId = conversationId

        // Seed the header from the inbox cache so it paints instantly. This is
        // empty for a brand-new chat — load() then fills it from the response's
        // `participants`, which is the authoritative source.
        inboxStore.conversations.value.firstOrNull { it.id == conversationId }
            ?.other(viewerId)
            ?.let { other -> applyOther(other) }

        viewModelScope.launch {
            load(initial = true)
            inboxStore.optimisticallyMarkRead(conversationId)
            runCatching { messageRepository.markRead(conversationId) }
            refreshRelationship()
        }
        pollJob = viewModelScope.launch {
            while (isActive) {
                delay(6_000)
                load()
            }
        }
    }

    override fun onCleared() {
        pollJob?.cancel()
        super.onCleared()
    }

    /** Adopt a participant as "the other person" for the header + menu. */
    private fun applyOther(other: UserStub) = _ui.update {
        it.copy(
            otherId = other.id,
            otherName = other.name,
            otherHandle = other.username,
            otherAvatar = other.avatar,
            isFollowing = sessionManager.user?.followingList?.contains(other.id) == true,
        )
    }

    /** Block/mute state for the menu labels — the lists are small and cached server-side. */
    private suspend fun refreshRelationship() {
        val otherId = _ui.value.otherId ?: return
        runCatching { blockRepository.blocked() }
            .onSuccess { list -> _ui.update { it.copy(isBlocked = list.any { u -> u.id == otherId }) } }
        runCatching { blockRepository.muted() }
            .onSuccess { list -> _ui.update { it.copy(isMuted = list.any { u -> u.id == otherId }) } }
    }

    private suspend fun load(initial: Boolean = false) {
        // Only show the spinner on the first load. The 6s poll must not flip
        // isLoading, or an empty/new thread flashes the loading state each cycle.
        if (initial) _ui.update { it.copy(isLoading = it.messages.isEmpty()) }
        try {
            // No cursor = newest page; the initial load captures the older-cursor for pagination.
            val page = messageRepository.messages(conversationId, cursor = null, limit = 50)
            // The thread response names its participants — resolve the header from
            // it on EVERY load so a brand-new chat titles correctly right away.
            page.participants.firstOrNull { it.id != viewerId }?.let { other ->
                applyOther(other)
                // Delivery watermark for the ticks; monotone so a stale poll
                // can never demote "delivered" back to "sent".
                _ui.update { it.copy(otherDeliveredAt = maxOf(it.otherDeliveredAt, other.lastDeliveredAt ?: 0L)) }
            }
            // Merge by id, keep ascending (oldest-first) order.
            val byId = LinkedHashMap<String, Message>()
            _ui.value.messages.forEach { byId[it.id] = it }
            page.messages.forEach { byId[it.id] = it }
            val merged = byId.values.sortedBy { it.createdAt }
            if (initial) olderCursor = page.nextCursor
            _ui.update {
                it.copy(
                    messages = merged,
                    error = null,
                    hasOlder = if (initial) page.nextCursor != null else it.hasOlder,
                )
            }
        } catch (e: ApiError) {
            _ui.update { it.copy(error = e) }
        } finally {
            if (initial) _ui.update { it.copy(isLoading = false) }
        }
    }

    /** Fetch the next older page (cursor-based) and prepend it — mirrors web loadOlderMessages. */
    fun loadOlder() {
        val cursor = olderCursor ?: return
        if (_ui.value.loadingOlder) return
        _ui.update { it.copy(loadingOlder = true) }
        viewModelScope.launch {
            try {
                val page = messageRepository.messages(conversationId, cursor = cursor, limit = 50)
                val byId = LinkedHashMap<String, Message>()
                page.messages.forEach { byId[it.id] = it }
                _ui.value.messages.forEach { byId[it.id] = it }
                val merged = byId.values.sortedBy { it.createdAt }
                olderCursor = page.nextCursor
                _ui.update { it.copy(messages = merged, hasOlder = page.nextCursor != null, loadingOlder = false) }
            } catch (_: ApiError) {
                _ui.update { it.copy(loadingOlder = false) }
            }
        }
    }

    // MARK: - Overflow-menu actions (block / mute / follow)

    /**
     * Block or unblock the other participant. [onResult] receives the resulting
     * `isBlocked` so the screen can pop back — a fresh block makes this thread
     * unreachable.
     */
    fun toggleBlock(onResult: (Boolean) -> Unit = {}, onError: (String) -> Unit = {}) {
        val otherId = _ui.value.otherId ?: return
        val wasBlocked = _ui.value.isBlocked
        viewModelScope.launch {
            runCatching {
                if (wasBlocked) blockRepository.unblock(otherId) else blockRepository.block(otherId)
            }.onSuccess { isBlocked ->
                _ui.update { it.copy(isBlocked = isBlocked) }
                inboxStore.refresh()
                onResult(isBlocked)
            }.onFailure { e ->
                onError((e as? ApiError)?.message ?: "Couldn't update block")
            }
        }
    }

    fun toggleMute(onResult: (Boolean) -> Unit = {}, onError: (String) -> Unit = {}) {
        val otherId = _ui.value.otherId ?: return
        val wasMuted = _ui.value.isMuted
        viewModelScope.launch {
            runCatching {
                if (wasMuted) blockRepository.unmute(otherId) else blockRepository.mute(otherId)
            }.onSuccess { isMuted ->
                _ui.update { it.copy(isMuted = isMuted) }
                onResult(isMuted)
            }.onFailure { e -> onError((e as? ApiError)?.message ?: "Couldn't update mute") }
        }
    }

    fun toggleFollow(onError: (String) -> Unit = {}) {
        val otherId = _ui.value.otherId ?: return
        val next = !_ui.value.isFollowing
        _ui.update { it.copy(isFollowing = next) }
        viewModelScope.launch {
            runCatching {
                if (next) followRepository.follow(otherId) else followRepository.unfollow(otherId)
            }.onSuccess { isFollowing ->
                _ui.update { it.copy(isFollowing = isFollowing) }
                sessionManager.refreshMe(silently = true)
            }.onFailure { e ->
                _ui.update { it.copy(isFollowing = !next) }
                onError((e as? ApiError)?.message ?: "Couldn't update follow")
            }
        }
    }

    fun onDraftChange(text: String) = _ui.update { it.copy(draft = text) }

    fun setReplyTarget(message: Message?) = _ui.update { it.copy(replyingTo = message) }

    fun removeAttachment() = _ui.update { it.copy(attachedImageUri = null, uploadedMediaUrl = null) }

    fun attachImage(uri: Uri) {
        _ui.update { it.copy(attachedImageUri = uri, uploadingAttachment = true) }
        viewModelScope.launch {
            val bytes = runCatching { resizeImageBytes(uri) }.getOrNull()
            if (bytes == null) {
                _ui.update { it.copy(attachedImageUri = null, uploadingAttachment = false) }
                return@launch
            }
            val url = runCatching { uploadRepository.upload(bytes, "message-${System.currentTimeMillis()}.jpg", "image/jpeg").url }.getOrNull()
            _ui.update {
                if (url != null) it.copy(uploadedMediaUrl = url, uploadingAttachment = false)
                else it.copy(attachedImageUri = null, uploadingAttachment = false)
            }
        }
    }

    fun send(onError: (String) -> Unit = {}) {
        val state = _ui.value
        if (!state.canSend || state.isSending) return
        val text = state.draft.trim()
        val mediaUrl = state.uploadedMediaUrl
        val replyTo = state.replyingTo?.id

        val tempId = "tmp-${UUID.randomUUID()}"
        val optimistic = Message(
            id = tempId,
            conversationId = conversationId,
            senderId = viewerId,
            body = text,
            mediaUrl = mediaUrl,
            document = null,
            replyTo = replyTo,
            createdAt = System.currentTimeMillis(),
            readAt = null,
        )
        _ui.update {
            it.copy(
                messages = it.messages + optimistic,
                draft = "",
                attachedImageUri = null,
                uploadedMediaUrl = null,
                replyingTo = null,
                isSending = true,
            )
        }

        viewModelScope.launch {
            try {
                val real = messageRepository.send(conversationId, SendMessagePayload(body = text, mediaUrl = mediaUrl, replyTo = replyTo))
                _ui.update { state2 ->
                    state2.copy(messages = state2.messages.map { if (it.id == tempId) real else it }, isSending = false)
                }
                // Bump this thread in the inbox (store has no bumpToTop — a refresh re-sorts server-side).
                inboxStore.refresh()
            } catch (e: Exception) {
                // Keep the bubble, marked failed — red "!" instead of ticks
                // (e.g. the recipient blocked me). WhatsApp-style, no rollback.
                _ui.update { state2 ->
                    state2.copy(
                        messages = state2.messages.map { if (it.id == tempId) it.copy(sendFailed = true) else it },
                        isSending = false,
                    )
                }
                onError((e as? ApiError)?.message ?: "Send failed")
            }
        }
    }

    /** Decode → downscale to ≤2048px long edge → JPEG 85 (mirror of iOS uploadImage). */
    private fun resizeImageBytes(uri: Uri): ByteArray? {
        val original = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) } ?: return null
        val maxEdge = 2048
        val scale = min(1f, maxEdge.toFloat() / maxOf(original.width, original.height))
        val bitmap = if (scale < 1f) {
            Bitmap.createScaledBitmap(original, (original.width * scale).toInt(), (original.height * scale).toInt(), true)
        } else {
            original
        }
        return ByteArrayOutputStream().use { out ->
            bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out)
            out.toByteArray()
        }
    }
}
