package com.lokips.android.ui.feature.messages

import com.lokips.android.ui.components.iconClickable
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.OpenableColumns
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
import androidx.compose.foundation.layout.height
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
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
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
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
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
import com.lokips.android.core.common.FeatureFlags
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.Gif
import com.lokips.android.data.model.GifPage
import com.lokips.android.data.model.Message
import com.lokips.android.data.model.messageBlockJson
import com.lokips.android.data.model.PollDraft
import com.lokips.android.data.model.SendMessagePayload
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.UserStub
import com.lokips.android.data.model.VoiceDraft
import com.lokips.android.data.repository.BlockRepository
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.store.ChatDownloads
import com.lokips.android.store.DeviceSettings
import com.lokips.android.store.DownloadKind
import com.lokips.android.store.InboxStore
import com.lokips.android.store.SessionManager
import com.lokips.android.store.SettingsStore
import com.lokips.android.store.autoDownload
import com.lokips.android.work.MessageOutbox
import com.lokips.android.work.OutboxJob
import com.lokips.android.work.OutboxState
import com.lokips.android.ui.components.ImageViewer
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.feature.search.cssText
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import java.io.ByteArrayOutputStream
import java.io.File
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
 * once, on the run's last bubble. Swipe → reply; long-press → action sheet (the
 * item 4 overlay under `messages_actions_v2`; `messages_composer_v2` swaps in [ComposerV2]); the
 * photo icon attaches an image. Re-fetches every 3s while open (also how "typing…" arrives).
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
    /**
     * Item 3, A2.3: a `drop_mention` card was tapped → open the Drops viewer on
     * that drop. Non-defaulted like [onOpenPost] for the same reason: a `= {}`
     * default is how the shared-post card shipped dead.
     */
    onOpenDrop: (String) -> Unit,
    /** Item 3, A2.4: "Add to your drop" → the composer in reshare mode. */
    onAddToYourDrop: (String) -> Unit,
    viewModel: ConversationViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val toast = LocalToastController.current
    val colors = LokipsTheme.colors

    LaunchedEffect(conversationId) { viewModel.start(conversationId) }
    // A voice note stops when you leave the chat.
    DisposableEffect(Unit) { onDispose { VoicePlayer.stop() } }
    // Backgrounding the app ends "typing…" for the other person at once (a recording is already paused by the composer).
    val lifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle, viewModel) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_STOP) viewModel.onBackground()
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }

    val context = LocalContext.current
    val showError: (String) -> Unit = { toast.show(it, Icons.Filled.Cancel, colors.error) }
    // `isRequest` is part of the state, so this cannot be remembered on the
    // viewModel alone — the card would keep hiding its thumbnail after the
    // request was accepted.
    val v2 = remember(viewModel, ui.isRequest) {
        MessageV2Handlers(
            onVote = viewModel::vote,
            loadVoters = viewModel::pollVoters,
            onOpenFile = { viewModel.openFile(it, showError) },
            voiceFile = viewModel::voiceFile,
            onReact = { m, emoji -> viewModel.react(m, emoji, showError) },
            onClosePoll = { viewModel.closePoll(it, showError) },
            onRetry = { viewModel.retry(it, showError) },
            onCancelSend = viewModel::cancelSend,
            actionsOverlay = FeatureFlags.isOn(context, FeatureFlags.Flag.MESSAGES_ACTIONS_V2),
            reactions = FeatureFlags.isOn(context, FeatureFlags.Flag.MESSAGES_REACTIONS),
            onOpenDrop = onOpenDrop,
            onAddToYourDrop = onAddToYourDrop,
            reshare = FeatureFlags.isOn(context, FeatureFlags.Flag.DROPS_RESHARE_V1),
            isRequest = ui.isRequest,
        )
    }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        uri?.let { viewModel.attachImage(it) }
    }

    // Item 2 composer (messages_composer_v2): pickers, the in-app camera, the mic permission.
    val composerV2 = remember { FeatureFlags.isOn(context, FeatureFlags.Flag.MESSAGES_COMPOSER_V2) }
    val otherFirstName = ui.otherName?.substringBefore(' ')?.takeIf { it.isNotBlank() } ?: "this person"
    var plusOpen by remember { mutableStateOf(false) }
    var pollOpen by remember { mutableStateOf(false) }
    var gifOpen by remember { mutableStateOf(false) }
    val gifEnabled = remember { FeatureFlags.isOn(context, FeatureFlags.Flag.MESSAGES_GIF) }
    var micOff by remember { mutableStateOf(false) }
    var cameraOff by remember { mutableStateOf(false) }
    var cameraOpen by remember { mutableStateOf(false) }
    /** Photos or videos just picked, waiting in the preview (A6). */
    var picked by remember { mutableStateOf<List<PickedItem>?>(null) }
    val pickMedia = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(MessageLimits.PICKER_MAX_ITEMS)) { uris ->
        if (uris.isNotEmpty()) {
            picked = uris.map { PickedItem(it, context.contentResolver.getType(it).orEmpty().startsWith("video/")) }
        }
    }
    val pickFile = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri?.let { viewModel.sendFile(it, showError) }
    }
    val cameraPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) cameraOpen = true else cameraOff = true
    }
    val micPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (!granted) micOff = true
    }
    // A7: when one voice note ends, the next unplayed one in this chat plays straight after.
    val endedVoice = VoicePlayer.endedId
    LaunchedEffect(endedVoice) {
        if (endedVoice == null) return@LaunchedEffect
        VoicePlayer.clearEnded()
        val list = ui.messages
        val at = list.indexOfFirst { it.id == endedVoice }
        if (at < 0) return@LaunchedEffect
        val next = list.drop(at + 1).firstOrNull {
            it.type == "voice" && !it.isMine(viewModel.viewerId) && !VoicePrefs.played(context, it.id)
        } ?: return@LaunchedEffect
        val file = viewModel.voiceFile(next) ?: return@LaunchedEffect
        VoicePlayer.toggle(next.id, file, VoicePrefs.speed(context))
        VoicePrefs.markPlayed(context, next.id)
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
        v2 = v2,
        composer = if (!composerV2) null else {
            {
                ComposerV2(
                    draft = ui.draft,
                    canSend = ui.canSend && !ui.isSending,
                    isRequest = ui.isRequest,
                    otherFirstName = otherFirstName,
                    onDraftChange = { viewModel.onDraftChange(it) },
                    onSend = { viewModel.send { toast.show("Send failed", Icons.Filled.Cancel, colors.error) } },
                    onPlus = { plusOpen = true },
                    onCamera = {
                        // CAMERA is asked the first time the camera opens, never at launch (B3).
                        val granted = androidx.core.content.ContextCompat.checkSelfPermission(context, android.Manifest.permission.CAMERA) ==
                            android.content.pm.PackageManager.PERMISSION_GRANTED
                        if (granted) cameraOpen = true else cameraPermission.launch(android.Manifest.permission.CAMERA)
                    },
                    ensureMic = {
                        val granted = androidx.core.content.ContextCompat.checkSelfPermission(context, android.Manifest.permission.RECORD_AUDIO) ==
                            android.content.pm.PackageManager.PERMISSION_GRANTED
                        if (!granted) micPermission.launch(android.Manifest.permission.RECORD_AUDIO)
                        granted
                    },
                    onSendVoice = { viewModel.sendVoice(it, showError) },
                    onRecordingChange = viewModel::onRecording,
                )
            }
        },
    )

    if (plusOpen) {
        PlusSheet(
            onPhoto = { pickMedia.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
            onVideo = { pickMedia.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly)) },
            onFile = { pickFile.launch(MessageLimits.FILE_MIME_TYPES) },
            onPoll = { pollOpen = true },
            onGif = if (gifEnabled) ({ gifOpen = true }) else null,
            onDismiss = { plusOpen = false },
        )
    }
    if (pollOpen) {
        CreatePollSheet(onSend = { q, options, multiple -> viewModel.sendPoll(q, options, multiple, showError) }, onDismiss = { pollOpen = false })
    }
    if (gifOpen) {
        GifPickerSheet(
            load = { q, offset -> viewModel.gifs(q, offset) },
            onPick = { gifOpen = false; viewModel.sendGif(it, showError) },
            onDismiss = { gifOpen = false },
        )
    }
    if (cameraOpen) {
        MessageCameraScreen(
            recipientFirstName = otherFirstName,
            onSend = { file, _, caption ->
                cameraOpen = false
                val uri = androidx.core.content.FileProvider.getUriForFile(context, "${context.packageName}.drops", file)
                viewModel.sendMedia(listOf(uri), caption, showError)
            },
            onOpenPhotos = {
                cameraOpen = false
                pickMedia.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            },
            onDismiss = { cameraOpen = false },
        )
    }
    picked?.let { items ->
        MediaPreviewScreen(
            items = items,
            recipientFirstName = otherFirstName,
            onSend = { chosen, caption ->
                picked = null
                viewModel.sendMedia(chosen.map { it.uri }, caption, showError)
            },
            onDismiss = { picked = null },
        )
    }
    if (cameraOff) {
        AlertDialog(
            onDismissRequest = { cameraOff = false },
            containerColor = colors.surface,
            text = { Text("Camera access is off. Turn it on in Settings to take photos and videos.") },
            confirmButton = {
                TextButton(onClick = {
                    cameraOff = false
                    context.startActivity(
                        android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)),
                    )
                }) { Text("Open Settings") }
            },
            dismissButton = { TextButton(onClick = { cameraOff = false }) { Text("Not now") } },
        )
    }
    if (micOff) {
        AlertDialog(
            onDismissRequest = { micOff = false },
            containerColor = colors.surface,
            text = { Text("Microphone access is off. Turn it on in Settings to record voice messages.") },
            confirmButton = {
                TextButton(onClick = {
                    micOff = false
                    context.startActivity(
                        android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)),
                    )
                }) { Text("Open Settings") }
            },
            dismissButton = { TextButton(onClick = { micOff = false }) { Text("Not now") } },
        )
    }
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
    v2: MessageV2Handlers = MessageV2Handlers(),
    /** The `messages_composer_v2` bar in place of today's (null = today's). */
    composer: (@Composable () -> Unit)? = null,
) {
    val colors = LokipsTheme.colors
    val clipboard = LocalClipboardManager.current
    // Hoisted here, not kept per bubble: the poll scrolls the list to a new
    // message, which would dispose an off-screen bubble and its open viewer.
    var viewingImage by remember { mutableStateOf<String?>(null) }
    var votesFor by remember { mutableStateOf<String?>(null) }
    var endingPoll by remember { mutableStateOf<Message?>(null) }
    // Read when the overlay opens, so not state: a bubble moving mustn't recompose the screen.
    val bubbleCoords = remember { HashMap<String, LayoutCoordinates>() }
    val rootCoords = remember { arrayOfNulls<LayoutCoordinates>(1) }
    val overlayOpen = v2.actionsOverlay && ui.actionTarget != null

    Box(Modifier.fillMaxSize().onGloballyPositioned { rootCoords[0] = it }) {
        Column(
            Modifier
                .fillMaxSize()
                .then(if (overlayOpen && Build.VERSION.SDK_INT >= 31) Modifier.blur(20.dp) else Modifier)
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
                            NameWithBadges(
                                ui.otherName ?: "Conversation", ui.otherIsVerified, ui.otherTier,
                                style = cssText(15, 20f, FontWeight.Bold),
                                color = colors.ink,
                            )
                            // Their typing or recording takes the handle's place (spec A7), read out politely.
                            val live = activityLine(ui.otherActivity, ui.otherName?.substringBefore(' ')?.takeIf { it.isNotBlank() } ?: "They")
                            if (live != null) {
                                Text(
                                    live,
                                    style = cssText(13, 16f, FontWeight.Medium),
                                    color = colors.blue,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                                )
                            } else {
                                ui.otherHandle?.let {
                                    Text("@$it", style = cssText(13, 16f), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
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
                onOpenVotes = { votesFor = it.id },
                v2 = v2,
                onPositioned = { id, coords -> bubbleCoords[id] = coords },
                modifier = Modifier.weight(1f),
            )

            HorizontalDivider(color = colors.border)
            ReplyChip(ui = ui, viewerId = viewerId, onCancel = onCancelReply)
            if (composer != null) {
                composer()
            } else {
                Composer(
                    ui = ui,
                    onDraftChange = onDraftChange,
                    onPickImage = onPickImage,
                    onRemoveImage = onRemoveImage,
                    onSend = onSend,
                )
            }
        }

        ui.actionTarget?.let { picked ->
            // The live copy: a poll or reaction may have changed since the press.
            val target = ui.messages.firstOrNull { it.id == picked.id } ?: picked
            val isMine = target.isMine(viewerId)
            val canEndPoll = isMine && target.type == "poll" && target.pollBlock?.closed == false
            val root = rootCoords[0]?.takeIf { it.isAttached }
            val coords = bubbleCoords[target.id]?.takeIf { it.isAttached }
            if (v2.actionsOverlay && root != null && coords != null) {
                // Item 4 overlay (messages_actions_v2).
                val index = ui.messages.indexOfFirst { it.id == target.id }
                val (first, last) = if (index >= 0) runEdges(ui.messages, index) else true to true
                val reactions = if (target.deletedForEveryone) emptyList() else target.reactionList
                val overhang = with(LocalDensity.current) { ReactionPillOverhang.toPx() }
                val bounds = root.localBoundingBoxOf(coords, clipBounds = false)
                    .let { if (reactions.isEmpty()) it else it.copy(bottom = it.bottom + overhang) }
                val copyText = target.body.ifEmpty { target.pollBlock?.question.orEmpty() }
                val pending = target.id.startsWith("tmp-") || target.sendFailed
                MessageActionsOverlay(
                    bubbleBounds = bounds,
                    area = root.boundsInWindow(),
                    isMine = isMine,
                    mine = reactions.firstOrNull { it.mine }?.emoji,
                    showReactions = v2.reactions && !ui.isRequest && !pending && !target.deletedForEveryone,
                    actions = buildList {
                        if (!target.deletedForEveryone && !pending) add(MessageAction.REPLY)
                        if (copyText.isNotEmpty()) add(MessageAction.COPY)
                        if (canEndPoll) add(MessageAction.END_POLL)
                        if (pending) {
                            add(MessageAction.CANCEL)
                        } else {
                            add(MessageAction.DELETE_FOR_ME)
                            if (isMine) add(MessageAction.DELETE_FOR_EVERYONE)
                        }
                    },
                    onReact = { v2.onReact(target, it) },
                    onAction = { action ->
                        when (action) {
                            MessageAction.REPLY -> onReply(target)
                            MessageAction.COPY -> clipboard.setText(AnnotatedString(copyText))
                            MessageAction.END_POLL -> endingPoll = target
                            MessageAction.CANCEL -> v2.onCancelSend(target)
                            MessageAction.DELETE_FOR_ME -> onDeleteMessage(target, "me")
                            MessageAction.DELETE_FOR_EVERYONE -> onDeleteMessage(target, "everyone")
                        }
                    },
                    onDismiss = onDismissActions,
                ) {
                    BubbleStack(
                        message = target,
                        isMine = isMine,
                        first = first,
                        last = last,
                        quoted = target.replyTo?.let { id -> ui.messages.firstOrNull { it.id == id } },
                        viewerId = viewerId,
                        otherName = ui.otherName,
                        onOpenImage = {},
                        onOpenSharedPost = {},
                        onOpenVotes = {},
                        v2 = MessageV2Handlers(),
                        pollError = ui.pollErrors[target.id],
                        downloading = ui.downloading,
                        uploadProgress = ui.uploadProgress[target.id],
                        onPillClick = {},
                    )
                }
            } else {
                // Long-press action sheet: Copy / Delete for me / Delete for everyone.
                MessageActionSheet(
                    message = target,
                    isMine = isMine,
                    canEndPoll = canEndPoll,
                    pending = target.id.startsWith("tmp-") || target.sendFailed,
                    onDismiss = onDismissActions,
                    onDelete = { scope -> onDeleteMessage(target, scope) },
                    onEndPoll = { onDismissActions(); endingPoll = target },
                    onCancel = { onDismissActions(); v2.onCancelSend(target) },
                )
            }
        }
    }

    votesFor?.let { id ->
        val message = ui.messages.firstOrNull { it.id == id }
        message?.pollBlock?.let { poll ->
            PollVotesSheet(poll, loadVoters = { optionId -> v2.loadVoters(message, optionId) }, onDismiss = { votesFor = null })
        }
    }

    endingPoll?.let { message ->
        AlertDialog(
            onDismissRequest = { endingPoll = null },
            containerColor = colors.surface,
            text = { Text("End this poll? No one can vote after this.") },
            confirmButton = {
                TextButton(onClick = { endingPoll = null; v2.onClosePoll(message) }) { Text("End poll", color = colors.error) }
            },
            dismissButton = { TextButton(onClick = { endingPoll = null }) { Text("Cancel") } },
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
    canEndPoll: Boolean,
    pending: Boolean,
    onDismiss: () -> Unit,
    onDelete: (String) -> Unit,
    onEndPoll: () -> Unit,
    onCancel: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val clipboard = LocalClipboardManager.current
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = colors.background) {
        Column(Modifier.fillMaxWidth().padding(bottom = 24.dp)) {
            SheetRow("Copy", colors.ink) {
                clipboard.setText(AnnotatedString(message.body))
                onDismiss()
            }
            if (canEndPoll) SheetRow("End poll", colors.ink, onEndPoll)
            if (pending) {
                SheetRow("Cancel", colors.ink, onCancel)
            } else {
                SheetRow("Delete for me", colors.ink) { onDelete("me") }
                if (isMine) {
                    SheetRow("Delete for everyone", colors.error) { onDelete("everyone") }
                }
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
    onOpenVotes: (Message) -> Unit,
    v2: MessageV2Handlers,
    onPositioned: (String, LayoutCoordinates) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    // The list holds more rows than messages (date separators, "load older"), so
    // scrolling to `messages.size - 1` stopped short and a message the poll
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
                Icon(Icons.Outlined.MailOutline, null, tint = colors.muted, modifier = Modifier.size(40.dp))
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
                        onOpenVotes = onOpenVotes,
                        v2 = v2,
                        pollError = ui.pollErrors[message.id],
                        downloading = ui.downloading,
                        uploadProgress = ui.uploadProgress[message.id],
                        selected = v2.actionsOverlay && ui.actionTarget?.id == message.id,
                        onPositioned = onPositioned,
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
    onOpenVotes: (Message) -> Unit,
    v2: MessageV2Handlers,
    pollError: String?,
    downloading: Set<String>,
    /** 0..1 while this message's attachment uploads (A10); null otherwise. */
    uploadProgress: Float?,
    /** Its long-press overlay is open: the lifted copy draws there, so this one hides. */
    selected: Boolean,
    /** The bubble's coordinates, kept for the overlay to read when it opens (item 4, B2.2). */
    onPositioned: (String, LayoutCoordinates) -> Unit,
) {
    val isMine = message.isMine(viewerId)
    if (!message.deletedForEveryone && message.isUnknownType) {
        UnknownTypeLine()
        return
    }
    val hasReactions = !message.deletedForEveryone && message.reactionList.isNotEmpty()

    Column(
        Modifier
            .fillMaxWidth()
            .padding(bottom = (if (last) 12.dp else 2.dp) + if (hasReactions) ReactionPillOverhang else 0.dp),
    ) {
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
            BubbleStack(
                message = message,
                isMine = isMine,
                first = first,
                last = last,
                quoted = quoted,
                viewerId = viewerId,
                otherName = otherName,
                onOpenImage = onOpenImage,
                onOpenSharedPost = onOpenSharedPost,
                onOpenVotes = onOpenVotes,
                v2 = v2,
                pollError = pollError,
                downloading = downloading,
                uploadProgress = uploadProgress,
                onPillClick = { onLongPress(message) },
                modifier = Modifier.alpha(if (selected) 0f else 1f),
                bubbleModifier = Modifier
                    .onGloballyPositioned { onPositioned(message.id, it) }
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
                            // A10: tapping a message that didn't go retries it.
                            onTap = { if (message.sendFailed) v2.onRetry(message) },
                        )
                    }
                    // TalkBack has no long press to find: name the actions (item 4, B4).
                    .semantics {
                        customActions = listOf(
                            CustomAccessibilityAction("Reply") { onReply(message); true },
                            CustomAccessibilityAction("More actions") { onLongPress(message); true },
                        )
                    },
            )
        }

        if (last) {
            MessageMetaRow(
                message = message,
                isMine = isMine,
                otherDeliveredAt = otherDeliveredAt,
                progress = uploadProgress,
                onRetry = { v2.onRetry(message) },
                onCancel = { v2.onCancelSend(message) },
                modifier = Modifier
                    .align(if (isMine) Alignment.End else Alignment.Start)
                    // Theirs lines up with the bubble: 28dp avatar + 8dp gap.
                    .padding(start = if (isMine) 0.dp else 36.dp, top = 4.dp),
            )
        }
    }
}

/**
 * The bubble itself — by type (poll, voice, file, video, or the classic body and
 * share card) — and its reaction pill. Drawn in the list and again, lifted, in
 * [MessageActionsOverlay]; [bubbleModifier] carries the list's gestures.
 */
@Composable
private fun BubbleStack(
    message: Message,
    isMine: Boolean,
    first: Boolean,
    last: Boolean,
    quoted: Message?,
    viewerId: String,
    otherName: String?,
    onOpenImage: (String) -> Unit,
    onOpenSharedPost: (Message.SharedPost) -> Unit,
    onOpenVotes: (Message) -> Unit,
    v2: MessageV2Handlers,
    pollError: String?,
    downloading: Set<String>,
    onPillClick: () -> Unit,
    uploadProgress: Float? = null,
    modifier: Modifier = Modifier,
    bubbleModifier: Modifier = Modifier,
) {
    val live = !message.deletedForEveryone
    val context = LocalContext.current
    // Settings > Auto-download in chats: a received attachment this phone may not fetch by itself waits
    // behind a download tile until it is tapped. Mine are never held (I just sent them).
    fun held(kind: DownloadKind) =
        !isMine && !ChatDownloads.has(context, message.id) && !DeviceSettings.autoDownload(context, kind)
    val isShare = live && message.sharedPostId != null
    val reactions = if (live) message.reactionList else emptyList()
    val poll = message.pollBlock.takeIf { live && message.type == "poll" }
    val voice = message.voiceBlock.takeIf { live && message.type == "voice" }
    val file = message.fileBlock.takeIf { live && message.type == "file" }
    val video = message.mediaUrl.takeIf { live && message.type == "video" }
    // Item 3, A2.3. A block this build cannot read stays null, so the message
    // falls through to BubbleBody's fallbackText line rather than vanishing.
    val dropMention = message.dropMentionBlock.takeIf { live && message.type == "drop_mention" }
    Box(modifier) {
        Column(
            modifier = bubbleModifier.widthIn(max = if (poll != null) 300.dp else 280.dp),
            horizontalAlignment = if (isMine) Alignment.End else Alignment.Start,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            when {
                poll != null -> PollCard(
                    poll = poll,
                    error = pollError,
                    onVote = { v2.onVote(message, it) },
                    onViewVotes = { onOpenVotes(message) },
                )
                voice != null -> VoiceBubble(message, voice, isMine, held = held(DownloadKind.Voice), fetch = { v2.voiceFile(message) })
                file != null -> FileBubble(
                    file, message.body, isMine,
                    downloading = message.id in downloading,
                    held = held(DownloadKind.Files),
                    onOpen = {
                        ChatDownloads.mark(context, message.id)
                        v2.onOpenFile(message)
                    },
                )
                video != null -> VideoTile(
                    video, message.body, isMine,
                    progress = uploadProgress,
                    held = held(DownloadKind.Videos),
                    onDownload = { ChatDownloads.mark(context, message.id) },
                )
                dropMention != null -> DropMentionCard(
                    block = dropMention,
                    isMine = isMine,
                    isRequest = v2.isRequest,
                    onOpenDrop = v2.onOpenDrop,
                    onAddToYourDrop = v2.onAddToYourDrop,
                    reshareEnabled = v2.reshare,
                )
                else -> {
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
                            uploadProgress = uploadProgress,
                            photoHeld = held(DownloadKind.Photos),
                            onDownloadPhoto = { ChatDownloads.mark(context, message.id) },
                        )
                    }
                    if (isShare) SharedPostCard(post = message.sharedPost, onOpen = onOpenSharedPost)
                }
            }
        }
        // Item 4, A4: straddles the bubble's bottom edge, 10 dp in from its outer side.
        if (reactions.isNotEmpty()) {
            ReactionPill(
                reactions,
                onClick = onPillClick,
                modifier = Modifier
                    .align(if (isMine) Alignment.BottomEnd else Alignment.BottomStart)
                    .offset(x = if (isMine) (-10).dp else 10.dp, y = 12.dp),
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
    uploadProgress: Float? = null,
    /** Settings > Auto-download in chats: this photo or GIF waits behind a download tile until it is tapped. */
    photoHeld: Boolean = false,
    onDownloadPhoto: () -> Unit = {},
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

            if (photoUrl != null && photoHeld) {
                DownloadTile(
                    label = if (message.type == "gif") "GIF" else "Photo",
                    modifier = Modifier.fillMaxWidth().height(160.dp),
                    onClick = onDownloadPhoto,
                )
            } else photoUrl?.let { url ->
                Box(contentAlignment = Alignment.Center) {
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
                    // A10: a progress ring on the media while it uploads.
                    if (uploadProgress != null) {
                        CircularProgressIndicator(
                            progress = { uploadProgress.coerceIn(0.03f, 1f) },
                            color = colors.blue,
                            trackColor = colors.background.copy(alpha = 0.6f),
                            modifier = Modifier.size(44.dp),
                        )
                    }
                }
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

            // A v2 type with nothing of its own to draw (a GIF, a drop mention, a
            // block that didn't parse) reads as the server's fallback, minus its emoji.
            val text = message.body.ifEmpty {
                message.fallbackText.takeIf { photoUrl == null && message.document == null && message.sharedPostId == null }
                    ?.replace(Regex("^[^\\p{L}\\p{N}]+"), "").orEmpty()
            }
            if (text.isNotEmpty()) {
                Text(
                    text,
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
private fun MessageMetaRow(
    message: Message,
    isMine: Boolean,
    otherDeliveredAt: Long,
    progress: Float?,
    onRetry: () -> Unit,
    onCancel: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        if (message.sendFailed) {
            // A10: in the record red; tapping sends it again with the same clientId, Cancel drops it.
            Row(
                Modifier
                    .clickable(role = Role.Button, onClickLabel = "Retry sending", onClick = onRetry)
                    .padding(vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("Not sent. Tap to retry.", style = cssText(12, 16f, FontWeight.SemiBold), color = colors.error)
                Icon(Icons.Outlined.ErrorOutline, null, tint = colors.error, modifier = Modifier.size(12.dp))
            }
            Text(
                "Cancel",
                style = cssText(12, 16f, FontWeight.SemiBold),
                color = colors.muted,
                modifier = Modifier
                    .clickable(role = Role.Button, onClick = onCancel)
                    .padding(horizontal = 8.dp, vertical = 6.dp),
            )
        } else {
            Text(bubbleTime(message.createdAt), style = cssText(12, 16f), color = colors.muted)
            if (isMine && !message.deletedForEveryone) {
                if (message.id.startsWith("tmp-")) {
                    if (progress != null) {
                        CircularProgressIndicator(progress = { progress.coerceIn(0.03f, 1f) }, color = colors.blue, strokeWidth = 1.5.dp, modifier = Modifier.size(12.dp))
                    } else {
                        CircularProgressIndicator(color = colors.muted, strokeWidth = 1.5.dp, modifier = Modifier.size(12.dp))
                    }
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

/**
 * Sends and uploads run here, not in a ViewModel's scope, so leaving the chat does not stop
 * them (A10). Process-wide; it ends with the process.
 */
internal val MessageOutboxScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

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
    private val settingsStore: SettingsStore,
) : ViewModel() {

    data class UiState(
        val messages: List<Message> = emptyList(),
        val otherId: String? = null,
        val otherName: String? = null,
        val otherHandle: String? = null,
        val otherAvatar: String? = null,
        val otherIsVerified: Boolean = false,
        val otherTier: SubscriptionTier = SubscriptionTier.FREE,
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
        /** "Couldn't save your vote. Try again." under a poll, by message id. */
        val pollErrors: Map<String, String> = emptyMap(),
        /** Files being fetched before they open. */
        val downloading: Set<String> = emptySet(),
        /**
         * A message request either way: only text until it's accepted (item 2, A3),
         * and no reactions (item 4, A4).
         */
        val isRequest: Boolean = false,
        /** 0..1 per message id while its attachment uploads (A10). */
        val uploadProgress: Map<String, Float> = emptyMap(),
        /**
         * What the other person is doing right now, from the polled thread: `typing`, `recording`
         * or null. Always null when this account's own typing indicator is off.
         */
        val otherActivity: String? = null,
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

        // The typing indicator is an account setting: read it from the settings the app already has, and
        // fetch them once if Settings has not been opened yet this run (until then it counts as on).
        if (settingsStore.loadState == SettingsStore.Load.IDLE) settingsStore.load()
        viewModelScope.launch(Dispatchers.IO) { MessageOutbox.sweep(context) }

        viewModelScope.launch {
            load(initial = true)
            inboxStore.optimisticallyMarkRead(conversationId)
            runCatching { messageRepository.markRead(conversationId) }
            refreshRelationship()
        }
        pollJob = viewModelScope.launch {
            while (isActive) {
                delay(THREAD_POLL_MS)
                load()
            }
        }
    }

    override fun onCleared() {
        pollJob?.cancel()
        beatJob?.cancel()
        // Leaving the chat ends "typing" and "recording" at once (the viewModelScope is gone by now).
        if (sentActivity != "idle" && conversationId.isNotEmpty()) {
            val id = conversationId
            MessageOutboxScope.launch { runCatching { messageRepository.activity(id, "idle") } }
        }
        super.onCleared()
    }

    /** Adopt a participant as "the other person" for the header + menu. */
    private fun applyOther(other: UserStub) = _ui.update {
        it.copy(
            otherId = other.id,
            otherName = other.name,
            otherHandle = other.username,
            otherAvatar = other.avatar,
            otherIsVerified = other.isVerified,
            otherTier = other.subscriptionTier,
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
        // Only show the spinner on the first load. The poll must not flip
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
            // Merge by id, keep ascending (oldest-first) order. A draft of mine whose clientId the server
            // already answers with is the same message arriving: show the real one only.
            val delivered = page.messages.mapNotNull { it.clientId }.toSet()
            val byId = LinkedHashMap<String, Message>()
            _ui.value.messages.forEach { m ->
                val arrived = m.id.startsWith("tmp-") && m.clientId != null && m.clientId in delivered
                if (!arrived) byId[m.id] = m
            }
            page.messages.forEach { byId[it.id] = it }
            val merged = byId.values.sortedBy { it.createdAt }
            if (initial) olderCursor = page.nextCursor
            _ui.update {
                it.copy(
                    messages = merged,
                    error = null,
                    isRequest = page.isRequest,
                    hasOlder = if (initial) page.nextCursor != null else it.hasOlder,
                    // Their typing/recording, unless my own indicator is off ("you won't see theirs either").
                    otherActivity = if (typingIndicatorOn()) peerActivity(page.activity, it.otherId) else null,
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

    // MARK: - Messages v2: polls, reactions, attachments (handoff 27 Oct 2026, items 2 and 4)

    private fun patch(messageId: String, change: (Message) -> Message) = _ui.update { st ->
        st.copy(messages = st.messages.map { if (it.id == messageId) change(it) else it })
    }

    private fun Message.withPoll(poll: Message.PollBlock) = copy(poll = messageBlockJson.encodeToJsonElement(Message.PollBlock.serializer(), poll))

    private fun Message.withReactions(list: List<Message.ReactionSummary>) =
        copy(reactions = messageBlockJson.encodeToJsonElement(ListSerializer(Message.ReactionSummary.serializer()), list))

    /** Optimistic, then the server's poll; on failure the old one and "Couldn't save your vote. Try again." under the card. */
    fun vote(message: Message, optionIds: List<String>) {
        val before = message.pollBlock ?: return
        if (before.closed || message.id.startsWith("tmp-")) return
        patch(message.id) { it.withPoll(before.withChoice(optionIds)) }
        _ui.update { it.copy(pollErrors = it.pollErrors - message.id) }
        viewModelScope.launch {
            runCatching { messageRepository.vote(conversationId, message.id, optionIds) }
                .onSuccess { poll -> patch(message.id) { it.withPoll(poll) } }
                .onFailure { e ->
                    patch(message.id) { it.withPoll(before) }
                    val text = if (e is ApiError.Conflict) "This poll has ended." else "Couldn't save your vote. Try again."
                    _ui.update { it.copy(pollErrors = it.pollErrors + (message.id to text)) }
                }
        }
    }

    suspend fun pollVoters(message: Message, optionId: String): List<Message.Voter> =
        messageRepository.pollVoters(conversationId, message.id, optionId).items.map { it.user }

    fun closePoll(message: Message, onError: (String) -> Unit) {
        viewModelScope.launch {
            runCatching { messageRepository.closePoll(conversationId, message.id) }
                .onSuccess { poll -> patch(message.id) { it.withPoll(poll) } }
                .onFailure { onError((it as? ApiError)?.message ?: "Couldn't end this poll.") }
        }
    }

    /** One reaction per person: picking your current one removes it. The last tap wins. */
    private val reactionJobs = HashMap<String, Job>()

    fun react(message: Message, emoji: String, onError: (String) -> Unit) {
        val before = _ui.value.messages.firstOrNull { it.id == message.id }?.reactionList ?: return
        val after = before.afterPick(emoji)
        val clearing = after.none { it.mine }
        patch(message.id) { it.withReactions(after) }
        reactionJobs.remove(message.id)?.cancel()
        reactionJobs[message.id] = viewModelScope.launch {
            runCatching { messageRepository.react(conversationId, message.id, if (clearing) null else emoji) }
                .onSuccess { list -> patch(message.id) { it.withReactions(list) } }
                .onFailure { e ->
                    if (e is kotlinx.coroutines.CancellationException) throw e
                    patch(message.id) { it.withReactions(before) }
                    onError("Couldn't add your reaction. Try again.")
                }
        }
    }

    /** Downloaded attachments: `cache/message-files/<messageId>/<name>`, opened from there next time. */
    private fun cachedFile(messageId: String, name: String): File =
        File(File(context.cacheDir, "message-files/$messageId").apply { mkdirs() }, name.replace(Regex("[/\\\\]"), "_"))

    private suspend fun download(response: retrofit2.Response<okhttp3.ResponseBody>, target: File): Boolean = withContext(Dispatchers.IO) {
        val body = response.body() ?: return@withContext false
        val part = File(target.parentFile, target.name + ".part")
        body.byteStream().use { input -> part.outputStream().use { input.copyTo(it) } }
        part.renameTo(target)
    }

    fun openFile(message: Message, onError: (String) -> Unit) {
        val file = message.fileBlock ?: return
        val target = cachedFile(message.id, file.name)
        if (target.exists()) {
            if (!openInViewer(context, target, file.mimeType)) onError("Couldn't open this file.")
            return
        }
        _ui.update { it.copy(downloading = it.downloading + message.id) }
        viewModelScope.launch {
            try {
                val response = messageRepository.fileContent(conversationId, message.id)
                when {
                    response.code() == 409 -> onError("Checking file…")
                    response.code() == 410 -> onError("This file was removed for safety.")
                    !response.isSuccessful || !download(response, target) -> onError("Couldn't open this file.")
                    !openInViewer(context, target, file.mimeType) -> onError("Couldn't open this file.")
                }
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                onError("Couldn't open this file.")
            } finally {
                _ui.update { it.copy(downloading = it.downloading - message.id) }
            }
        }
    }

    /** The voice note as a local file, downloaded once. */
    suspend fun voiceFile(message: Message): File? {
        localVoice[message.id]?.let { return it }
        val voice = message.voiceBlock ?: return null
        val target = cachedFile(message.id, "${voice.mediaId.ifEmpty { message.id }}.m4a")
        if (target.exists()) return target
        return runCatching {
            val response = messageRepository.voiceContent(conversationId, message.id)
            if (response.isSuccessful && download(response, target)) target else null
        }.getOrNull()
    }

    // MARK: - Composer v2 sends (item 2, A6–A10): one message per item, in order.

    /** Voice notes I recorded, by message id: they play from the recording, not a download. */
    private val localVoice = java.util.concurrent.ConcurrentHashMap<String, File>()
    /**
     * FIFO, so messages from this chat are handed over in the order they were made: a text goes out
     * only after the earlier media has been copied and queued, and picked items are queued in the
     * order picked even though the copies take different times.
     */
    private val sendLock = kotlinx.coroutines.sync.Mutex()

    /** Where each media message of this chat stands in WorkManager, by draft id; a text waits for the ones ahead of it. */
    private val mediaStates = MutableStateFlow<Map<String, OutboxState>>(emptyMap())

    private fun outgoing(type: String, body: String = "", mediaUrl: String? = null) = Message(
        id = "tmp-${UUID.randomUUID()}",
        conversationId = conversationId,
        senderId = viewerId,
        body = body,
        mediaUrl = mediaUrl,
        createdAt = System.currentTimeMillis(),
        type = type,
        clientId = UUID.randomUUID().toString(),
    )

    /**
     * A file this message carries. It is first put in a file of ours ([stage]: a picker's URI may not
     * outlive the process), then WorkManager uploads it and sends the message (work/MessageUploadWorker),
     * so it survives leaving the chat, the screen going off and the app being killed.
     */
    private class Attachment(
        /** The upload ticket's kind: `image`, `video`, `voice` or `file`. */
        val kind: String,
        val contentType: String,
        /** A file's own name; tickets require it for `file`. */
        val name: String?,
        /** Gets the bytes into a file of ours and returns it. Runs once; the result is kept in [PendingSend.staged]. */
        val stage: suspend () -> File,
    )

    /**
     * The bubble shows at once; then the send, reusing the bubble's `clientId` so the server never keeps
     * two copies. With an [attachment] WorkManager does the upload and the send; without one (text, poll,
     * GIF) it is sent here. A failure leaves the bubble "Not sent. Tap to retry.".
     */
    private class PendingSend(
        val draft: Message,
        val payload: SendMessagePayload,
        val attachment: Attachment?,
        /** Media of this chat that was still on its way when this was made: a text goes out after it. */
        val ahead: Set<String>,
        /** Called with the real message's id once it is sent. */
        val onSent: (String) -> Unit,
    ) {
        /** The staged file, once there is one: a retry queues it again without copying. */
        var staged: File? = null
        var job: Job? = null
    }

    /** Every message that is sending or failed, by its temporary id: what retry and cancel act on. */
    private val pending = java.util.concurrent.ConcurrentHashMap<String, PendingSend>()

    private fun isOnItsWay(state: OutboxState?) = state is OutboxState.Waiting || state is OutboxState.Uploading

    private fun sendV2(
        draft: Message,
        payload: SendMessagePayload,
        onError: (String) -> Unit,
        attachment: Attachment? = null,
        onSent: (String) -> Unit = {},
    ) {
        val ahead = mediaStates.value.filterValues { isOnItsWay(it) }.keys
        val send = PendingSend(draft, payload, attachment, ahead, onSent)
        pending[draft.id] = send
        if (attachment != null) mediaStates.update { it + (draft.id to OutboxState.Waiting) }
        _ui.update {
            it.copy(
                messages = it.messages + draft,
                // The ring shows from the start, while the bytes are still being copied.
                uploadProgress = if (attachment != null) it.uploadProgress + (draft.id to 0f) else it.uploadProgress,
            )
        }
        dispatch(send, onError)
    }

    /** Sends (or sends again) with the bubble's own `clientId`, so the server never keeps two copies. */
    private fun dispatch(send: PendingSend, onError: (String) -> Unit) {
        send.job = MessageOutboxScope.launch {
            try {
                if (send.attachment != null) deliverThroughWork(send, send.attachment, onError) else deliverHere(send)
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                markNotSent(send.draft.id)
                onError((e as? ApiError)?.message ?: (e as? java.io.IOException)?.message ?: "Send failed")
            }
        }
    }

    /** Text, poll or GIF: sent from here, behind any media of this chat that was still on its way. */
    private suspend fun deliverHere(send: PendingSend) {
        val draft = send.draft
        if (send.ahead.isNotEmpty()) {
            // Not behind one that is waiting out a retry (no connection): that could take minutes.
            mediaStates.first { states -> send.ahead.none { id -> isOnItsWay(states[id]) } }
        }
        val real = sendLock.withLock {
            messageRepository.send(conversationId, send.payload.copy(clientId = draft.clientId))
        }
        send.onSent(real.id)
        pending.remove(draft.id)
        _ui.update { st ->
            st.copy(
                // The poll may have brought the real message in already; then just drop the draft.
                messages = if (st.messages.any { it.id == real.id }) st.messages.filter { it.id != draft.id }
                else st.messages.map { if (it.id == draft.id) real else it },
                uploadProgress = st.uploadProgress - draft.id,
            )
        }
        inboxStore.refresh()
    }

    /** What WorkManager needs to upload and send this one: the staged file plus the payload without clientId and mediaIds. */
    private fun outboxJob(send: PendingSend, attachment: Attachment, file: File): OutboxJob = OutboxJob(
        accountId = viewerId,
        conversationId = conversationId,
        clientId = send.draft.clientId ?: send.draft.id,
        kind = attachment.kind,
        contentType = attachment.contentType,
        name = attachment.name,
        path = file.absolutePath,
        recipient = _ui.value.otherName?.substringBefore(' ')?.takeIf { it.isNotBlank() },
        payloadJson = MessageOutbox.encode(send.payload.copy(clientId = null, mediaIds = null)),
    )

    /**
     * Stage the bytes, queue the job, and mirror its state in the bubble until it is sent or has failed
     * for good. The job carries on without this coroutine; this only watches it. Queued under
     * [sendLock] so a big video's copy cannot let a later photo overtake it.
     */
    private suspend fun deliverThroughWork(send: PendingSend, attachment: Attachment, onError: (String) -> Unit) {
        val workId = sendLock.withLock {
            val file = send.staged ?: attachment.stage().also { send.staged = it }
            MessageOutbox.enqueue(context, outboxJob(send, attachment, file))
        }
        MessageOutbox.states(context, workId).first { state ->
            showOutbox(send, state, onError)
            state.isFinal
        }
    }

    private suspend fun showOutbox(send: PendingSend, state: OutboxState, onError: (String) -> Unit) {
        val id = send.draft.id
        mediaStates.update { if (state.isFinal) it - id else it + (id to state) }
        when (state) {
            OutboxState.Waiting -> {
                setNotSent(id, false)
                setProgress(id, 0f)
            }
            is OutboxState.Uploading -> {
                setNotSent(id, false)
                setProgress(id, state.fraction)
            }
            // Between attempts: "Not sent. Tap to retry." now, and WorkManager tries again by itself.
            OutboxState.Retrying -> markNotSent(id)
            is OutboxState.Sent -> {
                pending.remove(id)
                state.messageId?.let { send.onSent(it) }
                // The worker sent it; bring the real message in, then drop the draft.
                load()
                _ui.update { st -> st.copy(messages = st.messages.filter { it.id != id }, uploadProgress = st.uploadProgress - id) }
            }
            is OutboxState.Failed -> {
                markNotSent(id)
                onError(state.reason ?: "Send failed")
            }
        }
    }

    /** The ring, throttled: a step of 2 % or more, a restart from the top, or the end. */
    private fun setProgress(id: String, fraction: Float) = _ui.update { st ->
        val before = st.uploadProgress[id]
        if (before != null && fraction >= before && fraction - before < 0.02f && fraction < 1f) st
        else st.copy(uploadProgress = st.uploadProgress + (id to fraction))
    }

    private fun setNotSent(id: String, failed: Boolean) = _ui.update { st ->
        if (st.messages.none { it.id == id && it.sendFailed != failed }) st
        else st.copy(messages = st.messages.map { if (it.id == id) it.copy(sendFailed = failed) else it })
    }

    private fun markNotSent(id: String) {
        setNotSent(id, true)
        _ui.update { it.copy(uploadProgress = it.uploadProgress - id) }
    }

    /** A10: "Not sent. Tap to retry." */
    fun retry(message: Message, onError: (String) -> Unit) {
        val send = pending[message.id] ?: return
        // A text still in flight has nothing to retry. A media bubble that is waiting out WorkManager's
        // back-off starts over now: the watcher is replaced by one on the new job.
        if (send.job?.isActive == true && send.attachment == null) return
        setNotSent(message.id, false)
        send.job?.cancel()
        dispatch(send, onError)
    }

    /** A10: Cancel — stops the upload and removes the bubble. */
    fun cancelSend(message: Message) {
        val send = pending.remove(message.id)
        send?.job?.cancel()
        if (send != null && send.attachment != null) {
            val clientId = send.draft.clientId ?: send.draft.id
            val staged = send.staged
            MessageOutboxScope.launch { MessageOutbox.cancel(context, clientId, staged) }
        }
        mediaStates.update { it - message.id }
        _ui.update { st ->
            st.copy(
                messages = st.messages.filter { it.id != message.id },
                uploadProgress = st.uploadProgress - message.id,
                actionTarget = null,
            )
        }
    }

    /** Name and size from the provider (`OpenableColumns`); size -1 when it won't say. */
    private fun describe(uri: Uri): Pair<String, Long> =
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst()) (c.getString(0) ?: "file") to (if (c.isNull(1)) -1L else c.getLong(1)) else null
        } ?: ("file" to -1L)

    /**
     * Copies a picked item into `cache/outgoing/`, streaming, so a 200 MB video is never held in memory
     * and the upload no longer depends on the picker's URI grant (it ends with the process).
     */
    private suspend fun copyToOutgoing(uri: Uri, fileName: String): File = withContext(Dispatchers.IO) {
        val out = File(MessageOutbox.stagingDir(context), fileName)
        try {
            val input = context.contentResolver.openInputStream(uri) ?: throw java.io.IOException("Couldn't read that file.")
            input.use { src -> out.outputStream().use { src.copyTo(it) } }
        } catch (e: java.io.IOException) {
            out.delete()
            throw java.io.IOException("Couldn't read that file.", e)
        }
        out
    }

    /** Photos and videos from the picker or camera (A5, A6): each its own message, in order; [caption] goes with the first. */
    fun sendMedia(uris: List<Uri>, caption: String, onError: (String) -> Unit) {
        uris.forEachIndexed { i, uri ->
            val text = if (i == 0) caption.trim() else ""
            val mime = context.contentResolver.getType(uri).orEmpty()
            if (!mime.startsWith("video/")) {
                val draft = outgoing("image", text, uri.toString())
                val name = "${draft.clientId}.jpg"
                sendV2(draft, SendMessagePayload(body = text, type = "image"), onError, attachment = Attachment("image", "image/jpeg", null) {
                    // Upright, 2160 px at most, JPEG 80, re-encoded: the EXIF (and its location) doesn't survive.
                    val jpeg = messagePhotoJpeg(context, uri)
                    withContext(Dispatchers.IO) { File(MessageOutbox.stagingDir(context), name).also { it.writeBytes(jpeg) } }
                })
                return@forEachIndexed
            }
            val size = describe(uri).second
            val seconds = runCatching {
                android.media.MediaMetadataRetriever().run {
                    try {
                        setDataSource(context, uri)
                        extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLong()?.div(1000) ?: 0L
                    } finally { release() }
                }
            }.getOrDefault(0L)
            when {
                mime !in MessageLimits.VIDEO_TYPES || size < 0 -> onError("This file type can't be sent.")
                size > MessageLimits.VIDEO_MAX_BYTES -> onError("This video is ${fileSizeLabel(size)}. Videos can be up to 200 MB.")
                seconds > MessageLimits.VIDEO_MAX_SEC -> onError("Videos can be up to 10 minutes.")
                else -> {
                    val draft = outgoing("video", text, uri.toString())
                    val name = "${draft.clientId}.${if (mime == "video/quicktime") "mov" else "mp4"}"
                    sendV2(draft, SendMessagePayload(body = text, type = "video"), onError, attachment = Attachment("video", mime, null) {
                        copyToOutgoing(uri, name)
                    })
                }
            }
        }
    }

    /** A8: one document, checked by extension and size before anything uploads. */
    fun sendFile(uri: Uri, onError: (String) -> Unit) {
        val (name, size) = describe(uri)
        val ext = name.substringAfterLast('.', "").lowercase()
        val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"
        when {
            ext !in MessageLimits.FILE_EXTENSIONS || size < 0 -> onError("This file type can't be sent.")
            size > MessageLimits.FILE_MAX_BYTES -> onError("Files can be up to 100 MB.")
            else -> {
                val block = Message.FileBlock(name = name, ext = ext, mimeType = mime, sizeBytes = size)
                val draft = outgoing("file").copy(file = messageBlockJson.encodeToJsonElement(Message.FileBlock.serializer(), block))
                val staged = "${draft.clientId}.$ext"
                sendV2(draft, SendMessagePayload(type = "file"), onError, attachment = Attachment("file", mime, name) {
                    copyToOutgoing(uri, staged)
                })
            }
        }
    }

    fun sendVoice(recording: Recording, onError: (String) -> Unit) {
        val voice = Message.VoiceBlock(status = "processing", durationSec = recording.durationSec, waveform = recording.waveform)
        val draft = outgoing("voice").copy(voice = messageBlockJson.encodeToJsonElement(Message.VoiceBlock.serializer(), voice))
        localVoice[draft.id] = recording.file
        sendV2(
            draft,
            SendMessagePayload(type = "voice", voice = VoiceDraft(recording.durationSec, recording.waveform)),
            onError,
            // Already a file of ours (cache/voice-out/): it is uploaded where it is, and kept for playback.
            attachment = Attachment("voice", "audio/mp4", null) { recording.file },
            onSent = { id -> localVoice[id] = recording.file },
        )
    }

    fun sendPoll(question: String, options: List<String>, multiple: Boolean, onError: (String) -> Unit) {
        val poll = Message.PollBlock(question = question, multiple = multiple, options = options.mapIndexed { i, t -> Message.PollBlock.Option("tmp-$i", t) })
        val draft = outgoing("poll").copy(poll = messageBlockJson.encodeToJsonElement(Message.PollBlock.serializer(), poll))
        sendV2(draft, SendMessagePayload(type = "poll", poll = PollDraft(question, options, multiple)), onError)
    }

    /** One page of the picker. The backend proxies GIPHY, so no key is in the app. */
    suspend fun gifs(q: String, offset: Int): GifPage = messageRepository.gifs(q, offset)

    /** A GIF is one message whose media is GIPHY's own URL: nothing is uploaded, and the bubble plays it from there. */
    fun sendGif(gif: Gif, onError: (String) -> Unit) {
        sendV2(outgoing("gif", mediaUrl = gif.url), SendMessagePayload(type = "gif", mediaUrl = gif.url), onError)
    }

    // MARK: - "typing…" and "recording…" (messages spec A7): heartbeat out, `activity` back in on the poll.

    /** What the server last heard from this person here: `typing`, `recording` or `idle`. */
    private var sentActivity = "idle"
    private var recording = false
    private var lastKeyAt = 0L
    private var beatJob: Job? = null

    /** Posts go out one at a time, in the order made: an "idle" must never overtake the "typing" before it. */
    private val activityLock = kotlinx.coroutines.sync.Mutex()

    /** This account's own switch (`messages.typing_indicator`, default on): off sends nothing and shows nothing. */
    private fun typingIndicatorOn(): Boolean =
        (settingsStore.values["messages.typing_indicator"] as? JsonPrimitive)?.booleanOrNull != false

    private fun ownActivityNow(): String =
        ownActivity(recording, _ui.value.draft, SystemClock.elapsedRealtime() - lastKeyAt)

    /**
     * Brings the server in line with what this person is doing, and keeps the 3 s heartbeat going while
     * it is not idle (the server forgets a state after 8 s). Nothing goes out during a message
     * request (the server shares none) or with the indicator off.
     */
    private fun syncActivity() {
        if (conversationId.isEmpty() || !typingIndicatorOn() || _ui.value.isRequest) return
        val state = ownActivityNow()
        if (state == "idle") {
            beatJob?.cancel()
            if (sentActivity != "idle") postActivity("idle")
            return
        }
        if (state != sentActivity) postActivity(state)
        if (beatJob?.isActive != true) {
            beatJob = viewModelScope.launch {
                while (isActive) {
                    delay(ACTIVITY_BEAT_MS)
                    // Turned off, or a request began, while it ran: stop quietly (the server's 8 s forgets it).
                    if (!typingIndicatorOn() || _ui.value.isRequest) break
                    val now = ownActivityNow()
                    postActivity(now)
                    if (now == "idle") break
                }
            }
        }
    }

    private fun postActivity(state: String) {
        sentActivity = state
        val id = conversationId
        viewModelScope.launch {
            activityLock.withLock { runCatching { messageRepository.activity(id, state) } }
        }
    }

    fun onDraftChange(text: String) {
        _ui.update { it.copy(draft = text) }
        if (text.isNotBlank()) lastKeyAt = SystemClock.elapsedRealtime()
        syncActivity()
    }

    /** The mic is held or locked (recording), or it is not (paused, sent, cancelled). */
    fun onRecording(on: Boolean) {
        recording = on
        syncActivity()
    }

    /** The chat left the screen: "typing" ends now; a recording was already paused by the composer. */
    fun onBackground() {
        lastKeyAt = 0L
        syncActivity()
    }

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

        val optimistic = Message(
            id = "tmp-${UUID.randomUUID()}",
            conversationId = conversationId,
            senderId = viewerId,
            body = text,
            mediaUrl = mediaUrl,
            document = null,
            replyTo = replyTo,
            createdAt = System.currentTimeMillis(),
            readAt = null,
            clientId = UUID.randomUUID().toString(),
        )
        _ui.update { it.copy(draft = "", attachedImageUri = null, uploadedMediaUrl = null, replyingTo = null) }
        syncActivity() // sending ends "typing"
        // Through the outbox like every v2 send: a failed one keeps its bubble ("Not sent. Tap to retry.")
        // and a retry carries the same clientId. Also bumps this thread in the inbox once it lands.
        sendV2(optimistic, SendMessagePayload(body = text, mediaUrl = mediaUrl, replyTo = replyTo), onError)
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
