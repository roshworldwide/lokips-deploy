package com.lokips.android.ui.feature.drops

import android.text.format.DateUtils
import android.widget.VideoView
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil3.compose.AsyncImage
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/** Full-screen viewer for Your drop, a person, or an event. */
@Composable
fun DropViewer(
    store: DropsStore,
    route: ViewerRoute,
    onClose: () -> Unit,
    onOpenProfile: (String) -> Unit,
) {
    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        ViewerContent(store, route, onClose, onOpenProfile)
    }
}

private sealed interface PendingDelete {
    data class Drop(val segment: DropSegment) : PendingDelete
    data class Event(val id: String) : PendingDelete
}

@Composable
private fun ViewerContent(
    store: DropsStore,
    initialRoute: ViewerRoute,
    onClose: () -> Unit,
    onOpenProfile: (String) -> Unit,
) {
    val people by store.people.collectAsState()
    val events by store.events.collectAsState()
    val mine by store.mine.collectAsState()

    var route by remember { mutableStateOf(initialRoute) }
    var index by remember { mutableIntStateOf(0) }
    var progress by remember { mutableFloatStateOf(0f) }
    var draft by remember { mutableStateOf("") }
    var replying by remember { mutableStateOf(false) }
    var showHandle by remember { mutableStateOf(false) }
    var dragY by remember { mutableFloatStateOf(0f) }
    var liked by remember {
        mutableStateOf((mine + people.flatMap { it.segments } + events.flatMap { it.segments }).filter { it.isLiked }.map { it.id }.toSet())
    }
    var composing by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var pendingDelete by remember { mutableStateOf<PendingDelete?>(null) }
    var video by remember { mutableStateOf<Pair<String, VideoView>?>(null) }
    var videoEnded by remember { mutableStateOf(false) }

    val focusManager = LocalFocusManager.current
    val scope = rememberCoroutineScope()
    val close by rememberUpdatedState(onClose)

    val routeEvent = (route as? ViewerRoute.Event)?.let { r -> events.firstOrNull { it.id == r.id } }
    val segments = when (val r = route) {
        ViewerRoute.Mine -> mine
        is ViewerRoute.Person -> people.firstOrNull { it.id == r.id }?.segments.orEmpty()
        is ViewerRoute.Event -> routeEvent?.segments.orEmpty()
    }
    val segment = segments.getOrNull(index)
    val isOwnEvent = routeEvent?.ownerId == store.meId

    // The drop pauses while the keyboard is up, while dragging to close, and while a sheet, menu or dialog is open.
    val paused = replying || dragY > 0f || composing || menuOpen || pendingDelete != null
    val isPaused by rememberUpdatedState(paused)
    val latestSegments by rememberUpdatedState(segments)
    val isReplying by rememberUpdatedState(replying)

    val context = LocalContext.current
    val notice by store.notice.collectAsState()
    val ime = WindowInsets.ime
    val nav = WindowInsets.navigationBars

    // Back, the back gesture or the keyboard's hide key close the keyboard but keep focus.
    // Drop focus too, so the drop resumes.
    val imeVisible = ime.getBottom(LocalDensity.current) > 0
    LaunchedEffect(imeVisible) {
        if (!imeVisible && replying) focusManager.clearFocus()
    }

    val advance: () -> Unit = { if (index < latestSegments.lastIndex) index++ else close() }
    val back: () -> Unit = { if (index > 0) index-- }

    // A new drop starts fresh: empty reply draft, keyboard closed, timer from zero.
    // Keyed on the route too: the Event drop chip can open the same drop inside its event.
    LaunchedEffect(route, segment?.id) {
        draft = ""
        replying = false
        focusManager.clearFocus()
        progress = 0f
        showHandle = false
        videoEnded = false
        store.markSeen(route.ringId)
        val current = segment ?: return@LaunchedEffect
        val isVideo = current.kind == DropMediaKind.VIDEO
        val lengthMs = if (isVideo) {
            ((current.endSec - current.startSec) * 1000).toLong().coerceAtLeast(500L)
        } else {
            DropRules.PHOTO_MS
        }
        val startMs = (current.startSec * 1000).toLong()
        var clockMs = 0L
        while (isActive) {
            delay(50)
            if (isPaused) continue
            if (isVideo) {
                val view = video?.takeIf { it.first == current.id }?.second ?: continue
                clockMs = view.currentPosition - startMs
            } else {
                clockMs += 50
            }
            progress = (clockMs.toFloat() / lengthMs).coerceIn(0f, 1f)
            if (clockMs >= lengthMs || videoEnded) {
                advance()
                break
            }
        }
    }

    // The header swaps between the time and "by @handle" every 2 seconds.
    LaunchedEffect(route, segment?.id) {
        while (isActive) {
            delay(DropRules.HEADER_SWAP_MS)
            showHandle = !showHandle
        }
    }

    // Keep the index valid when drops are deleted. Close when nothing is left (an event shows its empty state).
    LaunchedEffect(segments.size) {
        if (segments.isEmpty()) {
            if (routeEvent == null) close()
        } else if (index > segments.lastIndex) {
            index = segments.lastIndex
        }
    }

    Box(
        Modifier
            .fillMaxSize()
            .pointerInput(Unit) {
                detectVerticalDragGestures(
                    onDragEnd = { if (dragY > 300f) close() else dragY = 0f },
                    onDragCancel = { dragY = 0f },
                ) { change, amount ->
                    change.consume()
                    dragY = (dragY + amount).coerceAtLeast(0f)
                }
            }
            // The whole drop lifts with the keyboard in one motion, so the reply bar sits on it.
            .graphicsLayer { translationY = dragY - (ime.getBottom(this) - nav.getBottom(this)).coerceAtLeast(0) }
            .background(DropsPalette.Stage),
    ) {
        if (segment != null) {
            Box(Modifier.fillMaxSize()) {
                when (segment.kind) {
                    DropMediaKind.PHOTO -> AsyncImage(
                        model = segment.mediaUri,
                        contentDescription = "Drop by ${segment.authorName}",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                    DropMediaKind.VIDEO -> key(segment.id) {
                        SegmentVideo(
                            uri = segment.mediaUri,
                            startMs = (segment.startSec * 1000).toInt(),
                            playing = !paused,
                            onReady = { view -> video = segment.id to view },
                            onEnded = { videoEnded = true },
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                }
            }

            // Tap the left third to go back, anywhere else to go forward. With the keyboard up, a tap only closes it.
            Box(
                Modifier
                    .fillMaxSize()
                    .pointerInput(Unit) {
                        detectTapGestures { offset ->
                            when {
                                isReplying -> focusManager.clearFocus()
                                offset.x < size.width / 3f -> back()
                                else -> advance()
                            }
                        }
                    },
            )

            Column(
                Modifier
                    .fillMaxSize()
                    .systemBarsPadding()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                ProgressSegments(count = segments.size, index = index, progress = progress)
                ViewerHeader(
                    title = routeEvent?.name ?: segment.authorName,
                    segment = segment,
                    showHandle = showHandle,
                    showDropIn = routeEvent != null,
                    canDeleteDrop = segment.isMine,
                    canDeleteEvent = isOwnEvent,
                    menuOpen = menuOpen,
                    onMenu = { menuOpen = it },
                    onDropIn = { composing = true },
                    onDeleteDrop = { pendingDelete = PendingDelete.Drop(segment) },
                    onDeleteEvent = { routeEvent?.let { pendingDelete = PendingDelete.Event(it.id) } },
                    onProfile = { onOpenProfile(segment.authorHandle) },
                    onClose = close,
                )
                if (route == ViewerRoute.Mine) {
                    val chipEvent = segment.eventId?.let { id -> events.firstOrNull { it.id == id } }
                    if (chipEvent != null) {
                        EventChip(chipEvent) {
                            index = 0
                            route = ViewerRoute.Event(chipEvent.id)
                        }
                    }
                }
                Spacer(Modifier.weight(1f))
                if (segment.isMine) {
                    OwnDropStats(segment)
                } else {
                    ReplyBar(
                        authorName = segment.authorName,
                        canReply = segment.canReply,
                        draft = draft,
                        onDraft = { draft = it },
                        liked = segment.id in liked,
                        onLike = {
                            val now = segment.id !in liked
                            liked = if (now) liked + segment.id else liked - segment.id
                            store.setLiked(segment.id, now)
                        },
                        onSend = {
                            val text = draft.trim()
                            if (text.isNotEmpty()) {
                                store.sendReply(segment.id, text)
                                draft = ""
                                focusManager.clearFocus()
                            }
                        },
                        onFocus = { replying = it },
                    )
                }
            }
        } else if (routeEvent != null) {
            EmptyEvent(
                event = routeEvent,
                isOwner = isOwnEvent,
                menuOpen = menuOpen,
                onMenu = { menuOpen = it },
                onDropIn = { composing = true },
                onDeleteEvent = { pendingDelete = PendingDelete.Event(routeEvent.id) },
                onClose = close,
            )
        }

        notice?.let { text ->
            Text(
                text,
                color = Color.White,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .align(Alignment.Center)
                    .background(DropsPalette.Ink.copy(alpha = 0.92f), CircleShape)
                    .padding(horizontal = 18.dp, vertical = 12.dp),
            )
        }
    }

    if (composing && routeEvent != null) {
        val eventId = routeEvent.id
        ComposerSheet(
            eventId = eventId,
            onPost = { uri, kind -> store.post(context, uri, kind, eventId) },
            onClose = { composing = false },
        )
    }

    pendingDelete?.let { target ->
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text(if (target is PendingDelete.Event) "Delete this event?" else "Delete this drop?") },
            confirmButton = {
                TextButton(onClick = {
                    pendingDelete = null
                    scope.launch {
                        when (target) {
                            is PendingDelete.Drop -> store.deleteDropInBackground(target.segment.id, target.segment.eventId)
                            is PendingDelete.Event -> {
                                store.deleteEvent(target.id)
                                close()
                            }
                        }
                    }
                }) { Text("Delete") }
            },
            dismissButton = { TextButton(onClick = { pendingDelete = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun ProgressSegments(count: Int, index: Int, progress: Float) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(top = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        repeat(count) { item ->
            val fill = when {
                item < index -> 1f
                item == index -> progress
                else -> 0f
            }
            Box(
                Modifier
                    .weight(1f)
                    .height(2.dp)
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.35f)),
            ) {
                Box(
                    Modifier
                        .fillMaxHeight()
                        .fillMaxWidth(fill)
                        .background(Color.White),
                )
            }
        }
    }
}

@Composable
private fun ViewerHeader(
    title: String,
    segment: DropSegment,
    showHandle: Boolean,
    showDropIn: Boolean,
    canDeleteDrop: Boolean,
    canDeleteEvent: Boolean,
    menuOpen: Boolean,
    onMenu: (Boolean) -> Unit,
    onDropIn: () -> Unit,
    onDeleteDrop: () -> Unit,
    onDeleteEvent: () -> Unit,
    onProfile: () -> Unit,
    onClose: () -> Unit,
) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (showHandle) {
                Text(
                    "by @${segment.authorHandle}",
                    color = Color.White,
                    fontSize = 12.sp,
                    modifier = Modifier.clickable(onClickLabel = "Open profile", onClick = onProfile),
                )
            } else {
                val time = DateUtils.getRelativeTimeSpanString(
                    segment.postedAtEpochMs,
                    System.currentTimeMillis(),
                    DateUtils.MINUTE_IN_MILLIS,
                ).toString()
                Text(time, color = Color.White, fontSize = 12.sp)
            }
        }
        if (showDropIn) {
            Button(
                onClick = onDropIn,
                colors = ButtonDefaults.buttonColors(containerColor = DropsPalette.Blue, contentColor = Color.White),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
            ) {
                Text("Drop in", fontSize = 13.sp, fontWeight = FontWeight.Bold)
            }
        }
        if (canDeleteDrop || canDeleteEvent) {
            Box {
                IconButton(onClick = { onMenu(true) }) {
                    Icon(Icons.Filled.MoreVert, contentDescription = "More", tint = Color.White)
                }
                DropdownMenu(expanded = menuOpen, onDismissRequest = { onMenu(false) }) {
                    if (canDeleteDrop) {
                        DropdownMenuItem(text = { Text("Delete drop") }, onClick = { onMenu(false); onDeleteDrop() })
                    }
                    if (canDeleteEvent) {
                        DropdownMenuItem(text = { Text("Delete event") }, onClick = { onMenu(false); onDeleteEvent() })
                    }
                }
            }
        }
        IconButton(onClick = onClose) {
            Icon(Icons.Filled.Close, contentDescription = "Close", tint = Color.White)
        }
    }
}

/** On Your drops, a drop that was posted into an event carries a pink chip that opens the event. */
@Composable
private fun EventChip(event: DropEvent, onClick: () -> Unit) {
    Row(
        Modifier
            .clip(CircleShape)
            .background(DropsPalette.Pink)
            .clickable(onClickLabel = "Open ${event.name}", onClick = onClick)
            .padding(start = 4.dp, end = 12.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        AsyncImage(
            model = event.coverUri,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .size(22.dp)
                .clip(CircleShape)
                .background(Color.White.copy(alpha = 0.25f)),
        )
        Text("Event drop", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        Text(event.name, color = Color.White, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Likes and views on the viewer's own drop, when the server sent them. */
@Composable
private fun OwnDropStats(segment: DropSegment) {
    val likes = segment.likeCount ?: return
    val views = segment.viewCount ?: 0
    Text(
        "${if (likes == 1) "1 like" else "$likes likes"} · ${if (views == 1) "1 view" else "$views views"}",
        color = Color.White,
        fontSize = 13.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(bottom = 8.dp),
    )
}

@Composable
private fun ReplyBar(
    authorName: String,
    canReply: Boolean,
    draft: String,
    onDraft: (String) -> Unit,
    liked: Boolean,
    onLike: () -> Unit,
    onSend: () -> Unit,
    onFocus: (Boolean) -> Unit,
) {
    Row(
        Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        IconButton(onClick = onLike) {
            Icon(
                if (liked) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
                contentDescription = if (liked) "Unlike" else "Like",
                tint = if (liked) DropsPalette.Pink else Color.White,
            )
        }
        // A private account's drop: only followers can reply, so the heart stands alone.
        if (canReply) {
            OutlinedTextField(
                value = draft,
                onValueChange = onDraft,
                modifier = Modifier
                    .weight(1f)
                    .onFocusChanged { onFocus(it.isFocused) },
                placeholder = { Text("Reply to $authorName", maxLines = 1, overflow = TextOverflow.Ellipsis) },
                singleLine = true,
                shape = CircleShape,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = { onSend() }),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = Color.White,
                    unfocusedTextColor = Color.White,
                    focusedBorderColor = Color.White,
                    unfocusedBorderColor = Color.White.copy(alpha = 0.6f),
                    cursorColor = Color.White,
                    focusedPlaceholderColor = Color.White.copy(alpha = 0.7f),
                    unfocusedPlaceholderColor = Color.White.copy(alpha = 0.7f),
                ),
            )
            IconButton(onClick = onSend, enabled = draft.isNotBlank()) {
                Icon(
                    Icons.AutoMirrored.Filled.Send,
                    contentDescription = "Send",
                    tint = if (draft.isNotBlank()) Color.White else Color.White.copy(alpha = 0.4f),
                )
            }
        }
    }
}

@Composable
private fun EmptyEvent(
    event: DropEvent,
    isOwner: Boolean,
    menuOpen: Boolean,
    onMenu: (Boolean) -> Unit,
    onDropIn: () -> Unit,
    onDeleteEvent: () -> Unit,
    onClose: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxSize()
            .systemBarsPadding()
            .padding(12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            if (isOwner) {
                Box {
                    IconButton(onClick = { onMenu(true) }) {
                        Icon(Icons.Filled.MoreVert, contentDescription = "More", tint = Color.White)
                    }
                    DropdownMenu(expanded = menuOpen, onDismissRequest = { onMenu(false) }) {
                        DropdownMenuItem(text = { Text("Delete event") }, onClick = { onMenu(false); onDeleteEvent() })
                    }
                }
            }
            IconButton(onClick = onClose) {
                Icon(Icons.Filled.Close, contentDescription = "Close", tint = Color.White)
            }
        }
        Spacer(Modifier.weight(1f))
        Box(
            Modifier
                .size(76.dp)
                .clip(CircleShape)
                .background(DropsPalette.Blue)
                .clickable(onClickLabel = "Drop in ${event.name}", onClick = onDropIn),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.Add, contentDescription = null, tint = Color.White, modifier = Modifier.size(34.dp))
        }
        Text("No drops for ${event.name}.", color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
        Text("Be the first to drop.", color = Color.White.copy(alpha = 0.8f), fontSize = 14.sp)
        Spacer(Modifier.weight(1f))
    }
}
