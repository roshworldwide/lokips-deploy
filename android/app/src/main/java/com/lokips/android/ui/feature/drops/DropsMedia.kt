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
import android.widget.VideoView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import coil3.compose.AsyncImage
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Photo or video, from the picked item's MIME type. */
internal fun mediaKind(context: Context, uri: Uri): DropMediaKind =
    if (context.contentResolver.getType(uri)?.startsWith("video/") == true) DropMediaKind.VIDEO else DropMediaKind.PHOTO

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

internal fun formatBytes(bytes: Long): String =
    String.format(Locale.US, "%.1f MB", bytes / (1024.0 * 1024.0))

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

/** Circle photo with the blue (unseen) or silver (seen) ring. */
@Composable
internal fun RingImage(image: Uri?, unseen: Boolean, size: Dp, modifier: Modifier = Modifier) {
    Box(
        modifier
            .size(size)
            .border(2.5.dp, if (unseen) DropsPalette.Blue else DropsPalette.Silver, CircleShape)
            .padding(4.dp)
            .clip(CircleShape)
            .background(Color(0x1F8A94A3)),
    ) {
        if (image != null) {
            AsyncImage(
                model = image,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

/**
 * Plays one drop video with no controls. Starts at [startMs]. Wrap it in key(segment.id)
 * so each drop gets its own player.
 */
@Composable
internal fun SegmentVideo(
    uri: Uri,
    startMs: Int,
    playing: Boolean,
    onReady: (VideoView) -> Unit,
    onEnded: () -> Unit,
    modifier: Modifier = Modifier,
    loop: Boolean = false,
) {
    val ready by rememberUpdatedState(onReady)
    val ended by rememberUpdatedState(onEnded)
    AndroidView(
        modifier = modifier,
        factory = { context ->
            VideoView(context).apply {
                setOnPreparedListener { player -> player.isLooping = loop }
                setOnCompletionListener {
                    tag = ENDED
                    ended()
                }
                // A video that can't play is skipped, instead of the system "Can't play this video" dialog.
                setOnErrorListener { _, _, _ ->
                    tag = ENDED
                    ended()
                    true
                }
                setVideoURI(uri)
                if (startMs > 0) seekTo(startMs)
                // Hand the view over after layout, not during composition.
                post { ready(this) }
            }
        },
        update = { view ->
            if (playing) {
                // A finished video must not restart when the screen recomposes.
                if (view.tag != ENDED && !view.isPlaying) view.start()
            } else if (view.isPlaying) {
                view.pause()
            }
        },
        onRelease = { view -> view.stopPlayback() },
    )
}

private const val ENDED = "lokips.drops.ended"
