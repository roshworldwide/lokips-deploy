package com.lokips.android.ui.feature.messages

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Reply
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Send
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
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
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.store.InboxStore
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.LocalToastController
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
        onReply = { viewModel.setReplyTarget(it) },
        onLoadOlder = { viewModel.loadOlder() },
        onCancelReply = { viewModel.setReplyTarget(null) },
        onDraftChange = { viewModel.onDraftChange(it) },
        onPickImage = { imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
        onRemoveImage = { viewModel.removeAttachment() },
        onSend = { viewModel.send { toast.show("Send failed", Icons.Filled.Cancel, colors.error) } },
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
    onLoadOlder: () -> Unit,
    onCancelReply: () -> Unit,
    onDraftChange: (String) -> Unit,
    onPickImage: () -> Unit,
    onRemoveImage: () -> Unit,
    onSend: () -> Unit,
) {
    val colors = LokipsTheme.colors

    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background),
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
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        MessagesList(
            ui = ui,
            viewerId = viewerId,
            onReply = onReply,
            onLoadOlder = onLoadOlder,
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
}

@Composable
private fun MessagesList(
    ui: ConversationViewModel.UiState,
    viewerId: String,
    onReply: (Message) -> Unit,
    onLoadOlder: () -> Unit,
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
                        quotedFor = { id -> ui.messages.firstOrNull { it.id == id } },
                        onReply = onReply,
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

@Composable
private fun MessageBubble(
    message: Message,
    previous: Message?,
    viewerId: String,
    otherName: String?,
    quotedFor: (String) -> Message?,
    onReply: (Message) -> Unit,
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
                UserAvatar(name = otherName ?: "?", imageUrl = null, size = 28.dp)
            } else {
                Spacer(Modifier.size(28.dp))
            }
            Spacer(Modifier.width(6.dp))
        } else {
            Spacer(Modifier.width(32.dp))
        }

        Column(
            modifier = Modifier
                .widthIn(max = 280.dp)
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { onReply(message) },
            horizontalAlignment = if (isMine) Alignment.End else Alignment.Start,
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            message.replyTo?.let { replyId ->
                quotedFor(replyId)?.let { quoted ->
                    QuotedReplyChip(quoted = quoted, viewerId = viewerId, otherName = otherName)
                }
            }

            message.mediaUrl?.let { url ->
                AsyncImage(
                    model = url,
                    contentDescription = null,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .widthIn(max = 240.dp)
                        .heightIn(max = 260.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(colors.hover),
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

            if (message.body.isNotEmpty()) {
                Text(
                    message.body,
                    style = LokipsType.sans(15),
                    color = if (isMine) Color.White else colors.ink,
                    modifier = Modifier
                        .clip(RoundedCornerShape(18.dp))
                        .background(if (isMine) colors.blue else colors.hover)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                )
            }
        }

        if (!isMine) Spacer(Modifier.width(32.dp))
    }
}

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
        Icon(Icons.AutoMirrored.Filled.Reply, null, tint = colors.blue, modifier = Modifier.size(18.dp))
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
    private val inboxStore: InboxStore,
    sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val messages: List<Message> = emptyList(),
        val otherName: String? = null,
        val otherHandle: String? = null,
        val otherAvatar: String? = null,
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

    fun start(conversationId: String) {
        if (hasInitialized) return
        hasInitialized = true
        this.conversationId = conversationId

        // Resolve the other participant's name/handle from the inbox cache for the title/avatars.
        inboxStore.conversations.value.firstOrNull { it.id == conversationId }
            ?.other(viewerId)
            ?.let { other -> _ui.update { it.copy(otherName = other.name, otherHandle = other.username, otherAvatar = other.avatar) } }

        viewModelScope.launch {
            load(initial = true)
            inboxStore.optimisticallyMarkRead(conversationId)
            runCatching { messageRepository.markRead(conversationId) }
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

    private suspend fun load(initial: Boolean = false) {
        _ui.update { it.copy(isLoading = it.messages.isEmpty()) }
        try {
            // No cursor = newest page; the initial load captures the older-cursor for pagination.
            val page = messageRepository.messages(conversationId, cursor = null, limit = 50)
            // Merge by id, keep ascending (oldest-first) order.
            val byId = LinkedHashMap<String, Message>()
            _ui.value.messages.forEach { byId[it.id] = it }
            page.items.forEach { byId[it.id] = it }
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
            _ui.update { it.copy(isLoading = false) }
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
                page.items.forEach { byId[it.id] = it }
                _ui.value.messages.forEach { byId[it.id] = it }
                val merged = byId.values.sortedBy { it.createdAt }
                olderCursor = page.nextCursor
                _ui.update { it.copy(messages = merged, hasOlder = page.nextCursor != null, loadingOlder = false) }
            } catch (_: ApiError) {
                _ui.update { it.copy(loadingOlder = false) }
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
                // Rollback the optimistic append + restore the draft/attachment.
                _ui.update { state2 ->
                    state2.copy(
                        messages = state2.messages.filterNot { it.id == tempId },
                        draft = text,
                        uploadedMediaUrl = mediaUrl,
                        attachedImageUri = state.attachedImageUri,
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
