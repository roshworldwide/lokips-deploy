package com.lokips.android.ui.feature.messages

import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.iconClickable
import com.lokips.android.ui.components.LokipsIcons
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.RadioButtonUnchecked
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import com.lokips.android.data.model.SendMessagePayload
import com.lokips.android.data.model.ShareRecipient
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.ui.feature.feed.rememberFeedVideoPlayer
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.launch
import javax.inject.Inject

/** The product cap: a share goes to at most five people at once. */
private const val MAX_RECIPIENTS = 5

/**
 * Send video / Send post — §1 of "Lokips — Send video & inbox share (v2)".
 *
 * The default state: header, a media-ONLY preview, then search + people list +
 * optional message. Deliberately absent, because the spec calls them out: there
 * is no "Shared from @handle" line and no caption under the preview. The handle
 * and the media type live ON the media as overlays instead.
 *
 * §2 (hiding the preview when search takes focus) is implemented below via
 * `searchFocused`. Web's `SendPostDialog.tsx` is the same screen. This must match iOS `SendPostView.swift` exactly — change both together.
 */
@OptIn(ExperimentalFoundationApi::class) // stickyHeader
@Composable
fun SendPostScreen(
    postId: String,
    mediaUrl: String?,
    isVideo: Boolean,
    authorHandle: String,
    authorAvatarUrl: String?,
    shareUrl: String,
    onBack: () -> Unit,
    onCopyLink: (String) -> Unit,
    onShareExternally: (String) -> Unit,
    /** The clip to play when the preview is tapped; falls back to [mediaUrl]. */
    videoUrl: String? = null,
    viewModel: SendPostViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val colors = LokipsTheme.colors
    val listState = rememberLazyListState()
    // §2: focusing search takes the preview off the page entirely so the list
    // has room. Driven by focus rather than a tap handler, so dismissing the
    // keyboard any way at all brings the preview back.
    var searchFocused by remember { mutableStateOf(false) }
    val focusManager = LocalFocusManager.current

    // §2: "Back on this screen … restores the preview." Only the second back
    // actually leaves the screen.
    BackHandler(enabled = searchFocused) { focusManager.clearFocus() }

    LaunchedEffect(Unit) { viewModel.start() }

    // Lazy load: when the last row is within reach, ask for the next page.
    // `loadMore` is a no-op once the cursor is null, so this costs nothing at
    // the end of the list.
    LaunchedEffect(listState) {
        snapshotFlow { listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: -1 }
            .distinctUntilChanged()
            .filter { it >= 0 }
            .collect { last -> viewModel.onRowVisible(last) }
    }

    LaunchedEffect(ui.sendComplete) { if (ui.sendComplete) onBack() }

    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background)
            // MainActivity is enableEdgeToEdge(), which turns the manifest's
            // adjustResize into a no-op: the window no longer shrinks for the
            // keyboard, it only reports an IME inset. Nothing here consumed it,
            // so the keyboard covered the composer and the lower rows. Same
            // idiom as ConversationScreen: union() = max per side, and the
            // shell has already consumed the nav-bar part, so nothing doubles.
            .windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars)),
    ) {
        // Header — back, title, then Copy link + WhatsApp. §1: "These stay on
        // every state", so they must survive the §2 search-focused state too.
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                Icons.AutoMirrored.Filled.ArrowBack,
                contentDescription = "Back",
                tint = colors.ink,
                modifier = Modifier.size(24.dp).iconClickable { onBack() },
            )
            Spacer(Modifier.size(12.dp))
            Text(
                if (isVideo) "Send video" else "Send post",
                style = LokipsType.sans(17, FontWeight.SemiBold),
                color = colors.ink,
            )
            Spacer(Modifier.weight(1f))
            Box(
                Modifier.size(34.dp).clip(CircleShape).background(colors.hover)
                    .clickable { onCopyLink(shareUrl) },
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    if (ui.copied) Icons.Filled.Check else Icons.Filled.Link,
                    contentDescription = "Copy link",
                    tint = colors.ink,
                    modifier = Modifier.size(16.dp),
                )
            }
            Spacer(Modifier.size(8.dp))
            Box(
                // Leaves Lokips entirely, so it skips the recipient list and its
                // privacy rules — the spec is explicit that these two buttons do.
                Modifier.size(34.dp).clip(CircleShape).background(Color(0xFF25D366))
                    .clickable { onShareExternally(shareUrl) },
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    LokipsIcons.Share,
                    contentDescription = "Share to WhatsApp",
                    tint = Color.White,
                    modifier = Modifier.size(16.dp),
                )
            }
        }
        HorizontalDivider(color = colors.border)

        // §2: when search has focus the preview leaves the tree (removed rather
        // than hidden, so it can't overlay a half-drawn row) and the field sits
        // pinned under the header with the list below it.
        //
        // There is exactly ONE search field, a keyed sticky header. It used to
        // be two — one inside the preview item, a second composed above the
        // list once focused — so the tap that focused the first one also
        // removed it: the focused field and its keyboard session were torn down
        // mid-tap and the page jumped, leaving an unfocused copy under the
        // header. A stable key keeps the same field, focus and all, while the
        // preview item above it comes and goes; being sticky is what pins it.
        LazyColumn(state = listState, modifier = Modifier.weight(1f)) {
            if (!searchFocused) {
                item(key = "preview") {
                    MediaPreview(mediaUrl, videoUrl, isVideo, authorHandle, authorAvatarUrl)
                }
            }
            stickyHeader(key = "search") {
                SearchField(
                    query = ui.query,
                    focused = searchFocused,
                    onFocusChange = { searchFocused = it },
                    onClear = {
                        viewModel.onQueryChange("")
                        focusManager.clearFocus()
                    },
                    onChange = { viewModel.onQueryChange(it) },
                )
            }
            items(ui.recipients, key = { it.id }) { r ->
                RecipientRow(
                    recipient = r,
                    selected = ui.selected.contains(r.id),
                    atCap = ui.selected.size >= MAX_RECIPIENTS,
                    onToggle = { viewModel.toggle(r.id) },
                )
            }
            item {
                when {
                    ui.loading -> Box(
                        Modifier.fillMaxWidth().padding(16.dp),
                        contentAlignment = Alignment.Center,
                    ) { CircularProgressIndicator(Modifier.size(22.dp)) }

                    ui.recipients.isEmpty() && ui.loadedOnce -> Text(
                        if (ui.query.isBlank()) "No one to send to yet" else "No people found",
                        style = LokipsType.sans(14),
                        color = colors.muted,
                        modifier = Modifier.fillMaxWidth().padding(24.dp),
                    )
                }
            }
        }

        HorizontalDivider(color = colors.border)
        Composer(
            note = ui.note,
            canSend = ui.selected.isNotEmpty() && !ui.sending,
            sending = ui.sending,
            atCap = ui.selected.size >= MAX_RECIPIENTS,
            error = ui.error,
            onNoteChange = { viewModel.onNoteChange(it) },
            onSend = { viewModel.send(postId) },
        )
    }
}

