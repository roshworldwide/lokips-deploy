package com.lokips.android.ui.feature.messages

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.isImeVisible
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
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.RadioButtonUnchecked
import androidx.compose.material.icons.filled.Search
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
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.compose.ui.viewinterop.AndroidView
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.OFFLINE_MESSAGE
import com.lokips.android.data.model.SendMessagePayload
import com.lokips.android.data.model.ShareRecipient
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.VerifiedBadge
import com.lokips.android.ui.feature.feed.rememberFeedVideoPlayer
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** The product cap: a share goes to at most five people at once. */
private const val MAX_RECIPIENTS = 5

/** The tallest the preview gets; a taller media narrows instead (P-g). */
private val PREVIEW_MAX_HEIGHT = 320.dp

/** The box held while the media's shape is still unknown. */
private val PREVIEW_PLACEHOLDER_HEIGHT = 240.dp

/** WhatsApp's own green, behind the white WhatsApp mark (P-h). */
private val WhatsAppGreen = Color(0xFF25D366)

/** S17: the exact words for a recipient whose settings refuse this share. */
internal const val NOT_ACCEPTING_MESSAGES = "This account is not accepting messages."

/**
 * Send video / Send post — "Lokips — Send video & inbox share (v2)", which the
 * boss asked to be identical on Android, iOS and web (iOS `SendPostView.swift`,
 * web `SendPostDialog.tsx`). The default state: header, a media-ONLY preview,
 * then search + people list + optional message. Deliberately absent, because
 * the spec calls them out: no "Shared from @handle" line and no caption under
 * the preview — the handle and the media type live ON the media instead.
 *
 * Search mode (S6/S7, Blank 67 P-i) is driven by the search field's focus and
 * lives in [SendPostContent].
 */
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
    /** The media's size when the caller knows it (the post's `mediaMeta`); else it is measured. */
    mediaWidth: Int? = null,
    mediaHeight: Int? = null,
    viewModel: SendPostViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val toast = LocalToastController.current
    val colors = LokipsTheme.colors

    LaunchedEffect(Unit) { viewModel.start() }

    // P-b: everyone got it → a short "Sent" and the screen closes.
    LaunchedEffect(ui.sendComplete) {
        if (ui.sendComplete) {
            toast.show("Sent", Icons.Filled.Check, colors.success)
            onBack()
        }
    }
    // Some got it: say who, while the screen stays open on the ones who didn't.
    LaunchedEffect(ui.deliveredTo) {
        val delivered = ui.deliveredTo ?: return@LaunchedEffect
        toast.show("Sent to ${delivered.joinToString(", ") { "@$it" }}", Icons.Filled.Check, colors.success)
        viewModel.consumeDelivered()
    }

    SendPostContent(
        ui = ui,
        mediaUrl = mediaUrl,
        videoUrl = videoUrl,
        isVideo = isVideo,
        authorHandle = authorHandle,
        authorAvatarUrl = authorAvatarUrl,
        mediaWidth = mediaWidth,
        mediaHeight = mediaHeight,
        onBack = onBack,
        onCopyLink = {
            onCopyLink(shareUrl)
            viewModel.onLinkCopied()
            toast.show("Link copied", Icons.Filled.Check, colors.success)
        },
        onWhatsApp = { onShareExternally(shareUrl) },
        onQueryChange = viewModel::onQueryChange,
        onToggle = viewModel::toggle,
        onNoteChange = viewModel::onNoteChange,
        onSend = { viewModel.send(postId) },
        onRowVisible = viewModel::onRowVisible,
    )
}

