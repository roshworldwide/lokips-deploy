package com.lokips.android.ui.feature.drops

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import android.view.LayoutInflater
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.EaseOutExpo
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import com.lokips.android.store.applyCaptionSetting
import com.lokips.android.R
import com.lokips.android.core.common.MediaAspect
import com.lokips.android.ui.components.stroked
import com.lokips.android.ui.feature.feed.FullScreenDialogWindow
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Photo or video, from the picked item's MIME type; null for anything else. */
internal fun mediaKind(context: Context, uri: Uri): DropMediaKind? {
    val type = context.contentResolver.getType(uri) ?: return null
    return when {
        type.startsWith("video/") -> DropMediaKind.VIDEO
        type.startsWith("image/") -> DropMediaKind.PHOTO
        else -> null
    }
}

/** File size in bytes, or null when the provider does not say. */
internal fun mediaSize(context: Context, uri: Uri): Long? {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) {
            val column = cursor.getColumnIndex(OpenableColumns.SIZE)
            if (column >= 0 && !cursor.isNull(column)) return cursor.getLong(column)
        }
    }
    return runCatching { context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } }
        .getOrNull()
        ?.takeIf { it >= 0 }
}

/** Whether [uri] can still be opened: a picker grant can be revoked, a camera shot in the cache cleared. */
internal fun readable(context: Context, uri: Uri): Boolean =
    runCatching { context.contentResolver.openFileDescriptor(uri, "r")?.use { true } ?: false }.getOrDefault(false)

/** "212 MB", "4.2 MB", "380 KB" — the prototype's `formatBytes`. */
internal fun formatBytes(bytes: Long): String {
    val mb = bytes / (1024.0 * 1024.0)
    return when {
        mb >= 10 -> "${mb.roundToInt()} MB"
        mb >= 1 -> String.format(Locale.US, "%.1f MB", mb)
        else -> "${max(1L, (bytes / 1024.0).roundToInt().toLong())} KB"
    }
}

/**
 * Reads a picked photo (JPEG, HEIC, PNG, WebP), turns it upright, caps the longest side at
 * [maxSide] px and returns JPEG bytes. Covers use 1600 px, drop photos 2160 px.
 */
internal suspend fun readJpeg(context: Context, uri: Uri, maxSide: Int = 1600): ByteArray = withContext(Dispatchers.IO) {
    val resolver = context.contentResolver
    val bitmap: Bitmap = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val longest = max(info.size.width, info.size.height)
            if (longest > maxSide) {
                val scale = maxSide.toFloat() / longest
                decoder.setTargetSize((info.size.width * scale).roundToInt(), (info.size.height * scale).roundToInt())
            }
        }
    } else {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        var sample = 1
        while (max(bounds.outWidth, bounds.outHeight) / sample > maxSide) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
            ?: throw IOException("Couldn't read that photo.")
        upright(decoded, resolver.openInputStream(uri)?.use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, 0) })
    }
    ByteArrayOutputStream().use { out ->
        bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out)
        bitmap.recycle()
        out.toByteArray()
    }
}

/** BitmapFactory ignores EXIF orientation (ImageDecoder, API 28+, applies it), so turn the photo by hand. */
private fun upright(bitmap: Bitmap, orientation: Int?): Bitmap {
    val degrees = when (orientation) {
        ExifInterface.ORIENTATION_ROTATE_90 -> 90f
        ExifInterface.ORIENTATION_ROTATE_180 -> 180f
        ExifInterface.ORIENTATION_ROTATE_270 -> 270f
        else -> return bitmap
    }
    val turned = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, Matrix().apply { postRotate(degrees) }, true)
    if (turned !== bitmap) bitmap.recycle()
    return turned
}

/** Every circle on the Drops page (handoff 27 Oct 2026, item 13): 76 dp, a 2.5 dp ring drawn inside it, a 3 dp gap. */
internal val CircleSize = 76.dp
internal val RingWidth = 2.5.dp
internal val RingGap = 3.dp

/**
 * The `.drop-ring`: a [RingWidth] blue ring (silver, with a soft shadow, once
 * watched) drawn inside the circle, a [RingGap] [gap], the photo clipped round
 * inside. `border` strokes inside the bounds, so no parent can shave the ring.
 */
