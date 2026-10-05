package com.lokips.android.ui.feature.messages

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Done
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.HideImage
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
import androidx.compose.ui.draw.clip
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
import com.lokips.android.ui.theme.InterFamily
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
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID
import javax.inject.Inject
import kotlin.math.min

/**
 * Thread view + composer — port of iOS `ConversationView`. Bubbles right for own
 * (blue) / left for other (hover surface), with the other's avatar at the start
 * of each sender streak. Long-press → reply; the photo icon attaches an image.
 * Re-fetches every 6s while open. Pushed → back-arrow top bar.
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
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.clickable(enabled = ui.otherHandle != null, interactionSource = remember { MutableInteractionSource() }, indication = null) {
                        ui.otherHandle?.let(onOpenProfile)
                    },
                ) {
                    UserAvatar(name = ui.otherName ?: "?", imageUrl = ui.otherAvatar, size = 34.dp)
                    Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
                        Text(
                            ui.otherName ?: "Conversation",
                            style = LokipsType.sans(16, FontWeight.SemiBold),
                            color = colors.ink,
                            maxLines = 1,
                        )
                        ui.otherHandle?.let {
                            Text("@$it", style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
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
    val listState = rememberLazyListState()

    LaunchedEffect(ui.messages.size) {
        if (ui.messages.isNotEmpty()) listState.animateScrollToItem(ui.messages.size - 1)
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

        else -> LazyColumn(
            state = listState,
            modifier = modifier.fillMaxSize(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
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
                    MessageBubble(
                        message = message,
                        previous = previous,
                        viewerId = viewerId,
                        otherName = ui.otherName,
                        otherAvatar = ui.otherAvatar,
                        otherDeliveredAt = ui.otherDeliveredAt,
                        quotedFor = { id -> ui.messages.firstOrNull { it.id == id } },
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

@Composable
private fun DateSeparator(ts: Long) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().padding(vertical = 6.dp), Alignment.Center) {
        Text(
            dateLabel(ts),
            style = LokipsType.sans(12, FontWeight.SemiBold),
            color = colors.muted,
            modifier = Modifier
                .clip(com.lokips.android.ui.theme.LokipsShapes.pill)
                .background(colors.hover)
                .padding(horizontal = 12.dp, vertical = 4.dp),
        )
    }
}

/** The share card's width (P-g) — 240 on every client; the height follows the media. */
private val SHARE_CARD_WIDTH = 240.dp

