package com.lokips.android.ui.feature.drops

import android.content.ActivityNotFoundException
import android.content.Context
import android.net.Uri
import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import coil3.compose.AsyncImage
import java.io.File
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * "Your media" and the composer (`upload-sheet.tsx`). The library is what the
 * user picked with the system photo picker or shot with the camera, kept
 * between visits ([DropsStore.library]) — no bundled photos, no storage
 * permission. The access card is asked once; "Don't allow" leaves the page
 * empty, asking to allow or select. Tapping an item opens it full
 * screen with the tool rail (Text, Music (off), Stickers, Mention, More →
 * Disable reply) and one button: "Drop it", or "Drop in event" for [eventId].
 * The upload runs in the store, so this closes at once and the banner shows progress.
 */
@Composable
fun DropComposer(store: DropsStore, eventId: String?, onClose: () -> Unit) {
    val context = LocalContext.current
    var access by remember { mutableStateOf(store.mediaAccess) }
    var askDismissed by remember { mutableStateOf(false) }
    val library = remember { mutableStateListOf<PickedMedia>() }
    var multi by remember { mutableStateOf(false) }
    val selected = remember { mutableStateListOf<String>() }
    var editing by remember { mutableStateOf<String?>(null) }
    var more by remember { mutableStateOf(false) }
    var replyOff by remember { mutableStateOf(false) }
    var stickers by remember { mutableStateOf<List<DropSticker>>(emptyList()) }
    var textDraft by remember { mutableStateOf<TextSticker?>(null) }
    var panel by remember { mutableStateOf<StickerPanel?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var cameraUri by rememberSaveable { mutableStateOf<Uri?>(null) }

    // A different item starts clean: no stickers, no open panel.
    LaunchedEffect(editing) {
        stickers = emptyList()
        textDraft = null
        panel = null
        more = false
    }

    fun add(uris: List<Uri>, openFirst: Boolean) {
        error = null
        val added = mutableListOf<PickedMedia>()
        for (uri in uris) {
            val kind = mediaKind(context, uri)
            val size = mediaSize(context, uri)
            when {
                kind == null -> error = "Only photos and videos can be dropped."
                size != null && size > DropRules.MAX_DROP_BYTES -> error = "That file is ${formatBytes(size)}. The limit is 200 MB."
                size == 0L -> error = "That file is empty."
                else -> added += PickedMedia(UUID.randomUUID().toString(), uri, kind)
            }
        }
        if (added.isEmpty()) return
        library.addAll(0, added)
        store.keepLibrary(context, library.map { it.uri })
        if (openFirst && !multi) editing = added.first().id
    }

    val pickMany = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(20)) { uris ->
        add(uris, openFirst = false)
    }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { taken ->
        val uri = cameraUri
        if (taken && uri != null) add(listOf(uri), openFirst = true)
    }

    fun openPicker() = pickMany.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))

    fun openCamera() {
        val uri = cameraFileUri(context)
        cameraUri = uri
        try {
            camera.launch(uri)
        } catch (e: ActivityNotFoundException) {
            error = "There's no camera app on this phone."
        }
    }

    fun answer(next: DropsStore.MediaAccess) {
        store.mediaAccess = next
        access = next
        if (next != DropsStore.MediaAccess.DENIED) openPicker()
    }

    // Earlier picks, minus any that can't be read any more (a revoked grant, a cleared camera shot).
    // With access given and nothing kept, straight to the picker.
    LaunchedEffect(Unit) {
        val kept = withContext(Dispatchers.IO) {
            store.library.mapNotNull { uri ->
                runCatching { mediaKind(context, uri) }.getOrNull()
                    ?.takeIf { readable(context, uri) }
                    ?.let { PickedMedia(UUID.randomUUID().toString(), uri, it) }
            }
        }
        library.addAll(kept)
        store.keepLibrary(context, library.map { it.uri })
        if (library.isEmpty() && access.let { it != null && it != DropsStore.MediaAccess.DENIED }) openPicker()
    }

    fun choose(item: PickedMedia) {
        if (multi) {
            if (item.id in selected) selected.remove(item.id) else selected.add(item.id)
            return
        }
        selected.clear()
        selected.add(item.id)
        editing = item.id
        more = false
    }

    fun post() {
        val ids = if (multi && selected.isNotEmpty()) selected.toList() else listOfNotNull(editing)
        val items = ids.mapNotNull { id -> library.firstOrNull { it.id == id } }
        if (items.isEmpty()) return
        // Stickers belong to the item that was edited, as in the prototype.
        store.post(context, items.map { DropDraft(it, if (it.id == editing) stickers else emptyList()) }, eventId, replyOff)
        onClose()
    }

    val current = library.firstOrNull { it.id == editing }
    // Asked once, ever (per account): the answer is kept in the store's prefs.
    val askAccess = access == null && !askDismissed
    // "Don't allow", or the card closed unanswered: no media until they allow or select.
    val denied = access == DropsStore.MediaAccess.DENIED || (access == null && askDismissed)

    DropsDialog(onDismiss = onClose) {
        // Inside the dialog, so they register on its back dispatcher (outside it, the dialog would just close).
        BackHandler(enabled = current != null) {
            editing = null
            more = false
        }
        // The card only closes itself; it doesn't send the page back to Drops.
        BackHandler(enabled = current == null && askAccess) { askDismissed = true }

        Box(
            Modifier
                .fillMaxSize()
                .background(DropsPalette.Stage),
        ) {
            Column(
                Modifier
                    .fillMaxSize()
                    .windowInsetsPadding(WindowInsets.safeDrawing),
            ) {
                RoundIcon(
                    Icons.Filled.Close,
                    "Close",
                    ring = DropsPalette.StageFg.copy(alpha = 0.3f),
                    modifier = Modifier.padding(start = 12.dp, top = 12.dp),
                    onClick = { if (askAccess) askDismissed = true else onClose() },
                )
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text("Your media", color = DropsPalette.StageFg, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    if (!denied) {
                        StagePill("Manage", on = false) { openPicker() }
                        StagePill("Multi drop", on = multi) {
                            multi = !multi
                            selected.clear()
                        }
                    }
                }
                if (access == DropsStore.MediaAccess.LIMITED) {
                    Text(
                        "You've given Lokips access to a select number of photos and videos.",
                        color = DropsPalette.StageDim,
                        fontSize = 14.sp,
                        lineHeight = 22.sp,
                        modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
                    )
                }
                if (denied) {
                    NoAccess(
                        onAllow = { answer(DropsStore.MediaAccess.FULL) },
                        onSelect = { answer(DropsStore.MediaAccess.LIMITED) },
                        modifier = Modifier.weight(1f),
                    )
                } else LazyVerticalGrid(
                    columns = GridCells.Fixed(3),
                    modifier = Modifier.weight(1f),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    item(key = "camera") {
                        Box(
                            Modifier
                                .aspectRatio(1f)
                                .background(DropsPalette.StageFg.copy(alpha = 0.1f))
                                .clickable(onClickLabel = "Camera", role = Role.Button) { openCamera() },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Outlined.PhotoCamera, contentDescription = "Camera", tint = DropsPalette.StageFg, modifier = Modifier.size(28.dp))
                        }
                    }
                    items(library, key = { it.id }) { item ->
                        val on = item.id in selected
                        Box(
                            Modifier
                                .aspectRatio(1f)
                                .background(DropsPalette.Ink)
                                .clickable(role = Role.Button) { choose(item) },
                        ) {
                            AsyncImage(model = item.uri, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                            if (multi) {
                                Box(
                                    Modifier
                                        .align(Alignment.TopEnd)
                                        .padding(8.dp)
                                        .size(24.dp)
                                        .background(if (on) DropsPalette.Blue else DropsPalette.Ink.copy(alpha = 0.35f), CircleShape)
                                        .border(2.dp, DropsPalette.Paper, CircleShape),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (on) Icon(Icons.Filled.Check, contentDescription = "Selected", tint = DropsPalette.Paper, modifier = Modifier.size(14.dp))
                                }
                            }
                        }
                    }
                }
                if (multi && selected.isNotEmpty()) {
                    BlueButton(
                        "Next",
                        icon = null,
                        modifier = Modifier
                            .padding(horizontal = 16.dp, vertical = 12.dp)
                            .fillMaxWidth(),
                    ) {
                        editing = selected.firstOrNull()
                        more = false
                    }
                }
                error?.let {
                    Text(it, color = DropsPalette.StageFg, fontSize = 14.sp, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
                }
            }

            if (askAccess) {
                AccessCard(
                    onFull = { answer(DropsStore.MediaAccess.FULL) },
                    onLimited = { answer(DropsStore.MediaAccess.LIMITED) },
                    onDeny = { answer(DropsStore.MediaAccess.DENIED) },
                )
            }

            if (current != null) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(DropsPalette.Stage),
                ) {
                    key(current.id) {
                        // Shaped exactly as the viewer will show it: a vertical file fills, anything wider fits.
                        if (current.kind == DropMediaKind.PHOTO) {
                            DropPhoto(current.uri, contentDescription = null, modifier = Modifier.fillMaxSize())
                        } else {
                            SegmentVideo(
                                uri = current.uri,
                                startMs = 0,
                                playing = true,
                                onReady = {},
                                onEnded = {},
                                modifier = Modifier.fillMaxSize(),
                                loop = true,
                                muted = true,
                            )
                        }
                    }
                    StickerStage(
                        stickers = stickers,
                        onChange = { stickers = it },
                        onEditText = {
                            textDraft = it
                            panel = StickerPanel.TEXT
                        },
                    )
                    if (panel != StickerPanel.TEXT) {
                        Box(
                            Modifier
                                .fillMaxSize()
                                .windowInsetsPadding(WindowInsets.safeDrawing),
                        ) {
                            RoundIcon(
                                Icons.Filled.Close,
                                "Discard",
                                ring = DropsPalette.StageFg.copy(alpha = 0.3f),
                                modifier = Modifier.padding(start = 12.dp, top = 12.dp),
                                onClick = {
                                    editing = null
                                    more = false
                                },
                            )
                            Column(
                                Modifier
                                    .align(Alignment.TopEnd)
                                    .padding(top = 80.dp, end = 12.dp),
                                horizontalAlignment = Alignment.End,
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Tool("Text", onClick = {
                                    textDraft = null
                                    panel = StickerPanel.TEXT
                                }) {
                                    Text("Aa", color = DropsPalette.StageFg, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                }
                                Tool("Music", enabled = false) {
                                    Icon(DropsIcons.Music, contentDescription = null, tint = DropsPalette.StageFg, modifier = Modifier.size(16.dp))
                                }
                                Tool("Stickers", onClick = { panel = StickerPanel.MENU }) {
                                    Icon(DropsIcons.Sticker, contentDescription = null, tint = DropsPalette.StageFg, modifier = Modifier.size(16.dp))
                                }
                                Tool("Mention", onClick = { panel = StickerPanel.MENTION }) {
                                    Icon(DropsIcons.AtSign, contentDescription = null, tint = DropsPalette.StageFg, modifier = Modifier.size(16.dp))
                                }
                                Tool("More", pressed = more, onClick = { more = !more }) {
                                    Icon(Icons.Outlined.MoreHoriz, contentDescription = null, tint = DropsPalette.StageFg, modifier = Modifier.size(20.dp))
                                }
                                if (more) {
                                    Text(
                                        if (replyOff) "Reply disabled" else "Disable reply",
                                        color = DropsPalette.Ink,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .background(DropsPalette.Paper)
                                            .clickable(role = Role.Switch) { replyOff = !replyOff }
                                            .padding(horizontal = 16.dp, vertical = 8.dp),
                                    )
                                }
                            }
                            error?.let {
                                Text(
                                    it,
                                    color = DropsPalette.StageFg,
                                    fontSize = 14.sp,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier
                                        .align(Alignment.BottomCenter)
                                        .padding(start = 16.dp, end = 16.dp, bottom = 80.dp),
                                )
                            }
                            BlueButton(
                                if (eventId == null) "Drop it" else "Drop in event",
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 8.dp)
                                    .widthIn(max = 320.dp)
                                    .fillMaxWidth(),
                                onClick = ::post,
                            )
                        }
                    }
                    StickerDesk(
                        panel = panel,
                        textDraft = textDraft,
                        onPanel = { panel = it },
                        onPlace = { sticker ->
                            stickers = if (stickers.any { it.id == sticker.id }) {
                                stickers.map { if (it.id == sticker.id) sticker else it }
                            } else {
                                stickers + sticker
                            }
                        },
                        onClose = {
                            panel = null
                            textDraft = null
                        },
                        searchPeople = { query -> store.searchPeople(query) },
                    )
                }
            }
        }
    }
}