@Composable
internal fun DropRing(
    fresh: Boolean,
    modifier: Modifier = Modifier,
    gap: Color = DropsPalette.Paper,
    content: @Composable BoxScope.() -> Unit,
) {
    Box(
        modifier
            .aspectRatio(1f)
            .then(if (fresh) Modifier else Modifier.shadow(1.5.dp, CircleShape))
            .background(gap, CircleShape)
            .border(RingWidth, if (fresh) DropsPalette.Blue else DropsPalette.Silver, CircleShape)
            .padding(RingWidth + RingGap)
            .clip(CircleShape),
        content = content,
    )
}

/** A picture, or the blue-soft circle with the first letter ("You" for you) when there is none. */
@Composable
internal fun DropAvatar(image: Uri?, name: String, modifier: Modifier = Modifier, fontSize: TextUnit = 18.sp) {
    Box(modifier.background(DropsPalette.BlueSoft), contentAlignment = Alignment.Center) {
        Text(
            if (name == "You") "You" else name.take(1).uppercase(),
            color = DropsPalette.Blue,
            fontSize = fontSize,
            fontWeight = FontWeight.SemiBold,
        )
        if (image != null) {
            AsyncImage(model = image, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.matchParentSize())
        }
    }
}

/**
 * A drop's photo (or a video's first frame), full screen. Fit, don't crop — the
 * rule the feed and Clips follow (`MediaAspect`): a vertical photo fills the
 * frame, anything wider fits whole, letterboxed on the stage.
 */
@Composable
internal fun DropPhoto(uri: Uri, contentDescription: String?, modifier: Modifier = Modifier) {
    var shape by remember(uri) { mutableStateOf<MediaAspect.Shape?>(null) }
    AsyncImage(
        model = uri,
        contentDescription = contentDescription,
        onSuccess = { shape = MediaAspect.classifySize(it.result.image.width, it.result.image.height) },
        contentScale = if (MediaAspect.shouldFill(shape, MediaAspect.Frame.VERTICAL)) ContentScale.Crop else ContentScale.Fit,
        modifier = modifier,
    )
}

/**
 * Plays one drop video with no controls, from [startMs], shaped like [DropPhoto].
 * ExoPlayer on a TextureView (`res/layout/drops_player.xml` says why not a
 * SurfaceView). Wrap it in key(segment.id) so each drop gets its own player;
 * [onReady] hands it over for the viewer's clock. A file that ends or can't
 * play calls [onEnded], so the viewer moves on instead of showing an error.
 */
@androidx.annotation.OptIn(UnstableApi::class)
@Composable
internal fun SegmentVideo(
    uri: Uri,
    startMs: Int,
    playing: Boolean,
    onReady: (Player) -> Unit,
    onEnded: () -> Unit,
    modifier: Modifier = Modifier,
    loop: Boolean = false,
    muted: Boolean = false,
    /** The server's poster, shown through the player's transparent shutter until the first frame is decoded. */
    poster: Uri? = null,
) {
    val context = LocalContext.current
    val ended by rememberUpdatedState(onEnded)
    var shape by remember { mutableStateOf<MediaAspect.Shape?>(null) }
    val player = remember {
        ExoPlayer.Builder(context).build().apply {
            repeatMode = if (loop) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
            applyCaptionSetting(context)
            setMediaItem(MediaItem.fromUri(uri), startMs.toLong())
            prepare()
        }
    }
    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_ENDED) ended()
            }

            override fun onPlayerError(error: PlaybackException) = ended()

            override fun onVideoSizeChanged(videoSize: VideoSize) {
                shape = MediaAspect.classifySize(videoSize.width, videoSize.height, videoSize.pixelWidthHeightRatio)
            }
        }
        player.addListener(listener)
        onReady(player)
        onDispose {
            player.removeListener(listener)
            player.release()
        }
    }
    // A dialog's content shares the screen's lifecycle: the app going to the background stops the sound too.
    val started = LocalLifecycleOwner.current.lifecycle.currentStateAsState().value.isAtLeast(Lifecycle.State.STARTED)
    LaunchedEffect(playing, started) { player.playWhenReady = playing && started }
    LaunchedEffect(muted) { player.volume = if (muted) 0f else 1f }
    val fill = MediaAspect.shouldFill(shape, MediaAspect.Frame.VERTICAL)
    Box(modifier) {
        if (poster != null) DropPhoto(poster, contentDescription = null, modifier = Modifier.fillMaxSize())
        AndroidView(
            factory = { ctx -> (LayoutInflater.from(ctx).inflate(R.layout.drops_player, null) as PlayerView).also { it.player = player } },
            // Here, not in `factory`: the shape is only known once the decoder reports the size.
            update = { it.resizeMode = if (fill) AspectRatioFrameLayout.RESIZE_MODE_ZOOM else AspectRatioFrameLayout.RESIZE_MODE_FIT },
            modifier = Modifier.fillMaxSize(),
        )
    }
}

