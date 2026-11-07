package com.lokips.android.ui.feature.drops

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseInOut
import androidx.compose.animation.core.EaseOutExpo
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Create event — the prototype's dark full-screen sheet: name, cover, period, location. */
@Composable
fun CreateEventScreen(store: DropsStore, onClose: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val keyboard = LocalSoftwareKeyboardController.current
    var name by rememberSaveable { mutableStateOf("") }
    var location by rememberSaveable { mutableStateOf("") }
    var hours by rememberSaveable { mutableIntStateOf(24) }
    // No sample covers: only what the user adds this time, newest first.
    val covers = remember { mutableStateListOf<Uri>() }
    var cover by remember { mutableStateOf<Uri?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var live by remember { mutableStateOf<DropEvent?>(null) }

    val pickCover = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            covers.add(0, uri)
            cover = uri
            error = null
        }
    }
    val ready = name.trim().length > 1 && location.trim().length > 1 && cover != null && !busy

    DropsDialog(onDismiss = onClose) {
        Box(
            Modifier
                .fillMaxSize()
                .background(DropsPalette.Ink),
        ) {
            Column(
                Modifier
                    .fillMaxSize()
                    .windowInsetsPadding(WindowInsets.safeDrawing),
            ) {
                SheetHeader("New event", onClose)
                Column(
                    Modifier
                        .weight(1f)
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 20.dp)
                        .padding(top = 24.dp),
                ) {
                    FieldLabel("EVENT NAME")
                    DarkField(
                        value = name,
                        onValueChange = { name = it.take(DropRules.EVENT_NAME_MAX) },
                        placeholder = "MumbaiVSRcb",
                        modifier = Modifier.padding(top = 8.dp),
                    )

                    FieldLabel("COVER", Modifier.padding(top = 24.dp))
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .padding(top = 16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Box(
                            Modifier
                                .size(128.dp)
                                .border(4.dp, DropsPalette.Paper, CircleShape)
                                .padding(4.dp)
                                .clip(CircleShape)
                                .background(DropsPalette.Paper.copy(alpha = 0.1f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            val chosen = cover
                            if (chosen != null) {
                                AsyncImage(model = chosen, contentDescription = "Selected cover", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                            } else {
                                Text("Add a cover", color = DropsPalette.Paper.copy(alpha = 0.5f), fontSize = 12.sp, textAlign = TextAlign.Center)
                            }
                        }
                        Text(
                            "Selected cover",
                            color = DropsPalette.Paper.copy(alpha = 0.6f),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }
                    // The padding keeps the selected tick (which hangs off the thumb's corner) fully visible.
                    Row(
                        Modifier
                            .padding(top = 16.dp)
                            .horizontalScroll(rememberScrollState())
                            .padding(start = 4.dp, end = 8.dp, top = 4.dp, bottom = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        covers.forEach { uri ->
                            val selected = uri == cover
                            Box(
                                Modifier
                                    .size(64.dp)
                                    .clickable(onClickLabel = if (selected) "Selected cover" else "Cover", role = Role.Button) { cover = uri },
                            ) {
                                AsyncImage(
                                    model = uri,
                                    contentDescription = null,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .alpha(if (selected) 1f else 0.55f)
                                        .border(2.dp, if (selected) DropsPalette.Paper else Color.Transparent, CircleShape)
                                        .clip(CircleShape),
                                )
                                if (selected) {
                                    Box(
                                        Modifier
                                            .align(Alignment.BottomEnd)
                                            .offset(x = 4.dp, y = 4.dp)
                                            .size(20.dp)
                                            .background(DropsPalette.Paper, CircleShape),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(Icons.Filled.Check, contentDescription = null, tint = DropsPalette.Ink, modifier = Modifier.size(12.dp))
                                    }
                                }
                            }
                        }
                        Box(
                            Modifier
                                .size(64.dp)
                                .clip(CircleShape)
                                .background(DropsPalette.Paper.copy(alpha = 0.1f))
                                .clickable(onClickLabel = "Upload cover", role = Role.Button) {
                                    pickCover.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Filled.Add, contentDescription = "Upload cover", tint = DropsPalette.Paper, modifier = Modifier.size(20.dp))
                        }
                    }

                    FieldLabel("EVENT PERIOD", Modifier.padding(top = 24.dp))
                    Row(
                        Modifier
                            .padding(top = 12.dp)
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        EVENT_HOURS.forEach { option ->
                            val on = hours == option
                            Box(
                                Modifier
                                    .height(40.dp)
                                    .clip(CircleShape)
                                    .background(if (on) DropsPalette.Paper else DropsPalette.Paper.copy(alpha = 0.1f))
                                    .clickable(role = Role.RadioButton) { hours = option }
                                    .padding(horizontal = 16.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text("${option}h", color = if (on) DropsPalette.Ink else DropsPalette.Paper, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                    Text(
                        "12 hours minimum. 48 hours maximum.",
                        color = DropsPalette.Paper.copy(alpha = 0.45f),
                        fontSize = 12.sp,
                        modifier = Modifier.padding(top = 8.dp),
                    )

                    FieldLabel("LOCATION", Modifier.padding(top = 24.dp))
                    DarkField(
                        value = location,
                        onValueChange = { location = it.take(DropRules.EVENT_LOCATION_MAX) },
                        placeholder = "Wankhede, Mumbai",
                        leading = Icons.Outlined.Place,
                        imeAction = ImeAction.Done,
                        onDone = { keyboard?.hide() },
                        modifier = Modifier.padding(top = 8.dp),
                    )
                    Spacer(Modifier.height(24.dp))
                }
                Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 20.dp)) {
                    error?.let {
                        Text(it, color = DropsPalette.Paper, fontSize = 14.sp, modifier = Modifier.padding(bottom = 10.dp))
                    }
                    BlueButton(
                        text = "Create event",
                        enabled = ready,
                        disabledAlpha = 0.4f,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        val chosen = cover ?: return@BlueButton
                        busy = true
                        error = null
                        scope.launch {
                            try {
                                val jpeg = readJpeg(context, chosen)
                                live = store.createEvent(name.trim(), jpeg, location.trim(), hours)
                            } catch (e: CancellationException) {
                                throw e
                            } catch (e: Exception) {
                                DropsTracking.eventCreateFailed()
                                error = "Couldn't create the event. Try again."
                            } finally {
                                busy = false
                            }
                        }
                    }
                }
            }
            live?.let { LiveMark(it, onDone = onClose) }
        }
    }
}

/** "New event!" over the cover, then the screen closes itself after 2 seconds (or with the X). */
@Composable
private fun LiveMark(event: DropEvent, onDone: () -> Unit) {
    val fade = remember { Animatable(0f) }
    val pop = remember { Animatable(0.4f) }
    LaunchedEffect(Unit) {
        launch { fade.animateTo(1f, tween(450, easing = EaseOutExpo)) }
        launch { pop.animateTo(1f, tween(550, easing = EaseOutExpo)) }
        delay(2_000)
        onDone()
    }
    Box(
        Modifier
            .fillMaxSize()
            .graphicsLayer { alpha = fade.value }
            .background(DropsPalette.Ink)
            .clickable(enabled = false) {},
    ) {
        RoundIcon(
            Icons.Filled.Close,
            "Close",
            background = DropsPalette.Paper.copy(alpha = 0.1f),
            modifier = Modifier
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .padding(start = 16.dp, top = 16.dp),
            onClick = onDone,
        )
        Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                Modifier
                    .size(112.dp)
                    .graphicsLayer {
                        scaleX = pop.value
                        scaleY = pop.value
                        alpha = ((pop.value - 0.4f) / 0.6f).coerceIn(0f, 1f)
                    }
                    .border(4.dp, DropsPalette.Paper, CircleShape)
                    .padding(4.dp)
                    .clip(CircleShape),
            ) {
                AsyncImage(model = event.coverUri, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            }
            Text("New event!", color = DropsPalette.Paper, fontFamily = HandFamily, fontSize = 30.sp, modifier = Modifier.padding(top = 20.dp))
            Text(event.name, color = DropsPalette.Paper, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 4.dp))
            Text(event.location, color = DropsPalette.Paper.copy(alpha = 0.6f), fontSize = 14.sp, modifier = Modifier.padding(top = 4.dp))
        }
    }
}

/**
 * Drop in event: search by name or place, then open that event's drops (not the composer).
 * Suggestions sit in the flow under the field and hide once that exact search is showing.
 */
@Composable
fun PickEventScreen(store: DropsStore, onOpen: (String) -> Unit, onClose: () -> Unit) {
    val events by store.events.collectAsState()
    val viewed by store.viewed.collectAsState()
    val scope = rememberCoroutineScope()
    val keyboard = LocalSoftwareKeyboardController.current
    val focus = remember { FocusRequester() }
    val listState = rememberLazyListState()
    var query by rememberSaveable { mutableStateOf("") }
    var submitted by rememberSaveable { mutableStateOf("") }
    var searching by remember { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    var suggestOpen by remember { mutableStateOf(false) }
    var searchJob by remember { mutableStateOf<Job?>(null) }

    val shown = if (searching) emptyList() else events.filter { it.matches(submitted) }
    val suggestions = remember(events, query) { eventSuggestions(events, query) }

    fun go(raw: String? = null) {
        val next = (raw ?: query).trim()
        if (raw != null) query = next
        suggestOpen = false
        keyboard?.hide()
        searchJob?.cancel()
        searching = true
        // The prototype's short "Searching…" beat, so a new result list reads as new.
        searchJob = scope.launch {
            delay(800)
            submitted = next
            searching = false
            DropsTracking.eventSearchSubmitted(queryLength = next.length, results = events.count { it.matches(next) }, fromSuggestion = raw != null)
            listState.scrollToItem(0)
        }
    }

    DropsDialog(onDismiss = onClose) {
        Column(
            Modifier
                .fillMaxSize()
                .background(DropsPalette.Ink)
                .windowInsetsPadding(WindowInsets.safeDrawing),
        ) {
            SheetHeader("Drop in event", onClose)
            Box(
                Modifier
                    .padding(start = 16.dp, end = 16.dp, top = 16.dp)
                    .fillMaxWidth()
                    .height(48.dp)
                    .shadow(12.dp, CircleShape)
                    .background(DropsPalette.Paper, CircleShape)
                    .clip(CircleShape),
            ) {
                Row(
                    Modifier
                        .fillMaxSize()
                        .padding(start = 16.dp, end = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BasicTextField(
                        value = query,
                        onValueChange = {
                            query = it
                            suggestOpen = true
                        },
                        singleLine = true,
                        textStyle = TextStyle(color = DropsPalette.Ink, fontSize = 16.sp),
                        cursorBrush = SolidColor(DropsPalette.Ink),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = { go() }),
                        modifier = Modifier
                            .weight(1f)
                            .focusRequester(focus)
                            .onFocusChanged {
                                focused = it.isFocused
                                if (it.isFocused) suggestOpen = true
                            },
                        decorationBox = { field ->
                            Box(contentAlignment = Alignment.CenterStart) {
                                if (query.isEmpty()) {
                                    Text(
                                        "search for events name or location",
                                        color = DropsPalette.Ink.copy(alpha = 0.4f),
                                        fontSize = 16.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                field()
                            }
                        },
                    )
                    // Clears the text and opens the keyboard; the current results stay until the next search.
                    if (submitted.isNotEmpty()) {
                        Box(
                            Modifier
                                .size(32.dp)
                                .clip(CircleShape)
                                .clickable(onClickLabel = "Clear search", role = Role.Button) {
                                    DropsTracking.eventSearchCleared()
                                    query = ""
                                    suggestOpen = false
                                    focus.requestFocus()
                                    keyboard?.show()
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Filled.Close, contentDescription = "Clear search", tint = DropsPalette.Ink.copy(alpha = 0.55f), modifier = Modifier.size(16.dp))
                        }
                    }
                    Box(
                        Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(DropsPalette.Blue)
                            .clickable(enabled = !searching, onClickLabel = "Search", role = Role.Button) { go() },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = "Search", tint = Color.White, modifier = Modifier.size(16.dp))
                    }
                }
                if (searching) SearchSweep(Modifier.matchParentSize())
            }
            if (suggestOpen && focused && query.trim() != submitted && suggestions.isNotEmpty()) {
                Column(
                    Modifier
                        .padding(start = 16.dp, end = 16.dp, top = 8.dp)
                        .fillMaxWidth()
                        .shadow(16.dp, RoundedCornerShape(16.dp))
                        .background(DropsPalette.Paper, RoundedCornerShape(16.dp))
                        .clip(RoundedCornerShape(16.dp)),
                ) {
                    suggestions.forEach { label ->
                        Text(
                            label,
                            color = DropsPalette.Ink,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { go(label) }
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                        )
                    }
                }
            }
            Text(
                when {
                    searching -> "Searching…"
                    submitted.isNotEmpty() -> dropsResultsLabel(shown.size, submitted)
                    else -> "Choose the event to drop in"
                },
                color = DropsPalette.Paper.copy(alpha = if (submitted.isNotEmpty() && !searching) 0.7f else 0.6f),
                fontSize = 14.sp,
                modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 16.dp),
            )
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .weight(1f)
                    .padding(top = 8.dp),
                contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 24.dp),
            ) {
                items(shown, key = { it.id }) { event ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .clickable(onClickLabel = "Open ${event.name}") { onOpen(event.id) }
                            .padding(horizontal = 8.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        DropRing(fresh = store.eventFresh(event, viewed), modifier = Modifier.width(56.dp)) {
                            AsyncImage(model = event.coverUri, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                        }
                        Column(Modifier.weight(1f)) {
                            Text(event.name, color = DropsPalette.Paper, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                "${event.location} · ${event.dropCountLabel}",
                                color = DropsPalette.Paper.copy(alpha = 0.55f),
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.padding(top = 2.dp),
                            )
                        }
                        Icon(DropsIcons.PartyPopper, contentDescription = null, tint = DropsPalette.Paper.copy(alpha = 0.5f), modifier = Modifier.size(16.dp))
                    }
                }
                if (!searching && submitted.isNotEmpty() && shown.isEmpty()) {
                    item {
                        Text(
                            "No event matches that.",
                            color = DropsPalette.Paper.copy(alpha = 0.55f),
                            fontSize = 14.sp,
                            textAlign = TextAlign.Center,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 32.dp),
                        )
                    }
                }
            }
        }
    }
}

/** `.search-sweep`: a blue shimmer crossing the search pill while it searches. */
@Composable
private fun SearchSweep(modifier: Modifier) {
    val loop = rememberInfiniteTransition(label = "sweep")
    val t by loop.animateFloat(0f, 1f, infiniteRepeatable(tween(750, easing = EaseInOut)), label = "sweepX")
    Canvas(modifier) {
        val w = size.width * 0.38f
        val left = w * (-1.3f + 4.7f * t)
        drawRect(
            brush = Brush.horizontalGradient(
                listOf(Color.Transparent, DropsPalette.Blue.copy(alpha = 0.45f), Color.Transparent),
                startX = left,
                endX = left + w,
            ),
            topLeft = Offset(left, 0f),
            size = Size(w, size.height),
        )
    }
}

/** The dark sheets' header: a round close, the centred title, and a spacer to balance it. */
@Composable
private fun SheetHeader(title: String, onClose: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 16.dp, top = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RoundIcon(Icons.Filled.Close, "Close", background = DropsPalette.Paper.copy(alpha = 0.1f), onClick = onClose)
        Text(
            title,
            color = DropsPalette.Paper.copy(alpha = 0.7f),
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.025.em,
            textAlign = TextAlign.Center,
            modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.size(40.dp))
    }
}

@Composable
private fun FieldLabel(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        color = DropsPalette.Paper.copy(alpha = 0.5f),
        fontSize = 12.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = 0.14.em,
        modifier = modifier,
    )
}

/** A 48 dp pill field on the dark sheets. */
@Composable
private fun DarkField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    leading: ImageVector? = null,
    imeAction: ImeAction = ImeAction.Next,
    onDone: () -> Unit = {},
) {
    Row(
        modifier
            .fillMaxWidth()
            .height(48.dp)
            .background(DropsPalette.Paper.copy(alpha = 0.1f), CircleShape)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        leading?.let { Icon(it, contentDescription = null, tint = DropsPalette.Paper.copy(alpha = 0.6f), modifier = Modifier.size(16.dp)) }
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            textStyle = TextStyle(color = DropsPalette.Paper, fontSize = 16.sp),
            cursorBrush = SolidColor(DropsPalette.Paper),
            keyboardOptions = KeyboardOptions(imeAction = imeAction),
            keyboardActions = KeyboardActions(onDone = { onDone() }),
            modifier = Modifier.weight(1f),
            decorationBox = { field ->
                Box(contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty()) Text(placeholder, color = DropsPalette.Paper.copy(alpha = 0.35f), fontSize = 16.sp)
                    field()
                }
            },
        )
    }
}

