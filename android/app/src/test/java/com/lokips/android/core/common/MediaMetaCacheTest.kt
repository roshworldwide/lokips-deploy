package com.lokips.android.core.common

import com.lokips.android.data.model.MediaMeta
import com.lokips.android.data.model.UploadResponse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

/**
 * The upload → post handoff for media spec §2. Parity with the web app's
 * `src/lib/mediaMeasure.test.ts` and iOS `MediaMetaCache.swift`.
 *
 * A bug here is silent: the post is created successfully, just with no
 * dimensions, and the only symptom is cards that jump on load — exactly the
 * thing §2 set out to fix. So the alignment and eviction rules are pinned.
 */
class MediaMetaCacheTest {

    @Before
    fun reset() = MediaMetaCache.clear()

    @Test
    fun `aligns entries index-for-index with the media list`() {
        MediaMetaCache.remember("https://cdn/a.jpg", MediaMeta(1920, 1080))
        MediaMetaCache.remember("https://cdn/b.mp4", MediaMeta(1080, 1920, 12.5))

        assertEquals(
            listOf(MediaMeta(1920, 1080), MediaMeta(1080, 1920, 12.5)),
            MediaMetaCache.metaFor(listOf("https://cdn/a.jpg", "https://cdn/b.mp4")),
        )
    }

    /**
     * The server trims to media.length and treats null as "unknown", so a gap in
     * the middle must stay a gap rather than shifting later entries up a slot.
     */
    @Test
    fun `holds a null placeholder for unmeasured media`() {
        MediaMetaCache.remember("https://cdn/known.jpg", MediaMeta(800, 600))
        assertEquals(
            listOf(null, MediaMeta(800, 600)),
            MediaMetaCache.metaFor(listOf("https://cdn/unknown.jpg", "https://cdn/known.jpg")),
        )
    }

    // Null rather than a list of nulls keeps the key off the payload, so an
    // unmeasured post encodes exactly what it did before §2 existed.
    @Test
    fun `returns null when nothing is known`() {
        assertNull(MediaMetaCache.metaFor(listOf("https://cdn/never-seen.jpg")))
        assertNull(MediaMetaCache.metaFor(emptyList()))
    }

    @Test
    fun `ignores an upload response with no dimensions`() {
        MediaMetaCache.remember(UploadResponse(url = "https://cdn/none.jpg"))
        assertNull(MediaMetaCache.metaFor(listOf("https://cdn/none.jpg")))
    }

    @Test
    fun `records an upload response that carries dimensions`() {
        MediaMetaCache.remember(
            UploadResponse(url = "https://cdn/ok.mp4", width = 1080, height = 1920, duration = 9.0),
        )
        assertEquals(
            listOf(MediaMeta(1080, 1920, 9.0)),
            MediaMetaCache.metaFor(listOf("https://cdn/ok.mp4")),
        )
    }

    @Test
    fun `lets a re-upload of the same url overwrite the old measurement`() {
        MediaMetaCache.remember("https://cdn/same.jpg", MediaMeta(100, 100))
        MediaMetaCache.remember("https://cdn/same.jpg", MediaMeta(200, 400))
        assertEquals(listOf(MediaMeta(200, 400)), MediaMetaCache.metaFor(listOf("https://cdn/same.jpg")))
    }

    /**
     * Bounded so a long session of uploads cannot grow without limit. Eviction
     * is oldest-first, so the most recent uploads — the ones about to be posted
     * — are the ones that survive.
     */
    @Test
    fun `evicts the oldest entries past its cap`() {
        repeat(140) { i -> MediaMetaCache.remember("https://cdn/bulk-$i.jpg", MediaMeta(i + 1, 10)) }
        assertNull(MediaMetaCache.metaFor(listOf("https://cdn/bulk-0.jpg")))
        assertEquals(
            listOf(MediaMeta(140, 10)),
            MediaMetaCache.metaFor(listOf("https://cdn/bulk-139.jpg")),
        )
    }
}
