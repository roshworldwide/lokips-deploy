package com.lokips.android.core.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Parity contract with the web app's `src/lib/mediaAspect.ts` and iOS's
 * `MediaAspect.swift`. These three decide what shape a given upload is, so if
 * the thresholds drift the same file renders differently per client. The cases
 * here deliberately mirror `src/lib/mediaAspect.test.ts` case for case.
 */
class MediaAspectTest {

    @Test
    fun `classifies the three shapes the spec names`() {
        assertEquals(MediaAspect.Shape.VERTICAL, MediaAspect.classify(1080f / 1920f))
        assertEquals(MediaAspect.Shape.SQUARE, MediaAspect.classify(1f))
        assertEquals(MediaAspect.Shape.HORIZONTAL, MediaAspect.classify(1920f / 1080f))
    }

    /**
     * The boundaries belong to the outer buckets: 0.7 is vertical and 1.2 is
     * horizontal. Getting these backwards is what puts a file in a different
     * bucket on one client than another.
     */
    @Test
    fun `treats the boundaries as belonging to the outer buckets`() {
        assertEquals(MediaAspect.Shape.VERTICAL, MediaAspect.classify(MediaAspect.VERTICAL_MAX))
        assertEquals(MediaAspect.Shape.HORIZONTAL, MediaAspect.classify(MediaAspect.HORIZONTAL_MIN))
        assertEquals(MediaAspect.Shape.SQUARE, MediaAspect.classify(MediaAspect.VERTICAL_MAX + 0.001f))
        assertEquals(MediaAspect.Shape.SQUARE, MediaAspect.classify(MediaAspect.HORIZONTAL_MIN - 0.001f))
    }

    @Test
    fun `falls back to square for nonsense rather than throwing`() {
        assertEquals(MediaAspect.Shape.SQUARE, MediaAspect.classify(0f))
        assertEquals(MediaAspect.Shape.SQUARE, MediaAspect.classify(-2f))
        assertEquals(MediaAspect.Shape.SQUARE, MediaAspect.classify(Float.NaN))
        assertEquals(MediaAspect.Shape.SQUARE, MediaAspect.classify(Float.POSITIVE_INFINITY))
    }

    @Test
    fun `classifySize returns null while dimensions are unknown`() {
        assertNull(MediaAspect.classifySize(0, 0))
        assertNull(MediaAspect.classifySize(1920, 0))
        assertNull(MediaAspect.classifySize(-1920, 1080))
    }

    /**
     * Anamorphic video stores non-square pixels, so the stored width alone
     * gives the wrong display shape. 720x576 is stored as taller-than-16:9 but
     * displays as widescreen once the 1.42 pixel ratio is applied.
     */
    @Test
    fun `classifySize honours the pixel aspect ratio`() {
        assertEquals(MediaAspect.Shape.HORIZONTAL, MediaAspect.classifySize(720, 576, 1.42f))
        // A nonsense ratio is ignored rather than poisoning the measurement.
        assertEquals(MediaAspect.Shape.HORIZONTAL, MediaAspect.classifySize(1920, 1080, 0f))
        assertEquals(MediaAspect.Shape.HORIZONTAL, MediaAspect.classifySize(1920, 1080, Float.NaN))
    }

    /** The whole point of the spec: filling is reachable in exactly one case. */
    @Test
    fun `only fills a vertical file in a vertical frame`() {
        assertTrue(MediaAspect.shouldFill(MediaAspect.Shape.VERTICAL, MediaAspect.Frame.VERTICAL))
    }

    @Test
    fun `fits a horizontal file in the vertical player`() {
        // The bug the spec calls out by name — a 16:9 clip zoomed to fill the
        // 9:16 reels frame cuts the subject's forehead off.
        assertFalse(MediaAspect.shouldFill(MediaAspect.Shape.HORIZONTAL, MediaAspect.Frame.VERTICAL))
    }

    @Test
    fun `fits everything in a natural frame`() {
        for (shape in MediaAspect.Shape.entries) {
            assertFalse(MediaAspect.shouldFill(shape, MediaAspect.Frame.NATURAL))
        }
    }

    @Test
    fun `fits while the shape is still unknown`() {
        assertFalse(MediaAspect.shouldFill(null, MediaAspect.Frame.VERTICAL))
        assertFalse(MediaAspect.shouldFill(null, MediaAspect.Frame.NATURAL))
    }

    @Test
    fun `feedCardAspect uses the file ratio when it is within the clamp`() {
        assertEquals(1920f / 1080f, MediaAspect.feedCardAspect(1920, 1080)!!, 0.0001f)
        assertEquals(1f, MediaAspect.feedCardAspect(1000, 1000)!!, 0.0001f)
    }

    /**
     * A 9:16 phone video sits exactly on the lower clamp, so the common case is
     * unaffected by clamping at all.
     */
    @Test
    fun `feedCardAspect leaves 9-16 and 16-9 untouched`() {
        assertEquals(MediaAspect.FEED_CARD_MIN, MediaAspect.feedCardAspect(9, 16)!!, 0.0001f)
        assertEquals(MediaAspect.FEED_CARD_MAX, MediaAspect.feedCardAspect(16, 9)!!, 0.0001f)
    }

    @Test
    fun `feedCardAspect clamps the extreme long tail`() {
        // A 1:4 screenshot would otherwise be a card four screens tall.
        assertEquals(MediaAspect.FEED_CARD_MIN, MediaAspect.feedCardAspect(500, 2000)!!, 0.0001f)
        // A panorama would otherwise be a sliver.
        assertEquals(MediaAspect.FEED_CARD_MAX, MediaAspect.feedCardAspect(4000, 500)!!, 0.0001f)
    }

    @Test
    fun `feedCardAspect returns null while dimensions are unknown`() {
        assertNull(MediaAspect.feedCardAspect(0, 0))
        assertNull(MediaAspect.feedCardAspect(1920, -1))
    }
}