/**
 * The media and nothing else. Both overlays sit ON it: handle pill lower-right,
 * media-type badge upper-right in a small dark circle.
 *
 * A clip is tap-to-play / tap-to-pause (it used to be a dead poster with a play
 * glyph that did nothing). The player is the feed's own
 * [rememberFeedVideoPlayer] — looping, sound on, paused when the app
 * backgrounds, released when this preview leaves composition (which includes
 * search taking focus). It gets a URL only on the first tap, so opening the
 * screen downloads nothing.
 */
@androidx.annotation.OptIn(UnstableApi::class)
@Composable
private fun MediaPreview(
    mediaUrl: String?,
    videoUrl: String?,
    isVideo: Boolean,
    authorHandle: String,
    authorAvatarUrl: String?,
) {
    val playable = if (isVideo) videoUrl ?: mediaUrl else null
    var started by remember { mutableStateOf(false) }
    val player = rememberFeedVideoPlayer(if (started) playable else null)
    var paused by remember { mutableStateOf(false) }
    // The poster stays on top until the first frame is drawn, so the tap
    // doesn't flash a black buffering box.
    var firstFrame by remember { mutableStateOf(false) }
    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) { paused = !playWhenReady }
            override fun onRenderedFirstFrame() { firstFrame = true }
        }
        player?.addListener(listener)
        onDispose { player?.removeListener(listener) }
    }

    Box(
        Modifier.fillMaxWidth().padding(16.dp).height(260.dp)
            .clip(RoundedCornerShape(16.dp)).background(Color.Black)
            // Null player = preview/screenshot render: nothing to play.
            .clickable(enabled = playable != null && player != null) {
                if (!started) {
                    started = true
                } else {
                    player?.let { it.playWhenReady = !it.playWhenReady }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        if (started && player != null) {
            AndroidView(
                factory = { ctx ->
                    PlayerView(ctx).apply {
                        useController = false
                        // Fit, never crop — same as the feed's inline surface.
                        resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                        setBackgroundColor(android.graphics.Color.BLACK)
                    }
                },
                update = { view -> view.player = player },
                onRelease = { view -> view.player = null },
                modifier = Modifier.fillMaxSize(),
            )
        }
        if (!firstFrame) {
            AsyncImage(
                model = mediaUrl,
                contentDescription = null,
                // Fit, never crop — same rule as the feed (see MediaAspect).
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize(),
            )
        }
        if (isVideo && (!started || paused)) {
            Icon(
                Icons.Filled.PlayArrow,
                contentDescription = "Play video",
                tint = Color.White,
                modifier = Modifier.size(44.dp),
            )
        }
        // Media-type badge — upper-right, small dark circle.
        Box(
            Modifier.align(Alignment.TopEnd).padding(8.dp).size(26.dp)
                .clip(CircleShape).background(Color.Black.copy(alpha = 0.6f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                if (isVideo) Icons.Filled.Videocam else Icons.Filled.Image,
                contentDescription = if (isVideo) "Video" else "Photo",
                tint = Color.White,
                modifier = Modifier.size(14.dp),
            )
        }
        // Handle pill — lower-right, avatar + @handle.
        Row(
            Modifier.align(Alignment.BottomEnd).padding(8.dp)
                .clip(RoundedCornerShape(50)).background(Color.Black.copy(alpha = 0.55f))
                .padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            AsyncImage(
                model = authorAvatarUrl,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(18.dp).clip(CircleShape),
            )
            Spacer(Modifier.size(5.dp))
            Text(
                "@$authorHandle",
                style = LokipsType.sans(12, FontWeight.SemiBold),
                color = Color.White,
            )
        }
    }
}

@Composable
private fun SearchField(
    query: String,
    focused: Boolean,
    onFocusChange: (Boolean) -> Unit,
    onClear: () -> Unit,
    onChange: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    // Opaque and padded on all sides: as the sticky header, rows scroll
    // beneath it, and pinned under the header it needs its own top gap
    // (it used to sit flush against the divider).
    Box(Modifier.fillMaxWidth().background(colors.background).padding(horizontal = 16.dp, vertical = 8.dp)) {
        TextField(
            value = query,
            onValueChange = onChange,
            placeholder = { Text("Search people", style = LokipsType.sans(15), color = colors.muted) },
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = colors.muted) },
            trailingIcon = {
                if (focused || query.isNotEmpty()) {
                    // Clearing is one of the three ways §2 says the preview comes
                    // back, so it drops focus too rather than only emptying text.
                    Icon(
                        Icons.Filled.Close,
                        contentDescription = "Clear search",
                        tint = colors.muted,
                        modifier = Modifier.iconClickable { onClear() },
                    )
                }
            },
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            colors = TextFieldDefaults.colors(
                focusedContainerColor = colors.hover,
                unfocusedContainerColor = colors.hover,
                focusedIndicatorColor = Color.Transparent,
                unfocusedIndicatorColor = Color.Transparent,
            ),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier
                .fillMaxWidth()
                .onFocusChanged { onFocusChange(it.isFocused) },
        )
    }
}

