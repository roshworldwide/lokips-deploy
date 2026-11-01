package com.lokips.android.ui.feature.drops

import android.content.Context
import android.graphics.Bitmap
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.BitmapImage
import coil3.SingletonImageLoader
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.PI

/**
 * Item 3, A2.4: "Add to your drop" — someone named you in theirs, and you put it
 * into one of your own.
 *
 * The posted drop is a flat photo, not a composition the viewer re-assembles:
 * the background and the card are rendered into a 1080 x 1920 JPEG
 * ([DropReshareRender]) and uploaded like any other photo drop. Only two things
 * travel as data — `reshare` (so the server can delete this drop when the
 * original author takes theirs down, C3) and `mentions` (so they stay tappable).
 *
 * Which is why the card cannot be deleted here: without it there is no reshare,
 * only a photo of a gradient. Close backs out instead.
 */
@Composable
internal fun DropReshareComposer(
    store: DropsStore,
    dropId: String,
    onClose: () -> Unit,
) {
    DropsDialog(onDismiss = onClose) {
        // Inside the dialog's content, or back would merely close the dialog and
        // skip the discard prompt — the trap `context/android.md` records.
        ReshareContent(store, dropId, onClose)
    }
}

@Composable
private fun ReshareContent(store: DropsStore, dropId: String, onClose: () -> Unit) {
    val context = LocalContext.current

    var lookup by remember(dropId) { mutableStateOf<DropLookup?>(null) }
    var gone by remember(dropId) { mutableStateOf(false) }
    var media by remember(dropId) { mutableStateOf<Bitmap?>(null) }
    var avatar by remember(dropId) { mutableStateOf<Bitmap?>(null) }

    // The card's placement: centre as canvas fractions, plus scale and rotation.
    var cx by remember(dropId) { mutableFloatStateOf(0.5f) }
    var cy by remember(dropId) { mutableFloatStateOf(0.5f) }
    var scale by remember(dropId) { mutableFloatStateOf(1f) }
    var rotation by remember(dropId) { mutableFloatStateOf(0f) }
    var moved by remember(dropId) { mutableStateOf(false) }

    var stickers by remember(dropId) { mutableStateOf<List<DropSticker>>(emptyList()) }
    var panel by remember(dropId) { mutableStateOf<StickerPanel?>(null) }
    var askDiscard by remember(dropId) { mutableStateOf(false) }
    var posting by remember(dropId) { mutableStateOf(false) }

    // Nothing changed yet = close at once; otherwise ask (A2.4).
    val dirty = moved || stickers.isNotEmpty()
    val tryClose: () -> Unit = {
        if (dirty) {
            askDiscard = true
        } else {
            DropsTracking.reshareDiscarded(dropId, edited = false)
            onClose()
        }
    }
    BackHandler(onBack = tryClose)

    // "Add to your drop" was tapped: this composer opening is that tap.
    LaunchedEffect(dropId) { DropsTracking.reshareStarted(dropId) }

    LaunchedEffect(dropId) {
        val found = store.ensureDrop(dropId)
        if (found == null || !found.available || !found.canReshare) {
            gone = true
            return@LaunchedEffect
        }
        lookup = found
        val segment = found.segment
        media = loadSoftBitmap(context, segment.thumbUri.toString())
        avatar = found.person?.avatarUri?.toString()?.let { loadSoftBitmap(context, it) }
    }

    // A2.4: it can no longer be reshared, so say so and close. Not an error
    // state with a retry — the answer will not change.
    if (gone) {
        LaunchedEffect(dropId) {
            store.showNotice("This drop is no longer available.")
            onClose()
        }
        return
    }

    val found = lookup
    val photo = media
    if (found == null || photo == null) {
        Box(Modifier.fillMaxSize().background(DropsPalette.Stage), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = DropsPalette.Blue)
        }
        return
    }

    // The uploader's device measured the colour; a drop from before that (or a refused value) falls back to the thumbnail's mean.
    val dominant = remember(photo) { parseDropColor(found.segment.color) ?: DropReshareRender.averageColor(photo) }
    val segment = found.segment
    val handle = found.person?.handle ?: segment.authorHandle

    Box(Modifier.fillMaxSize().background(DropsPalette.Stage)) {
        // The canvas is 9:16 and centred, so what is rendered is exactly what is
        // on screen — A2.4's whole reason for giving every measurement as a
        // fraction.
        BoxWithConstraints(
            Modifier
                .align(Alignment.Center)
                .fillMaxWidth()
                .aspectRatio(DropReshareRender.OUT_WIDTH.toFloat() / DropReshareRender.OUT_HEIGHT)
                .background(
                    Brush.verticalGradient(
                        listOf(
                            Color(DropReshareRender.backgroundTop(dominant)),
                            Color(DropReshareRender.backgroundBottom(dominant)),
                        ),
                    ),
                ),
        ) {
            val canvasW = maxWidth
            val canvasH = maxHeight
            val rect = DropReshareRender.cardRect(cx, cy, scale)

            Image(
                bitmap = photo.asImageBitmap(),
                contentDescription = "Drop by @$handle",
                // A2.4: the card aspect-FILLS, unlike the viewer, which fits —
                // here the card is a fixed 9:16 frame the photo has to cover.
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    // Fractions of the canvas, the same numbers the renderer
                    // uses, so the preview and the posted photo cannot diverge.
                    .offset(x = canvasW * rect.x, y = canvasH * rect.y)
                    .size(width = canvasW * rect.w, height = canvasH * rect.h)
                    .graphicsLayer(rotationZ = rotation * DEGREES)
                    // A2.4: 4 % of the card's width.
                    .clip(RoundedCornerShape(percent = 4)),
            )

            // The whole canvas takes the transform, so the card can be dragged
            // by a finger anywhere — matching the sticker stage, where you do
            // not have to start exactly on the item.
            Box(
                Modifier
                    .fillMaxSize()
                    .pointerInput(dropId) {
                        detectTransformGestures { _, pan, zoom, turn ->
                            moved = true
                            cx = (cx + pan.x / size.width).coerceIn(0.1f, 0.9f)
                            cy = (cy + pan.y / size.height).coerceIn(0.1f, 0.9f)
                            scale = (scale * zoom)
                                .coerceIn(DropReshareRender.MIN_SCALE, DropReshareRender.MAX_SCALE)
                            rotation += (turn / 180f * PI).toFloat()
                        }
                    },
            )

            // Mentions sit above the card and are NOT rendered into the photo.
            if (stickers.isNotEmpty()) {
                StickerStage(
                    stickers,
                    animate = false,
                    onChange = { stickers = it },
                )
            }
        }

        // Nav: Close, the title, and the mention tool.
        Row(
            Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            RoundIcon(Icons.Filled.Close, "Close", onClick = tryClose)
            Text(
                "Add to your drop",
                color = DropsPalette.Paper,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
            )
            RoundIcon(
                DropsIcons.AtSign,
                "Mention someone",
                onClick = { panel = StickerPanel.MENTION },
            )
        }

        BlueButton(
            text = if (posting) "Dropping…" else "Drop it",
            enabled = !posting,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 28.dp)
                .widthIn(max = 320.dp)
                .fillMaxWidth(0.7f),
        ) {
            posting = true
            store.postReshare(
                context = context,
                dropId = dropId,
                media = photo,
                avatar = avatar,
                dominant = dominant,
                rect = DropReshareRender.cardRect(cx, cy, scale),
                rotation = rotation,
                handle = handle,
                stickers = stickers,
            )
            onClose()
        }

        StickerDesk(
            panel = panel,
            textDraft = null,
            onPanel = { panel = it },
            onPlace = { sticker ->
                stickers = if (stickers.any { it.id == sticker.id }) {
                    stickers.map { if (it.id == sticker.id) sticker else it }
                } else {
                    stickers + sticker
                }
            },
            onClose = { panel = null },
            searchPeople = { query -> store.searchPeople(query) },
            mentioned = stickers.filterIsInstance<MentionSticker>(),
            onRemoveMention = { gone2 -> stickers = stickers.filterNot { it.id == gone2.id } },
        )
    }

    if (askDiscard) {
        AlertDialog(
            onDismissRequest = { askDiscard = false },
            title = { Text("Discard this drop?") },
            confirmButton = {
                TextButton(onClick = {
                    askDiscard = false
                    DropsTracking.reshareDiscarded(dropId, edited = true)
                    onClose()
                }) { Text("Discard") }
            },
            dismissButton = {
                TextButton(onClick = { askDiscard = false }) { Text("Keep editing") }
            },
        )
    }
}

private const val DEGREES = 57.29578f

/**
 * Loads [url] through the app's own Coil loader — the same path every other
 * image in the app takes, so it reaches private media the same way — and hands
 * back a **software** bitmap.
 *
 * The copy is the point: Coil may answer with a `HARDWARE` bitmap, which cannot
 * be read by `getPixel` or drawn into an offscreen `Canvas`. Copying is one call
 * and removes the question, where asking Coil not to produce one depends on
 * which version is in the build.
 */
private suspend fun loadSoftBitmap(context: Context, url: String): Bitmap? =
    withContext(Dispatchers.IO) {
        runCatching {
            val result = SingletonImageLoader.get(context)
                .execute(ImageRequest.Builder(context).data(url).build())
            val bitmap = ((result as? SuccessResult)?.image as? BitmapImage)?.bitmap ?: return@runCatching null
            if (bitmap.config == Bitmap.Config.HARDWARE) {
                bitmap.copy(Bitmap.Config.ARGB_8888, false)
            } else {
                bitmap
            }
        }.getOrNull()
    }