/** Drops' dark full-screen layers (viewer, media page, events): a dialog window laid out edge to edge, light bar icons. */
@Composable
internal fun DropsDialog(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    Dialog(
        onDismissRequest = onDismiss,
        // usePlatformDefaultWidth = true, as in XReplyModal: FullScreenDialogWindow sizes the window itself.
        properties = DialogProperties(usePlatformDefaultWidth = true, decorFitsSystemWindows = false),
    ) {
        FullScreenDialogWindow(lightBars = false)
        content()
    }
}

/** "Uploading your drop": the preview, the label and a filling bar. MainScaffold shows it over the other screens too. */
@Composable
fun UploadBanner(upload: DropUpload, modifier: Modifier = Modifier) {
    val appear = remember { Animatable(0f) }
    val fill = remember(upload) { Animatable(0.06f) }
    LaunchedEffect(Unit) { appear.animateTo(1f, tween(350, easing = EaseOutExpo)) }
    LaunchedEffect(upload) { fill.animateTo(1f, tween(1_250, easing = CubicBezierEasing(0.22f, 0.8f, 0.24f, 1f))) }
    Row(
        modifier
            .widthIn(max = 448.dp)
            .fillMaxWidth()
            .padding(start = 12.dp, end = 12.dp, top = 16.dp)
            .graphicsLayer {
                alpha = appear.value
                translationY = (1f - appear.value) * -6.4.dp.toPx()
            }
            .shadow(16.dp, RoundedCornerShape(16.dp))
            .background(DropsPalette.Ink, RoundedCornerShape(16.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            Modifier
                .size(44.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(DropsPalette.Paper.copy(alpha = 0.1f)),
        ) {
            upload.preview?.let { AsyncImage(model = it, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()) }
        }
        Column(Modifier.weight(1f)) {
            Text(
                upload.label,
                color = DropsPalette.Paper,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Box(
                Modifier
                    .padding(top = 6.dp)
                    .fillMaxWidth()
                    .height(4.dp)
                    .clip(CircleShape)
                    .background(DropsPalette.Paper.copy(alpha = 0.2f)),
            ) {
                Box(
                    Modifier
                        .fillMaxHeight()
                        .fillMaxWidth()
                        .graphicsLayer {
                            scaleX = fill.value
                            transformOrigin = TransformOrigin(0f, 0.5f)
                        }
                        .background(DropsPalette.Blue, CircleShape),
                )
            }
        }
    }
}

/** Lucide outlines Material has no match for (same 24-unit, 2-unit-stroke build as LokipsIcons). */
internal object DropsIcons {
    val PartyPopper: ImageVector by lazy {
        stroked(
            "PartyPopper",
            "M5.8 11.3 2 22l10.7-3.79", "M4 3h.01", "M22 8h.01", "M15 2h.01", "M22 20h.01",
            "m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10",
            "m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17",
            "m11 2 .33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7",
            "M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z",
        )
    }
    val AtSign: ImageVector by lazy {
        stroked("AtSign", "M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0", "M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8")
    }
    val Music: ImageVector by lazy {
        stroked("Music", "M9 18V5l12-2v13", "M3 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0", "M15 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0")
    }
    val AlignLeft: ImageVector by lazy { stroked("AlignLeft", "M15 12H3", "M17 18H3", "M21 6H3") }
    val AlignCenter: ImageVector by lazy { stroked("AlignCenter", "M17 12H7", "M19 18H5", "M21 6H3") }
    val AlignRight: ImageVector by lazy { stroked("AlignRight", "M21 12H9", "M21 18H7", "M21 6H3") }
}