/** The library-access card: it explains, then opens the system picker (either way — the picker needs no permission). */
@Composable
private fun AccessCard(onFull: () -> Unit, onLimited: () -> Unit, onDeny: () -> Unit) {
    Box(Modifier.fillMaxSize()) {
        Box(
            Modifier
                .fillMaxSize()
                .background(DropsPalette.Ink.copy(alpha = 0.3f))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {},
        )
        Column(
            Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                "Photos and videos stay on this device. Lokips opens only what you pick for a drop.",
                color = DropsPalette.Ink,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                lineHeight = 19.sp,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .shadow(16.dp, CircleShape)
                    .background(DropsPalette.Paper, CircleShape)
                    .padding(horizontal = 20.dp, vertical = 16.dp),
            )
            BlueButton("Allow full access", icon = null, modifier = Modifier.fillMaxWidth().shadow(16.dp, CircleShape), onClick = onFull)
            PaperPill("Select photos and videos", DropsPalette.Ink, DropsPalette.Paper, onLimited)
            PaperPill("Don't allow", DropsPalette.Muted, DropsPalette.Paper.copy(alpha = 0.9f), onDeny)
        }
    }
}

/** "Don't allow": the page has no media, and says how to get some. */
@Composable
private fun NoAccess(onAllow: () -> Unit, onSelect: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier
            .fillMaxWidth()
            .padding(horizontal = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text("No photos or videos", color = DropsPalette.StageFg, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
        Text(
            "Allow access or select photos and videos to make a drop.",
            color = DropsPalette.StageDim,
            fontSize = 14.sp,
            lineHeight = 20.sp,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 8.dp, bottom = 24.dp),
        )
        BlueButton("Allow access", icon = null, modifier = Modifier.fillMaxWidth(), onClick = onAllow)
        Box(Modifier.padding(top = 8.dp)) { PaperPill("Select photos and videos", DropsPalette.Ink, DropsPalette.Paper, onSelect) }
    }
}