/**
 * Stateless body of [SendPostScreen], for the screenshot and interaction tests.
 *
 * Search mode (S6/S7, P-i). Focusing "Search people" takes the preview out of
 * the list entirely (removed, not hidden, so it can't overlay a half-drawn
 * row), the field sits directly under the header and the list fills the space
 * above the keyboard. The message composer goes away too — the list gets the
 * whole height — unless someone is selected, which brings a compact send bar
 * (no text field, so focus can't jump out of search). Leaving search mode —
 * back (system or the header arrow), the field's ×, the keyboard's Search key,
 * or the keyboard closing with nothing typed — brings the preview back and
 * scrolls to the top so it is actually visible.
 *
 * There is ONE search field, a keyed `stickyHeader("search")`, and the preview
 * is a keyed item before it. It used to be two fields — one inside the
 * preview, a second composed under the header once focused — so the tap that
 * focused the first one also removed it mid-tap. A stable key keeps the same
 * field, focus and all, while the preview above it comes and goes.
 */
@OptIn(ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
@Composable
internal fun SendPostContent(
    ui: SendPostViewModel.UiState,
    mediaUrl: String?,
    videoUrl: String?,
    isVideo: Boolean,
    authorHandle: String,
    authorAvatarUrl: String?,
    mediaWidth: Int?,
    mediaHeight: Int?,
    onBack: () -> Unit,
    onCopyLink: () -> Unit,
    onWhatsApp: () -> Unit,
    onQueryChange: (String) -> Unit,
    onToggle: (ShareRecipient) -> Unit,
    onNoteChange: (String) -> Unit,
    onSend: () -> Unit,
    onRowVisible: (Int) -> Unit = {},
) {
    val colors = LokipsTheme.colors
    val listState = rememberLazyListState()
    var searchFocused by remember { mutableStateOf(false) }
    val focusManager = LocalFocusManager.current
    val leaveSearch = { focusManager.clearFocus() }

    // S7: back while searching leaves search mode; only the next back leaves.
    BackHandler(enabled = searchFocused) { leaveSearch() }

    // Entering search: the field becomes item 0 and the first rows must start
    // right under it. Leaving: the preview is re-inserted ABOVE the anchored
    // field, and LazyList keeps the field where it was — so without this the
    // "restored" preview sat off-screen above the viewport.
    LaunchedEffect(searchFocused) { listState.scrollToItem(0) }

    // The keyboard closing with nothing typed is "unfocus": leave search mode.
    // (With a query, closing the keyboard keeps the results to scroll.)
    val imeVisible = WindowInsets.isImeVisible
    val query by rememberUpdatedState(ui.query)
    var imeWasVisible by remember { mutableStateOf(false) }
    LaunchedEffect(imeVisible, searchFocused) {
        if (searchFocused && imeWasVisible && !imeVisible && query.isBlank()) leaveSearch()
        imeWasVisible = imeVisible && searchFocused
    }

    // Lazy load: when the last row is within reach, ask for the next page.
    LaunchedEffect(listState) {
        snapshotFlow { listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: -1 }
            .distinctUntilChanged()
            .filter { it >= 0 }
            .collect { last -> onRowVisible(last) }
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background)
            // MainActivity is enableEdgeToEdge(), which turns the manifest's
            // adjustResize into a no-op: the window no longer shrinks for the
            // keyboard, it only reports an IME inset. Same idiom as
            // ConversationScreen: union() = max per side, and the shell has
            // already consumed the nav-bar part, so nothing doubles.
            .windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars)),
    ) {
        SendHeader(
            isVideo = isVideo,
            copied = ui.copied,
            onBack = { if (searchFocused) leaveSearch() else onBack() },
            onCopyLink = onCopyLink,
            onWhatsApp = onWhatsApp,
        )
        HorizontalDivider(color = colors.border)

        LazyColumn(state = listState, modifier = Modifier.weight(1f).testTag("send-list")) {
            if (!searchFocused && !mediaUrl.isNullOrBlank()) {
                item(key = "preview") {
                    MediaPreview(mediaUrl, videoUrl, isVideo, authorHandle, authorAvatarUrl, mediaWidth, mediaHeight)
                }
            }
            stickyHeader(key = "search") {
                SearchField(
                    query = ui.query,
                    focused = searchFocused,
                    onFocusChange = { searchFocused = it },
                    // Clearing is one of the ways out of search mode, so it
                    // drops focus too rather than only emptying the text.
                    onClear = {
                        onQueryChange("")
                        leaveSearch()
                    },
                    onSearchKey = leaveSearch,
                    onChange = onQueryChange,
                )
            }
            items(ui.recipients, key = { it.id }) { r ->
                RecipientRow(
                    recipient = r,
                    selected = ui.isSelected(r.id),
                    atCap = ui.selected.size >= MAX_RECIPIENTS,
                    onToggle = { onToggle(r) },
                )
            }
            item(key = "footer") {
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

        when {
            !searchFocused -> {
                HorizontalDivider(color = colors.border)
                Composer(
                    note = ui.note,
                    canSend = ui.selected.isNotEmpty() && !ui.sending,
                    sending = ui.sending,
                    atCap = ui.selected.size >= MAX_RECIPIENTS,
                    error = ui.error,
                    onNoteChange = onNoteChange,
                    onSend = onSend,
                )
            }
            ui.selected.isNotEmpty() -> {
                HorizontalDivider(color = colors.border)
                CompactSendBar(
                    selected = ui.selected,
                    sending = ui.sending,
                    error = ui.error,
                    onSend = onSend,
                )
            }
            // Searching with nobody picked: the list has the whole height.
            else -> Unit
        }
    }
}

/**
 * Back, title, then Copy link + WhatsApp. S1/S8: these stay in every state —
 * they don't depend on the list, so search mode keeps them too. Both leave
 * Lokips with the post's URL and skip the recipient list and its privacy
 * rules, which the spec is explicit about (S18).
 */
@Composable
private fun SendHeader(
    isVideo: Boolean,
    copied: Boolean,
    onBack: () -> Unit,
    onCopyLink: () -> Unit,
    onWhatsApp: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // 48dp target. While searching this leaves search mode first (S7).
        Box(
            Modifier.size(48.dp).clip(CircleShape).clickable(onClickLabel = "Back") { onBack() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = colors.ink, modifier = Modifier.size(24.dp))
        }
        Spacer(Modifier.size(4.dp))
        Text(
            if (isVideo) "Send video" else "Send post",
            style = LokipsType.sans(17, FontWeight.SemiBold),
            color = colors.ink,
        )
        Spacer(Modifier.weight(1f))
        Box(
            Modifier.size(36.dp).clip(CircleShape).background(colors.hover).clickable { onCopyLink() },
            contentAlignment = Alignment.Center,
        ) {
            // A check for ~1.5s after copying (P-h); the toast says it in words.
            Icon(
                if (copied) Icons.Filled.Check else Icons.Filled.Link,
                contentDescription = if (copied) "Link copied" else "Copy link",
                tint = if (copied) colors.success else colors.ink,
                modifier = Modifier.size(18.dp),
            )
        }
        Spacer(Modifier.size(10.dp))
        Box(
            Modifier.size(36.dp).clip(CircleShape).background(WhatsAppGreen).clickable { onWhatsApp() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                LokipsIcons.WhatsApp,
                contentDescription = "Share to WhatsApp",
                tint = Color.White,
                modifier = Modifier.size(20.dp),
            )
        }
    }
}

