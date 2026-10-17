@file:OptIn(ExperimentalMaterial3Api::class)

package com.lokips.android.ui.feature.drops

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// Photos and videos come from the system photo picker (PickVisualMedia).
// It needs no storage or media permission, so there is no "allow access" screen.

/** Create event: name, cover, period, location. */
@Composable
fun CreateEventSheet(store: DropsStore, onClose: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var name by rememberSaveable { mutableStateOf("") }
    var location by rememberSaveable { mutableStateOf("") }
    var hours by rememberSaveable { mutableIntStateOf(24) }
    var coverUri by remember { mutableStateOf<Uri?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var liveName by remember { mutableStateOf<String?>(null) }

    val pickCover = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            coverUri = uri
            error = null
        }
    }
    val canCreate = name.trim().length >= 2 && location.trim().length >= 2 && coverUri != null && !saving

    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    ) {
        val done = liveName
        if (done != null) {
            // Success mark: closes itself after 2 seconds, or with the X.
            LaunchedEffect(done) {
                delay(2_000)
                onClose()
            }
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(260.dp),
            ) {
                IconButton(onClick = onClose, modifier = Modifier.align(Alignment.TopEnd)) {
                    Icon(Icons.Filled.Close, contentDescription = "Close")
                }
                Column(
                    Modifier.align(Alignment.Center),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        Modifier
                            .size(72.dp)
                            .clip(CircleShape)
                            .background(DropsPalette.Blue),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Filled.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(40.dp))
                    }
                    Text("$done is live.", fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        } else {
            Column(
                Modifier
                    .fillMaxWidth()
                    .imePadding()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Text("New event", fontSize = 20.sp, fontWeight = FontWeight.Bold)
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Event name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    coverUri?.let { uri ->
                        Box(Modifier.size(64.dp)) {
                            AsyncImage(
                                model = uri,
                                contentDescription = "Event cover",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(RoundedCornerShape(12.dp)),
                            )
                            // Tick sits fully inside the thumbnail so it is never cut off.
                            Icon(
                                Icons.Filled.CheckCircle,
                                contentDescription = "Selected",
                                tint = DropsPalette.Blue,
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .padding(4.dp)
                                    .size(20.dp)
                                    .background(Color.White, CircleShape),
                            )
                        }
                    }
                    OutlinedButton(onClick = {
                        pickCover.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    }) {
                        Text(if (coverUri == null) "Choose cover" else "Change cover")
                    }
                }
                Text("Period", fontWeight = FontWeight.SemiBold)
                Row(
                    Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    EVENT_HOURS.forEach { option ->
                        FilterChip(
                            selected = hours == option,
                            onClick = { hours = option },
                            label = { Text("${option}h") },
                        )
                    }
                }
                OutlinedTextField(
                    value = location,
                    onValueChange = { location = it },
                    label = { Text("Location") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                Button(
                    onClick = {
                        val uri = coverUri ?: return@Button
                        saving = true
                        error = null
                        scope.launch {
                            try {
                                val jpeg = readJpeg(context, uri)
                                val created = store.createEvent(name.trim(), jpeg, location.trim(), hours)
                                liveName = created.name
                            } catch (e: CancellationException) {
                                throw e
                            } catch (e: Exception) {
                                error = "Couldn't create the event. Try again."
                            } finally {
                                saving = false
                            }
                        }
                    },
                    enabled = canCreate,
                    colors = ButtonDefaults.buttonColors(containerColor = DropsPalette.Blue),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(52.dp),
                ) {
                    Text(if (saving) "Creating…" else "Create event", fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

/** Drop in event: search by event name or location, then open the event's drops. */
@Composable
fun PickEventSheet(store: DropsStore, onOpen: (String) -> Unit, onClose: () -> Unit) {
    val events by store.events.collectAsState()
    var query by rememberSaveable { mutableStateOf("") }
    var submitted by rememberSaveable { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current

    val results = remember(events, submitted) {
        val q = submitted.lowercase()
        if (q.isEmpty()) events else events.filter { it.name.lowercase().contains(q) || it.location.lowercase().contains(q) }
    }
    // Shown while typing. Hidden once the typed text has been searched.
    val suggestions = remember(events, query, submitted) {
        val q = query.trim().lowercase()
        if (q.isEmpty() || query.trim() == submitted) {
            emptyList()
        } else {
            events.flatMap { listOf(it.name, it.location) }.distinct().filter { it.lowercase().contains(q) }.take(6)
        }
    }

    fun submit() {
        submitted = query.trim()
        keyboard?.hide()
    }

    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .imePadding()
                .padding(horizontal = 20.dp)
                .padding(bottom = 16.dp),
        ) {
            Text("Drop in event", fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(top = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    modifier = Modifier
                        .weight(1f)
                        .focusRequester(focus),
                    placeholder = { Text("search for events name or location") },
                    singleLine = true,
                    shape = CircleShape,
                    trailingIcon = {
                        if (query.isNotEmpty()) {
                            // Clears the text and opens the keyboard. Current results stay until the next search.
                            IconButton(onClick = {
                                query = ""
                                focus.requestFocus()
                                keyboard?.show()
                            }) {
                                Icon(Icons.Filled.Close, contentDescription = "Clear")
                            }
                        }
                    },
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions = KeyboardActions(onSearch = { submit() }),
                )
                IconButton(
                    onClick = { submit() },
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .background(DropsPalette.Blue),
                ) {
                    Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = "Search", tint = Color.White)
                }
            }
            suggestions.forEach { suggestion ->
                Text(
                    suggestion,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable {
                            query = suggestion
                            submit()
                        }
                        .padding(vertical = 12.dp),
                )
            }
            Text(
                if (submitted.isEmpty()) "Choose the event to drop in" else dropsResultsLabel(results.size, submitted),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 13.sp,
                modifier = Modifier.padding(top = 14.dp, bottom = 6.dp),
            )
            LazyColumn(
                Modifier
                    .fillMaxWidth()
                    .heightIn(max = 480.dp),
            ) {
                items(results, key = { it.id }) { event ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clickable(onClickLabel = "Open ${event.name}") { onOpen(event.id) }
                            .padding(vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        RingImage(image = event.coverUri, unseen = event.unseen, size = 52.dp)
                        Column {
                            Text(event.name, fontWeight = FontWeight.SemiBold)
                            Text(
                                "${event.location} · ${event.dropCountLabel}",
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * Composer: pick a photo or video, preview it, then one centred button.
 * "Drop it" for your drops, "Drop in event" inside an event. The upload runs in the store,
 * so the sheet closes straight away and the top banner shows progress.
 */
@Composable
fun ComposerSheet(
    eventId: String?,
    onPost: (Uri, DropMediaKind) -> Unit,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
    var pickedUri by remember { mutableStateOf<Uri?>(null) }
    var pickedKind by remember { mutableStateOf(DropMediaKind.PHOTO) }
    var error by remember { mutableStateOf<String?>(null) }

    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        val size = mediaSize(context, uri)
        if (size != null && size > DropRules.MAX_DROP_BYTES) {
            pickedUri = null
            error = "That file is ${formatBytes(size)}. The limit is 200 MB."
            return@rememberLauncherForActivityResult
        }
        error = null
        pickedKind = mediaKind(context, uri)
        pickedUri = uri
    }

    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(if (eventId == null) "New drop" else "Drop in event", fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(360.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color(0xFFF3F5F8)),
                contentAlignment = Alignment.Center,
            ) {
                val uri = pickedUri
                when {
                    uri == null -> Text(
                        "Choose a photo or video from your library.",
                        color = DropsPalette.Ink,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(24.dp),
                    )
                    pickedKind == DropMediaKind.PHOTO -> AsyncImage(
                        model = uri,
                        contentDescription = "Selected photo",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize(),
                    )
                    else -> key(uri) {
                        SegmentVideo(
                            uri = uri,
                            startMs = 0,
                            playing = true,
                            onReady = {},
                            onEnded = {},
                            loop = true,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                }
            }
            error?.let { Text(it, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center) }
            OutlinedButton(onClick = {
                pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
            }) {
                Text(if (pickedUri == null) "Choose a photo or video" else "Choose another")
            }
            Button(
                onClick = {
                    val uri = pickedUri ?: return@Button
                    onPost(uri, pickedKind)
                    onClose()
                },
                enabled = pickedUri != null,
                colors = ButtonDefaults.buttonColors(containerColor = DropsPalette.Blue),
                modifier = Modifier
                    .height(52.dp)
                    .widthIn(min = 200.dp),
            ) {
                Text(if (eventId == null) "Drop it" else "Drop in event", fontWeight = FontWeight.Bold)
            }
        }
    }
}