/**
 * The inbox share card (share spec S9/S11/S12, Blank 67 P-g/P-j). The card is
 * ONLY the photo or the video: its height comes from the media's own aspect
 * (the post's `mediaMeta`, else measured once the still loads), clamped to
 * 9:16 … 16:9, so the card IS the media — no bars, no caption block. The post's
 * own text is deliberately not rendered, and the sender's note is a normal
 * bubble above the card ([MessageBubble]). Overlays match the Send screen:
 * handle pill lower-right, type badge upper-right, play button on video only.
 *
 * A text-only post gets a compact text card instead of an empty black box;
 * a post that can't be opened any more says so (P-j).
 *
 * Tap opens the post — a clip in the Clips player at that clip ([onOpen]);
 * long-press opens the message's action sheet. Both live on this ONE
 * `combinedClickable`: a plain `clickable` here consumed the press, so the
 * bubble's long-press never fired on a share card. Port of iOS
 * `ConversationView.sharedPostCard`; keep the two in step.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun SharedPostCard(
    post: Message.SharedPost?,
    onOpen: (Message.SharedPost) -> Unit,
    onLongPress: () -> Unit,
) {
    val colors = LokipsTheme.colors
    if (post == null) {
        // `sharedPostId` set but no post: deleted, unpublished, its author
        // gone, or a block either way. Distinguishable from "never shared",
        // which is why the id stays set. Nothing to open — and never another
        // post in its place.
        Row(
            modifier = Modifier
                .width(SHARE_CARD_WIDTH)
                .clip(RoundedCornerShape(16.dp))
                .background(colors.hover)
                .combinedClickable(onClick = {}, onLongClick = onLongPress)
                .padding(horizontal = 12.dp, vertical = 14.dp)
                .testTag("share-card-unavailable"),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(Icons.Outlined.HideImage, contentDescription = null, tint = colors.muted, modifier = Modifier.size(18.dp))
            Text("This post is no longer available", style = LokipsType.sans(13), color = colors.muted)
        }
        return
    }
    if (!post.hasMedia) {
        TextShareCard(post, onOpen, onLongPress)
        return
    }
    var measured by remember(post.id) { mutableStateOf<Float?>(null) }
    val aspect = post.firstMediaSize?.let { shareAspect(it.width, it.height) } ?: measured
    // Square until the shape is known; then exactly the media's.
    val height = aspect?.let { SHARE_CARD_WIDTH / it } ?: SHARE_CARD_WIDTH
    Box(
        modifier = Modifier
            .size(width = SHARE_CARD_WIDTH, height = height)
            .clip(RoundedCornerShape(16.dp))
            .background(Color.Black)
            .combinedClickable(
                onClickLabel = if (post.isVideo) "Play clip" else "Open post",
                onLongClick = onLongPress,
                onClick = { onOpen(post) },
            )
            .testTag("share-card"),
        contentAlignment = Alignment.Center,
    ) {
        SharedMediaStill(
            url = post.firstMediaUrl,
            isVideo = post.isVideo,
            onSize = { w, h -> if (measured == null) measured = shareAspect(w, h) },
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
        MediaTypeBadge(post.isVideo, size = 24.dp, modifier = Modifier.align(Alignment.TopEnd).padding(6.dp))
        post.author?.let { author ->
            AuthorHandlePill(
                handle = author.username,
                avatarUrl = author.avatar,
                avatarSize = 16.dp,
                fontSize = 11,
                modifier = Modifier.align(Alignment.BottomEnd).padding(6.dp),
            )
        }
    }
}

/**
 * A shared post with no media (shared from web, which sends text posts too):
 * an excerpt and the author pill, opening the post page — not the empty black
 * box with a photo badge it used to be (P-j).
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TextShareCard(
    post: Message.SharedPost,
    onOpen: (Message.SharedPost) -> Unit,
    onLongPress: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .width(SHARE_CARD_WIDTH)
            .clip(RoundedCornerShape(16.dp))
            .background(colors.surface)
            .border(1.dp, colors.border, RoundedCornerShape(16.dp))
            .combinedClickable(onClickLabel = "Open post", onLongClick = onLongPress, onClick = { onOpen(post) })
            .padding(12.dp)
            .testTag("share-card-text"),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            post.content.ifBlank { "Post" },
            style = LokipsType.sans(14),
            color = colors.ink,
            maxLines = 6,
            overflow = TextOverflow.Ellipsis,
        )
        post.author?.let { author ->
            AuthorHandlePill(
                handle = author.username,
                avatarUrl = author.avatar,
                avatarSize = 16.dp,
                fontSize = 11,
                modifier = Modifier.align(Alignment.End),
            )
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun MessageBubble(
    message: Message,
    previous: Message?,
    viewerId: String,
    otherName: String?,
    otherAvatar: String?,
    otherDeliveredAt: Long,
    quotedFor: (String) -> Message?,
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
    val colors = LokipsTheme.colors
    val isMine = message.isMine(viewerId)
    val isStreakStart = previous?.senderId != message.senderId

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (isMine) Arrangement.End else Arrangement.Start,
        verticalAlignment = Alignment.Bottom,
    ) {
        if (!isMine) {
            if (isStreakStart) {
                UserAvatar(name = otherName ?: "?", imageUrl = otherAvatar, size = 28.dp)
            } else {
                Spacer(Modifier.size(28.dp))
            }
            Spacer(Modifier.width(6.dp))
        } else {
            Spacer(Modifier.width(32.dp))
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
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            message.replyTo?.let { replyId ->
                quotedFor(replyId)?.let { quoted ->
                    QuotedReplyChip(quoted = quoted, viewerId = viewerId, otherName = otherName)
                }
            }

            // A share (S10, P-j): the sender's note is a NORMAL bubble ABOVE
            // the card — the server stores note + share as one message, and
            // drawing the note under the card read as a caption — then the
            // card, then the time / ticks under the card. Returns early: a
            // share carries no photo or document of its own.
            if (!message.deletedForEveryone && message.sharedPostId != null) {
                if (message.body.isNotEmpty()) {
                    TextBubble(message.body, isMine)
                }
                SharedPostCard(
                    post = message.sharedPost,
                    onOpen = onOpenSharedPost,
                    onLongPress = { onLongPress(message) },
                )
                MessageMetaRow(message, isMine, otherDeliveredAt, inBubble = false)
                return@Column
            }

            // A document's file also lives in mediaUrl — only a real photo
            // renders (and opens) as an image. Tap opens it full screen;
            // long-press still reaches Copy / Delete — on ONE
            // combinedClickable, because a plain clickable here consumed the
            // press before the bubble's long-press could see it.
            message.mediaUrl?.takeIf { message.document == null }?.let { url ->
                AsyncImage(
                    model = url,
                    contentDescription = "Photo",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .widthIn(max = 240.dp)
                        .heightIn(max = 260.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(colors.hover)
                        .combinedClickable(
                            onClickLabel = "View photo",
                            onLongClick = { onLongPress(message) },
                            onClick = { onOpenImage(url) },
                        )
                        .testTag("chat-photo"),
                )
            }

            message.document?.let { doc ->
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (isMine) colors.blue.copy(alpha = 0.12f) else colors.hover)
                        .padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Filled.Description, null, tint = colors.blue, modifier = Modifier.size(20.dp))
                    Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        Text(doc.name, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                        Text(formatBytes(doc.size), style = LokipsType.sans(11), color = colors.muted)
                    }
                }
            }

            if (message.deletedForEveryone) {
                Column(
                    modifier = Modifier
                        .clip(RoundedCornerShape(18.dp))
                        .background(colors.hover)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalAlignment = Alignment.End,
                ) {
                    Text(
                        "This message was deleted",
                        style = LokipsType.sans(14),
                        color = colors.muted,
                    )
                    Text(bubbleTime(message.createdAt), style = LokipsType.sans(11), color = colors.muted)
                }
            } else if (message.body.isNotEmpty()) {
                // WhatsApp-style bubble: body text with the meta row (sent time
                // + status ticks for my messages) tucked into the lower-right.
                Column(
                    modifier = Modifier
                        .clip(RoundedCornerShape(18.dp))
                        .background(if (isMine) colors.blue else colors.hover)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalAlignment = Alignment.End,
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        message.body,
                        style = LokipsType.sans(15),
                        color = if (isMine) Color.White else colors.ink,
                        modifier = Modifier.align(Alignment.Start),
                    )
                    MessageMetaRow(message, isMine, otherDeliveredAt)
                }
            } else {
                // Media/document-only message — meta row sits under the content.
                MessageMetaRow(message, isMine, otherDeliveredAt, inBubble = false)
            }
        }

        if (!isMine) Spacer(Modifier.width(32.dp))
    }
}

/**
 * A plain text bubble with no meta row — a share's note, which sits above the
 * card while the time and ticks go under the card. Same shape and colours as
 * any other message (the sender's blue for the sender).
 */