/**
 * The media and nothing else (S2), with both overlays ON it: handle pill
 * lower-right (S3), media-type badge upper-right (S4).
 *
 * P-g: full width, height from the media's own aspect, capped at
 * [PREVIEW_MAX_HEIGHT] — a taller media narrows the box instead — so the box's
 * edges ARE the media's edges and the overlays can't land on letterbox bars.
 * The aspect is the caller's (the post's `mediaMeta`) or, failing that,
 * measured from the still or the playing video.
 *
 * A clip is tap-to-play / tap-to-pause, WITH sound — the tap is the user
 * gesture (B4, P-e). The player is the feed's own [rememberFeedVideoPlayer]:
 * looping, paused when the app backgrounds (and still paused when it comes
 * back), released when this preview leaves composition — which includes
 * search taking focus and the screen closing.
 * The screen it was opened from is not composed meanwhile, so its own video
 * (feed inline, Clips reel) is stopped and starts again on return. Nothing is
 * fetched for playback until the first tap; the still is a frame of the clip
 * ([SharedMediaStill]).
 */
@androidx.annotation.OptIn(UnstableApi::class)
@Composable
private fun MediaPreview(
    mediaUrl: String?,
    videoUrl: String?,
    isVideo: Boolean,
    authorHandle: String,
    authorAvatarUrl: String?,
    mediaWidth: Int?,
    mediaHeight: Int?,
) {
    val playable = if (isVideo) videoUrl ?: mediaUrl else null
    var measured by remember(mediaUrl) { mutableStateOf<Float?>(null) }
    val aspect = shareAspect(mediaWidth, mediaHeight) ?: measured
    var started by remember { mutableStateOf(false) }
    // A photo never gets a player. (`playable` is fixed for the screen, so
    // this branch is stable across recompositions.)
    val player = if (playable != null) rememberFeedVideoPlayer(if (started) playable else null) else null
    var paused by remember { mutableStateOf(false) }
    // The still stays on top until the first frame is drawn, so the tap
    // doesn't flash a black buffering box.
    var firstFrame by remember { mutableStateOf(false) }
    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) { paused = !playWhenReady }
            override fun onRenderedFirstFrame() { firstFrame = true }
            override fun onVideoSizeChanged(videoSize: VideoSize) {
                if (measured == null) {
                    measured = com.lokips.android.core.common.MediaAspect.feedCardAspect(
                        videoSize.width, videoSize.height, videoSize.pixelWidthHeightRatio,
                    )
                }
            }
        }
        player?.addListener(listener)
        onDispose { player?.removeListener(listener) }
    }
    // Back from WhatsApp (or anywhere else) the preview waits, paused with its
    // play button, as on iOS — the shared feed player would otherwise resume
    // a loaded clip with sound, even one the user had paused. Registered
    // after that player's own observer, so this runs second.
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner, player) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_START) player?.pause()
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    BoxWithConstraints(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        val (boxWidth, boxHeight) = previewBox(maxWidth, aspect)
        Box(
            Modifier
                .size(boxWidth, boxHeight)
                .clip(RoundedCornerShape(16.dp))
                .background(Color.Black)
                .testTag("send-preview")
                // Null player = preview/screenshot render: nothing to play.
                .clickable(enabled = playable != null && player != null, onClickLabel = "Play video") {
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
                            // Fit, never crop — the box already has the media's shape.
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
                SharedMediaStill(
                    url = if (isVideo) playable else mediaUrl,
                    isVideo = isVideo,
                    onSize = { w, h -> if (measured == null) measured = shareAspect(w, h) },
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
            MediaTypeBadge(isVideo, size = 26.dp, modifier = Modifier.align(Alignment.TopEnd).padding(8.dp))
            AuthorHandlePill(
                handle = authorHandle,
                avatarUrl = authorAvatarUrl,
                modifier = Modifier.align(Alignment.BottomEnd).padding(8.dp),
            )
        }
    }
}

/**
 * The preview's size for [maxWidth] and the media's [aspect] (P-g): full width
 * at the aspect's height, unless that passes [PREVIEW_MAX_HEIGHT] — then that
 * height and the matching narrower width. Unknown aspect: a neutral full-width box.
 */
internal fun previewBox(maxWidth: Dp, aspect: Float?): Pair<Dp, Dp> {
    if (aspect == null || aspect <= 0f) return maxWidth to PREVIEW_PLACEHOLDER_HEIGHT
    val fullHeight = maxWidth / aspect
    return if (fullHeight <= PREVIEW_MAX_HEIGHT) {
        maxWidth to fullHeight
    } else {
        min(maxWidth, PREVIEW_MAX_HEIGHT * aspect) to PREVIEW_MAX_HEIGHT
    }
}

@Composable
private fun SearchField(
    query: String,
    focused: Boolean,
    onFocusChange: (Boolean) -> Unit,
    onClear: () -> Unit,
    onSearchKey: () -> Unit,
    onChange: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    // Opaque and padded on all sides: as the sticky header, rows scroll
    // beneath it, and pinned under the header it needs its own top gap.
    Box(Modifier.fillMaxWidth().background(colors.background).padding(horizontal = 16.dp, vertical = 8.dp)) {
        TextField(
            value = query,
            onValueChange = onChange,
            placeholder = { Text("Search people", style = LokipsType.sans(15), color = colors.muted) },
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = colors.muted) },
            trailingIcon = {
                if (focused || query.isNotEmpty()) {
                    Icon(
                        Icons.Filled.Close,
                        contentDescription = "Clear search",
                        tint = colors.muted,
                        modifier = Modifier.size(40.dp).clip(CircleShape).clickable { onClear() }.padding(8.dp),
                    )
                }
            },
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            // The keyboard's Search key is a way out of search mode too (P-i):
            // the list is already filtered as you type.
            keyboardActions = KeyboardActions(onSearch = { onSearchKey() }),
            colors = TextFieldDefaults.colors(
                focusedContainerColor = colors.hover,
                unfocusedContainerColor = colors.hover,
                focusedIndicatorColor = Color.Transparent,
                unfocusedIndicatorColor = Color.Transparent,
            ),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier
                .fillMaxWidth()
                .testTag("send-search")
                .onFocusChanged { onFocusChange(it.isFocused) },
        )
    }
}

