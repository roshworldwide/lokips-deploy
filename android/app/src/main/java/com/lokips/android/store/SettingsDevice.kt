package com.lokips.android.store

import android.content.Context
import android.content.SharedPreferences
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.provider.Settings
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import coil3.SingletonImageLoader
import coil3.annotation.ExperimentalCoilApi
import coil3.intercept.Interceptor
import coil3.request.ImageResult
import coil3.size.Dimension
import coil3.size.Size
import androidx.media3.common.C
import androidx.media3.common.Player
import java.io.File

/**
 * The settings that belong to this phone, not the account (handoff item 1, B3, B8):
 * `media.autoplay`, `media.data_saver`, `media.upload_quality` and
 * `a11y.reduce_motion`, plus a mirror of the account's `a11y.captions` so a
 * player can read it without Settings having been opened.
 *
 * A plain object over SharedPreferences, because the readers are players, an
 * image loader and an upload helper that Hilt does not reach. A write bumps a
 * Compose state, so a composable that read a value recomposes when it changes.
 */
object DeviceSettings {
    private const val PREFS = "lokips_settings_device"
    private const val CAPTIONS = "mirror.a11y.captions"

    private var tick by mutableStateOf(0)

    @Volatile
    private var cached: SharedPreferences? = null

    private fun prefs(context: Context): SharedPreferences =
        cached ?: context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).also { cached = it }

    /** Reading this inside a composable subscribes it to later writes. */
    private fun observe(): Int = tick

    fun string(context: Context, key: String, default: String): String {
        observe()
        return prefs(context).getString(key, null) ?: default
    }

    fun bool(context: Context, key: String, default: Boolean): Boolean {
        observe()
        val p = prefs(context)
        return if (p.contains(key)) p.getBoolean(key, default) else default
    }

    fun putString(context: Context, key: String, value: String) {
        prefs(context).edit().putString(key, value).apply()
        tick++
    }

    fun putBool(context: Context, key: String, value: Boolean) {
        prefs(context).edit().putBoolean(key, value).apply()
        tick++
    }

    // ── Readers (B8) ────────────────────────────────────────────────────────

    /** "always" | "wifi" | "never". */
    fun autoplay(context: Context): String = string(context, "media.autoplay", "always")

    fun dataSaver(context: Context): Boolean = bool(context, "media.data_saver", false)

    /** The account's `a11y.captions`, as last seen from the server. On until told otherwise. */
    fun captions(context: Context): Boolean = bool(context, CAPTIONS, true)

    fun mirrorCaptions(context: Context, on: Boolean) {
        val p = prefs(context)
        if (!p.contains(CAPTIONS) || p.getBoolean(CAPTIONS, true) != on) putBool(context, CAPTIONS, on)
    }

    /**
     * Whether a video may start by itself: never → no; Wi-Fi only → only on Wi-Fi;
     * always → yes, except that Data saver holds it back on mobile data (B8).
     */
    fun autoplayAllowed(context: Context): Boolean {
        if (dataSaver(context) && onMobileData(context)) return false
        return when (autoplay(context)) {
            "never" -> false
            "wifi" -> onWifi(context)
            else -> true
        }
    }

    /** "On" in Settings, or the phone's own "remove animations" (animator scale 0). */
    fun reduceMotion(context: Context): Boolean =
        string(context, "a11y.reduce_motion", "system") == "on" || systemAnimationsOff(context)

    private fun systemAnimationsOff(context: Context): Boolean = runCatching {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }.getOrDefault(false)

    /** Photos upload at up to 4096 px and JPEG 90 on Wi-Fi when "High on Wi-Fi" is chosen; else 2048 px and 85. */
    private fun highQuality(context: Context): Boolean =
        string(context, "media.upload_quality", "standard") == "high" && onWifi(context)

    fun uploadMaxEdge(context: Context): Int = if (highQuality(context)) 4096 else 2048

    fun uploadJpegQuality(context: Context): Int = if (highQuality(context)) 90 else 85

    // ── Network ─────────────────────────────────────────────────────────────

    private fun transports(context: Context): NetworkCapabilities? = runCatching {
        val cm = context.getSystemService(ConnectivityManager::class.java) ?: return@runCatching null
        cm.getNetworkCapabilities(cm.activeNetwork ?: return@runCatching null)
    }.getOrNull()

    fun onWifi(context: Context): Boolean = transports(context)?.let {
        it.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || it.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
    } == true

    fun onMobileData(context: Context): Boolean =
        transports(context)?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true
}