@Composable
private fun PaperPill(text: String, color: Color, background: Color, onClick: () -> Unit) {
    Box(
        Modifier
            .fillMaxWidth()
            .height(48.dp)
            .shadow(16.dp, CircleShape)
            .clip(CircleShape)
            .background(background)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = color, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

/** "Manage" / "Multi drop": 36 dp pills, blue when on. */
@Composable
private fun StagePill(text: String, on: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .height(36.dp)
            .clip(CircleShape)
            .background(if (on) DropsPalette.Blue else DropsPalette.StageFg.copy(alpha = 0.15f))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = if (on) DropsPalette.Paper else DropsPalette.StageFg, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

/** A rail tool: its name in a small pill, then the round button. */
@Composable
private fun Tool(
    label: String,
    pressed: Boolean = false,
    enabled: Boolean = true,
    onClick: () -> Unit = {},
    icon: @Composable () -> Unit,
) {
    Row(
        Modifier
            .alpha(if (enabled) 1f else 0.4f)
            .clip(CircleShape)
            .clickable(enabled = enabled, onClickLabel = label, role = Role.Button, onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            label,
            color = DropsPalette.StageFg,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            modifier = Modifier
                .background(DropsPalette.Stage.copy(alpha = 0.45f), CircleShape)
                .padding(horizontal = 8.dp, vertical = 4.dp),
        )
        Box(
            Modifier
                .size(36.dp)
                .then(if (pressed) Modifier.border(2.dp, DropsPalette.Paper, CircleShape) else Modifier)
                .background(DropsPalette.Stage.copy(alpha = 0.45f), CircleShape),
            contentAlignment = Alignment.Center,
        ) { icon() }
    }
}

/**
 * Where the camera writes a shot: the app cache, shared through the `.drops`
 * FileProvider (manifest). The system camera app takes the photo, so the app
 * needs no CAMERA permission.
 */
// ponytail: shots stay in cacheDir until the system clears it; sweep them if storage complaints come in.
private fun cameraFileUri(context: Context): Uri {
    val dir = File(context.cacheDir, "drops-camera").apply { mkdirs() }
    val file = File(dir, "drop-${System.currentTimeMillis()}.jpg")
    return FileProvider.getUriForFile(context, "${context.packageName}.drops", file)
}
