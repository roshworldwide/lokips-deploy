package com.lokips.android.core.common

import com.lokips.android.data.model.MediaMeta
import com.lokips.android.data.model.UploadResponse

/**
 * Remembers what an upload turned out to be, keyed by the URL it returned, so
 * post creation can attach dimensions without every composer threading them
 * through its own state.
 *
 * Media spec §2: "On upload store width, height, and for video also duration."
 *
 * The alternative — carrying a parallel list through ComposePostScreen, the
 * reply composers and the media picker — touches several screens to move a
 * value already uniquely identified by the URL the upload just handed back.
 * Keying on that URL means the repository can look it up at the moment it
 * builds the payload, and a composer that knows nothing about dimensions still
 * posts them correctly.
 *
 * Bounded, because a long session of uploads should not grow without limit. A
 * miss is harmless: the post simply carries no dimensions, exactly as before.
 *
 * Port of iOS `MediaMetaCache.swift`; keep the two in step.
 */
object MediaMetaCache {
    private const val LIMIT = 100

    // accessOrder = false: insertion order, so eviction is oldest-first. The
    // uploads about to be posted are the most recent, so they are the ones that
    // survive. Synchronised because uploads can land off the main thread.
    private val store = object : LinkedHashMap<String, MediaMeta>(16, 0.75f, false) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, MediaMeta>) =
            size > LIMIT
    }

    /** Record what an upload turned out to be. */
    @Synchronized
    fun remember(url: String, meta: MediaMeta) {
        if (url.isEmpty()) return
        // Remove first so a re-upload of the same URL counts as newly inserted
        // rather than keeping its original (older) eviction position.
        store.remove(url)
        store[url] = meta
    }

    /** Convenience for the upload path: stores only when a usable pair arrived. */
    @Synchronized
    fun remember(response: UploadResponse) {
        val w = response.width ?: return
        val h = response.height ?: return
        if (w <= 0 || h <= 0) return
        remember(response.url, MediaMeta(width = w, height = h, duration = response.duration))
    }

    /**
     * The `mediaMeta` list for a post's media, aligned index-for-index, or null
     * when nothing is known about any of it.
     *
     * Null rather than a list of nulls keeps the key off the payload entirely in
     * the common case, so a post with no measured media encodes exactly what it
     * did before this existed.
     */
    @Synchronized
    fun metaFor(urls: List<String>): List<MediaMeta?>? {
        if (urls.isEmpty()) return null
        val out = urls.map { store[it] }
        return if (out.any { it != null }) out else null
    }

    /** Test seam — the cache is process-wide and otherwise never cleared. */
    @Synchronized
    fun clear() = store.clear()
}