/** Shows or hides a video's caption track to match `a11y.captions` (B8). Call before the media item is set. */
fun Player.applyCaptionSetting(context: Context) {
    trackSelectionParameters = trackSelectionParameters.buildUpon()
        .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, !DeviceSettings.captions(context))
        .build()
}

/**
 * Data saver for images (B8): on mobile data, with Data saver on, every image is
 * decoded and cached at half the size it was asked for. The server has no
 * smaller variants to point at (no `srcset` in the media contract), so the saving
 * is in the decode and the memory cache, not the bytes on the wire.
 */
class DataSaverInterceptor(private val context: Context) : Interceptor {
    override suspend fun intercept(chain: Interceptor.Chain): ImageResult {
        if (!DeviceSettings.dataSaver(context) || !DeviceSettings.onMobileData(context)) return chain.proceed()
        val w = chain.size.width
        val h = chain.size.height
        if (w !is Dimension.Pixels || h !is Dimension.Pixels) return chain.proceed()
        val half = Size(Dimension.Pixels((w.px / 2).coerceAtLeast(1)), Dimension.Pixels((h.px / 2).coerceAtLeast(1)))
        return chain.withSize(half).proceed()
    }
}

/**
 * What Lokips keeps on this phone and how to clear it (A6.13). Only caches: the
 * login, preferences, drafts and the database are not under `cacheDir`, and the
 * voice notes and photos waiting to be sent (`voice-out`, `drops-camera`) are
 * measured but never deleted.
 */
@OptIn(ExperimentalCoilApi::class)
object DeviceStorage {
    class Sizes(val images: Long, val files: Long, val other: Long) {
        val total: Long get() = images + files + other
    }

    private const val CLIP_FRAMES = "clip_frames"
    private const val MESSAGE_FILES = "message-files"
    private const val VOICE_OUT = "voice-out"

    fun sizes(context: Context): Sizes {
        val cache = context.cacheDir
        val coil = SingletonImageLoader.get(context).diskCache?.size ?: 0L
        val images = coil + dirSize(File(cache, CLIP_FRAMES))
        val files = dirSize(File(cache, MESSAGE_FILES)) + dirSize(File(cache, VOICE_OUT))
        val other = (dirSize(cache) - images - files).coerceAtLeast(0L)
        return Sizes(images, files, other)
    }

    /** Downloaded images, video frames and received files. Never the login, drafts, settings or unsent messages. */
    fun clear(context: Context) {
        val loader = SingletonImageLoader.get(context)
        loader.memoryCache?.clear()
        loader.diskCache?.clear()
        File(context.cacheDir, CLIP_FRAMES).deleteRecursively()
        File(context.cacheDir, MESSAGE_FILES).deleteRecursively()
    }

    private fun dirSize(dir: File): Long =
        if (!dir.exists()) 0L else dir.walkTopDown().filter { it.isFile }.sumOf { it.length() }

    /** "312 MB", "4.1 MB", "0 KB" — the way the Version-style rows read. */
    fun format(bytes: Long): String = when {
        bytes >= 100L * 1024 * 1024 -> "${bytes / (1024 * 1024)} MB"
        bytes >= 1024L * 1024 -> "%.1f MB".format(bytes / (1024.0 * 1024.0))
        else -> "${bytes / 1024} KB"
    }
}
