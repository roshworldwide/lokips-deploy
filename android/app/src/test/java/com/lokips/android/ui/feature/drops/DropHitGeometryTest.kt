package com.lokips.android.ui.feature.drops

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.unit.IntSize
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI

/**
 * Item 3, A2.5. Two coordinate conventions meet in `hitsRotatedBox`: a sticker
 * is **percent + degrees**, a mention and a reshare are **0..1 + radians**. Get
 * a conversion backwards and taps land in the wrong place — which looks like a
 * dead sticker, not a maths bug. These pin both.
 */
class DropHitGeometryTest {

    private val w = 1080f
    private val h = 1920f

    // ── The shared box ───────────────────────────────────────────────────────

    @Test
    fun `an unrotated box hits inside and misses outside`() {
        fun at(x: Float, y: Float) =
            hitsRotatedBox(Offset(x, y), cx = 500f, cy = 500f, halfW = 100f, halfH = 50f, radians = 0f, slop = 0f)
        assertTrue(at(500f, 500f))
        assertTrue(at(599f, 549f))
        assertFalse(at(601f, 500f))
        assertFalse(at(500f, 551f))
    }

    @Test
    fun `a quarter turn swaps the box's axes`() {
        val quarter = (PI / 2).toFloat()
        fun at(x: Float, y: Float) =
            hitsRotatedBox(Offset(x, y), cx = 0f, cy = 0f, halfW = 100f, halfH = 10f, radians = quarter, slop = 0f)
        // Wide before the turn, tall after it.
        assertTrue(at(0f, 90f))
        assertFalse(at(90f, 0f))
    }

    @Test
    fun `slop widens the box`() {
        fun at(x: Float, slop: Float) =
            hitsRotatedBox(Offset(x, 0f), cx = 0f, cy = 0f, halfW = 10f, halfH = 10f, radians = 0f, slop = slop)
        assertFalse(at(18f, 0f))
        assertTrue(at(18f, 8f))
    }

    // ── Mentions: 0..1 and radians ───────────────────────────────────────────

    private fun mention(x: Float, y: Float, scale: Float = 1f, rotation: Float = 0f) =
        DropMention(userId = "u", handle = "riya", x = x, y = y, scale = scale, rotation = rotation)

    @Test
    fun `a mention's x and y are fractions of the frame, not percentages`() {
        // 0.5 is the centre. Read as a percentage it would be 0.5 % — the top-left
        // corner — and every tap would miss, which is the mistake this guards.
        val m = mention(0.5f, 0.5f)
        assertTrue(m.hit(Offset(w / 2f, h / 2f), halfW = 60f, halfH = 20f, stageW = w, stageH = h, slop = 0f))
        assertFalse(m.hit(Offset(5f, 10f), halfW = 60f, halfH = 20f, stageW = w, stageH = h, slop = 0f))
    }

    @Test
    fun `a mention off-centre maps to its own part of the frame`() {
        val m = mention(0.42f, 0.63f)
        assertTrue(m.hit(Offset(0.42f * w, 0.63f * h), halfW = 50f, halfH = 20f, stageW = w, stageH = h, slop = 0f))
        assertFalse(m.hit(Offset(0.42f * w, 0.30f * h), halfW = 50f, halfH = 20f, stageW = w, stageH = h, slop = 0f))
    }

    @Test
    fun `a mention's scale grows its target`() {
        val small = mention(0.5f, 0.5f, scale = 1f)
        val big = mention(0.5f, 0.5f, scale = 2f)
        val p = Offset(w / 2f + 90f, h / 2f)
        assertFalse(small.hit(p, halfW = 50f, halfH = 20f, stageW = w, stageH = h, slop = 0f))
        assertTrue(big.hit(p, halfW = 50f, halfH = 20f, stageW = w, stageH = h, slop = 0f))
    }

    @Test
    fun `a mention's rotation is radians`() {
        // A quarter turn is PI/2, not 90. Passing degrees here would be a turn of
        // ~5157 degrees and the box would land somewhere arbitrary.
        val m = mention(0.5f, 0.5f, rotation = (PI / 2).toFloat())
        val cx = w / 2f
        val cy = h / 2f
        // 60 wide / 20 tall becomes 20 wide / 60 tall.
        assertTrue(m.hit(Offset(cx, cy + 55f), halfW = 60f, halfH = 20f, stageW = w, stageH = h, slop = 0f))
        assertFalse(m.hit(Offset(cx + 55f, cy), halfW = 60f, halfH = 20f, stageW = w, stageH = h, slop = 0f))
    }

    // ── Reshare: a rect, already scaled ──────────────────────────────────────

    private fun reshare(rect: NormalizedRect, rotation: Float = 0f) =
        DropReshare(dropId = "d", authorId = "a", handle = "bapu", rect = rect, rotation = rotation)

    @Test
    fun `the default reshare card covers the middle 78 percent`() {
        // A2.4's starting frame: x 0.11, y 0.11, w 0.78, h 0.78.
        val r = reshare(NormalizedRect(0.11f, 0.11f, 0.78f, 0.78f))
        assertTrue(r.hit(Offset(w / 2f, h / 2f), stageW = w, stageH = h, slop = 0f))
        // Just inside the top-left corner, and just outside it.
        assertTrue(r.hit(Offset(0.12f * w, 0.12f * h), stageW = w, stageH = h, slop = 0f))
        assertFalse(r.hit(Offset(0.05f * w, 0.05f * h), stageW = w, stageH = h, slop = 0f))
    }

    @Test
    fun `a reshare rect is a frame, not a centre`() {
        // Centre is x + w/2. Treating `rect.x` as the centre would shift the
        // card half its width and the whole right edge would stop responding.
        val r = reshare(NormalizedRect(0.0f, 0.0f, 0.5f, 0.5f))
        assertTrue(r.hit(Offset(0.25f * w, 0.25f * h), stageW = w, stageH = h, slop = 0f))
        assertFalse(r.hit(Offset(0.60f * w, 0.25f * h), stageW = w, stageH = h, slop = 0f))
    }

    // ── Stickers keep their old behaviour ────────────────────────────────────

    @Test
    fun `a sticker's position is still a percentage`() {
        val s = MentionSticker(handle = "riya", name = "Riya", x = 50f, y = 50f)
        val size = IntSize(120, 40)
        assertTrue(s.hit(Offset(w / 2f, h / 2f), size, w, h, slop = 0f))
        assertFalse(s.hit(Offset(0.05f * w, 0.05f * h), size, w, h, slop = 0f))
    }

    @Test
    fun `a scaled sticker scales its slop, as it always did`() {
        // Parity with the pre-refactor test, which compared `local / scale`
        // against `half + slop`: at scale 2 the slop is worth 2x on screen.
        val s = MentionSticker(handle = "r", name = "R", x = 50f, y = 50f, scale = 2f)
        val size = IntSize(100, 100)
        val cx = w / 2f
        val cy = h / 2f
        // half*scale = 100, plus slop 10 * scale = 20 → 120.
        assertTrue(s.hit(Offset(cx + 119f, cy), size, w, h, slop = 10f))
        assertFalse(s.hit(Offset(cx + 121f, cy), size, w, h, slop = 10f))
    }
}