/** S5: avatar, name + verified tick, @handle, and a select circle at the right. */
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
        UserAvatar(name = recipient.name.ifBlank { recipient.username }, imageUrl = recipient.avatar, size = 40.dp)
        Spacer(Modifier.size(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    recipient.name,
                    style = LokipsType.sans(15, FontWeight.SemiBold),
                    color = colors.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (recipient.isVerified) VerifiedBadge(size = 14.dp)
            }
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

/** The failure / cap line above either composer. */
@Composable
private fun ComposerNotice(error: String?, atCap: Boolean) {
    val colors = LokipsTheme.colors
    if (error != null) {
        Text(error, style = LokipsType.sans(12), color = colors.error, modifier = Modifier.testTag("send-error"))
        Spacer(Modifier.size(6.dp))
    } else if (atCap) {
        Text(
            "You can send to $MAX_RECIPIENTS people at a time",
            style = LokipsType.sans(12),
            color = colors.muted,
        )
        Spacer(Modifier.size(6.dp))
    }
}

@Composable
private fun SendButton(enabled: Boolean, sending: Boolean, onSend: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        Modifier.size(40.dp).clip(CircleShape)
            .background(if (enabled) colors.blue else colors.muted.copy(alpha = 0.4f))
            .clickable(enabled = enabled, onClickLabel = "Send") { onSend() },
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

/** The default composer: optional "Add a message" + the round send button (S5). */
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
        ComposerNotice(error, atCap)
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
                modifier = Modifier.weight(1f).testTag("send-note"),
            )
            Spacer(Modifier.size(10.dp))
            SendButton(enabled = canSend, sending = sending, onSend = onSend)
        }
    }
}