@Composable
private fun TextBubble(body: String, isMine: Boolean) {
    val colors = LokipsTheme.colors
    Text(
        body,
        style = LokipsType.sans(15),
        color = if (isMine) Color.White else colors.ink,
        modifier = Modifier
            .clip(RoundedCornerShape(18.dp))
            .background(if (isMine) colors.blue else colors.hover)
            .padding(horizontal = 12.dp, vertical = 8.dp),
    )
}

/**
 * Sent time ("h:mm AM/PM") plus, for the viewer's own messages, WhatsApp-style
 * status ticks: one grey = sent, two grey = delivered (the recipient's app has
 * fetched it), two blue = read (they opened the chat).
 */
@Composable
private fun MessageMetaRow(
    message: Message,
    isMine: Boolean,
    otherDeliveredAt: Long,
    /**
     * False when the row sits on the page (under a photo, document or share
     * card) rather than inside my blue bubble — where white text vanished on
     * the light background.
     */
    inBubble: Boolean = true,
) {
    val colors = LokipsTheme.colors
    val onBlue = isMine && inBubble
    val onBubble = if (onBlue) Color.White.copy(alpha = 0.85f) else colors.muted
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(bubbleTime(message.createdAt), style = LokipsType.sans(11), color = onBubble)
        if (isMine) {
            if (message.sendFailed) {
                // Delivery failed (e.g. blocked): red "!" instead of ticks.
                Text("!", style = LokipsType.sans(12, FontWeight.Bold), color = Color(0xFFF4212E))
                Text("Failed", style = LokipsType.sans(11, FontWeight.SemiBold), color = Color(0xFFF4212E))
            } else {
                val isPending = message.id.startsWith("tmp-")
                val (icon, tint, label) = when {
                    message.readAt != null ->
                        Triple(Icons.Filled.DoneAll, if (onBlue) Color(0xFF7FFFEF) else colors.blue, "Read")
                    !isPending && message.createdAt <= otherDeliveredAt ->
                        Triple(Icons.Filled.DoneAll, onBubble, "Delivered")
                    else ->
                        Triple(Icons.Filled.Done, onBubble, "Sent")
                }
                Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(14.dp))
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
private fun QuotedReplyChip(quoted: Message, viewerId: String, otherName: String?) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.padding(start = 6.dp, top = 2.dp, bottom = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.width(2.dp).heightIn(min = 24.dp).background(colors.blue))
        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(
                if (quoted.senderId == viewerId) "You" else (otherName ?: "Them"),
                style = LokipsType.sans(11, FontWeight.SemiBold),
                color = colors.muted,
            )
            Text(quoted.preview, style = LokipsType.sans(12), color = colors.muted, maxLines = 2)
        }
    }
}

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
            modifier = Modifier.size(20.dp).clickable(remember { MutableInteractionSource() }, null) { onCancel() },
        )
    }
}

