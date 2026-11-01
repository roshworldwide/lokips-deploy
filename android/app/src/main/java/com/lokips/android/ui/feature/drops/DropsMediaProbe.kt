package com.lokips.android.ui.feature.drops

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * What the device works out about a drop before it goes up. The server cannot decode
 * media, so the dominant colour and a video's poster are measured here and sent as
 * multipart text parts of `POST /drops`, before the file.
 *
 * Every field is best effort: a picture or frame that cannot be read leaves the field
 * null, the part is left out, and the drop still posts.
 */
internal class DropMediaProbe(
    /** `#RRGGBB`, the mean of the picture shrunk to about 32 px. Photos and videos. */
    val colorHex: String? = null,
    /**
     * A video's first frame as a base64 (NO_WRAP) JPEG, about [POSTER_WIDTH] px wide,
     * at most [POSTER_MAX_BYTES] before encoding. Null for a photo.
     */
    val posterBase64: String? = null,
)

/** Shrink target for the colour: the long side lands between 32 and 63 px. */
private const val COLOR_PX = 32

/** The backend's contract (migration 067): a poster is about 360 px wide, JPEG quality 70, at most 300 KB. */
internal const val POSTER_WIDTH = 360
private const val POSTER_QUALITY = 70
internal const val POSTER_MAX_BYTES = 300 * 1024

/** Runs off the main thread. Never throws. */
internal suspend fun probeDropMedia(context: Context, uri: Uri, kind: DropMediaKind): DropMediaProbe =
    withContext(Dispatchers.IO) {
        try {
            if (kind == DropMediaKind.PHOTO) photoProbe(context, uri) else videoProbe(context, uri)
        } catch (e: Exception) {
            DropMediaProbe()
        } catch (e: OutOfMemoryError) {
            DropMediaProbe()
        }
    }

private fun photoProbe(context: Context, uri: Uri): DropMediaProbe {
    val resolver = context.contentResolver
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return DropMediaProbe()
    val options = BitmapFactory.Options().apply { inSampleSize = sampleFor(max(bounds.outWidth, bounds.outHeight)) }
    val small = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) } ?: return DropMediaProbe()
    val hex = small.averageHex()
    small.recycle()
    return DropMediaProbe(colorHex = hex)
}

private fun videoProbe(context: Context, uri: Uri): DropMediaProbe {
    val retriever = MediaMetadataRetriever()
    try {
        retriever.setDataSource(context, uri)
        val frame = retriever.getFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC) ?: return DropMediaProbe()
        val (tinyW, tinyH) = fitLongSide(frame.width, frame.height, COLOR_PX)
        val hex = Bitmap.createScaledBitmap(frame, tinyW, tinyH, true).averageHex()
        val (posterW, posterH) = fitWidth(frame.width, frame.height, POSTER_WIDTH)
        val poster = if (posterW == frame.width) frame else Bitmap.createScaledBitmap(frame, posterW, posterH, true)
        val jpeg = ByteArrayOutputStream().use { out ->
            poster.compress(Bitmap.CompressFormat.JPEG, POSTER_QUALITY, out)
            out.toByteArray()
        }
        // Over the cap is a frame of pure noise at 360 px; no poster beats a refused upload.
        val encoded = if (jpeg.size <= POSTER_MAX_BYTES) Base64.encodeToString(jpeg, Base64.NO_WRAP) else null
        return DropMediaProbe(colorHex = hex, posterBase64 = encoded)
    } finally {
        retriever.release()
    }
}

private fun Bitmap.averageHex(): String? {
    val pixels = IntArray(width * height)
    getPixels(pixels, 0, width, 0, 0, width, height)
    return averageColorHex(pixels)
}

/** Largest power of two that still leaves the long side at [target] px or more (BitmapFactory's `inSampleSize`). */
internal fun sampleFor(longSide: Int, target: Int = COLOR_PX): Int {
    var sample = 1
    while (longSide / (sample * 2) >= target) sample *= 2
    return sample
}

/** [width] x [height] shrunk so the long side is at most [maxSide]; never enlarged. */
internal fun fitLongSide(width: Int, height: Int, maxSide: Int): Pair<Int, Int> {
    val longest = max(width, height)
    if (longest <= maxSide) return width to height
    val k = maxSide.toDouble() / longest
    return max(1, (width * k).roundToInt()) to max(1, (height * k).roundToInt())
}

/** [width] x [height] shrunk so the width is at most [maxWidth]; never enlarged. */
internal fun fitWidth(width: Int, height: Int, maxWidth: Int): Pair<Int, Int> {
    if (width <= maxWidth) return width to height
    val k = maxWidth.toDouble() / width
    return maxWidth to max(1, (height * k).roundToInt())
}

/** The mean red, green and blue of [pixels] (ARGB ints) as `#RRGGBB`; null when there are none. */
internal fun averageColorHex(pixels: IntArray): String? {
    if (pixels.isEmpty()) return null
    var r = 0L
    var g = 0L
    var b = 0L
    for (p in pixels) {
        r += (p shr 16) and 0xFF
        g += (p shr 8) and 0xFF
        b += p and 0xFF
    }
    val n = pixels.size
    return String.format(Locale.US, "#%02X%02X%02X", r / n, g / n, b / n)
}

/** `#RRGGBB` as an opaque ARGB int; null for anything else, so a missing or odd `color` from the server is just ignored. */
internal fun parseDropColor(hex: String?): Int? {
    if (hex == null || hex.length != 7 || hex[0] != '#') return null
    val digits = hex.substring(1)
    if (!digits.all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }) return null
    return 0xFF000000.toInt() or digits.toInt(16)
}