/**
 * Search mode with someone picked (P-i): who it goes to and the send button,
 * nothing to type into — a text field here would take focus from search and
 * pop the preview back mid-search. The message field returns with the preview.
 */
@Composable
private fun CompactSendBar(
    selected: List<ShareRecipient>,
    sending: Boolean,
    error: String?,
    onSend: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).testTag("send-compact-bar")) {
        ComposerNotice(error, atCap = selected.size >= MAX_RECIPIENTS)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "To " + selected.joinToString(", ") { "@${it.username}" },
                style = LokipsType.sans(14, FontWeight.Medium),
                color = colors.ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.size(10.dp))
            SendButton(enabled = !sending, sending = sending, onSend = onSend)
        }
    }
}

/**
 * What a failed share says (S17, Blank 67 P-b). Any 403 is exactly
 * [NOT_ACCEPTING_MESSAGES] — the send path refuses with several codes
 * (messages off, followers-only, a block…) and the person sharing is owed the
 * one sentence the spec gives, not the internals. Offline is the app's offline
 * line; anything else is the server's own message ("This post is no longer
 * available." for a post deleted meanwhile).
 */
internal fun shareFailureText(error: Throwable): String = when (error) {
    is ApiError.Forbidden -> NOT_ACCEPTING_MESSAGES
    is ApiError.Network -> if (error.isOffline) OFFLINE_MESSAGE else error.message ?: OFFLINE_MESSAGE
    // NotFound's own message appends " not found." to the server's text.
    is ApiError.NotFound -> error.resource ?: "This post is no longer available."
    is ApiError -> error.message ?: "Couldn't send. Please try again."
    else -> "Couldn't send. Please try again."
}