@Composable
private fun Composer(
    ui: ConversationViewModel.UiState,
    onDraftChange: (String) -> Unit,
    onPickImage: () -> Unit,
    onRemoveImage: () -> Unit,
    onSend: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth().background(colors.surface)) {
        if (ui.attachedImageUri != null) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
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
                            .background(Color.White)
                            .clickable(remember { MutableInteractionSource() }, null) { onRemoveImage() },
                    )
                }
                if (ui.uploadingAttachment) {
                    CircularProgressIndicator(color = colors.blue, modifier = Modifier.padding(start = 8.dp).size(20.dp))
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                Icons.Filled.Image, "Attach photo", tint = colors.blue,
                modifier = Modifier.size(36.dp).padding(6.dp).clickable(remember { MutableInteractionSource() }, null) { onPickImage() },
            )
            Box(
                Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(20.dp))
                    .background(colors.hover)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
            ) {
                if (ui.draft.isEmpty()) {
                    Text("Message", style = LokipsType.sans(15), color = colors.muted)
                }
                BasicTextField(
                    value = ui.draft,
                    onValueChange = onDraftChange,
                    textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    maxLines = 4,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            val canSend = ui.canSend && !ui.isSending
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(if (canSend) colors.blue else colors.border)
                    .clickable(enabled = canSend) { onSend() },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Send, "Send", tint = Color.White, modifier = Modifier.size(18.dp))
            }
        }
    }
}

// MARK: - Helpers

private fun shouldShowDate(message: Message, previous: Message?): Boolean {
    if (previous == null) return true
    return localDate(message.createdAt) != localDate(previous.createdAt)
}

private fun localDate(unixMs: Long) =
    Instant.ofEpochMilli(unixMs).atZone(ZoneId.systemDefault()).toLocalDate()

private fun dateLabel(ts: Long): String {
    val date = localDate(ts)
    val today = Instant.ofEpochMilli(System.currentTimeMillis()).atZone(ZoneId.systemDefault()).toLocalDate()
    return when (date) {
        today -> "Today"
        today.minusDays(1) -> "Yesterday"
        else -> DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US).format(date)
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
            }.onSuccess { res ->
                // FollowRepository has already recorded it in the session.
                _ui.update { it.copy(isFollowing = res.isFollowing) }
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