@Composable
private fun RecipientRow(
    recipient: ShareRecipient,
    selected: Boolean,
    atCap: Boolean,
    onToggle: () -> Unit,
) {
    val colors = LokipsTheme.colors
    // Rows past the cap are dimmed and inert rather than hidden, so it is
    // obvious *why* nothing happens when you tap a sixth person.
    val blocked = !selected && atCap
    Row(
        modifier = Modifier.fillMaxWidth()
            .clickable(enabled = !blocked) { onToggle() }
            .padding(horizontal = 16.dp, vertical = 8.dp)
            .alpha(if (blocked) 0.4f else 1f),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AsyncImage(
            model = recipient.avatar,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.size(40.dp).clip(CircleShape).background(colors.hover),
        )
        Spacer(Modifier.size(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            NameWithBadges(
                recipient.name,
                isVerified = recipient.isVerified,
                tier = recipient.plan,
                style = LokipsType.sans(15, FontWeight.SemiBold),
                color = colors.ink,
            )
            Text(
                "@${recipient.username}",
                style = LokipsType.sans(13),
                color = colors.muted,
                maxLines = 1,
            )
        }
        Icon(
            if (selected) Icons.Filled.CheckCircle else Icons.Filled.RadioButtonUnchecked,
            contentDescription = if (selected) "Selected" else "Not selected",
            tint = if (selected) colors.blue else colors.muted,
            modifier = Modifier.size(22.dp),
        )
    }
}

@Composable
private fun Composer(
    note: String,
    canSend: Boolean,
    sending: Boolean,
    atCap: Boolean,
    error: String?,
    onNoteChange: (String) -> Unit,
    onSend: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp)) {
        if (error != null) {
            Text(error, style = LokipsType.sans(12), color = colors.error)
            Spacer(Modifier.size(6.dp))
        } else if (atCap) {
            Text(
                "You can send to $MAX_RECIPIENTS people at a time",
                style = LokipsType.sans(12),
                color = colors.muted,
            )
            Spacer(Modifier.size(6.dp))
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextField(
                value = note,
                onValueChange = onNoteChange,
                placeholder = { Text("Add a message", style = LokipsType.sans(15), color = colors.muted) },
                maxLines = 3,
                colors = TextFieldDefaults.colors(
                    focusedContainerColor = colors.hover,
                    unfocusedContainerColor = colors.hover,
                    focusedIndicatorColor = Color.Transparent,
                    unfocusedIndicatorColor = Color.Transparent,
                ),
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.size(10.dp))
            Box(
                Modifier.size(40.dp).clip(CircleShape)
                    .background(if (canSend) colors.blue else colors.muted.copy(alpha = 0.4f))
                    .clickable(enabled = canSend) { onSend() },
                contentAlignment = Alignment.Center,
            ) {
                if (sending) {
                    CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                } else {
                    Icon(
                        Icons.AutoMirrored.Filled.Send,
                        contentDescription = "Send",
                        tint = Color.White,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }
}

@HiltViewModel
class SendPostViewModel @Inject constructor(
    private val messages: MessageRepository,
) : ViewModel() {

    data class UiState(
        val query: String = "",
        val recipients: List<ShareRecipient> = emptyList(),
        val selected: List<String> = emptyList(),
        val note: String = "",
        val loading: Boolean = false,
        val loadedOnce: Boolean = false,
        val sending: Boolean = false,
        val sendComplete: Boolean = false,
        val copied: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var nextCursor: String? = null
    private var searchJob: Job? = null
    private var started = false

    fun start() {
        if (started) return
        started = true
        reload()
    }

    fun onQueryChange(value: String) {
        _ui.value = _ui.value.copy(query = value)
        // Debounced here rather than on a timer so a new keystroke cancels the
        // in-flight request instead of racing it.
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            delay(300)
            reload()
        }
    }

    fun onNoteChange(value: String) {
        _ui.value = _ui.value.copy(note = value)
    }

    fun toggle(id: String) {
        val current = _ui.value.selected
        _ui.value = when {
            current.contains(id) -> _ui.value.copy(selected = current - id, error = null)
            current.size < MAX_RECIPIENTS -> _ui.value.copy(selected = current + id, error = null)
            else -> _ui.value
        }
    }

    /** Called as rows scroll into view; fetches the next page near the end. */
    fun onRowVisible(index: Int) {
        val size = _ui.value.recipients.size
        if (size == 0 || index < size - 3) return
        loadMore()
    }

    private fun reload() {
        viewModelScope.launch {
            _ui.value = _ui.value.copy(loading = true)
            val q = _ui.value.query
            runCatching { messages.shareRecipients(q = q) }
                .onSuccess { page ->
                    nextCursor = page.nextCursor
                    // The selection is kept even when the filter hides someone,
                    // so the count stays truthful as the user searches around.
                    _ui.value = _ui.value.copy(
                        recipients = page.recipients,
                        loading = false,
                        loadedOnce = true,
                    )
                }
                .onFailure {
                    nextCursor = null
                    _ui.value = _ui.value.copy(recipients = emptyList(), loading = false, loadedOnce = true)
                }
        }
    }

    private fun loadMore() {
        val cursor = nextCursor ?: return
        if (_ui.value.loading) return
        viewModelScope.launch {
            _ui.value = _ui.value.copy(loading = true)
            runCatching { messages.shareRecipients(q = _ui.value.query, cursor = cursor) }
                .onSuccess { page ->
                    nextCursor = page.nextCursor
                    // Guard against a duplicate append if two scroll callbacks
                    // fire before the first request returns.
                    val known = _ui.value.recipients.mapTo(mutableSetOf()) { it.id }
                    _ui.value = _ui.value.copy(
                        recipients = _ui.value.recipients + page.recipients.filterNot { known.contains(it.id) },
                        loading = false,
                    )
                }
                // Leave the cursor intact so scrolling again retries.
                .onFailure { _ui.value = _ui.value.copy(loading = false) }
        }
    }

    fun send(postId: String) {
        val targets = _ui.value.selected
        if (targets.isEmpty() || _ui.value.sending) return
        viewModelScope.launch {
            _ui.value = _ui.value.copy(sending = true, error = null)
            val text = _ui.value.note.trim()
            var failed = 0
            for (id in targets) {
                // One 1:1 thread per recipient — there is no batch share
                // endpoint, which is also why the cap is enforced client-side.
                runCatching {
                    val conversationId = messages.findOrCreate(id)
                    messages.send(conversationId, SendMessagePayload(body = text, sharedPostId = postId))
                }.onFailure { failed++ }
            }
            _ui.value = when {
                // §5: the setting can change between the list loading and the send.
                failed == targets.size ->
                    _ui.value.copy(sending = false, error = "This account is not accepting messages.")
                failed > 0 ->
                    _ui.value.copy(sending = false, sendComplete = true)
                else ->
                    _ui.value.copy(sending = false, sendComplete = true)
            }
        }
    }
}