@HiltViewModel
class SendPostViewModel @Inject constructor(
    private val messages: MessageRepository,
) : ViewModel() {

    data class UiState(
        val query: String = "",
        val recipients: List<ShareRecipient> = emptyList(),
        /** Picked people, in tap order — kept while a search hides them. */
        val selected: List<ShareRecipient> = emptyList(),
        val note: String = "",
        val loading: Boolean = false,
        val loadedOnce: Boolean = false,
        val sending: Boolean = false,
        /** Everyone got it: the screen says "Sent" and closes. */
        val sendComplete: Boolean = false,
        /** Some got it (handles), for a toast while the failed stay selected. */
        val deliveredTo: List<String>? = null,
        /** Copy link was just tapped — the header shows a check for ~1.5s. */
        val copied: Boolean = false,
        /** One line per person the share failed for (P-b). */
        val error: String? = null,
    ) {
        fun isSelected(id: String): Boolean = selected.any { it.id == id }
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var nextCursor: String? = null
    private var searchJob: Job? = null
    private var pageJob: Job? = null
    private var copiedJob: Job? = null
    private var started = false

    /**
     * Bumped for every new result set (a new query). A response is only
     * applied while its generation is current: the search used to cancel only
     * the 300ms debounce, so a slow answer for "al" could land after the one
     * for "ali" and replace it, and a next page fetched with the old query's
     * cursor could be appended to the new list.
     */
    private var generation = 0

    fun start() {
        if (started) return
        started = true
        reload(debounce = false)
    }

    fun onQueryChange(value: String) {
        if (value == _ui.value.query) return
        _ui.update { it.copy(query = value) }
        reload(debounce = true)
    }

    fun onNoteChange(value: String) {
        _ui.update { it.copy(note = value) }
    }

    fun toggle(recipient: ShareRecipient) {
        _ui.update { s ->
            when {
                s.isSelected(recipient.id) -> s.copy(selected = s.selected.filterNot { it.id == recipient.id }, error = null)
                s.selected.size < MAX_RECIPIENTS -> s.copy(selected = s.selected + recipient, error = null)
                else -> s
            }
        }
    }

    /** Copy link feedback (P-h): a check in the header for ~1.5s. */
    fun onLinkCopied() {
        copiedJob?.cancel()
        _ui.update { it.copy(copied = true) }
        copiedJob = viewModelScope.launch {
            delay(1_500)
            _ui.update { it.copy(copied = false) }
        }
    }

    fun consumeDelivered() {
        _ui.update { it.copy(deliveredTo = null) }
    }

    /** Called as rows scroll into view; fetches the next page near the end. */
    fun onRowVisible(index: Int) {
        val size = _ui.value.recipients.size
        if (size == 0 || index < size - 3) return
        loadMore()
    }

    private fun reload(debounce: Boolean) {
        val gen = ++generation
        nextCursor = null
        searchJob?.cancel()
        pageJob?.cancel()
        searchJob = viewModelScope.launch {
            // Debounced here rather than on a timer, so the next keystroke
            // cancels this fetch instead of racing it.
            if (debounce) delay(300)
            _ui.update { it.copy(loading = true) }
            val result = runCatching { messages.shareRecipients(q = _ui.value.query) }
            if (gen != generation) return@launch // a newer query owns the list
            result
                .onSuccess { page ->
                    nextCursor = page.nextCursor
                    // The selection is kept even when the filter hides someone,
                    // so the count stays truthful as the user searches around.
                    _ui.update { it.copy(recipients = page.recipients, loading = false, loadedOnce = true) }
                }
                .onFailure {
                    nextCursor = null
                    _ui.update { it.copy(recipients = emptyList(), loading = false, loadedOnce = true) }
                }
        }
    }

    private fun loadMore() {
        val cursor = nextCursor ?: return
        if (_ui.value.loading || pageJob?.isActive == true || searchJob?.isActive == true) return
        val gen = generation
        val query = _ui.value.query
        pageJob = viewModelScope.launch {
            _ui.update { it.copy(loading = true) }
            val result = runCatching { messages.shareRecipients(q = query, cursor = cursor) }
            if (gen != generation) return@launch
            result
                .onSuccess { page ->
                    nextCursor = page.nextCursor
                    // Guard against a duplicate append if two scroll callbacks
                    // fire before the first request returns.
                    _ui.update { s ->
                        val known = s.recipients.mapTo(mutableSetOf()) { it.id }
                        s.copy(recipients = s.recipients + page.recipients.filterNot { it.id in known }, loading = false)
                    }
                }
                // Leave the cursor intact so scrolling again retries.
                .onFailure { _ui.update { it.copy(loading = false) } }
        }
    }

    /**
     * One 1:1 thread per recipient — there is no batch share endpoint, which
     * is also why the cap is enforced client-side. Each person's result is
     * kept (P-b): if everyone got it the screen closes with "Sent"; otherwise
     * it stays open with the people it failed for still selected and named,
     * the delivered ones dropped from the selection, and the note kept for a
     * retry. The send API re-checks each person's settings for a share even in
     * an existing thread, so a list that went stale ends here (S17).
     */
    fun send(postId: String) {
        val targets = _ui.value.selected
        if (targets.isEmpty() || _ui.value.sending) return
        viewModelScope.launch {
            _ui.update { it.copy(sending = true, error = null) }
            val text = _ui.value.note.trim()
            val failures = LinkedHashMap<ShareRecipient, Throwable>()
            for (r in targets) {
                try {
                    val conversationId = messages.findOrCreate(r.id)
                    messages.send(conversationId, SendMessagePayload(body = text, sharedPostId = postId))
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    failures[r] = e
                }
            }
            if (failures.isEmpty()) {
                _ui.update { it.copy(sending = false, sendComplete = true) }
                return@launch
            }
            // One person: the sentence alone. Several: name each failure.
            val several = targets.size > 1
            val lines = failures.map { (r, e) ->
                val reason = shareFailureText(e)
                if (several) "@${r.username}: $reason" else reason
            }
            val delivered = targets.filterNot { it in failures.keys }
            _ui.update {
                it.copy(
                    sending = false,
                    selected = failures.keys.toList(),
                    error = lines.joinToString("\n"),
                    deliveredTo = delivered.map { r -> r.username }.takeIf { names -> names.isNotEmpty() },
                )
            }
        }
    }
}
