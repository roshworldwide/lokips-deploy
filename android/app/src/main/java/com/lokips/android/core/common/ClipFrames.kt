package com.lokips.android.core.common

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.os.Build
import android.util.LruCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest

/**
 * First frames of clips, for the Search clip grids. There is no poster on the
 * server, so the frame is pulled out of the video itself.
 *
 * [MediaMetadataRetriever] is pointed at the URL rather than going through the
 * image loader: it reads only the header and the first keyframe over ranged
 * requests, where Coil's video decoder downloads the whole file (up to 25 MB)
 * before decoding — for a 21-tile grid that is the difference between a few
 * hundred KB and hundreds of MB.
 *
 * Each frame is scaled to tile size and kept twice: in memory for the session,
 * and as a small JPEG in the cache dir so the next visit paints instantly.
 * Three extractions at a time; a URL that failed isn't retried this session.
 */
object ClipFrames {
    private const val MAX_W = 360
    private const val MAX_H = 640
    private const val DISK_DIR = "clip_frames"
    private const val DISK_MAX_FILES = 400

    // A tile-sized frame is ~0.9 MB; an eighth of the heap (≤48 MB) keeps a
    // couple of grids' worth in memory, the disk copies cover the rest.
    private val memory = object : LruCache<String, Bitmap>(
        (Runtime.getRuntime().maxMemory() / 8).coerceAtMost(48L * 1024 * 1024).toInt(),
    ) {
        override fun sizeOf(key: String, value: Bitmap) = value.byteCount
    }
    private val failed = java.util.Collections.synchronizedSet(HashSet<String>())
    private val permits = Semaphore(3)

    /** Already in memory — safe to call during composition. */
    fun cached(url: String): Bitmap? = memory.get(url)

    /** Seed a frame (screenshot tests; anything that already has one). */
    fun put(url: String, frame: Bitmap) {
        memory.put(url, frame)
    }

    /** The clip's first frame, or null if it can't be read (not a video, unreachable, …). */
    suspend fun load(context: Context, url: String): Bitmap? {
        memory.get(url)?.let { return it }
        if (url.isBlank() || url.startsWith("data:") || url in failed) return null
        return withContext(Dispatchers.IO) {
            permits.withPermit {
                memory.get(url)?.let { return@withPermit it }
                val file = diskFile(context, url)
                val frame = readDisk(file) ?: extract(context, url)?.also { writeDisk(file, it) }
                if (frame == null) failed += url else memory.put(url, frame)
                frame
            }
        }
    }

    private fun extract(context: Context, url: String): Bitmap? {
        val retriever = MediaMetadataRetriever()
        return try {
            if (url.startsWith("http://") || url.startsWith("https://")) {
                retriever.setDataSource(url, HashMap())
            } else {
                retriever.setDataSource(context, android.net.Uri.parse(url))
            }
            if (Build.VERSION.SDK_INT >= 27) {
                retriever.getScaledFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, MAX_W, MAX_H)
            } else {
                retriever.getFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)?.let(::scaleDown)
            }
        } catch (_: Exception) {
            null
        } finally {
            runCatching { retriever.release() }
        }
    }

    private fun scaleDown(src: Bitmap): Bitmap {
        val scale = minOf(MAX_W.toFloat() / src.width, MAX_H.toFloat() / src.height, 1f)
        if (scale >= 1f) return src
        return Bitmap.createScaledBitmap(src, (src.width * scale).toInt().coerceAtLeast(1), (src.height * scale).toInt().coerceAtLeast(1), true)
    }

    private fun diskFile(context: Context, url: String): File {
        val digest = MessageDigest.getInstance("SHA-1").digest(url.toByteArray())
        val name = digest.joinToString("") { "%02x".format(it) }
        return File(File(context.cacheDir, DISK_DIR), "$name.jpg")
    }

    private fun readDisk(file: File): Bitmap? =
        if (file.exists()) runCatching { BitmapFactory.decodeFile(file.path) }.getOrNull() else null

    private fun writeDisk(file: File, frame: Bitmap) {
        runCatching {
            val dir = file.parentFile ?: return
            dir.mkdirs()
            file.outputStream().use { frame.compress(Bitmap.CompressFormat.JPEG, 80, it) }
            // Keep the folder bounded: drop the oldest frames once it grows.
            val files = dir.listFiles() ?: return
            if (files.size > DISK_MAX_FILES) {
                files.sortedBy { it.lastModified() }.take(files.size - DISK_MAX_FILES / 2).forEach { it.delete() }
            }
        }
    }
}