/** The prototype's main action: a 48 dp blue pill with an up arrow. */
@Composable
internal fun BlueButton(
    text: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    disabledAlpha: Float = 0.5f,
    icon: ImageVector? = Icons.Filled.ArrowUpward,
    onClick: () -> Unit,
) {
    Row(
        modifier
            .height(48.dp)
            .alpha(if (enabled) 1f else disabledAlpha)
            .clip(CircleShape)
            .background(DropsPalette.Blue)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        icon?.let { Icon(it, contentDescription = null, tint = DropsPalette.Paper, modifier = Modifier.size(16.dp)) }
        Text(
            text,
            color = DropsPalette.Paper,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(start = if (icon != null) 8.dp else 0.dp),
        )
    }
}

/** A round icon button: [size] across, on [background], with an optional hairline [ring]. */
@Composable
internal fun RoundIcon(
    icon: ImageVector,
    label: String,
    modifier: Modifier = Modifier,
    background: Color = DropsPalette.Stage.copy(alpha = 0.45f),
    tint: Color = DropsPalette.StageFg,
    size: Dp = 40.dp,
    iconSize: Dp = 16.dp,
    ring: Color? = null,
    onClick: () -> Unit,
) {
    Box(
        modifier
            .size(size)
            .clip(CircleShape)
            .background(background)
            .then(if (ring != null) Modifier.border(1.dp, ring, CircleShape) else Modifier)
            .clickable(onClickLabel = label, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(iconSize))
    }
}
