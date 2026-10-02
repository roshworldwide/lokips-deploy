package com.lokips.android.core.common

/**
 * Media aspect classification — the "Fit, don't crop" rule.
 *
 * Product spec: "Lokips — Media format (video and image posts)", 1 Oct 2026.
 *
 * `aspect = width / height`. The reels player, the feed card and the image
 * viewer all *fit* the media unless the file is vertical **and** the frame it
 * sits in is already vertical. A horizontal file is never cropped to fill —
 * that is what was cutting the forehead off 16:9 talking-head clips inside the
 * 9:16 player.
 *
 * This is a deliberate port of `src/lib/mediaAspect.ts` (web) and
 * `ios/LokipsiOS/Utilities/MediaAspect.swift`. The three carry the same two
 * thresholds and must change together, or the same upload is shaped one way on
 * one client and another way on the next.
 *
 * Nothing here rejects media: the spec is explicit that a file is not refused
 * for having a "wrong" ratio, so every entry point returns `null` or a safe
 * default rather than throwing.
 */
object MediaAspect {
    /** `aspect <= 0.7` is treated as 9:16 vertical. */
    const val VERTICAL_MAX = 0.7f

    /** `aspect >= 1.2` is treated as 16:9 horizontal. */
    const val HORIZONTAL_MIN = 1.2f

    /**
     * How tall and how wide a feed card may get, whatever the file says.
     *
     * The spec wants the card to take "the file ratio", which is right for
     * anything a phone camera produces but not for the long tail — a 1:4
     * panorama screenshot would otherwise be a card several screens tall that
     * nobody can scroll past. Inside the clamp the ratio is exact.
     */
    const val FEED_CARD_MIN = 9f / 16f
    const val FEED_CARD_MAX = 16f / 9f

    enum class Shape { VERTICAL, SQUARE, HORIZONTAL }

    /**
     * The frame the media is being placed into.
     *
     * - [Frame.VERTICAL]: tall regardless of the file — the full-screen reels
     *   player. The only frame where filling is ever allowed.
     * - [Frame.NATURAL]: already sized to the media's own ratio (a feed card
     *   shaped by [feedCardAspect]). Fitting in a matched frame reads as full
     *   bleed, because there is no leftover area to letterbox.
     */
    enum class Frame { VERTICAL, NATURAL }

    /**
     * Classify a known aspect. The boundaries belong to the outer buckets:
     * 0.7 is vertical, 1.2 is horizontal.
     */
    fun classify(aspect: Float): Shape = when {
        !aspect.isFinite() || aspect <= 0f -> Shape.SQUARE
        aspect <= VERTICAL_MAX -> Shape.VERTICAL
        aspect >= HORIZONTAL_MIN -> Shape.HORIZONTAL
        else -> Shape.SQUARE
    }

    /**
     * Classify a size, or `null` when the dimensions aren't known yet. Callers
     * render the default (Fit) while this is `null` rather than guessing a shape
     * and snapping once the real size arrives.
     *
     * [pixelRatio] is ExoPlayer's `VideoSize.pixelWidthHeightRatio`. It is 1.0
     * for everything but anamorphic video, where the stored pixels are not
     * square and the stored width alone gives the wrong display shape.
     */
    fun classifySize(width: Int, height: Int, pixelRatio: Float = 1f): Shape? =
        aspectOf(width, height, pixelRatio)?.let { classify(it) }

    /**
     * Whether this file in this frame should fill (crop) or fit (letterbox).
     *
     * `true` is reachable only for a vertical file in a vertical frame — the one
     * case where filling cannot crop anything meaningful.
     */
    fun shouldFill(shape: Shape?, frame: Frame): Boolean =
        frame == Frame.VERTICAL && shape == Shape.VERTICAL

    /**
     * The ratio a feed card should adopt, clamped to [FEED_CARD_MIN]..[FEED_CARD_MAX].
     * `null` while the size is unknown, so the caller can hold a neutral box
     * instead of committing to a shape it will have to undo.
     */
    fun feedCardAspect(width: Int, height: Int, pixelRatio: Float = 1f): Float? =
        aspectOf(width, height, pixelRatio)?.coerceIn(FEED_CARD_MIN, FEED_CARD_MAX)

    private fun aspectOf(width: Int, height: Int, pixelRatio: Float): Float? {
        if (width <= 0 || height <= 0) return null
        val ratio = if (pixelRatio.isFinite() && pixelRatio > 0f) pixelRatio else 1f
        val aspect = (width.toFloat() * ratio) / height.toFloat()
        return if (aspect.isFinite() && aspect > 0f) aspect else null
    }
}
